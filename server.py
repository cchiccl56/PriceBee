"""PriceBee single-owner server. Run one instance per private library."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import webbrowser
import zipfile
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from flask import Flask, request, send_file, session, Response, abort, g
from waitress import serve
from werkzeug.exceptions import HTTPException

import photos
from schema import EMPTY, check, document, files, product

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env", interpolate=False)
MAX_ARCHIVE = 512 * 1024 * 1024
OWNER = "private"
PHOTO_EXT = {"image/webp": ".webp", "image/png": ".png", "image/jpeg": ".jpg"}
digest = lambda b: hashlib.sha256(b).hexdigest()


def create_app(directory, origin="", password=""):
    remote = bool(origin)
    origin = origin.rstrip("/")
    if remote and (not origin.startswith("https://") or not urlsplit(origin).hostname
                   or urlsplit(origin).username is not None or urlsplit(origin).query or urlsplit(origin).fragment
                   or urlsplit(origin).path or len(password) < 16):
        raise RuntimeError("遠端服務須設定完整 HTTPS 網址及至少 16 碼密碼")
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    app = Flask(__name__, static_folder=str(ROOT / "web"), static_url_path="/assets")
    app.config.update(SECRET_KEY=secrets.token_bytes(32), SESSION_COOKIE_SECURE=remote,
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
                      SESSION_COOKIE_NAME="pricebee", MAX_CONTENT_LENGTH=MAX_ARCHIVE + 1024**2)
    app.json.sort_keys = False
    attempts = []
    lock = threading.Lock()

    def connect():
        return sqlite3.connect(directory / "pricebee.sqlite", timeout=10)

    with closing(connect()) as db, db:
        db.executescript((ROOT / "migrations/001.sql").read_text())
        db.execute("INSERT OR IGNORE INTO libraries VALUES (?,0,?)", (OWNER, json.dumps(EMPTY)))

    @app.before_request
    def protect():
        host = request.host
        if remote:
            if host.lower() != urlsplit(origin).netloc.lower():
                abort(403)
        elif request.remote_addr not in ("127.0.0.1", "::1") or host.split(":")[0] not in ("localhost", "127.0.0.1"):
            abort(403)
        if request.method not in ("GET", "HEAD"):
            if request.headers.get("Origin") != (origin or "http://" + host):
                abort(403)
        if request.path.startswith("/api/") and request.path != "/api/login":
            if password and session.get("owner") != OWNER:
                abort(401)
            g.owner = OWNER

    @app.after_request
    def headers(resp):
        resp.headers.update({
            "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; "
            "object-src 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'"
        })
        return resp

    @app.errorhandler(HTTPException)
    def http_error(e):
        return {"error": {401: "請登入私人資料庫", 403: "禁止存取", 404: "找不到資料",
                          413: "檔案過大", 409: "其他視窗或裝置已修改資料", 429: "嘗試過多，請稍後再試"
                          }.get(e.code, "請求格式有誤")}, e.code

    @app.errorhandler(ValueError)
    def invalid(e):
        return {"error": str(e) or "格式有誤"}, 400

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    @app.get("/sw.js")
    def sw():
        return app.send_static_file("sw.js")

    @app.post("/api/login")
    def login():
        with lock:
            now = time.monotonic()
            attempts[:] = [t for t in attempts if now - t < 60]
            if len(attempts) >= 8:
                abort(429)
            if not hmac.compare_digest(str(request.json.get("password", "")).encode(), password.encode()):
                attempts.append(now)
                return {"error": "密碼錯誤"}, 401
            attempts.clear()
        session.clear()
        session["owner"] = OWNER
        return {"ok": True}

    @app.post("/api/logout")
    def logout():
        session.clear()
        return {"ok": True}

    def current(db):
        rev, data = db.execute("SELECT revision, document FROM libraries WHERE owner=?", (g.owner,)).fetchone()
        return rev, json.loads(data)

    @app.get("/api/state")
    def state():
        with closing(connect()) as db:
            rev, doc = current(db)
        return dict(rev=rev, doc=doc, remote=remote, locked=bool(password))

    @app.get("/api/version")
    def version():
        with closing(connect()) as db:
            return dict(rev=db.execute("SELECT revision FROM libraries WHERE owner=?", (g.owner,)).fetchone()[0])

    def put_image(db, data, mime):
        key = digest(data)
        db.execute("INSERT OR REPLACE INTO photos VALUES (?,?,?,?,unixepoch())", (g.owner, key, mime, data))
        return key

    def save(db, rev, doc, restoring=False):
        refs = files(doc)
        previous, old = current(db)
        if previous != rev or (not restoring and "projects" in old and "projects" not in doc):
            abort(409)
        existing = dict(db.execute("SELECT digest,touched FROM photos WHERE owner=?", (g.owner,)))
        check(refs <= existing.keys(), "部分圖片已失效，請重新上傳")
        cursor = db.execute("UPDATE libraries SET revision=revision+1,document=? WHERE owner=? AND revision=?",
                            (json.dumps(doc, ensure_ascii=False), g.owner, rev))
        if cursor.rowcount != 1:
            abort(409)
        removed = files(old) - refs
        db.executemany("UPDATE photos SET touched=unixepoch() WHERE owner=? AND digest=?",
                       [(g.owner, k) for k in removed])
        db.executemany("DELETE FROM photos WHERE owner=? AND digest=?",
                       [(g.owner, k) for k, t in existing.items()
                        if k not in refs | removed and t < time.time() - 86400])
        return dict(rev=rev + 1)

    @app.put("/api/state")
    def update():
        doc = document(request.json.get("doc"))
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            return save(db, request.json.get("rev"), doc)

    @app.post("/api/preview")
    def preview():
        payload = request.json
        check(isinstance(payload, dict) and type(payload.get("schema_version")) is int
              and payload["schema_version"] == 1, "請使用 schema_version 為 1 的商品資料")
        rows = payload.get("products")
        check(isinstance(rows, list) and rows, "products 必須是非空的商品陣列")
        out = []
        for row in rows:
            try:
                out.append({"p": product(row)})
            except ValueError as e:
                out.append({"error": str(e)})
        return dict(rows=out)

    @app.get("/api/prompt")
    def prompt():
        return send_file(ROOT / "product_import_prompt.md", mimetype="text/plain")

    @app.post("/api/photo")
    def photo():
        try:
            if request.is_json:
                data, mime = photos.download(request.json.get("url"))
            else:
                data, mime = photos.inspect_image(request.files["file"].read(photos.LIMIT+1))
        except Exception:
            return {"error": "無法儲存圖片，請改上傳 10 MB 內的 JPG、PNG 或 WebP 靜態圖片"}, 400
        with closing(connect()) as db, db:
            return dict(file=put_image(db, data, mime))

    @app.get("/api/photo/<key>")
    def read_photo(key):
        with closing(connect()) as db:
            row = db.execute("SELECT content,mime FROM photos WHERE owner=? AND digest=?", (g.owner, key)).fetchone()
        if not row:
            abort(404)
        return Response(row[0], mimetype=row[1])

    @app.get("/api/backup")
    def backup():
        fp = tempfile.SpooledTemporaryFile(max_size=8*1024*1024)
        with closing(connect()) as db, zipfile.ZipFile(fp, "w") as archive:
            db.execute("BEGIN")
            _, doc = current(db)
            archive.writestr("manifest.json", json.dumps(dict(pricebee=1, doc=doc), ensure_ascii=False))
            for key in sorted(files(doc)):
                data = db.execute("SELECT content, mime FROM photos WHERE digest=? AND owner=?", (key, g.owner)).fetchone()
                check(data and digest(data[0]) == key, "照片不完整")
                archive.writestr("photos/" + key + PHOTO_EXT[data[1]], data[0])
        check(fp.tell() <= MAX_ARCHIVE, "備份超過 512 MB，請改由管理員備份資料庫")
        fp.seek(0)
        return send_file(fp, mimetype="application/zip", as_attachment=True, download_name="PriceBee.zip")

    @app.post("/api/restore")
    def restore():
        apply = request.form.get("apply") == "yes"
        try:
            with zipfile.ZipFile(request.files["file"].stream) as z, closing(connect()) as db, db:
                items = z.infolist()
                check(len(items) <= 20000 and sum(i.file_size for i in items) <= MAX_ARCHIVE)
                check(all(i.compress_type == zipfile.ZIP_STORED for i in items))
                check(z.getinfo("manifest.json").file_size <= 12_001_000)
                manifest = json.loads(z.read("manifest.json"))
                check(manifest["pricebee"] == 1)
                doc = document(manifest["doc"])
                refs = files(doc)
                check(len(items) == len(refs) + 1)
                if apply:
                    db.execute("BEGIN IMMEDIATE")
                for key in refs:
                    path = next("photos/" + key + ext for ext in PHOTO_EXT.values()
                                if "photos/" + key + ext in z.NameToInfo)
                    check(z.getinfo(path).file_size <= photos.LIMIT)
                    data = z.read(path)
                    check(digest(data) == key)
                    _, mime = photos.inspect_image(data, clean=False)
                    check(path.endswith(PHOTO_EXT[mime]))
                    if apply:
                        put_image(db, data, mime)
                if apply:
                    return save(db, int(request.form["rev"]), doc, restoring=True)
                books = [doc, *doc.get("projects", [])]
                return dict(projects=len(books), count=sum(len(b["products"]) for b in books),
                            categories=sum(len(b["categories"]) for b in books), photos=len(refs))
        except HTTPException:
            raise
        except Exception:
            return {"error": "備份無效、版本不符或照片損壞，沒有變更資料"}, 400

    return app


if __name__ == "__main__":
    origin = os.getenv("PRICEBEE_ORIGIN", "").strip()
    port = int(os.getenv("PORT") or 8765)
    default = Path(os.getenv("LOCALAPPDATA") or Path.home()) / "PriceBee"
    data = os.getenv("PRICEBEE_DATA") or default
    app = create_app(data, origin, os.getenv("PRICEBEE_PASSWORD", ""))
    url = origin or f"http://127.0.0.1:{port}"
    print(f"PriceBee  {url}   Ctrl+C 結束", flush=True)
    if "--open" in sys.argv:
        threading.Timer(1, webbrowser.open, args=[url]).start()
    public_bind = origin and os.getenv("PRICEBEE_HOST") == "0.0.0.0"
    serve(app, host="0.0.0.0" if public_bind else "127.0.0.1", port=port,
          threads=8, max_request_body_size=MAX_ARCHIVE + 1024**2)
