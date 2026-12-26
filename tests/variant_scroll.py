"""PriceBee regression test for changing offers below the first screen."""
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from waitress import create_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import create_app


def seed(app):
    products = [
        dict(id=f'p{i}', name=f'測試商品 {i}', cat='root', variants=[
            dict(name='白', specs={'顏色': '白'}, offers=[
                dict(merchant='A', currency='TWD', price=100),
                dict(merchant='C', currency='TWD', price=120)
            ]),
            dict(name='黑', specs={'顏色': '黑', '尺寸': '80 cm'}, offers=[
                dict(merchant='B', currency='TWD', price=200, installation=10, shipping=5)
            ])
        ]) for i in range(36)
    ]
    doc = dict(categories=[], products=products, fields=[], prefs={})
    res = app.test_client().put('/api/state', headers={'Origin': 'http://localhost'}, json=dict(rev=0, doc=doc))
    assert res.status_code == 200, res.json


def choose(page, target, value, panel=None):
    target.evaluate("el=>{el.scrollIntoView({block:'center',inline:'center'});el.focus({preventScroll:true})}")
    position = """el => {
      const panel=el.closest('.scroll,dialog section')
      return [window.scrollY, panel?.scrollTop||0, panel?.scrollLeft||0, el.getBoundingClientRect().top]
    }"""
    before = target.evaluate(position)
    if panel == 'table':
        assert before[2] > 0, before
    elif panel == 'dialog':
        assert before[1] > 0, before
    else:
        assert before[0] > 1000, before
    target.select_option(value)
    page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
    after = target.evaluate(position)
    print(panel or 'page', value, before, '=>', after)
    assert max(abs(x-y) for x,y in zip(before,after)) <= 2
    assert target.evaluate("el=>document.activeElement===el")
    assert target.input_value() == value


def test_layout(browser, base, mobile):
    page = browser.new_page(viewport={'width': 390 if mobile else 1280, 'height': 800},
                            is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base)
    loc = page.locator
    # Start both devices in the same catalogue view.
    loc('.toolbar [data-act=mode][data-id=grid]').click()
    loc('article').first.wait_for()
    for mode in ['grid','list']:
        if mode=='list':
            loc('[data-act=mode][data-id=list]').click()
        item = loc('article[data-p=p26]')
        select = item.locator('[data-select]')
        pick = item.locator('[data-pick]')
        assert not pick.is_checked()
        choose(page, select, '1:0')
        assert not pick.is_checked()
        assert item.locator('[data-quick=price]').input_value() == '100'
        choose(page, select, '1:1')
        assert not pick.is_checked() and not loc('#bar').is_visible()
        assert item.locator('[data-quick=price]').input_value() == '120'
        pick.check()
        assert select.input_value() == '1:1' and '120' in loc('#bar').inner_text()
        choose(page, select, '2:0')
        assert pick.is_checked()
        assert item.locator('[data-quick=price]').input_value() == '200'
        assert '80 cm' in item.inner_text() and '215' in loc('#bar').inner_text()
        assert 'A 組 1' in loc('[data-act=group]').first.inner_text()
        choose(page, select, '')
        assert pick.is_checked() and item.locator('[data-quick=price]').count() == 0
        choose(page, select, '1:0')
        choose(page, select, '1:1')
        assert pick.is_checked() and '120' in loc('#bar').inner_text()
        pick.uncheck()
        assert select.input_value() == '1:1' and not loc('#bar').is_visible()

    loc('[data-pick=p26]').check()
    for i in range(12):
        loc(f'[data-pick=p{i}]').check()
    loc('[data-act=mode][data-id=compare]').first.click()
    loc('#hide').check()
    choose(page, loc('table [data-select=p26]'), '2:0', 'table')
    assert '80 cm' in loc('table').inner_text()
    assert '215' in loc('#bar').inner_text()
    loc('#bar [data-act=summary]').click()
    choose(page, loc('dialog [data-select=p10]'), '1:0', 'dialog')
    assert '315' in loc('dialog[open]').inner_text() and '315' in loc('#bar').inner_text()
    loc('dialog footer [data-act=close]').click()
    assert loc('table [data-select=p10]').input_value() == '1:0'
    assert loc('.compareName').count() == 13
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            for mobile in (False, True):
                # A saved offer on p10 must not change the next viewport's totals.
                app = create_app(Path(tmp) / ('mobile' if mobile else 'desktop'))
                seed(app)
                server = create_server(app, host='127.0.0.1', port=0)
                threading.Thread(target=server.run, daemon=True).start()
                try:
                    test_layout(browser, f'http://127.0.0.1:{server.effective_port}', mobile)
                finally:
                    server.close()
            print('PASS explicit picks, variant and merchant changes, scroll and focus on desktop and mobile')
        finally:
            browser.close()
