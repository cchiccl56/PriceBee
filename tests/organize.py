"""Isolated regression test for favorites, category changes and drag & drop."""
import tempfile
import threading

from variant_scroll import ROOT, create_app, create_server, sync_playwright

OUT = ROOT / 'test-results'
OUT.mkdir(exist_ok=True)


def seed(app):
    cats = [dict(id=key, name=name, parent=parent, fields=[]) for key, name, parent in [
        ('a', '家具', 'root'), ('b', '家電', 'root'), ('c', '床架', 'a'),
        ('d', '地毯', 'root'), ('e', '收納式床架', 'c')]]
    products = [dict(id=f'p{i}', name=name, cat=key, offers=[dict(price=500, currency='TWD')])
                for i, (name, key) in enumerate([('白橡木床架', 'e'), ('掃地機器人', 'b'), ('羊毛地毯', 'd')])]
    doc = dict(categories=cats, products=products, fields=[], prefs={})
    response = app.test_client().put('/api/state', headers={'Origin': 'http://localhost'},
                                     json=dict(rev=0, doc=doc))
    assert response.status_code == 200, response.json


def exercise(browser, base):
    errors = []
    page = browser.new_page(viewport={'width': 1280, 'height': 850})
    page.set_default_timeout(4000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base)
    loc = page.locator
    fav = 'nav [data-act=cat][data-id="@favorites"]'
    star = '[data-act=favorite][data-id=p0]'
    folder = lambda key: f'.branch[data-folder={key}]'
    order = lambda: loc('.branch').evaluate_all('rows=>rows.map(r=>r.dataset.folder)')
    saved = lambda: loc('#status').filter(has_text='已儲存').wait_for()
    loc('[data-pick=p0]').check()
    loc('[data-pick=p1]').check()
    loc('.toolbar [data-id=compare]').click()
    loc('table '+star).click()
    assert loc(fav+' small').inner_text() == '1'
    loc('table [data-act=removePick][data-id=p0]').click()
    loc(fav).click()
    assert loc('article').count() == 1 and loc(star).get_attribute('aria-pressed') == 'true'
    loc('[data-act=cat][data-id=all]').click()
    saved()
    page.reload()
    loc(star).wait_for()
    assert loc(star).get_attribute('aria-pressed') == 'true'
    assert order() == ['a', 'b', 'd']

    def drag(src, dst, y=.5):
        elem = loc(dst)
        rect = elem.bounding_box()
        loc(src).drag_to(elem, target_position={'x': 50, 'y': rect['height']*y})

    drag(folder('d')+' .nav', folder('a'), .08)
    assert order() == ['d', 'a', 'b'], (order(), errors)
    drag(folder('d')+' .nav', folder('a'))
    assert order() == ['a', 'c', 'd', 'b'], (order(), errors)
    drag(folder('a')+' .nav', folder('c'))
    assert order() == ['a', 'c', 'd', 'b']
    drag('[data-p=p1] .pic', folder('c'))
    assert loc(folder('c')+' small').text_content() == '2', errors
    drag('[data-p=p2] .pic', '[data-p=p0]')
    assert loc('article').first.get_attribute('data-p') == 'p2'
    loc('#toast [data-act=undo]').click()
    assert loc('article').first.get_attribute('data-p') == 'p0'
    loc(folder('c')).hover()
    page.screenshot(path=OUT/'organize.png')
    assert loc('aside [data-act=deleteCat], aside .icon-trash').count() == 0
    loc(folder('c')+' [data-act=folderMenu]').click()
    loc('dialog[open]').screenshot(path=OUT/'folder-options.png')
    loc('[data-act=deleteCat]').click()
    assert loc('#destination').input_value() == 'root'
    loc('dialog footer [data-act=close]').click()
    assert loc(folder('c')).count() == 1
    loc(folder('c')).hover()
    loc(folder('c')+' [data-act=folderMenu]').click()
    loc('[data-act=deleteCat]').click()
    loc('[data-act=confirmCat]').click()
    assert loc('article').count() == 3 and loc(folder('c')).count() == 0
    loc('#toast [data-act=undo]').click()
    assert loc(folder('c')).count() == 1
    loc('[data-act=manage]').click()
    drag('.catRow[data-folder=d] .handle', '.topDrop')
    assert order() == ['a', 'c', 'e', 'b', 'd'], (order(), errors)
    loc('dialog[open]').screenshot(path=OUT/'folders.png')
    loc('dialog[open] [data-act=close]').click()
    # A folder can be placed alongside the children or inside a child.
    def open_move():
        loc(folder('d')).hover()
        loc(folder('d')+' [data-act=folderMenu]').click()
        loc('dialog[open] [data-act=moveFolder]').click()
    def enter(key):
        loc(f'.destinations [data-id="{key}"]').click()
    def options():
        return loc('.destinations button').evaluate_all('els=>els.map(e=>e.dataset.id)')
    open_move()
    assert options() == ['a', 'b']
    enter('a')
    assert options() == ['c']
    loc('dialog[open]').screenshot(path=OUT/'browse-folder.png')
    enter('c')
    assert options() == ['e']
    loc('[data-act=upFolder]').click()
    assert options() == ['c']
    loc('[data-act=confirmMove]').click()
    assert order() == ['a', 'c', 'e', 'd', 'b']
    open_move()
    enter('a')
    assert loc('[data-act=confirmMove]').is_disabled()
    enter('c')
    loc('[data-act=confirmMove]').click()
    assert '家具 › 床架 › 地毯' in loc('[data-p=p2]').inner_text()
    open_move()
    loc('#findFolder').fill('地毯')
    assert not options()
    loc('#findFolder').fill('')
    loc('[data-act=confirmMove]').click()
    assert order() == ['a', 'c', 'e', 'b', 'd']
    saved()
    mobile = browser.new_page(viewport={'width': 390, 'height': 800}, has_touch=True, is_mobile=True)
    mobile.on('pageerror', lambda e: errors.append(str(e)))
    mobile.set_default_timeout(4000)
    mobile.goto(base)
    mob = mobile.locator
    mob('main [data-act=menu]').tap()
    mob(fav).tap()
    assert mob('article').count() == 1 and mob(star).get_attribute('aria-pressed') == 'true'
    mob('[data-act=moveItem]').tap()
    assert mob('[data-act=confirmMove]').is_disabled()
    assert mob('.destinations [data-id=c]').count() == 0
    mob('.destinations [data-id=a]').tap()
    mob('dialog[open]').screenshot(path=OUT/'browse-mobile.png')
    mob('.destinations [data-id=c]').tap()
    mob('.destinations [data-id=e]').tap()
    assert mob('[data-act=confirmMove]').is_disabled()
    mob('.crumbs [data-id=a]').tap()
    mob('dialog footer [data-act=close]').tap()
    assert '收納式床架' in mob('article').inner_text()
    mob('[data-act=moveItem]').tap()
    mob('#findFolder').fill('家電')
    assert mob('.destinations button').count() == 1
    mob('.destinations [data-id=b]').tap()
    mob('[data-act=confirmMove]').tap()
    mob('dialog[open]').wait_for(state='hidden')
    mob(star).tap()
    assert mob('article').count() == 0
    mob('main [data-act=menu]').tap()
    assert mob(folder('b')+' small').text_content() == '1'
    mob('[data-act=manage]').tap()
    mob('dialog[open]').screenshot(path=OUT/'mobile-folders.png')
    # A real touch sequence over the handle reorders rows without scrolling.
    cdp = mobile.context.new_cdp_session(mobile)
    start = mob('.catRow[data-folder=d] .handle').bounding_box()
    end = mob('.catRow[data-folder=a]').bounding_box()
    def touch(kind, y):
        pts = [dict(x=start['x']+12, y=y)] if y else []
        cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=pts))
    touch('touchStart', start['y']+18)
    touch('touchMove', start['y']-18)
    touch('touchMove', end['y']+6)
    touch('touchEnd', None)
    assert mob('.catRow').first.get_attribute('data-folder') == 'd', errors
    mob('dialog #toast [data-act=undo]').tap()
    mob('dialog #toast').filter(has_text='已復原').wait_for()
    assert mob('.catRow').first.get_attribute('data-folder') == 'a'
    mob('[data-act=moveFolder][data-id=c]').tap()
    mob('#findFolder').fill('床架')
    assert mob('.destinations button').count() == 0
    mob('#findFolder').fill('')
    mob('.destinations [data-id=b]').tap()
    mob('[data-act=confirmMove]').tap()
    mob('dialog[open]').wait_for(state='hidden')
    mob('#status').filter(has_text='已儲存').wait_for()
    page.reload()
    loc(fav).wait_for()
    assert loc(fav+' small').text_content() == '0'
    assert loc(folder('b')+' small').text_content() == '2'
    # Create in place, reject duplicates and wait for explicit confirmation.
    loc('[data-p=p0] [data-act=moveItem]').click()
    enter('a')
    loc('[data-act=makeFolder]').click()
    loc('#newFolderName').fill('工作室')
    loc('#newFolderName').press('Enter')
    assert loc('.crumbs strong').inner_text() == '工作室'
    assert '家電' in loc('[data-p=p0]').inner_text()
    loc('[data-act=upFolder]').click()
    loc('[data-act=makeFolder]').click()
    loc('#newFolderName').fill(' 工作室 ')
    loc('#folderForm .primary').click()
    assert '同名' in loc('#folderForm .warn').inner_text()
    loc('[data-act=cancelFolder]').click()
    loc('.destinations button').filter(has_text='工作室').click()
    loc('[data-act=confirmMove]').click()
    saved()
    page.reload()
    loc('[data-p=p0]').wait_for()
    assert '家具 › 工作室' in loc('[data-p=p0]').inner_text()
    mobile.reload()
    mob('[data-p=p0] [data-act=moveItem]').tap()
    mob('[data-act=makeFolder]').tap()
    mob('#newFolderName').fill('新分類')
    mob('#folderForm .primary').tap()
    mob('.crumbs strong').filter(has_text='新分類').wait_for()
    mob('[data-act=confirmMove]').tap()
    mob('dialog[open]').wait_for(state='hidden')
    mob('#status').filter(has_text='已儲存').wait_for()
    page.reload()
    loc('[data-p=p0]').wait_for()
    assert '新分類' in loc('[data-p=p0]').inner_text()
    print('PASS create at current level, duplicates, explicit move and mobile creation')
    assert not errors, errors
    print('PASS favorites, reload, drag, nesting, cycles, deletion, undo, touch and device sync')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        app = create_app(tmp)
        seed(app)
        server = create_server(app, host='127.0.0.1', port=0)
        threading.Thread(target=server.run, daemon=True).start()
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            exercise(browser, f'http://127.0.0.1:{server.effective_port}')
        finally:
            browser.close()
            server.close()
