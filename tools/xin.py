"""X11 input helpers: smooth pointer glide, real clicks and typing through XTest (used to record the POS)."""
import math, time, subprocess, sys
from Xlib import X, display, XK
from Xlib.ext import xtest

d = display.Display()
root = d.screen().root

def find_window(name):
    def walk(w):
        try:
            n = w.get_wm_name()
        except Exception:
            n = None
        if n and name in n:
            return w
        for c in w.query_tree().children:
            r = walk(c)
            if r:
                return r
    return walk(root)

def geometry(win):
    g = win.get_geometry()
    c = win.translate_coords(root, 0, 0)  # window origin in root coords = -c.x
    return (-c.x, -c.y, g.width, g.height)

def ease(t):
    return 4*t*t*t if t < 0.5 else 1 - pow(-2*t + 2, 3)/2

def pos():
    p = root.query_pointer()
    return p.root_x, p.root_y

_flip = [1]
SEGS = []   # recorded glides: used to redraw the pointer in the composition
T0 = [None]
def glide(x, y, dur=0.8, hz=120):
    x0, y0 = pos(); dx, dy = x - x0, y - y0
    _t_start = time.time()
    dist = math.hypot(dx, dy) or 1
    _flip[0] *= -1
    bx = x0 + dx/2 - dy/dist*dist*0.07*_flip[0]; by = y0 + dy/2 + dx/dist*dist*0.07*_flip[0]
    n = max(2, int(dur*hz)); t0 = time.time()
    for i in range(1, n+1):
        e = ease(i/n); u = 1 - e
        px = u*u*x0 + 2*u*e*bx + e*e*x; py = u*u*y0 + 2*u*e*by + e*e*y
        xtest.fake_input(d, X.MotionNotify, x=int(px), y=int(py)); d.sync()
        time.sleep(max(0, t0 + i*dur/n - time.time()))
    if T0[0] is not None:
        SEGS.append({'t': round((_t_start - T0[0])*1000), 'dur': round(dur*1000), 'x0': x0, 'y0': y0, 'x1': x, 'y1': y, 'flip': _flip[0]})

def click(button=1):
    xtest.fake_input(d, X.ButtonPress, button); d.sync(); time.sleep(0.09)
    xtest.fake_input(d, X.ButtonRelease, button); d.sync(); time.sleep(0.12)

def key(keysym_name, delay=0.0):
    ks = XK.string_to_keysym(keysym_name); kc = d.keysym_to_keycode(ks)
    shift = ks != XK.string_to_keysym(keysym_name.lower()) and keysym_name.isupper()
    xtest.fake_input(d, X.KeyPress, kc); d.sync(); xtest.fake_input(d, X.KeyRelease, kc); d.sync()
    time.sleep(delay)

def type_text(s, delay=0.14):
    names = {'0':'0','1':'1','2':'2','3':'3','4':'4','5':'5','6':'6','7':'7','8':'8','9':'9'}
    for ch in s:
        key(names.get(ch, ch), delay)

def shot(path):
    subprocess.run(['import', '-window', 'root', path], check=True)

def wheel(clicks, down=True, delay=0.09):
    b = 5 if down else 4
    for _ in range(clicks):
        xtest.fake_input(d, X.ButtonPress, b); d.sync(); xtest.fake_input(d, X.ButtonRelease, b); d.sync()
        time.sleep(delay)
