"""With serve.mjs running, check the internal reviewer, not the user's app or data."""
import json
import shutil
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

offline = '--offline' in sys.argv
url = (Path('.review/motion-current/AfterSwing-Review.html').resolve().as_uri() if offline else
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
    def check_grip(face):
        # Look straight at each side. The grip decal is in frame, the arrow isn't.
        # Count actual rendered pixels on BOTH takes, using the visible legend.
        counts=page.evaluate('''() => {
          const rgb=[...document.querySelectorAll('#face-help .key')].map(el=>
            getComputedStyle(el,'::before').backgroundColor.match(/\\d+/g).map(Number));
          return [...document.querySelectorAll('canvas')].map(c=>{
            const g=document.createElement('canvas').getContext('2d')
            g.canvas.width=c.width;g.canvas.height=c.height;g.drawImage(c,0,0)
            const p=g.getImageData(0,0,c.width,c.height).data
            return rgb.map(([r,g,b])=>{
              let n=0
              for(let i=0;i<p.length;i+=4)if(p[i]===r && p[i+1]===g && p[i+2]===b)n++
              return n
            })
          })
        }''')
        if face is None:
            assert counts==[[0,0],[0,0]],counts
            return
        k='AB'.index(face)
        assert len(counts)==2 and all(pair[k]>400 and pair[1-k]==0 for pair in counts), counts
        assert all(f'镜头 {face} 侧' in s for s in page.locator('.relation').all_text_contents())

    ids = page.locator('#stroke option').evaluate_all('els=>els.map(el=>el.value)')
    assert len(ids)==42 and len(set(ids))==42
    assert '8d98984' in page.inner_text('header')
    assert {'lb.forehand','lb.backhand'}=={k for k in ids if k.startswith('lb.')}
    assert not set(ids).intersection({'oh.backhand','fh.run_around_io','fh.run_around_ii'})
    # Derive event and face coverage from the actual active takes, not the list of bookmarks.
    root=Path(__file__).resolve().parents[2]
    takes=[json.loads((root/'content/motion/anim3d'/f'{k}.json').read_text()) for k in ids]
    coverage=page.evaluate("""async rows=>{
      const {trackedFace,reviewAnchors}=await import('/docs/design/v3/viewer3d/rig.js');
      return Object.fromEntries(rows.map(([id,phases])=>[id,{face:trackedFace(id),
        anchors:reviewAnchors(id,phases).map(p=>p.name)}]))
    }""",[[a['id'],[{'name':p['name']} for p in a['phases'] if not p.get('fade_ms')]] for a in takes])
    panes=page.locator('main figure')
    def gap(reason):
        left=panes.first
        assert left.get_attribute('data-gap')==reason
        assert bool(reason)==left.locator('.empty').is_visible()
        assert bool(reason)==(left.get_attribute('data-ms') is None)
        if reason:
            assert left.locator('canvas').is_hidden() and left.locator('video').is_hidden()
        assert panes.last.get_attribute('data-gap') is None
    def clocks():
        return panes.evaluate_all('items=>items.map(p=>Number(p.dataset.ms))')
    def check_films():
        page.wait_for_function("""[...document.querySelectorAll('main figure')].every(p=>{
          const v=p.querySelector('video');
          return p.dataset.gap?v.hidden:!v.hidden&&v.readyState>=2&&!v.seeking&&
            Math.abs(v.currentTime-Number(p.dataset.frame)/30)<.003
        })""")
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
        if label=='启动转髋 · 背面裤缝':
            assert page.input_value('#stroke')=='fw.first_step' and page.input_value('#focus')=='hips'
            assert page.input_value('#angle')=='-90' and abs(clocks()[1]-631.332)<.01
            gap(None)
        if label=='背面 · 短裤与腿根':
            assert page.input_value('#angle')=='-90' and page.input_value('#focus')=='hips'
            assert page.input_value('#scrub')=='0'
            gap(None)
        if label=='低位截击 · 屈髋与裤口':
            assert page.input_value('#stroke')=='vo.half_volley' and page.input_value('#focus')=='hips'
            gap(None)
        if label=='看握到底':
            assert page.input_value('#focus')=='grip' and page.input_value('#scrub')=='1100'
        if label=='反手切穿':
            assert page.input_value('#stroke')=='sl.backhand' and page.input_value('#scrub')=='1210'
        if label in ['反切转肩 · 跟踪 B 面','正切转体 · 跟踪 A 面']:
            side,ms=('B','550') if label.startswith('反') else ('A','510')
            assert page.input_value('#scrub')==ms and page.input_value('#focus')=='arm'
            assert page.input_value('#angle')==('135' if side=='B' else '90')
            # The eighth pass already corrected both cuts. Check its actual ball side, too.
            start=page.locator('figcaption').all_text_contents()
            assert all(f'{side} 面' in text for text in start)
            assert all(f'球心 {side} 侧' in text for text in page.locator('.relation').all_text_contents())
            page.select_option('#offset','0')
            assert all(f'{side} 面' in text for text in page.locator('figcaption').all_text_contents())
            assert all(f'球心 {side} 侧' in text for text in page.locator('.relation').all_text_contents())
            page.locator('#scrub').fill(ms)
            assert page.locator('figcaption').all_text_contents()==start
        if label=='反切手腕与拍柄':
            assert page.input_value('#angle')=='-135' and page.input_value('#focus')=='hand_r'
        if label=='正切握拍 · 跟拍柄':
            assert page.input_value('#focus')=='grip' and '随拍柄' in page.inner_text('#face-note')
            fixed=page.locator('figcaption').all_text_contents()
            check_grip('A')
            page.click('#clean')
            assert page.locator('#face-help').is_hidden() and page.locator('#face').is_hidden()
            check_grip(None)
            page.click('#clean')
            check_grip('A')
            page.click('#mirror')
            check_grip('A')
            page.select_option('#mode','ink')
            page.select_option('#angle','-90')
            check_grip('B')
            page.click('#face')
            assert page.locator('.relation').first.is_hidden()
            page.click('#face')
            check_grip('B')
            assert page.locator('figcaption').all_text_contents()==fixed
            page.select_option('#offset','0')
            check_grip('B')
            page.click('#mirror');page.select_option('#mode','lit')
        if label in ['平发蓄力 · 跟踪 A 面','上旋蓄力 · 跟踪 A 面']:
            assert page.input_value('#scrub')=='2540' and page.input_value('#focus')=='arm'
            for point in ['蓄力','挠背','击球']:
                page.locator('nav').get_by_role('button',name=point,exact=True).click()
                assert 'A 面' in page.locator('figcaption').last.inner_text()
                assert '球心 A 侧' in page.locator('.relation').last.inner_text()
        if label=='发球上网 · 第二拍':
            assert page.input_value('#scrub')=='4430' and page.input_value('#offset')=='-150'
            assert page.locator('#event option:checked').get_attribute('data-phase')=='volley'
            for offset in ['0', '150', '-150']:
                page.select_option('#offset', offset)
                assert 'A 面' in page.locator('figcaption').last.inner_text()
                assert '球心 A 侧' in page.locator('.relation').last.inner_text()
            page.select_option('#offset','0')
            assert [round(ms,2) for ms in clocks()]==[4940.01,4580.01]
            page.select_option('#mode','film')
            assert '4940.01 / 4580.01 ms' in page.inner_text('#time')
            assert [int(panes.nth(i).get_attribute('data-frame')) for i in (0,1)]==[148,137]
            check_films()
            page.select_option('#mode','lit')
        if label=='切削上网 · 第二拍':
            assert page.locator('#event option:checked').get_attribute('data-phase')=='volley'
            for offset in ['-500','0','500']:
                page.select_option('#offset',offset);gap('event')
            page.select_option('#offset','0')
            assert '球心 B 侧' in page.locator('.relation').last.inner_text()
            page.select_option('#mode','film');gap('event')
            assert '— / ' in page.inner_text('#time')
            page.select_option('#mode','ink');page.click('#clean');gap('event');page.click('#clean')
            page.select_option('#event',index=0);gap(None)
            assert all(round(t)==1230 for t in clocks())
            page.locator('#scrub').fill('2600');gap(None)
            page.locator('#scrub').fill('2750');gap('range')
            page.locator('nav').get_by_role('button',name='反手截击',exact=True).click();gap('event')
            page.locator('nav').get_by_role('button',name='击球',exact=True).click();gap(None)
        if label in ['正手挑高 · 向前上方送','反手挑高 · 单手随挥']:
            new,old,old_label=('lb.forehand','lb.topspin_fh','正手上旋挑高') if label.startswith('正') else ('lb.backhand','lb.defensive_bh','反手防守挑高')
            assert panes.first.get_attribute('data-stroke')==old and old_label in panes.first.locator('figcaption').inner_text()
            assert old in page.inner_text('#state') and page.input_value('#stroke')==new
            page.select_option('#offset','0');gap(None)
            page.select_option('#mode','film')
            assert page.locator('video').first.get_attribute('data-path')==f'/before/content/media/flat/{new}-light.mp4'
            check_films()
            page.locator('#scrub').fill(page.locator('#scrub').get_attribute('max'));gap('range')
            page.select_option('#mode','lit');gap('range')
            page.select_option('#offset','0');gap(None)
        if label=='反手切削拍面':
            assert page.locator('#face-help').is_visible()
            assert page.locator('figcaption').last.inner_text().endswith('+4.0°')
            assert page.locator('figcaption').first.inner_text().endswith('+4.0°')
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
    page.click('#face')
    assert '发球和正手截击' in page.inner_text('#tracked')
    page.select_option('#event',label='截击 = 0')
    assert all('A 面' in text for text in page.locator('figcaption').all_text_contents())
    assert all('球心 A 侧' in text for text in page.locator('.relation').all_text_contents())
    page.select_option('#offset','50')
    assert page.input_value('#scrub')=='4630'
    assert [round(t) for t in clocks()]==[4990,4630]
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
        assert phases and phases==coverage[stroke]['anchors'] and len(phases)==len(set(phases)),stroke
        anchors+=len(phases)
        supported=bool(coverage[stroke]['face'])
        assert page.locator('#face').is_visible()==supported,stroke
        if supported:
            side='A' if coverage[stroke]['face']==1 else 'B'
            page.click('#face')
            assert all(f'{side} 面' in text for text in page.locator('figcaption').all_text_contents()),stroke
            assert all(f'球心 {side} 侧' in text for text in page.locator('.relation').all_text_contents()),stroke
            page.click('#face')
        assert page.evaluate('''[...document.querySelectorAll('canvas')].every(c=>{
          const g=document.createElement('canvas').getContext('2d');g.drawImage(c,0,0,150,150);
          const p=g.getImageData(0,0,150,150).data;let blue=0;
          for(let i=0;i<p.length;i+=4) if(p[i+2]>p[i]+50)blue++;
          return blue>20 && getComputedStyle(c).transform.startsWith('matrix(-1')
        })'''),stroke
        if stroke in ['fh.topspin','sv.kick','fw.recovery']:
            for view in ['90','-90','0','180','45','-45','135','-135','top']: page.select_option('#angle',view)
            for detail in ['arm','elbow','hips','feet','hand_r','hand_l','grip','hit','full']: page.select_option('#focus',detail)
            page.select_option('#angle','45')
            page.select_option('#mode','ink');page.click('#clean');page.click('#clean')
        page.select_option('#mode','film')
        if stroke=='rt.chip':
            # The exact 1299.96 ms contact is in frame 38, not the frame
            # selected by rounding it to the 1300 ms slider readout.
            assert '帧 38' in page.inner_text('#time') and '1299.96 / 1299.96' in page.inner_text('#time')
            page.click('#prev')
            assert '帧 37' in page.inner_text('#time')
            page.click('#next')
            assert '帧 38' in page.inner_text('#time')
            page.wait_for_function('''[...document.querySelectorAll('video')].every(v=>v.readyState>=2 && !v.seeking && Math.abs(v.currentTime-38/30)<.003)''')
        page.locator('nav button').first.click();page.click('#next')
        assert panes.last.get_attribute('data-frame')=='1'
        check_films()
        page.select_option('#mode','lit')
        assert not errors,errors
        print(stroke,flush=True)
    assert anchors==sum(len(v['anchors']) for v in coverage.values())
    print(f'{len(ids)} strokes, {anchors} anchors, {len(picks.locator("option").all_text_contents())-1} bookmarks')
    browser.close()
