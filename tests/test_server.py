import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from PIL import Image
from photos import resolve_public, inspect_image
from schema import document, product, EMPTY
from server import create_app

BASE = "https://pricebee.example"
ORIGIN = {"Origin": BASE}
PASSWORD = "only-for-a-temporary-test"
ROOT = Path(__file__).resolve().parents[1]


class PriceBee(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.app = create_app(temp.name, BASE, PASSWORD)
        self.client = self.app.test_client()
        self.login(self.client)

    def login(self, client):
        result = client.post("/api/login", json={"password": PASSWORD}, headers=ORIGIN, base_url=BASE)
        self.assertEqual(result.status_code, 200)
        self.assertIn("Secure", result.headers["Set-Cookie"])
        self.assertIn("HttpOnly", result.headers["Set-Cookie"])

    def put(self, client, doc, rev=0):
        return client.put("/api/state", json=dict(rev=rev, doc=doc), headers=ORIGIN, base_url=BASE)

    def test_guard(self):
        visitor = self.app.test_client()
        for path in ("state", "version", "backup", "photo/abc", "prompt"):
            self.assertEqual(visitor.get("/api/"+path, base_url=BASE).status_code, 401)
        self.assertEqual(self.put(visitor, EMPTY).status_code, 401)
        self.assertEqual(self.client.put("/api/state", base_url=BASE).status_code, 403)
        self.assertEqual(self.client.get("/api/state", base_url="https://bad.example").status_code, 403)
        self.assertEqual(self.client.post("/api/logout", base_url=BASE, headers=ORIGIN).status_code, 200)
        self.assertEqual(self.client.get("/api/state", base_url=BASE).status_code, 401)

    def test_concurrent(self):
        second = self.app.test_client()
        self.login(second)
        item = product(dict(id="item", cat="root", name="測試", note="我的資料", offers=[dict(price=0)]), True)
        doc = dict(EMPTY,products=[item])
        self.assertEqual(self.put(self.client, doc).status_code, 200)
        self.assertEqual(second.get("/api/state", base_url=BASE).json["doc"]["products"], [item])
        self.assertEqual(self.put(second, EMPTY).status_code, 409)
        self.assertEqual(self.client.get("/api/state", base_url=BASE).json["doc"]["products"], [item])

    def test_roundtrip(self):
        rows = json.loads((ROOT / "samples/demo.json").read_text(encoding="utf8"))["products"]
        self.assertEqual(len(rows), 10)
        for row in rows:
            p = product(row)
            self.assertEqual(product(p), p)
        p = product(dict(name="測試", id="trusted", manual=["note"], images=[dict(url="https://example.com",file="token")]))
        self.assertNotIn("manual", p)
        self.assertNotIn("id", p)
        self.assertNotIn("file", p["images"][0])
        self.assertIsNone(product({"name":"測試","offers":[{}]})["offers"][0]["currency"])

    def test_preferences(self):
        item = dict(name="桌子", id="desk", cat="root", offers=[dict(preferredFor="A")],
                    variants=[dict(name="白", preferredFor="B")])
        doc = dict(EMPTY, products=[item], prefs=dict(activeGroup="B"))
        self.assertEqual(self.put(self.client, doc).status_code, 200)
        other = self.app.test_client()
        self.login(other)
        saved = other.get("/api/state", base_url=BASE).json["doc"]
        self.assertEqual(saved["prefs"]["activeGroup"], "B")
        self.assertEqual(saved["products"][0]["offers"][0]["preferredFor"], "A")
        self.assertEqual(saved["products"][0]["variants"][0]["preferredFor"], "B")
        self.assertNotIn("preferredFor", json.dumps(product(item)))
        item["variants"][0]["preferredFor"] = "A"
        with self.assertRaises(ValueError):
            document(doc)

    def test_contract(self):
        for invalid in (dict(name=" "), dict(name="A",offers=[dict(price=True)]),
                        dict(name="A",offers=[dict(currency="QQQ")]), dict(name="A",specs={"a":[]}),
                        dict(name="A",source_url="javascript:alert(1)"), dict(name="A",offers=[dict(shipping=-10)])):
            with self.assertRaises(ValueError):
                product(invalid)
        for x in (True, 2, None, "1"):
            self.assertEqual(self.client.post("/api/preview",json=dict(schema_version=x, products=[{}]),
                             base_url=BASE,headers=ORIGIN).status_code,400)
        with self.assertRaises(ValueError):
            document(dict(EMPTY,categories=[dict(id="bad",parent="bad",name="loop")]))

    def test_photo_restrictions(self):
        for url in ("http://127.0.0.1/a","http://169.254.169.254/","http://[::1]/",
                    "http://192.168.1.13/", "http://10.0.0.1/", "file:///private", "https://foo@host:22/"):
            with self.assertRaises((ValueError,OSError)):
                resolve_public(url)
        with self.assertRaises(Exception):
            inspect_image(b"<html>not a photo</html>")

    def test_archive_atomic(self):
        buf=io.BytesIO()
        Image.new("RGB",(4,8),"yellow").save(buf,format="PNG")
        with patch("photos.download",return_value=inspect_image(buf.getvalue())):
            result=self.client.post("/api/photo",json={"url":"https://example.com/test"},headers=ORIGIN,base_url=BASE)
        key=result.json["file"]
        item=product(dict(name="測試",cat="root",id="item",images=[dict(file=key)]),True)
        self.assertEqual(self.put(self.client,dict(EMPTY,products=[item])).status_code,200)
        self.assertEqual(self.app.test_client().get("/api/photo/"+key,base_url=BASE).status_code,401)
        response=self.client.get("/api/backup",base_url=BASE)
        with zipfile.ZipFile(io.BytesIO(response.data)) as z:
            manifest=z.read("manifest.json")
            self.assertIn("photos/"+key+".webp",z.namelist())
        response.close()
        bad=io.BytesIO()
        with zipfile.ZipFile(bad,"w") as z:
            z.writestr("manifest.json",manifest)
            z.writestr("photos/"+key+".webp",b"broken")
        bad.seek(0)
        result=self.client.post("/api/restore",data=dict(file=(bad,"bad.zip"),apply="yes",rev="1"),headers=ORIGIN,base_url=BASE)
        self.assertEqual(result.status_code,400)
        self.assertEqual(self.client.get("/api/state",base_url=BASE).json["rev"],1)

    def test_real_decoder(self):
        buf=io.BytesIO()
        Image.new("RGB",(16,16),"blue").save(buf,format="PNG")
        data,mime=inspect_image(buf.getvalue())
        self.assertEqual(mime,"image/webp")
        self.assertEqual(Image.open(io.BytesIO(data)).size,(16,16))


if __name__=="__main__":
    unittest.main()
