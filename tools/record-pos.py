"""Records the Flutter POS (Linux build) live inside an isolated Xephyr display (:7); nothing touches the real desktop.
Read-only flow: login (user picker + on-screen PIN pad) -> catalogue -> closed-sales history -> receipt.
Never presses Nueva / Pagar / Eliminar.  Needs Xephyr :7 running. Usage: POS_PIN=**** python3 tools/record-pos.py <pos-bundle-dir>"""
import os, sys, time, json, subprocess, signal
os.environ['DISPLAY'] = ':7'

BUNDLE = sys.argv[1]
PIN = os.environ['POS_PIN']
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'videos', 'raw')
os.makedirs(OUT, exist_ok=True)
PAD = {'1':(798,312),'2':(882,312),'3':(966,312),'4':(798,400),'5':(882,400),'6':(966,400),'7':(798,488),'8':(882,488),'9':(966,488),'0':(882,576)}

procs = []
def sh(cmd, env=None, **kw):
    p = subprocess.Popen(cmd, env={**os.environ, **(env or {})}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kw); procs.append(p); return p

if not os.path.exists('/tmp/.X11-unix/X7'):
    sys.exit('Start the virtual display first:  Xephyr :7 -screen 1440x900 -title hf-pos-stage -no-host-grab &')
subprocess.run(['pkill', '-x', 'orion_pos'])
time.sleep(1)
sh([os.path.join(BUNDLE, 'orion_pos')], env={'GDK_BACKEND': 'x11', 'LIBGL_ALWAYS_SOFTWARE': '1'}, cwd=BUNDLE)
time.sleep(9)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import xin
xin.glide(720, 450, 0.2)

raw = os.path.join(OUT, 'pos-session.mkv')
ff = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'x11grab', '-video_size', '1350x890', '-framerate', '30', '-draw_mouse', '0',
                       '-i', ':7.0+0,0', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', raw], stdin=subprocess.PIPE)
t0 = time.time(); marks = []; xin.T0[0] = t0
def mark(n, **kw):
    marks.append({'name': n, 't': round((time.time() - t0) * 1000), **kw}); print(marks[-1]['t'], n, flush=True)
def go(x, y, dur=0.85, name=None):
    xin.glide(x, y, dur)
    if name: mark(name, x=x, y=y)
def clk(x, y, name, dur=0.85, wait=0.5):
    go(x, y, dur, name + ':at'); mark(name + ':click', x=x, y=y); xin.click(); time.sleep(wait)

try:
    time.sleep(1.8); mark('login:ready')
    clk(675, 402, 'login:picker', 1.0, 1.4)
    mark('login:picker-open')
    go(760, 477, 0.8, 'login:browse'); time.sleep(0.8)
    clk(938, 477, 'login:pick-user', 0.9, 1.2)
    mark('login:user-set')
    clk(675, 503, 'login:pin-field', 0.9, 1.2)
    mark('login:pad-open')
    for i, ch in enumerate(PIN):
        clk(*PAD[ch], 'login:pin%d' % i, 0.55, 0.28)
    clk(966, 576, 'login:confirm', 0.7, 0.4)
    time.sleep(3.6); mark('pos:main')
    go(130, 66, 0.9, 'pos:cat-pan'); time.sleep(1.0)
    go(266, 129, 0.8, 'pos:chip-reposteria'); xin.click(); time.sleep(1.6); mark('pos:chip-clicked')
    go(128, 129, 0.7, 'pos:chip-pan-simple'); xin.click(); time.sleep(1.3)
    go(600, 450, 0.9, 'pos:grid'); time.sleep(0.8)
    xin.wheel(6); time.sleep(1.4); mark('pos:scrolled')
    xin.wheel(6, down=False); time.sleep(1.0)
    clk(18, 444, 'pos:menu', 1.0, 1.3); mark('pos:menu-open')
    clk(130, 195, 'pos:ventas-cerradas', 0.9, 2.8); mark('hist:loaded')
    go(520, 114, 0.9, 'hist:row1'); time.sleep(0.5)
    go(520, 270, 0.8, 'hist:row3'); time.sleep(0.4)
    xin.click(); time.sleep(2.6); mark('hist:receipt')
    go(520, 114, 0.9, 'hist:row1b'); xin.click(); time.sleep(2.4); mark('hist:receipt2')
    go(700, 600, 0.9, 'hist:rest'); time.sleep(1.0); mark('end')
finally:
    try:
        ff.stdin.write(b'q'); ff.stdin.flush(); ff.wait(timeout=20)
    except Exception:
        ff.kill()
    json.dump({'marks': marks, 'glides': xin.SEGS}, open(os.path.join(OUT, 'pos-session.marks.json'), 'w'), indent=1)
    for p in procs:
        try: p.send_signal(signal.SIGTERM)
        except Exception: pass
