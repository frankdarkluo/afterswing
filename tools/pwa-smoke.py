"""Check an installed notebook's offline launch and guest data in a fresh loopback browser."""
import re
import shutil
import sys
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
if not re.fullmatch(r'http://127\.0\.0\.1:\d+/afterswing/', base):
    raise ValueError('Expected the disposable local Pages server')

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'),
        args=['--no-proxy-server', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    ctx = browser.new_context(viewport={'width': 375, 'height': 812}, locale='zh-CN')
    ctx.set_default_timeout(10000)
    errors = []
    ctx.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    page = ctx.new_page()

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()

    # A tour cannot install the app or change another app's cache.
    page.goto(base + '?welcome=1')
    expect(page.get_by_text('临时体验 · 刷新后清空')).to_be_visible()
    assert not page.evaluate('navigator.serviceWorker.getRegistrations().then(r => r.length)')
    page.evaluate("caches.open('as-journal-sentinel').then(() => true)")
    page.goto(base)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    assert page.evaluate('navigator.serviceWorker.ready.then(r => r.scope)') == base
    manifest_url = page.locator('link[rel="manifest"]').evaluate('link => link.href')
    assert manifest_url == base + 'manifest.webmanifest'
    manifest = page.evaluate('url => fetch(url).then(r => r.json())', manifest_url)
    assert urljoin(manifest_url, manifest['start_url']) == urljoin(manifest_url, manifest['scope']) == base
    assert page.locator('link[rel="apple-touch-icon"]').evaluate('el => el.href') == base + 'frontend/assets/icons/apple-touch-icon.png'
    click('我的')
    expect(page.get_by_role('button', name='账号与同步', exact=True)).to_have_count(0)
    click('存储')
    revision = page.locator('link[rel="manifest"]').get_attribute('data-revision')
    expect(page.get_by_text('浏览器', exact=True)).to_be_visible()
    expect(page.get_by_text('已就绪', exact=True)).to_be_visible()
    expect(page.get_by_text(re.compile(r'头像|仅存本机|版本|断网可记球|未登录的记录|明文 JSON'))).to_have_count(0)
    info = page.get_by_role('button', name='备份说明', exact=True)
    summary = page.get_by_text('备份不含计划、分项感受、记忆摘录和画面。', exact=True)
    expect(summary).to_be_visible()
    scope = page.get_by_text('只备份当前训练笔记', exact=False)
    expect(scope).to_have_count(0)
    info.click()
    expect(info).to_have_attribute('aria-expanded', 'true')
    expect(summary).to_have_count(0)
    expect(scope).to_contain_text('不含计划、分项感受')
    expect(scope).to_contain_text('未加密')
    expect(scope).to_contain_text('独立记忆')
    info.click()
    expect(summary).to_be_visible()
    expect(scope).to_have_count(0)
    click('返回')
    click('关于')
    expect(page.get_by_text('版本', exact=True)).to_be_visible()
    expect(page.get_by_text(revision[:8], exact=True)).to_be_visible()
    expect(page.get_by_text('仅存本机')).to_have_count(0)

    # A reload alone could keep an already-running JS bundle alive. Open new windows instead.
    page.close()
    ctx.set_offline(True)
    page = ctx.new_page()
    assert page.goto(base).from_service_worker
    click('随手记')
    note = '球场断网，练了十次抛球。'
    page.get_by_label('今天打得怎么样？', exact=True).fill(note)
    click('保存')
    expect(page.get_by_text('已保存', exact=True)).to_be_visible()
    page.close()
    page = ctx.new_page()
    assert page.goto(base + 'index.html').from_service_worker
    expect(page.get_by_text(note, exact=True)).to_be_visible()
    assert page.evaluate('!navigator.onLine')
    ctx.set_offline(False)
    page.goto(base + '?welcome=1')
    expect(page.get_by_text('临时体验 · 刷新后清空')).to_be_visible()
    expect(page.get_by_text(note)).to_have_count(0)
    page.goto(base + '?code=synthetic')
    expect(page.get_by_text(note, exact=True)).to_be_visible()
    keys = page.evaluate('caches.keys()')
    assert 'as-journal-sentinel' in keys
    cache, = [key for key in keys if key.startswith('afterswing-notebook:' + base)]
    urls = page.evaluate('name => caches.open(name).then(c => c.keys()).then(keys => keys.map(r => r.url))', cache)
    assert base in urls and page.locator('script[src]').evaluate('s => s.src') in urls
    for url in urls:
        assert url.startswith(base) and re.fullmatch(
            r'|manifest\.webmanifest|docs/design/v3/notebook\.js\?v=[0-9a-f]+|_expo/static/js/web/index-[0-9a-f]+\.js|'
            r'frontend/assets/(type|icons|home)/[\w.-]+\.(css|woff2|svg|png)|content/media/flat/[\w.-]+\.png',
            url.removeprefix(base)), url
    assert not errors, errors
    browser.close()
    print('PWA: scoped shell, cold offline write and reopen, private URLs excluded, isolated preview passed')
