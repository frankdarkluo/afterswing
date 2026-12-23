"""Exercise the actual Web SDK with synthetic auth and PostgREST responses.
Use the loopback build in docs/handoff/sync.md or --beta with the offline fixture in backend/coach/README.md.
"""
import argparse
from pathlib import Path
import shutil
import uuid
from urllib.parse import parse_qs, unquote, urlparse
from playwright.sync_api import sync_playwright, expect

args = argparse.ArgumentParser()
args.add_argument('--beta', type=Path)
dist = args.parse_args().beta
base = 'https://court.example.com/' if dist else 'http://127.0.0.1:3176/'
api = 'https://abcdefghij0123456789.supabase.co/' if dist else base
user_id = str(uuid.uuid4())
session = dict(access_token='test-access', refresh_token='test-refresh',
               expires_in=3600, token_type='bearer', user=dict(id=user_id, email='demo@example.invalid'))
changes, errors, calls = [], [], []

def intercept(route):
    request = route.request
    path = urlparse(request.url).path
    if request.url.startswith(base) and request.method == 'GET' and not path.startswith(('/auth/', '/rest/')):
        if not dist:
            return route.continue_()
        file = (dist / (unquote(path).lstrip('/') or 'index.html')).resolve()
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
        return route.fulfill(json=session)
    if path == '/auth/v1/logout':
        return route.fulfill(status=204)
    assert request.headers.get('authorization') == 'Bearer test-access'
    if path == '/rest/v1/notebook_entries':
        return route.fulfill(json=[])
    if path == '/rest/v1/rpc/apply_notebook_change':
        data = request.post_data_json
        assert data['p_owner'] == user_id
        changes.append(data)
        return route.fulfill(json={'ack':data['p_change'],'revision':len(changes)})
    errors.append(path)
    route.abort()

with sync_playwright() as engine:
    browser=engine.chromium.launch(executable_path=shutil.which('chromium'),
        args=['--no-proxy-server','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    context=browser.new_context(viewport={'width':390,'height':844},locale='zh-CN',service_workers='block')
    context.on('page',lambda p:p.on('pageerror',lambda e:errors.append(str(e))))
    context.set_default_timeout(6000)
    context.route('**/*',intercept)
    context.route_web_socket('**/*',lambda ws:ws.close())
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
    def request():
        click('我的')
        click('账号与同步')
        field('邮箱').fill('demo@example.invalid')
        click('发送登录邮件')
        expect(field('邮箱验证码')).to_be_visible()
    if dist:
        redirect = base + '?invite=1'
        page.goto(redirect + '&private=discard#other')
        click('输入邀请码')
        expect(page.get_by_text('登录后不能沿用',exact=False)).to_be_visible()
        click('关闭设置')
        click('账号与同步')
        field('邮箱').fill('demo@example.invalid')
        click('发送登录邮件')
        expect(field('邮箱验证码')).to_be_visible()
        page.goto(redirect + '&code=expired&private=discard')
        expect(page.get_by_text('登录链接无效',exact=False)).to_be_visible()
        page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}})")
        click('我的')
        click('连接')
        click('复制球友体验链接')
        assert page.evaluate('window.copied') == redirect
        click('首页')
    else:
        page.goto(base)
    redirect = base
    click('随手记')
    field('今天打得怎么样？').fill('访客笔记')
    click('保存')
    expect(page.get_by_text('已保存在本机',exact=True)).to_be_visible()
    memory(True, turn_on=True)
    request()
    field('邮箱验证码').fill('123456')
    click('验证并登录')
    expect(page.get_by_text('今天打得怎么样？',exact=True)).to_be_visible()
    expect(page.get_by_text('登录链接无效',exact=False)).to_have_count(0)
    memory(False)
    click('账号与同步')
    assert not changes
    click('复制本机未登录记录')
    with page.expect_response('**/rpc/apply_notebook_change'):
        click('确认复制并同步到云端')
    assert changes[0]['p_data']['text']=='访客笔记'
    memory(False)
    click('账号与同步')
    click('退出账号')
    expect(page.get_by_text('访客笔记',exact=True)).to_be_visible()
    memory(True)
    request()
    other = context.new_page()
    other.goto(base)
    other.get_by_role('button',name='随手记',exact=True).click()
    draft = other.get_by_label('今天打得怎么样？',exact=True)
    draft.fill('另一页的访客草稿')
    other.get_by_role('button',name='我的',exact=True).click()
    page.goto(base+'?code=synthetic')
    page.wait_for_function("!location.search")
    expect(other.get_by_text('登录状态已变',exact=False)).to_be_visible()
    expect(draft).to_have_value('另一页的访客草稿')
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
    expect(page.get_by_text('已保存在本机 · 待同步',exact=True)).to_be_visible()
    page.wait_for_function("typeof window.ack === 'function'")
    page.evaluate('window.ack()')
    expect(page.get_by_text('已保存在本机 · 已同步',exact=True)).to_be_visible()
    click('我的')
    click('账号与同步')
    click('退出账号')
    expect(page.get_by_text('另一页的访客草稿',exact=True)).to_be_visible()
    expect(page.get_by_text('只属于账号的记录',exact=True)).to_have_count(0)
    assert len(changes) == 2 and changes[1]['p_data']['text'] == '只属于账号的记录'
    assert '/auth/v1/token' in calls and not errors, (calls,errors)
    print('SDK OTP, PKCE, isolated permissions, cross-tab draft, sync receipt and logout passed (mock transport)')
    browser.close()
