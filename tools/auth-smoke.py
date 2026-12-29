"""Exercise the actual Web SDK with synthetic auth and PostgREST responses.
Use the loopback build or an offline fixture: --beta DIR (chat + sync) or --sync-only DIR.
"""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
from threading import Thread
import uuid
from urllib.parse import parse_qs, unquote, urljoin, urlparse
from playwright.sync_api import sync_playwright, expect

args = argparse.ArgumentParser()
mode = args.add_mutually_exclusive_group()
mode.add_argument('--beta', type=Path, metavar='DIR')
mode.add_argument('--sync-only', type=Path, metavar='DIR')
options = args.parse_args()
dist = options.beta or options.sync_only
base = 'https://court.example.com/' if dist else 'http://127.0.0.1:3176/'
if options.sync_only:
    base += 'afterswing/'
prefix = urlparse(base).path
api = 'https://abcdefghij0123456789.supabase.co/' if dist else base
demo, alternate = 'demo@example.invalid', 'other@example.invalid'
users = {email: str(uuid.uuid4()) for email in (demo, alternate)}
records = {}
changes, errors, calls = [], [], []
offline = False

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

@contextmanager
def loopback(directory):
    handler = partial(QuietHandler, directory=str(directory.resolve()))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()

def intercept(route, local=None):
    request = route.request
    path = urlparse(request.url).path
    # Routed synthetic responses can otherwise succeed even in an offline context.
    if local and offline:
        return route.abort('internetdisconnected')
    if request.url.startswith(local or base) and request.method == 'GET' and not path.startswith(('/auth/', '/rest/')):
        if local or not dist:
            return route.continue_()
        file = (dist / (unquote(path.removeprefix(prefix)) or 'index.html')).resolve()
        assert file.is_relative_to(dist.resolve()) and file.is_file()
        return route.fulfill(path=file)
    if not request.url.startswith(api):
        errors.append('Unexpected outbound request')
        return route.abort()
    calls.append(path)
    if path == '/auth/v1/otp':
        assert request.post_data_json.get('code_challenge')
        assert request.post_data_json['create_user'] == (not dist)
        assert parse_qs(urlparse(request.url).query)['redirect_to'] == [redirect]
        return route.fulfill(json={})
    if path in ('/auth/v1/verify','/auth/v1/token'):
        if path.endswith('token'):
            if request.post_data_json.get('auth_code') == 'expired':
                return route.fulfill(status=400, json={'message':'expired'})
            assert request.post_data_json.get('code_verifier')
            email = demo
        else:
            email = request.post_data_json['email']
            assert request.post_data_json['token'] == '123456'
        return route.fulfill(json=dict(access_token='test-'+users[email], refresh_token='test-refresh',
            expires_in=3600, token_type='bearer', user=dict(id=users[email], email=email)))
    if path == '/auth/v1/logout':
        return route.fulfill(status=204)
    owner = request.headers['authorization'].removeprefix('Bearer test-')
    assert owner in users.values()
    if path == '/rest/v1/notebook_entries':
        query = parse_qs(urlparse(request.url).query)
        assert query['user_id'] == ['eq.' + owner]
        after = int(query['revision'][0].removeprefix('gt.'))
        rows = [r for r in records.values() if r['user_id'] == owner and r['revision'] > after]
        return route.fulfill(json=sorted(rows, key=lambda r: r['revision']))
    if path == '/rest/v1/rpc/apply_notebook_change':
        data = request.post_data_json
        key = (owner, data['p_id'])
        assert data['p_owner'] == owner and data['p_base'] == records.get(key, {}).get('revision', 0)
        changes.append(data)
        records[key] = dict(user_id=owner, entity_id=data['p_id'], entity_type=data['p_type'],
            change_id=data['p_change'], revision=len(changes), created_ms=data['p_created_ms'],
            deleted=data['p_data'] is None, payload=data['p_data'])
        return route.fulfill(json={'ack':data['p_change'],'revision':len(changes)})
    errors.append(path)
    route.abort()

