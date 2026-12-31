"""Validate exchange documents separately from trusted local identifiers."""
import json
import math
import re
from urllib.parse import urlsplit

CODES = set("""AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XAG XAU XBA XBB XBC XBD XCD XCG XDR XOF XPD XPF XPT XSU XUA YER ZAR ZMW ZWG""".split())


def check(ok, message="資料結構有誤"):
    if not ok:
        raise ValueError(message)


def obj(x):
    check(isinstance(x, dict), "應為物件")
    return x


def seq(x):
    check(x is None or isinstance(x, list), "清單欄位應為陣列")
    return x or []


def string(x, required=False, label="文字"):
    check(x is None or isinstance(x, str), label + "必須是文字")
    if required:
        check(x and x.strip(), label + "不可空白")
        return x.strip()
    return x


def link(x, required=False):
    if x is None and not required:
        return None
    x = string(x, True, "網址")
    try:
        u = urlsplit(x)
        check(u.scheme in ("http", "https") and u.hostname and u.username is None
              and "\\" not in x and len(x) <= 4096 and not re.search(r"[\x00-\x20]", x))
        _ = u.port
    except ValueError:
        raise ValueError("請使用完整的 HTTP(S) 網址") from None
    return x


def number(x):
    return type(x) in (float, int) and abs(x) <= 9007199254740991 and math.isfinite(x)


def specs(x):
    result = {}
    for key, value in obj({} if x is None else x).items():
        key = string(key, True, "規格名稱")
        check(key not in result and key not in ("__proto__", "constructor", "prototype"), "規格名稱重複或無效")
        if isinstance(value, dict):
            check(number(value.get("value")), key + " 的數值有誤")
            value = dict(value=value["value"], unit=string(value.get("unit"), True, key + " 單位"))
        else:
            check(value is None or isinstance(value, str) or number(value), key + " 格式有誤")
        result[key] = value
    return result


def offer(x):
    obj(x)
    cur = string(x.get("currency"))
    check(cur is None or cur in CODES, "請使用有效的三碼幣別，例如 TWD")
    item = dict(merchant=string(x.get("merchant")), currency=cur,
                url=link(x.get("url")), price_note=string(x.get("price_note")))
    for key, title in (("price", "價格"), ("shipping", "運費"), ("installation", "安裝費")):
        value = x.get(key)
        check(value is None or (number(value) and value >= 0), title + "須為非負數字或 null")
        item[key] = value
    return item


def identifier(x):
    check(isinstance(x, str) and re.fullmatch("[a-z0-9-]{1,64}", x), "內部識別碼有誤")
    return x


def read_preferences(raw, result):
    """Read internal backup/state flags, never external product imports."""
    used = set()

    def copy_flags(source, dest):
        flags = source.get("preferredFor")
        if flags is None:
            return
        check(flags in ("A", "B", "AB"), "規格偏好格式有誤")
        check(used.isdisjoint(flags), "同組商品有多筆預設報價")
        used.update(flags)
        dest["preferredFor"] = flags

    def offers(source, dest):
        for i, item in enumerate(dest["offers"]):
            copy_flags(source["offers"][i], item)

    offers(raw, result)
    for i, variant in enumerate(result["variants"]):
        source = raw["variants"][i]
        if variant["offers"]:
            offers(source, variant)
        else:
            copy_flags(source, variant)


