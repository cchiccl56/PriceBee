"""PriceBee project, source links and combined variant regressions. No live writes."""
import json
import tempfile
import threading
from pathlib import Path
from zipfile import ZipFile
from variant_scroll import create_app, create_server, sync_playwright
from variant_scroll import ROOT

ORIGIN = {"Origin": "http://localhost"}


def seed(app):
    rows = []
    for i, name in enumerate(("Table white", "Table grey", "Lamp", "Chair")):
        rows.append(dict(id=f"p{i}", name=name, cat="desk", favorite=i<3, brand="Studio",
                         model=f"SKU{i}", specs={"色號": str(i)}, note=f"note{i}",
                         source_url=f"https://example.org/product/{i}",
                         offers=[dict(merchant="Shop", currency="TWD", price=100+i,
                                      url=f"https://example.org/buy/{i}")]))
    data = dict(categories=[dict(id="desk", name="家具", parent="root")], fields=[], products=rows, prefs={})
    response = app.test_client().put("/api/state", headers=ORIGIN, json={"doc":data, "rev":0})
    assert response.status_code == 200, response.json
    return data


def verify(browser, url, app, tmp, mobile):
    page = browser.new_page(viewport={"width":390 if mobile else 1366, "height":844},
                            has_touch=mobile, is_mobile=mobile)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("dialog", lambda d: d.accept())
    find = page.locator
    def click(action):
        find(f'[data-act="{action}"]:visible').first.click()
    def ready():
        find("#status").filter(has_text="本機已儲存").wait_for()
    def doc():
        ready()
        return app.test_client().get("/api/state").json["doc"]
    def project(index):
        click("projects")
        find(".projectRow [data-act=project]").nth(index).click()
    def imported(title):
        if mobile:
            click("libraryOptions")
            find("dialog [data-act=import]").click()
        else:
            find("aside [data-act=import]").click()
        find("#json").fill(json.dumps({"schema_version":1, "products":[dict(
            name=title, category_path=["家具"], brand="Studio", model="SKU1",
            offers=[dict(price=555,currency="TWD",merchant="Store",url="https://example.org/buy/1")])]}))
        click("preview")
        find("dialog .include").first.wait_for()
        assert not find("dialog .dup").count()
        click("applyImport")
        ready()
    page.goto(url)
    ready()
    assert not find(".overture,.signature").count()
    assert find(".projectTrigger").inner_text()=="家具採購"
    assert find("article").count()==4
    assert find("article .storeLink").first.get_attribute("href")=="https://example.org/buy/0"
    find("article[data-p=p3] [data-pick]").check()
    click("favourites")
    find("#search").fill("Table")
    click("pickFavorites")
    assert find("article [data-pick]:checked").count()==2
    assert "3 件" in find("#bar").inner_text()
    find("#search").fill("")
    assert find("[data-act=pickFavorites]").get_attribute("aria-checked")=="mixed"
    click("pickFavorites")
    assert "4 件" in find("#bar").inner_text()
    find('[data-act=group][data-id="1"]').click()
    click("pickFavorites")
    assert "3 件" in find("#bar").inner_text()
    find('[data-act=group][data-id="0"]').click()
    click("pickFavorites")
    assert "1 件" in find("#bar").inner_text()
    find(".brand").click()
    find("article[data-p=p3] [data-pick]").uncheck()
    for i in (0,1):
        find(f"article[data-p=p{i}] [data-pick]").check()
    click("batch")
    click("mergeModels")
    find("#familyTitle").fill("Table")
    click("mergeConfirmed")
    ready()
    merged=doc()["products"][0]
    assert len(merged["variants"])==2 and merged["favorite"]
    assert "note0" in merged["note"] and "note1" in merged["note"]
    click("undo")
    assert len(doc()["products"])==4
    click("batch")
    click("mergeModels")
    click("mergeConfirmed")
    ready()
    find("article[data-p=p0] .pic").click()
    find("dialog .quoteOption").last.click()
    assert find("dialog .detailPrice a").get_attribute("href")=="https://example.org/buy/1"
    assert find("dialog footer [data-pick]").is_checked()
    find("dialog footer [data-act=close]").click()
    assert find("article[data-p=p0] .storeLink").get_attribute("href")=="https://example.org/buy/1"
    click("projects")
    click("newProject")
    find("#projectName").fill("新房採購")
    click("saveProject")
    assert find(".projectTrigger").inner_text()=="新房採購"
    assert not find("article").count() and not find("#bar").is_visible()
    assert not find("[data-folder]").count()
    click("favourites")
    assert not find("article").count()
    click("add")
    find('[data-bind="0.name"]').fill("Other lamp")
    find('[data-bind="0.source_url"]').fill("https://example.org/item/lamp")
    find('[data-files="0"]').set_input_files(ROOT / "web/icon-192.png")
    find("dialog .thumb img").wait_for()
    click("saveEdit")
    find("article").first.wait_for()
    other=doc()["projects"][0]
    assert len(other["products"])==1 and other["products"][0]["favorite"]
    assert find("article a.storeLink").get_attribute("href")=="https://example.org/item/lamp"
    find("article [data-pick]").check()
    imported("Another desk")
    assert find("article").count()==2
    project(0)
    assert find("article").count()==3 and "1 件" in find("#bar").inner_text()
    assert find("article[data-p=p0] select").input_value()=="2:0"
    find("article[data-p=p2] [data-act=moveItem]").click()
    click("moveToProject")
    click("transfer")
    assert len(doc()["projects"][0]["products"])==3
    click("undo")
    assert len(doc()["projects"][0]["products"])==2
    project(1)
    assert find("article").count()==2 and "1 件" in find("#bar").inner_text()
    click("projects")
    find(".projectRow [data-act=renameProject]").last.click()
    find("#projectName").fill("另一個專案")
    click("saveProject")
    ready()
    page.reload()
    ready()
    assert find(".projectTrigger").inner_text()=="另一個專案" and find("article").count()==2
    assert not find("#bar").is_visible()
    click("favourites")
    assert find("article").count()==1 and "Other lamp" in find("article").inner_text()
    with page.expect_download() as task:
        page.evaluate("()=>{const a=document.createElement('a');a.href='/api/backup';a.download='all.zip';a.click()}")
    out=tmp/"library.zip"
    task.value.save_as(out)
    with ZipFile(out) as z:
        assert len(z.namelist())==2
        assert len(json.loads(z.read("manifest.json"))["doc"]["projects"])==1
    client=app.test_client()
    latest=client.get("/api/state").json
    legacy={k:v for k,v in latest["doc"].items() if k not in ("name","projects")}
    assert client.put("/api/state",headers=ORIGIN,json=dict(doc=legacy,rev=latest["rev"])).status_code==409
    with out.open("rb") as f:
        preview=client.post("/api/restore",headers=ORIGIN,data={"file":(f,"library.zip")})
    assert preview.json==dict(count=5,categories=2,projects=2,photos=1),preview.json
    with out.open("rb") as f:
        assert client.post("/api/restore",headers=ORIGIN,data={"file":(f,"library.zip"),"apply":"yes","rev":latest["rev"]}).status_code==200
    assert client.get("/api/state").json["doc"]==latest["doc"]
    other=browser.new_page()
    other.goto(url)
    other.locator("article").first.wait_for()
    assert other.locator(".projectTrigger").inner_text()=="家具採購"
    assert other.locator("article").count()==3
    other.locator(".projectTrigger").click()
    other.locator(".projectRow [data-act=project]").last.click()
    assert other.locator("article").count()==2
    assert not errors,errors
    other.close()
    page.close()
    print("PASS projects, favorites, URL, explicit merge/undo, move, stale client, ZIP, second device",mobile)


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge",headless=True)
        for mobile in [False,True]:
            root=Path(tmp)/str(mobile)
            app=create_app(root)
            seed(app)
            server=create_server(app,host="127.0.0.1",port=0,threads=6)
            threading.Thread(target=server.run,daemon=True).start()
            try:
                verify(browser,"http://127.0.0.1:"+str(server.effective_port),app,root,mobile)
            finally:
                server.close()
        browser.close()