with sync_playwright() as engine:
    browser=engine.chromium.launch(executable_path=shutil.which('chromium'),
        args=['--no-proxy-server','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    def device(local=None):
        ctx=browser.new_context(viewport={'width':390,'height':844},locale='zh-CN',service_workers='allow' if local else 'block')
        ctx.on('page',lambda p:p.on('pageerror',lambda e:errors.append(str(e))))
        ctx.set_default_timeout(6000)
        ctx.route('**/*',lambda route:intercept(route, local))
        ctx.route_web_socket('**/*',lambda ws:ws.close())
        return ctx
    context=device()
    page=context.new_page()
    def click(label):
        page.get_by_role('button',name=label,exact=True).click()
    def field(label):
        return page.get_by_label(label,exact=True)
    def memory(enabled, turn_on=False):
        click('我的')
        click('训练档案')
        switch = page.get_by_role('switch',name='对话中参考记忆',exact=True)
        expect(switch).to_be_enabled()
        if turn_on:
            expect(switch).to_have_attribute('aria-checked','false')
            switch.click()
        expect(switch).to_have_attribute('aria-checked','true' if enabled else 'false')
        click('返回')
    def request(email=demo):
        click('我的')
        click('账号与同步')
        expect(field('邮箱')).to_have_attribute('autocomplete','email')
        expect(page.get_by_role('button',name='发送登录邮件',exact=True)).to_be_disabled()
        field('邮箱').fill(email)
        click('发送登录邮件')
        expect(field('邮箱验证码')).to_have_attribute('autocomplete','one-time-code')
        expect(page.get_by_text('回到这个窗口填写',exact=False)).to_be_visible()
        expect(page.get_by_role('button',name='验证并登录',exact=True)).to_be_disabled()
    def sign_in(email=demo):
        request(email)
        field('邮箱验证码').fill('123456')
        click('验证并登录')
        expect(page.get_by_text('今天打得怎么样？',exact=True)).to_be_visible()
    def sign_out(guest_note):
        click('我的')
        click('账号与同步')
        click('退出账号')
        expect(page.get_by_text(guest_note,exact=True)).to_be_visible()
    def check_updates():
        click('我的')
        click('账号与同步')
        with page.expect_response(lambda r: r.url.startswith(api + 'rest/v1/notebook_entries?')):
            click('检查更新')
        expect(page.get_by_text('已检查云端更新',exact=True)).to_be_visible()
        click('首页')
        expect(page.get_by_role('button',name='随手记',exact=True)).to_be_visible()
    if dist:
        redirect = base + '?invite=1'
        page.goto(base + 'index.html?invite=1&private=discard#other')
        if options.sync_only:
            expect(page.get_by_role('button',name='账号与同步',exact=True)).to_be_visible()
            expect(page.get_by_role('button',name='输入邀请码',exact=True)).to_have_count(0)
            url = page.locator('link[rel="manifest"]').evaluate('link => link.href')
            assert url.startswith(base)
            manifest = page.evaluate('url => fetch(url).then(r => r.json())', url)
            assert manifest['display'] == 'standalone'
            for key in ('start_url', 'scope'):
                assert urljoin(url, manifest[key]) == base, key
        else:
            click('输入邀请码')
            expect(page.get_by_text('登录后不能沿用',exact=False)).to_be_visible()
            click('关闭设置')
        click('账号与同步')
        expect(page.get_by_text('请使用受邀邮箱登录。',exact=False)).to_be_visible()
        field('邮箱').fill(demo)
        click('发送登录邮件')
        expect(field('邮箱验证码')).to_be_visible()
        # Change paths too: a hash-only navigation would not restart the app.
        for path in ('?', 'index.html#'):
            page.goto(base + path + 'error_code=otp_expired&error_description=expired')
            expect(page.get_by_text('登录链接无效',exact=False)).to_be_visible()
            assert not page.evaluate('location.search || location.hash')
        page.goto(redirect + '&code=expired&private=discard')
        expect(page.get_by_text('登录链接无效',exact=False)).to_be_visible()
        assert not page.evaluate("new URLSearchParams(location.search).has('code')")
        page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}})")
        click('我的')
        if options.sync_only:
            expect(page.get_by_role('button',name='输入邀请码',exact=True)).to_have_count(0)
        click('复制球友体验链接')
        assert page.evaluate('window.copied') == (base if options.sync_only else redirect)
        click('首页')
    else:
        page.goto(base)
    redirect = base
    click('随手记')
    field('今天打得怎么样？').fill('访客笔记')
    click('保存')
    expect(page.get_by_text('已保存',exact=True)).to_be_visible()
    assert not any(path.startswith('/rest/') for path in calls)
    memory(True, turn_on=True)
    sign_in()
    assert '/auth/v1/verify' in calls
    expect(page.get_by_text('访客笔记',exact=True)).to_have_count(0)
    expect(page.get_by_text('登录链接无效',exact=False)).to_have_count(0)
    memory(False)
    click('账号与同步')
    assert not changes
    scope = page.get_by_text('不复制模型连接和记忆授权',exact=False)
    expect(scope).to_have_count(0)
    click('复制本机未登录记录')
    expect(scope).to_be_visible()
    assert not changes
    with page.expect_response('**/rpc/apply_notebook_change'):
        click('确认复制并同步到云端')
    assert changes[0]['p_data']['text']=='访客笔记'
    memory(False)
    click('账号与同步')
    # The local account must close even if server-side sign-out hasn't responded.
    revoking = []
    page.route('**/auth/v1/logout*', lambda route: revoking.append(route), times=1)
    with page.expect_request('**/auth/v1/logout*'):
        click('退出账号')
    expect(page.get_by_text('访客笔记',exact=True)).to_be_visible()
    revoking.pop().fulfill(status=204)
    memory(True)
    request()
    other = context.new_page()
    other.goto(base)
    other.get_by_role('button',name='随手记',exact=True).click()
    draft = other.get_by_label('今天打得怎么样？',exact=True)
    draft.fill('另一页的访客草稿')
    # Only the locked text draft may survive another tab's sign-in, not a selected local film.
    picker = other.locator('input[aria-label="本地视频"]')
    picker.set_input_files(Path(__file__).resolve().parents[1] / 'content/media/flat/fh.flat-light.mp4')
    expect(other.locator('video[src^="blob:"]')).to_be_visible()
    other.get_by_role('button', name='回到球记', exact=True).click()
    expect(other.locator('video[src^="blob:"]')).to_have_count(1)
    other.get_by_role('button',name='我的',exact=True).click()
    page.goto(base+'?code=synthetic')
    page.wait_for_function("!location.search")
    expect(other.get_by_text('登录状态已变',exact=False)).to_be_visible()
    expect(draft).to_have_value('另一页的访客草稿')
    expect(other.locator('video[src^="blob:"]')).to_have_count(0)
    expect(picker).to_have_count(0)
    other.get_by_role('button',name='保存',exact=True).click()
    expect(other.get_by_text('访客笔记',exact=True)).to_be_visible()
    expect(other.get_by_text('另一页的访客草稿',exact=True)).to_have_count(0)
    other.close()
    click('我的')
    click('账号与同步')
    expect(page.get_by_role('button',name='退出账号')).to_be_visible()
    memory(False)
    assert len(changes) == 1 and changes[0]['p_type'] == 'training'
    page.evaluate("""() => {
      const send = window.fetch
      window.fetch = async (...args) => {
        const r = await send(...args)
        if (r.url.endsWith('/rpc/apply_notebook_change')) await new Promise(resolve => window.ack = resolve)
        return r
      }
    }""")
    click('首页')
    click('随手记')
    field('今天打得怎么样？').fill('只属于账号的记录')
    click('保存')
    expect(page.get_by_text('已保存 · 待同步',exact=True)).to_be_visible()
    check = page.get_by_test_id('save-check')
    expect(check).to_have_count(0)
    page.wait_for_function("typeof window.ack === 'function'")
    page.evaluate('window.ack()')
    expect(check.get_by_text('已同步',exact=True)).to_be_visible()
    expect(check).to_have_count(0)
    assert len(changes) == 2 and changes[1]['p_data']['text'] == '只属于账号的记录'
    if options.sync_only:
        # B has separate storage and a real loopback origin for service worker installation.
        first = page
        with loopback(dist) as local, device(local) as second:
            redirect = local
            page = second.new_page()
            page.goto(local)
            page.wait_for_function('!!navigator.serviceWorker.controller')
            assert page.evaluate('navigator.serviceWorker.ready.then(r => r.scope)') == local
            click('随手记')
            field('今天打得怎么样？').fill('第二台的访客笔记')
            click('保存')
            expect(page.get_by_text('已保存',exact=True)).to_be_visible()
            sign_in()
            check_updates()
            expect(page.get_by_text('第二台的访客笔记',exact=True)).to_have_count(0)
            page.get_by_text('只属于账号的记录',exact=True).click()
            offline = True
            second.set_offline(True)
            field('今天打得怎么样？').fill('第二台修改后的记录')
            click('保存')
            expect(page.get_by_text('已保存 · 待同步',exact=True)).to_be_visible()
            click('我的')
            click('账号与同步')
            expect(page.get_by_text('暂时无法同步',exact=False)).to_be_visible()
            page.close()
            page = second.new_page()
            assert page.goto(local).from_service_worker
            assert page.evaluate('!navigator.onLine')
            expect(page.get_by_text('第二台修改后的记录',exact=True)).to_be_visible()
            click('我的')
            expect(page.get_by_text('1 条待同步',exact=True)).to_be_visible()
            assert len(changes) == 2
            with page.expect_response('**/rpc/apply_notebook_change'):
                offline = False
                second.set_offline(False)
            expect(page.get_by_text('已登录',exact=True)).to_be_visible()
            assert len(changes) == 3 and changes[2]['p_id'] == changes[1]['p_id']
            click('首页')
            sign_out('第二台的访客笔记')
            expect(page.get_by_text('第二台修改后的记录',exact=True)).to_have_count(0)
            expect(page.get_by_text('另一页的访客草稿',exact=True)).to_have_count(0)
            sign_in(alternate)
            check_updates()
            expect(page.get_by_text('最近记录',exact=True)).to_have_count(0)
            sign_out('第二台的访客笔记')
        page = first
        check_updates()
        expect(page.get_by_text('第二台修改后的记录',exact=True)).to_be_visible()
        expect(page.get_by_text('只属于账号的记录',exact=True)).to_have_count(0)
        print('A → B, offline signed-in edit, service worker cold start, automatic retry → A and account isolation passed (mock transport)')
    sign_out('另一页的访客草稿')
    for text in ('只属于账号的记录','第二台修改后的记录','第二台的访客笔记'):
        expect(page.get_by_text(text,exact=True)).to_have_count(0)
    assert '/auth/v1/token' in calls and not errors, (calls,errors)
    print('SDK OTP, PKCE, isolated permissions, cross-tab draft, sync receipt and logout passed (mock transport)')
    browser.close()