def product(raw, internal=False, variant=False):
    x = obj(raw)
    out = dict(name=string(x.get("name"), True, "款式名稱" if variant else "商品名稱"),
               model=string(x.get("model")), specs=specs(x.get("specs")),
               offers=[offer(o) for o in seq(x.get("offers"))], images=[])
    for i in seq(x.get("images")):
        image = dict(url=link(obj(i).get("url"), not internal), alt=string(i.get("alt")))
        if internal:
            key = i.get("file")
            check(key is None or (isinstance(key, str) and re.fullmatch("[a-f0-9]{64}", key)), "照片識別碼有誤")
            check(key or image["url"], "照片缺少來源或檔案")
            image["file"] = key
        out["images"].append(image)
    if variant:
        if x.get('source_url'):
            out['source_url'] = link(x['source_url'])
        return out
    a = obj({} if x.get("analysis") is None else x["analysis"])
    analysis = {key: [string(s, True) for s in seq(a.get(key))]
                for key in ("pros", "cons", "warnings")}
    analysis.update(consumer_reviews=string(a.get("consumer_reviews")),
                    source_urls=[link(s, True) for s in seq(a.get("source_urls"))])
    out.update(brand=string(x.get("brand")), source_url=link(x.get("source_url")),
               analysis=analysis, note=string(x.get("note")),
               variants=[product(v, internal, True) for v in seq(x.get("variants"))])
    if internal:
        read_preferences(x, out)
        if x.get("favorite") is True:
            out["favorite"] = True
        out.update(id=identifier(x.get("id")), cat=identifier(x.get("cat")),
                   manual=[string(k, True) for k in seq(x.get("manual"))])
    else:
        out["category_path"] = [string(s, True, "分類名稱") for s in seq(x.get("category_path"))]
    return out


def fields(items):
    out = []
    for f in seq(items):
        name = string(obj(f).get("name"), True, "欄位")
        check(name not in ("__proto__", "constructor", "prototype") and
              not any(old["name"] == name for old in out), "欄位名稱重複或無效")
        out.append(dict(name=name, show=f.get("show") is True))
    return out


EMPTY = dict(categories=[], products=[], fields=[], prefs={})


def project(data):
    check(obj(data).keys() >= EMPTY.keys(), "缺少分類、商品或顯示設定")
    check(all(isinstance(data[k], list) for k in ("products", "categories", "fields")))
    products = [product(p, True) for p in data["products"]]
    check(len({p["id"] for p in products}) == len(products), "商品識別碼重複")
    cats, parents, names = [], {}, set()
    for c in data["categories"]:
        key, parent = identifier(obj(c).get("id")), identifier(c.get("parent"))
        name = string(c.get("name"), True, "分類名稱")
        pair = parent, " ".join(name.lower().split())
        check(key not in ("root", "all") and key not in parents and pair not in names, "分類重複")
        parents[key] = parent
        names.add(pair)
        cats.append(dict(id=key, parent=parent, name=name, fields=fields(c.get("fields"))))
    for key in parents:
        seen = set()
        while key != "root":
            check(key in parents and key not in seen and len(seen) < 64, "分類層級有誤")
            seen.add(key)
            key = parents[key]
    check(all(p["cat"] == "root" or p["cat"] in parents for p in products), "商品分類不存在")
    pref = obj(data["prefs"])
    options = dict(activeGroup=["A", "B"], mode=["grid", "list", "compare"], density=["normal", "large", "small"],
                   theme=["light", "dark"], sort=["manual", "name", "brand"])
    prefs = {k: pref[k] for k in options if pref.get(k) in options[k]}
    prefs["collapsed"] = pref.get("collapsed") is True
    result = dict(products=products, categories=cats, fields=fields(data["fields"]), prefs=prefs)
    return result


def document(data):
    result = project(data)
    if "projects" in data:
        ids, names = {"main"}, set()

        def title(raw):
            name = string(raw, True, "專案名稱")
            key = " ".join(name.lower().split())
            check(len(name.encode("utf-16-le")) <= 160 and key not in names, "專案名稱太長或重複")
            names.add(key)
            return name

        check(isinstance(data["projects"], list), "專案清單格式錯誤")
        result.update(name=title(data.get("name")), projects=[])
        for row in data["projects"]:
            key = identifier(obj(row).get("id"))
            check(key not in ids and "projects" not in row, "專案識別碼重複或層級錯誤")
            ids.add(key)
            result["projects"].append(dict(project(row), id=key, name=title(row.get("name"))))
    check(len(json.dumps(result, ensure_ascii=False).encode()) <= 12_000_000, "商品文字資料超過 12 MB")
    return result


def files(doc):
    return {i["file"] for book in [doc, *doc.get("projects", [])] for p in book["products"] for v in [p, *p["variants"]]
            for i in v["images"] if i.get("file")}
