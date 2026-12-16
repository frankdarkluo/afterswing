"""With serve.mjs running, check the internal reviewer, not the user's app or data."""
import shutil
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

offline = '--offline' in sys.argv
url = (Path('.review/motion-20261214/AfterSwing-Review.html').resolve().as_uri() if offline else
       'http://127.0.0.1:' + (sys.argv[1] if len(sys.argv)>1 else '8791') + '/')
with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width':320,'height':780})
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.on('response',lambda r: errors.append(r.url) if r.status >= 400 else None)
    if offline:
        page.context.set_offline(True)
    page.goto(url)
    page.wait_for_selector('body[data-ready="fh.topspin"]')
    ids = page.locator('#stroke option').evaluate_all('els=>els.map(el=>el.value)')
    assert len(ids)==48 and len(set(ids))==48
    page.select_option('#offset','-25')
    assert page.input_value('#scrub')=='1525'
    page.click('#variant')
    page.wait_for_selector('body[data-ready="fh.topspin"]')
    assert page.input_value('#scrub')=='1525' and '错误示范' in page.inner_text('#state')
    assert page.locator('#mode option[value=film]').is_disabled()
    page.click('#clean')
    assert not page.locator('#stroke').is_visible() and not page.locator('nav').is_visible()
    page.click('#clean')
    picks=page.get_by_label('重点复核')
    for label in picks.locator('option').all_text_contents()[1:]:
        picks.select_option(label=label)
        page.wait_for_function('document.body.dataset.ready === document.querySelector("#stroke").value')
        assert page.input_value('#speed')=='0.25'
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), label
        if label=='看握到底':
            assert page.input_value('#focus')=='grip' and page.input_value('#scrub')=='1100'
        if label=='反手切穿':
            assert page.input_value('#stroke')=='sl.backhand' and page.input_value('#scrub')=='1210'
        if label=='反手切削拍面':
            assert page.locator('#face-help').is_visible()
            assert page.locator('figcaption').last.inner_text().endswith('+4.0°')
            if offline:
                assert page.locator('figcaption').first.inner_text().endswith('-1.4°')
            page.select_option('#mode','film')
            assert page.locator('#face').is_disabled() and page.locator('figcaption').last.inner_text()=='修后'
            page.select_option('#mode','lit')
            assert page.locator('figcaption').last.inner_text().endswith('+4.0°')
            page.click('#face')
            assert page.locator('#face-help').is_hidden()
            assert page.locator('figcaption').last.inner_text()=='修后'
        if label=='平发分手引拍':
            assert page.input_value('#stroke')=='sv.flat' and page.input_value('#scrub')=='1400'
            assert page.get_attribute('#face','aria-pressed')=='true'
    page.select_option('#focus','full')
    page.select_option('#stroke','sv.serve_volley')
    page.wait_for_selector('body[data-ready="sv.serve_volley"]')
    assert not page.locator('#variant').is_visible()
    assert not page.locator('#mode option[value=film]').is_disabled()
    page.select_option('#event',label='截击 = 0')
    page.select_option('#offset','50')
    assert page.input_value('#scrub')=='4990'
    page.select_option('#stroke','fw.recovery')
    page.wait_for_selector('body[data-ready="fw.recovery"]')
    page.select_option('#event',index=1)
    assert page.input_value('#scrub')=='1739'
    page.select_option('#category','发球')
    assert page.locator('#stroke option').count()==5
    page.select_option('#category','')
    for rate in ['0.25','0.5','1']:
        page.select_option('#speed',rate)
        page.locator('nav button').first.click()
        page.click('#play')
        page.wait_for_function('Number(document.querySelector("#scrub").value)>35')
        page.click('#play')
        page.click('#prev'); page.click('#next')
    page.click('#night');page.click('#mirror')
    anchors=0
    for stroke in ids:
        page.select_option('#stroke',stroke)
        page.wait_for_function('id=>document.body.dataset.ready===id',arg=stroke)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), stroke
        assert page.locator('nav button').count()>=2
        phases=page.locator('#event option').evaluate_all('opts=>opts.map(o=>o.dataset.phase)')
        assert phases and all(phases) and len(phases)==len(set(phases)), stroke
        anchors+=len(phases)
        assert page.evaluate('''[...document.querySelectorAll('canvas')].every(c=>{
          const g=document.createElement('canvas').getContext('2d');g.drawImage(c,0,0,150,150);
          const p=g.getImageData(0,0,150,150).data;let blue=0;
          for(let i=0;i<p.length;i+=4) if(p[i+2]>p[i]+50)blue++;
          return blue>20 && getComputedStyle(c).transform.startsWith('matrix(-1')
        })'''),stroke
        if stroke in ['fh.topspin','sv.kick','fw.recovery']:
            for view in ['90','-90','0','180','45','-45','top']: page.select_option('#angle',view)
            for detail in ['arm','elbow','hips','feet','hand_r','hand_l','grip','hit','full']: page.select_option('#focus',detail)
            page.select_option('#angle','45')
            page.select_option('#mode','ink');page.click('#clean');page.click('#clean')
        page.select_option('#mode','film')
        page.locator('nav button').first.click();page.click('#next')
        page.wait_for_function('''[...document.querySelectorAll('video')].every(v=>v.readyState>=2 && !v.seeking && Math.abs(v.currentTime-1/30)<.003)''')
        page.select_option('#mode','lit')
        assert not errors,errors
        print(stroke,flush=True)
    assert anchors==64, anchors
    browser.close()
