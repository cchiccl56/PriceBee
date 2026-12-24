"""Direct image requests only. Resolve and pin each public address before TLS."""
import http.client
import ipaddress
import socket
import ssl
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from io import BytesIO
from threading import BoundedSemaphore
from urllib.parse import urljoin, urlsplit, quote

from PIL import Image, ImageOps

LIMIT = 10 * 1024 * 1024
POOL = ThreadPoolExecutor(3)
SLOTS = BoundedSemaphore(3)
Image.MAX_IMAGE_PIXELS = 25_000_000


def inspect_image(data, *, clean=True):
    if len(data) > LIMIT:
        raise ValueError()
    with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as image:
        if image.width * image.height > Image.MAX_IMAGE_PIXELS or image.is_animated:
            raise ValueError()
        image.load()
        if not clean:
            return data, Image.MIME[image.format]
        # Apply orientation, drop embedded metadata and trailing bytes.
        image = ImageOps.exif_transpose(image)
        mode = "RGBA" if image.has_transparency_data else "RGB"
        image = image.convert(mode)
        image.info.clear()
        output = BytesIO()
        image.save(output, "WEBP", quality=94, method=3)
        if output.tell() > LIMIT:
            raise ValueError()
        return output.getvalue(), "image/webp"


def resolve_public(url):
    if not isinstance(url, str) or len(url) > 4096 or "\\" in url or any(ord(c) < 32 for c in url):
        raise ValueError()
    u = urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname or u.username is not None:
        raise ValueError()
    port = 443 if u.scheme == "https" else 80
    host = u.hostname.encode("idna").decode("ascii")
    if u.port not in (None, port) or "%" in host or host.lower().rstrip(".").endswith((".local", ".internal", ".localhost")):
        raise ValueError()
    records = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    for record in records:
        ip = ipaddress.ip_address(record[4][0])
        if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local:
            raise ValueError()
        if ip.version == 6 and (ip.ipv4_mapped or ip.sixtofour or ip.teredo or
                               ip in ipaddress.ip_network("64:ff9b::/96")):
            raise ValueError()
    return u, host, port, records[0]


def fetch(url):
    deadline = time.monotonic() + 12
    for _ in range(4):
        u, host, port, (family, kind, proto, _, address) = resolve_public(url)
        if time.monotonic() >= deadline:
            raise ValueError()
        conn = http.client.HTTPConnection(host, port, timeout=5)
        try:
            conn.sock = socket.socket(family, kind, proto)
            conn.sock.settimeout(5)
            conn.sock.connect(address)
            if u.scheme == "https":
                conn.sock = ssl.create_default_context().wrap_socket(conn.sock, server_hostname=host)
            path = quote(u.path or "/", safe="/:@%+;,=&!$'()*~-")
            if u.query:
                path += "?" + quote(u.query, safe=":/?@%+;,=&!$'()*~-[]")
            conn.request("GET", path, headers={"Accept": "image/jpeg,image/png,image/webp",
                                               "User-Agent": "PriceBee/1.0"})
            with conn.getresponse() as response:
                if response.status in (301, 302, 303, 307, 308):
                    url = urljoin(url, response.getheader("Location") or "")
                    if u.scheme == "https" and urlsplit(url).scheme != "https":
                        raise ValueError()
                    continue
                if response.status != 200 or response.headers.get_content_type() not in (
                        "image/jpeg", "image/png", "image/webp"):
                    raise ValueError()
                if int(response.getheader("Content-Length", "0")) > LIMIT:
                    raise ValueError()
                data = bytearray()
                while time.monotonic() < deadline:
                    chunk = response.read1(65536)
                    if not chunk:
                        if response.length:
                            raise ValueError()
                        return inspect_image(data)
                    data.extend(chunk)
                    if len(data) > LIMIT:
                        raise ValueError()
                raise ValueError()
        finally:
            conn.close()
    raise ValueError()


def download(url):
    if not SLOTS.acquire(timeout=2):
        raise TimeoutError()
    future = POOL.submit(fetch, url)
    future.add_done_callback(lambda _: SLOTS.release())
    return future.result(timeout=13)
