"""Edge integration test. Only uses ephemeral browser profiles and database."""
import json
import sys
import tempfile
import threading
import zipfile
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from waitress import create_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import create_app

OUT = ROOT / "test-results"
OUT.mkdir(exist_ok=True)
errors = []


def ready(page):
    page.locator('#status').filter(has_text='本機已儲存').wait_for()
    page.wait_for_timeout(380)
    page.locator('#status').filter(has_text='本機已儲存').wait_for()


def picture(color):
    buf = BytesIO()
    Image.new("RGB", (120, 70), color).save(buf, format="PNG")
    return dict(name="test.png", mimeType="image/png", buffer=buf.getvalue())


def run(browser, base):
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("dialog",lambda d:d.accept())
    page.on("console",lambda msg:print("console",msg.text) if msg.type=="error" else None)
    loc = page.locator
    def click(act):
        loc(f'[data-act="{act}"]:visible').first.click()
    page.goto(base)
    ready(page)
    page.screenshot(path=OUT / "desktop.png")
    assert page.evaluate("navigator.serviceWorker.ready.then(x=>!!x.active)")
    assert page.evaluate("fetch('/api/prompt').then(r=>r.text())").replace('\r\n','\n') == (ROOT / "product_import_prompt.md").read_text(encoding="utf-8")
    page.context.grant_permissions(["clipboard-read","clipboard-write"])
    click("copy")
    page.wait_for_timeout(150)
    assert page.evaluate("navigator.clipboard.readText()").replace('\r\n','\n') == (ROOT/"product_import_prompt.md").read_text(encoding="utf-8")
    mobile=browser.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True,device_scale_factor=1)
    mobile.set_default_timeout(5000)
    mobile.on("pageerror",lambda exc:errors.append(str(exc)))
    mobile.goto(base)
    ready(mobile)
    mobile.screenshot(path=OUT/"mobile.png")
    assert mobile.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print("PASS launch, mobile empty, worker, prompt")
    raw=json.loads((ROOT/"samples/demo.json").read_text(encoding="utf8"))
    raw["products"][3]["category_path"].append("收納桌")
    raw["products"].append({"name":"錯誤","offers":[{"price":-1}]})
    raw["products"][3]["images"]=[{"url":"http://127.0.0.1/blocked"}]
    click('import')
    loc('#json').fill('```json\n'+json.dumps(raw)+'\n```')
    click('preview')
    loc('[data-row]').first.wait_for()
    assert loc('[data-row]').count()==10
    assert '錯誤 1 件' in loc('#modal').inner_text()
    click('applyImport')
    ready(page)
    assert loc('article').count()==10
    page.screenshot(path=OUT/"items.png")
    parent=loc('nav [data-act=cat]').filter(has_text='測試家具')
    child=loc('nav [data-act=cat]').filter(has_text='桌子')
    leaf=loc('nav [data-act=cat]').filter(has_text='收納桌')
    top=loc('nav [data-act=branch]').first
    assert top.get_attribute('aria-expanded')=='false' and not child.is_visible()
    assert parent.locator('small').inner_text()=='9'
    parent.click()
    assert loc('article').count()==9 and not child.is_visible()
    top.click()
    assert child.is_visible() and not leaf.is_visible()
    loc('nav [data-act=branch]').nth(1).press("Enter")
    assert leaf.is_visible() and loc('article').count()==9
    # A short screen must scroll the folder tree without painting over the tools.
    viewport=page.viewport_size
    page.set_viewport_size(dict(width=1100,height=430))
    assert top.locator("svg").count()==1
    assert loc('aside nav').evaluate("""nav=>{
        const tools=document.querySelector('aside .tools')
        const box=el=>el.getBoundingClientRect()
        nav.scrollTop=nav.scrollHeight
        return nav.scrollTop>0 && box(nav).bottom<=box(tools).top &&
          box(tools).bottom<=innerHeight && nav.scrollWidth<=nav.clientWidth+1
    }""")
    loc('aside nav').evaluate('n=>n.scrollTop=0')
    page.set_viewport_size(viewport)
    page.screenshot(path=OUT/"categories.png")
    leaf.click()
    assert loc('article').count()==1 and leaf.is_visible()
    top.click()
    assert not child.is_visible() and loc('article').count()==1
    top.click()
    assert child.is_visible() and not leaf.is_visible()
    loc('[data-act=cat]').first.click()
    page.reload()
    ready(page)
    assert not child.is_visible() and top.get_attribute('aria-expanded')=='false'
    mobile.reload()
    ready(mobile)
    mobile.locator('main [data-act=menu]').tap()
    mobile.locator('nav [data-act=branch]').first.tap()
    assert mobile.locator('nav').get_by_text('桌子',exact=True).is_visible()
    assert not mobile.locator('nav').get_by_text('收納桌',exact=True).is_visible()
    mobile.locator('nav [data-act=branch]').nth(1).tap()
    assert mobile.locator('nav').get_by_text('收納桌',exact=True).is_visible()
    mobile.screenshot(path=OUT/"categories-mobile.png")
    mobile.locator('nav [data-act=branch]').first.tap()
    assert not mobile.locator('nav').get_by_text('桌子',exact=True).is_visible()
    print("PASS desktop and mobile categories, counts, keyboard, expansion, reset")
    print("PASS mixed batch, invalid row and failed image")
    loc('[data-select]').first.select_option("1:1")
    loc('[data-quick=price]').first.fill('555')
    loc('[data-quick=note]').first.fill('個人修改')
    ready(page)
    page.reload()
    ready(page)
    assert loc('[data-quick=note]').first.input_value()=='個人修改'
    assert loc('[data-select]').first.input_value() == '1:1'
    assert not loc('[data-pick]').first.is_checked()
    assert loc('[data-quick=price]').first.input_value() == '555'
    mobile.reload()
    ready(mobile)
    assert mobile.locator('[data-select]').first.input_value() == '1:1'
    assert not mobile.locator('[data-pick]').first.is_checked()
    click("import")
    loc('#jsonFile').set_input_files(ROOT/"samples/demo.json")
    loc('.dup').first.wait_for()
    assert loc('.dup').count()==10
    loc('.dup').first.select_option(index=2)
    click('applyImport')
    ready(page)
    assert loc('article').count()==10
    assert loc('[data-select]').first.input_value()=='1:1'
    loc('[data-pick]').first.check()
    assert loc('[data-quick=price]').first.input_value()=='555'
    assert loc('[data-quick=note]').first.input_value()=='個人修改'
    loc('[data-pick]').nth(1).check()
    assert '總額不完整' in loc('#bar').inner_text()
    assert '666' in loc('#bar').inner_text()
    loc('[data-pick]').nth(2).check()
    assert 'USD 112' in loc('#bar').inner_text()
    top.click()
    loc('[data-act=cat]').filter(has_text='椅子').click()
    assert '3 件' in loc('#bar').inner_text()
    loc('[data-act=group]').nth(1).click()
    loc('[data-pick]').first.check()
    click('summary')
    assert '組合 A · 3 件' in loc('dialog[open]').inner_text()
    click('close')
    loc('[data-act=group]').first.click()
    loc('[data-act=cat]').first.click()
    loc('[data-act=mode][data-id=compare]').first.click()
    loc('#hide').check()
    assert '材質' not in loc('table').inner_text() and '顏色' in loc('table').inner_text()
    for mode in ('list','grid'):
        loc(f'[data-act=mode][data-id={mode}]').click()
        for size in ('small','large','normal'):
            loc('#density').select_option(size)
            assert loc(f'#{ "rows" }.{mode}.{size}').count()
    ready(page)
    print("PASS duplicate, quick edit, cross-category, A/B, totals, modes, density")
    click('edit')
    loc('[data-files]').first.set_input_files([picture("red"),picture("green")])
    loc('.thumb').nth(1).wait_for()
    loc('[data-act=cover]').nth(1).click()
    click('viewPic')
    click('next')
    click('unzoom')
    click('saveEdit')
    ready(page)
    click('backup')
    with page.expect_download() as event:
        loc('a[download]').click()
    archive=event.value.path()
    with zipfile.ZipFile(archive) as z:
        assert len(z.namelist())==3
        doc=json.loads(z.read('manifest.json'))['doc']
        assert doc['products'][0]['variants'][0]['offers'][1]['preferredFor']=='A'
        img=doc['products'][0]['images'][0]
        assert Image.open(BytesIO(z.read('photos/'+img['file']+'.webp'))).getpixel((1,1))[1]>100
    click('close')
    click('edit')
    click('delete')
    assert loc('article').count()==9
    click('undo')
    assert loc('article').count()==10
    ready(page)
    click('batch')

    click('moveBatch')
    loc('.destinations [data-id="@unfiled"]').click()
    click('confirmMove')
    ready(page)
    click('manage')
    loc('.catRow [data-act=folderMenu]').first.click()
    click('deleteCat')
    click('confirmCat')
    ready(page)
    assert loc('article').count()==10
    click('backup')
    loc('#restoreFile').set_input_files(archive)
    click('restore')
    page.wait_for_timeout(900)
    ready(page)
    assert loc('article').count()==10
    assert loc('article img').first.evaluate("el=>el.naturalWidth")==120
    assert loc('[data-select]').first.input_value()=='1:1'
    assert not loc('[data-pick]').first.is_checked()
    print('PASS image upload, cover, zoom, ZIP, delete/undo, move, category deletion and restore')
    mobile.reload()
    ready(mobile)
    mobile.locator('[data-pick]').first.check()
    mobile.locator('[data-pick]').nth(1).check()
    mobile.locator('[data-act=mode][data-id=compare]').first.click()
    mobile.screenshot(path=OUT/"mobile-compare.png")
    assert mobile.evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelector('.scroll').scrollWidth<=document.querySelector('.scroll').clientWidth+1")
    ready(mobile)
    page.reload()
    ready(page)
    loc('[data-act=mode][data-id=grid]').first.click()
    ready(page)
    click('export')
    loc('#notes').check()
    with page.expect_download() as event:
        click('download')
    output=json.loads(event.value.path().read_text(encoding='utf-8'))
    assert output['products'][0]['note']=='個人修改'
    assert 'id' not in output['products'][0]
    assert 'preferredFor' not in json.dumps(output)
    assert output['products'][0]['variants'][0]['offers'][1]['price']==555
    click('import')
    loc('#json').fill(json.dumps(output))
    click('preview')
    loc('[data-row]').first.wait_for()
    assert loc('[data-row]').count()==10
    click('close')
    click('newcat')
    loc('#catName').fill("手動分類")
    click('createCat')
    ready(page)
    click('fields')
    click('fieldAdd')
    loc('[data-field]').fill("材質")
    click('saveFields')
    ready(page)
    click('add')
    loc('[data-bind="0.name"]').fill('手動示範')
    loc('[data-bind="0.rows.0.value"]').fill('實木')
    loc('[data-bind="0.offers.0.price"]').fill('333')
    click('saveEdit')
    ready(page)
    assert '實木' in loc('article').first.inner_text()
    click('fields')
    loc('[data-field]').fill('木料')
    loc('[data-visible]').uncheck()
    click('saveFields')
    ready(page)
    assert '實木' not in loc('article').first.inner_text()
    click('edit')
    assert loc('[data-bind="0.rows.0.name"]').input_value()=='木料'
    assert loc('[data-bind="0.rows.0.value"]').input_value()=='實木'
    click('close')
    click('theme')
    ready(page)
    assert loc('body.dark').count()==1
    page.context.set_offline(True)
    loc('[data-quick=note]').first.fill('離線備註')
    loc('#status').filter(has_text='失敗').wait_for()
    page.context.set_offline(False)
    click('status')
    click('retry')
    ready(page)
    page.reload()
    ready(page)
    assert loc('[data-quick=note]').first.input_value()=='離線備註'
    print("PASS manual product, fields, theme, offline/retry")
    peer=browser.new_page()
    peer.goto(base)
    ready(peer)
    loc('[data-quick=note]').first.focus()
    peer.locator('[data-quick=note]').first.fill('其他裝置')
    ready(peer)
    loc('[data-quick=note]').first.fill('本頁草稿')
    loc('#status').filter(has_text='版本衝突').wait_for()
    click('status')
    click('discard')
    page.wait_for_timeout(500)
    ready(page)
    assert loc('[data-quick=note]').first.input_value()=='其他裝置'
    print('PASS two browser contexts, conflict and recovery')
    assert not errors, errors
    print('PASS mobile two-column comparison, export and re-import')


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    app=create_app(tmp)
    server=create_server(app,host="127.0.0.1",port=0,threads=6)
    threading.Thread(target=server.run,daemon=True).start()
    browser=pw.chromium.launch(channel="msedge",headless=True)
    try:
        run(browser,'http://127.0.0.1:'+str(server.effective_port))
    except Exception:
        print(errors)
        if browser.contexts:
            p=browser.contexts[0].pages[0]
            p.screenshot(path=OUT/'failure.png')
            print(p.locator("body").inner_text()[-700:])
        raise
    finally:
        browser.close()
        server.close()

