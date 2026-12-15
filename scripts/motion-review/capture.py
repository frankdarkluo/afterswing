"""Run against serve.mjs. Export only AfterSwing geometry to ignored local review media."""
import base64
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.review' / 'motion-20261214'
OUT.mkdir(parents=True, exist_ok=True)
PILOTS = {'fh.topspin': [(340, 890, 'hand_l', '90'), (1290, 1770, 'hand_r', '0')],
          'sv.kick': [(1710, 2310, 'hand_l', '45'), (2730, 3160, 'hit', '-90'),
                      (2920, 3130, 'hand_r', '0'), (3040, 4060, 'feet', '0')],
          'fw.recovery': [(880, 1790, 'feet', '-90'), (1310, 1810, 'hand_l', '45')]}
# Capture in the same draw call as the seek. Each pair uses one project clock, not two video timers.
FRAME = '''([ms, label, scale])=>{
 const slider=document.querySelector('#scrub');slider.value=ms;slider.dispatchEvent(new Event('input'));
 const c=document.createElement('canvas');c.width=scale*2;c.height=scale+48;
 const g=c.getContext('2d');g.fillStyle='#173d30';g.fillRect(0,0,c.width,c.height);
 g.font='bold 16px sans-serif';g.fillStyle='white';
 document.querySelectorAll('canvas').forEach((el,i)=>{g.drawImage(el,i*scale,48,scale,scale);g.fillText(i?'AFTER':'BEFORE',i*scale+14,30)});
 g.fillStyle='#d1ef68';g.textAlign='right';g.fillText(label+'   '+Math.round(ms)+' ms',c.width-14,30);
 return c.toDataURL('image/jpeg',.94).split(',')[1]
}'''

def render(page, stroke):
    page.select_option('#stroke', stroke)
    page.wait_for_function('id => document.body.dataset.ready===id', arg=stroke)
    data = json.loads((ROOT / 'content/anim3d' / (stroke+'.json')).read_text())
    phases = [p for p in data['phases'] if not p.get('fade_ms')]
    duration = data['duration_ms']
    def frame(ms, label, size=480):
        return base64.b64decode(page.evaluate(FRAME, [ms, label, size]))
    def camera(mode, angle, focus):
        for key, value in [('mode',mode), ('angle',angle), ('focus',focus)]:
            page.select_option('#'+key,value)
    if stroke in PILOTS:
        for mode in ('lit','ink'):
            camera(mode, '-45' if stroke=='fw.recovery' else '45', 'full')
            name = '3d' if mode=='lit' else '2d'
            with subprocess.Popen(['ffmpeg','-v','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0',
                                   '-c:v','libx264','-threads','3','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',
                                   str(OUT/f'{stroke}-{name}.mp4')],stdin=subprocess.PIPE) as enc:
                for i in range(math.ceil(duration*.03)):
                    enc.stdin.write(frame(i*1000/30,stroke+'  '+name+'  1x'))
                for start, end, focus, angle in PILOTS[stroke]:
                    camera(mode,angle,focus)
                    for i in range(math.ceil((end-start)*.12)):
                        enc.stdin.write(frame(start+i*1000/120,focus+'  0.25x'))
                enc.stdin.close()
                if enc.wait(): raise RuntimeError(stroke)
    camera('lit','45','full')
    folder = OUT/stroke
    folder.mkdir(exist_ok=True)
    for phase in phases:
        (folder/(phase['name']+'.jpg')).write_bytes(frame(phase['t']*duration,phase['name'],320))
    if stroke in PILOTS:
        event = next(p for p in phases if p['name'] in ('contact','land'))
        for angle in ('90','-90','0','180','45','-45','top'):
            page.select_option('#angle',angle)
            (folder/('view-'+angle+'.jpg')).write_bytes(frame(event['t']*duration,stroke))
        for focus in ('hand_l','hand_r','grip','elbow','hips','feet','hit'):
            camera('lit','45',focus)
            (folder/('detail-'+focus+'.jpg')).write_bytes(frame(event['t']*duration,focus))
    print('OK',stroke,flush=True)

if __name__ == '__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1100,'height':1000})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto('http://127.0.0.1:8791/')
        page.wait_for_selector('body[data-ready="fh.topspin"]')
        for stroke in sys.argv[1:] or list(PILOTS):
            render(page,stroke)
            if errors: raise RuntimeError(errors)
        browser.close()
