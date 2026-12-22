"""Exercise the actual Web SDK with local, synthetic auth and PostgREST responses.
Use only with the dedicated loopback build described in docs/handoff/sync.md.
"""
import json
import shutil
import uuid
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

base = 'http://127.0.0.1:3176/'
user_id = str(uuid.uuid4())
session = dict(access_token='test-access', refresh_token='test-refresh',
               expires_in=3600, token_type='bearer', user=dict(id=user_id, email='demo@example.invalid'))
changes, errors, calls = [], [], []

def intercept(route):
    request = route.request
    path = urlparse(request.url).path
    if not request.url.startswith(base):
        errors.append('Unexpected outbound request')
        return route.abort()
    if request.method == 'GET' and not path.startswith(('/auth/', '/rest/')):
        return route.continue_()
    calls.append(path)
    if path == '/auth/v1/otp':
        assert request.post_data_json.get('code_challenge')
        return route.fulfill(json={})
    if path in ('/auth/v1/verify','/auth/v1/token'):
        if path.endswith('token'):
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
    browser=engine.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':390,'height':844},locale='zh-CN',service_workers='block')
    page.set_default_timeout(6000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.context.route('**/*',intercept)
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
    page.goto(base)
    click('随手记')
    field('今天打得怎么样？').fill('访客笔记')
    click('保存')
    expect(page.get_by_text('已保存在本机',exact=True)).to_be_visible()
    memory(True, turn_on=True)
    request()
    field('邮箱验证码').fill('123456')
    click('验证并登录')
    expect(page.get_by_text('今天打得怎么样？',exact=True)).to_be_visible()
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
    page.goto(base+'?code=synthetic')
    page.wait_for_function("!location.search")
    click('我的')
    click('账号与同步')
    expect(page.get_by_role('button',name='退出账号')).to_be_visible()
    memory(False)
    assert len(changes) == 1 and changes[0]['p_type'] == 'training'
    assert '/auth/v1/token' in calls and not errors, (calls,errors)
    print('SDK email OTP, PKCE callback, guest copy, isolated memory permissions and logout passed (mock transport)')
    browser.close()
