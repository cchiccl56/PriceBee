"""Room links and comparison entry, isolated from the live catalogue."""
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
    find('body.viewer .spread').first.wait_for()
    assert find('[data-act=edit],[data-quick],[data-act=add]').count() == 0
    for key in ['lounge', 'study', 'suite']:
        find('.chapters [data-id=' + key + ']').click()
        image = find('.spread.' + key + ' img')
        image.wait_for()
        image.evaluate('el=>el.decode()')
        assert image.evaluate('el=>el.currentSrc').endswith(key + ('-square' if mobile else '') + '.webp')
    find('.spread.suite .pin[data-id=bed]').click()
    assert find('article').count() == 2
    find('article .name').first.click()
    page.keyboard.press('ArrowRight')
    assert find('.details').get_attribute('data-item') == 'second'
    find('dialog footer [data-act=close]').click()
    find('.toolbar [data-id=compare]').click()
    find('[data-act=pair][data-id=first]').click()
    find('[data-act=pair][data-id=second]').click()
    assert find('.compareName').count() == 2
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    find('table .star').first.click()
    find('#bar [data-act=returnToItems]').click()
    page.reload()
    find('.mast [data-act=favourites]').click()
    assert find('article').count() == 1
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
        r = app.test_client().put('/api/state', json=dict(doc=doc, rev=0),
                                  headers={'Origin': 'http://localhost'})
        assert r.status_code == 200, r.json
        server = create_server(app, host='127.0.0.1', port=0)
        Thread(target=server.run, daemon=True).start()
        browser = pw.chromium.launch(channel='msedge', headless=True)
        try:
            for width in [390, 1280]:
                verify(browser, f'http://127.0.0.1:{server.effective_port}', width)
            print('PASS covers, deep links, product navigation and visitor comparison')
        finally:
            browser.close()
            server.close()
