"""Simulate install events and manual directions in isolated browsers. No real installation."""
import re
import shutil
import sys
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
if not re.fullmatch(r'http://127\.0\.0\.1:\d+/afterswing/', url):
    raise ValueError('Use the local Pages URL: http://127.0.0.1:<port>/afterswing/')

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'),
        args=['--no-proxy-server', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    errors = []

    def local(route):
        if route.request.method == 'GET' and route.request.url.startswith(url):
            return route.continue_()
        errors.append('Unexpected request outside local Pages')
        route.abort()

    for case in ('prompt', 'iphone', 'android', 'wechat', 'standalone', 'ios-installed', 'preview'):
        with browser.new_context(viewport={'width': 320, 'height': 600}, locale='zh-CN', service_workers='block') as ctx:
            ctx.route('**/*', local)
            ctx.route_web_socket('**/*', lambda ws: ws.close())
            page = ctx.new_page()
            page.set_default_timeout(5000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            if case == 'standalone':
                page.add_init_script("""const media = window.matchMedia.bind(window)
                    window.matchMedia = q => media(q === '(display-mode: standalone)' ? 'all' : q)""")
            if case == 'ios-installed':
                page.add_init_script("Object.defineProperty(navigator, 'standalone', {value: true})")
            if case in ('iphone', 'android', 'wechat'):
                ua = {'iphone': 'iPhone Safari', 'android': 'Android Chrome', 'wechat': 'iPhone MicroMessenger'}[case]
                page.add_init_script(f"Object.defineProperty(navigator, 'userAgent', {{value: '{ua}'}})")
            page.goto(url + ('?welcome=1' if case == 'preview' else ''))
            profile = page.get_by_role('button', name='我的', exact=True)
            expect(profile).to_be_visible()
            if case == 'prompt':
                assert page.evaluate("""() => {
                    window.prompts = 0
                    const e = new Event('beforeinstallprompt', {cancelable: true})
                    e.prompt = async () => { window.prompts++ }
                    e.userChoice = Promise.resolve({outcome: 'dismissed'})
                    return !window.dispatchEvent(e)
                }""")
                page.get_by_role('button', name='随手记', exact=True).click()
                page.get_by_label('今天打得怎么样？', exact=True).fill('发球练习')
                page.get_by_role('button', name='保存', exact=True).click()
                expect(page.get_by_text('已保存', exact=True)).to_be_visible()
            profile.click()
            expect(page.get_by_role('button', name='关于', exact=True)).to_be_visible()
            install = page.get_by_role('button', name='添加到主屏幕', exact=True)
            if case in ('standalone', 'ios-installed', 'preview'):
                expect(install).to_have_count(0)
                page.get_by_role('button', name='存储', exact=True).click()
                if case == 'preview':
                    expect(page.get_by_text('打开方式', exact=True)).to_have_count(0)
                    expect(page.get_by_text('刷新后清空', exact=True)).to_be_visible()
                else:
                    expect(page.get_by_text('独立窗口', exact=True)).to_be_visible()
                    expect(page.get_by_text('暂不可用', exact=True)).to_be_visible()
                continue
            if case == 'prompt':
                expect(page.get_by_text('导出训练笔记', exact=False)).to_be_visible()
                assert page.evaluate('window.prompts') == 0
                install.click()
                expect(page.get_by_text('已取消安装。', exact=False)).to_be_visible()
                install.click()
                expect(install).to_have_attribute('aria-expanded', 'false')
            install.click()
            hint = {'iphone': '在 Safari 打开此页', 'android': '安装并创建快捷方式',
                    'wechat': '微信右上角', 'prompt': '浏览器地址栏或菜单'}[case]
            expect(page.get_by_text(hint, exact=False)).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
            if case == 'prompt':
                assert page.evaluate('window.prompts') == 1
                page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
                expect(install).to_have_count(0)
    browser.close()
    assert not errors, errors
    print('Install UI: early prompt, dismissal, manual directions, installed and preview suppression passed')
