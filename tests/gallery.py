"""The visitor catalogue and comparison entry, isolated from the live catalogue."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from variant_scroll import create_app, create_server, sync_playwright


def verify(browser, url, width):
    mobile = width < 680
    page = browser.new_page(viewport={'width': width, 'height': 845}, has_touch=mobile,
                            is_mobile=mobile, reduced_motion='reduce' if mobile else 'no-preference')
    page.set_default_timeout(6000)
    errors, writes = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: writes.append(r.method) if r.method not in ('GET', 'HEAD') else None)

    def visitor(route):
        response = route.fetch()
        route.fulfill(response=response, json={**response.json(), 'guest': True, 'locked': False})

    page.route('**/api/state', visitor)
    page.route('**/api/version', visitor)
    page.goto(url)
    find = page.locator
    find('body.viewer #rows article').first.wait_for()
    assert find('#rows article').count() == 3
    assert find('.studio:visible,.cover:visible').count() == 0
    assert find('[data-act=edit],[data-quick],[data-act=add]').count() == 0
    find('.shelves [data-id=bed]').click()
    assert find('#rows article').count() == 2
    first = find('article[data-p=first]')
    chosen = first.locator('[data-pick]')
    quote = first.locator('[data-select]')
    quote.select_option('0:1')
    assert not chosen.is_checked() and not find('#bar').is_visible()
    page.reload()
    first.wait_for()
    assert quote.input_value() == '0:1' and not chosen.is_checked()

    first.locator('.pic').click()
    assert find('dialog .details').get_attribute('data-item') == 'first'
    find('dialog .heroPic img').evaluate('img=>img.decode()')
    find('dialog .heroPic').click()
    find('#zoom[open] img').evaluate('img=>img.decode()')
    find('#zoom [data-act=unzoom]').click()
    detail_quote = find('#modal [data-select]')
    detail_pick = find('#modal footer [data-pick]')
    detail_quote.select_option('0:0')
    assert not detail_pick.is_checked() and not chosen.is_checked()
    detail_pick.check()
    detail_quote.select_option('0:1')
    assert detail_pick.is_checked() and chosen.is_checked()
    assert quote.input_value() == '0:1'
    find('#modal [data-act=browseItem][data-id="1"]').focus()
    page.keyboard.press('ArrowRight')
    assert find('.details').get_attribute('data-item') == 'second'
    find('dialog footer [data-act=close]').click()
    find('article[data-p=second] [data-pick]').check()
    find('#bar [data-id=compare]').click()
    assert find('.compareName').count() == 2
    find('table [data-select=first]').select_option('0:0')
    assert find('.compareName').count() == 2
    for pic in find('table button.pic').all():
        pic.hover()
        heights = find('table button.pic').evaluate_all('els=>els.map(el=>el.offsetHeight)')
        assert abs(heights[0] - heights[1]) < 1 and max(heights) < 340
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    find('table .star').first.click()
    find('#bar [data-act=returnToItems]').click()
    assert chosen.is_checked() and quote.input_value() == '0:0'
    find('#bar [data-act=clearPicks]').click()
    assert not chosen.is_checked() and quote.input_value() == '0:0'

    # The standalone comparison page is another explicit route to selection.
    find('.toolbar [data-id=compare]').click()
    find('[data-act=pair][data-id=first]').click()
    find('[data-act=pair][data-id=second]').click()
    assert find('.compareName').count() == 2
    find('#bar [data-act=returnToItems]').click()
    page.reload()
    first.wait_for()
    assert chosen.is_checked() and quote.input_value() == '0:0'
    find('.mast [data-act=favourites]').click()
    assert find('article').count() == 1 and first.is_visible()
    assert not errors and not writes, (errors, writes)
    page.close()


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        app = create_app(folder)
        doc = dict(categories=[dict(id=k, name=n, parent='root', fields=[])
                               for k, n in [('bed', '床架'), ('desk', '電腦桌')]],
                   products=[dict(id=k, name=k, cat=c, offers=[dict(price=150, currency='TWD')])
                             for k, c in [('first', 'bed'), ('second', 'bed'), ('third', 'desk')]],
                   prefs={}, fields=[])
        doc['products'][0]['offers'].append(dict(merchant='門市', price=200, currency='TWD'))
        from io import BytesIO
        image = (Path(__file__).resolve().parents[1] / 'web/icon-192.png').read_bytes()
        upload = app.test_client().post('/api/photo', headers={'Origin': 'http://localhost'},
                                        data={'file': (BytesIO(image), 'photo.png')})
        for product in doc['products']:
            product['images'] = [dict(file=upload.json['file'])]
        r = app.test_client().put('/api/state', json=dict(doc=doc, rev=0),
                                  headers={'Origin': 'http://localhost'})
        assert r.status_code == 200, r.json
        server = create_server(app, host='127.0.0.1', port=0)
        Thread(target=server.run, daemon=True).start()
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            for width in [390, 1280]:
                verify(browser, f'http://127.0.0.1:{server.effective_port}', width)
            print('PASS visitor detail, manual comparison, preferences, equal photo frames and favorites')
        finally:
            browser.close()
            server.close()
