"""
plugins/autofocus/autofocus.py
Unified autofocus plugin — Linear, Hill-Climbing, Brent, FFT.
"""

import numpy as np
import time
import threading

NAME        = "Autofocus"
VERSION     = "2.3.0"
DESCRIPTION = "Unified autofocus — Linear, Hill-Climbing, Brent, FFT"

_stop_flag = threading.Event()

SECTIONS = {
    "settings": {
        "inputs": [
            {"type": "dropdown", "id": "method", "label": "Method", "options": [
                {"value": "linear", "label": "Linear scan"},
                {"value": "hill",   "label": "Hill-Climbing"},
                {"value": "brent",  "label": "Brent"},
                {"value": "fft",    "label": "FFT"},
            ], "default": "linear"},
            {"type": "dropdown", "id": "z0_role", "label": "Z current is", "options": [
                {"value": "center", "label": "Center of range"},
                {"value": "min",    "label": "Min (scan up)"},
                {"value": "max",    "label": "Max (scan down)"},
            ], "default": "center"},
            {"type": "slider", "id": "range",     "label": "Range (mm)",  "min": 0.1,  "max": 20.0, "default": 2.0,  "step": 0.1},
            {"type": "slider", "id": "n_steps",   "label": "N steps",     "min": 2,    "max": 500,  "default": 20,   "step": 1},
            {"type": "slider", "id": "settle_ms", "label": "Settle (ms)", "min": 50,   "max": 2000, "default": 200,  "step": 50},
            {"type": "slider", "id": "fine_focus", "label": "Fine focus (0.4mm @ 0.01mm step)", "min": 0, "max": 1, "default": 1, "step": 1},
        ]
    },
    "navigation": {
        "inputs": [
            {"type": "button", "label": "Run Autofocus", "action": "run",  "style": "primary"},
            {"type": "button", "label": "Stop",          "action": "stop", "style": "danger"},
        ],
        "outputs": [
            {"type": "text",  "id": "status", "label": "Status"},
            {"type": "graph", "id": "curve",  "label": "Focus curve", "xlabel": "Z (mm)", "ylabel": "Score"},
        ]
    }
}

SCENARIO_ACTIONS = [
    {
        'id': 'run',
        'label': 'Autofocus',
        'timeout_ms': 180000,
        'params': [
            {'id': 'method',    'label': 'Method', 'type': 'select', 'options': [
                {'value': 'linear', 'label': 'Linear scan'},
                {'value': 'hill',   'label': 'Hill-Climbing'},
                {'value': 'brent',  'label': 'Brent'},
                {'value': 'fft',    'label': 'FFT'},
            ], 'default': 'linear'},
            {'id': 'z0_role',   'label': 'Z current is', 'type': 'select', 'options': [
                {'value': 'center', 'label': 'Center of range'},
                {'value': 'min',    'label': 'Min (scan up)'},
                {'value': 'max',    'label': 'Max (scan down)'},
            ], 'default': 'center'},
            {'id': 'range',     'label': 'Range (mm)',  'type': 'number', 'default': 2.0, 'min': 0.1, 'max': 20.0},
            {'id': 'n_steps',   'label': 'N steps',     'type': 'number', 'default': 20,  'min': 2,   'max': 500},
            {'id': 'settle_ms',  'label': 'Settle (ms)', 'type': 'number', 'default': 200, 'min': 50,  'max': 2000},
            {'id': 'fine_focus', 'label': 'Fine focus',  'type': 'checkbox', 'default': True},
        ]
    }
]


# ── Helpers ───────────────────────────────────────────────────────────────────

def _score_lap(picam):
    arr  = picam.capture_array("main")
    gray = (0.299*arr[:,:,0] + 0.587*arr[:,:,1] + 0.114*arr[:,:,2]).astype(np.float32)
    lap  = (-4*gray[1:-1,1:-1] + gray[:-2,1:-1] + gray[2:,1:-1]
            + gray[1:-1,:-2] + gray[1:-1,2:])
    return float(lap.var())


def _score_fft(picam, r_split=0.20):
    arr  = picam.capture_array("main")
    gray = (0.299*arr[::4,::4,0] + 0.587*arr[::4,::4,1] + 0.114*arr[::4,::4,2]).astype(np.float32)
    h, w = gray.shape
    spec = np.abs(np.fft.fftshift(np.fft.fft2(gray))) ** 2
    cy, cx = h//2, w//2
    yr = np.arange(h); xr = np.arange(w)
    rr = np.sqrt(((yr[:,None]-cy)/cy)**2 + ((xr[None,:]-cx)/cx)**2)
    total = spec.sum()
    return float(spec[rr > r_split].sum() / total) if total > 1e-10 else 0.0


def _move(stage, x, y, z, settle_ms):
    stage.move_absolute(x, y, round(z, 4), feedrate=3000)
    stage.finish_moves()
    time.sleep(settle_ms / 1000.0)


def _stopped():
    return _stop_flag.is_set()


# ── Methods ───────────────────────────────────────────────────────────────────

def _linear(ctx, picam, score_fn, stage, x0, y0, z_start, z_end, step, settle_ms):
    n_steps   = max(1, round(abs(z_end - z_start) / step))
    direction = 1 if z_end >= z_start else -1
    ctx.update_output('status', f'Linear: {n_steps} steps x {step:.3f}mm')
    _move(stage, x0, y0, z_start, settle_ms * 2)
    best_z, best_score, z = z_start, -1.0, z_start
    for _ in range(n_steps + 1):
        if _stopped(): break
        s = score_fn(picam)
        ctx.update_graph('curve', z, s)
        if s > best_score: best_score, best_z = s, z
        next_z = round(z + direction * step, 4)
        if abs(next_z - z_start) > abs(z_end - z_start) + 1e-6: break
        _move(stage, x0, y0, next_z, settle_ms)
        z = next_z
    _move(stage, x0, y0, best_z, settle_ms)
    return best_z, best_score, f'{n_steps} steps'


def _hill(ctx, picam, score_fn, stage, x0, y0, z_start, z_end, step, settle_ms):
    coarse_step = step * 5
    n_coarse    = max(2, round(abs(z_end - z_start) / coarse_step))
    direction   = 1 if z_end >= z_start else -1
    ctx.update_output('status', f'Hill: coarse {n_coarse} steps...')
    _move(stage, x0, y0, z_start, settle_ms * 2)
    coarse, z = [], z_start
    for _ in range(n_coarse + 1):
        if _stopped(): break
        s = score_fn(picam)
        coarse.append((z, s))
        ctx.update_graph('curve', z, s)
        next_z = round(z + direction * coarse_step, 4)
        if abs(next_z - z_start) > abs(z_end - z_start) + 1e-6: break
        _move(stage, x0, y0, next_z, settle_ms)
        z = next_z
    if not coarse: return z_start, 0.0, '0 steps'
    best_z, best_score = max(coarse, key=lambda p: p[1])
    _move(stage, x0, y0, best_z, settle_ms)
    cur = score_fn(picam)
    ctx.update_output('status', 'Hill: fine climbing...')
    hill_dir, cur_step, total = +1, step, 0
    while total < 80 and not _stopped():
        nz = round(best_z + hill_dir * cur_step, 4)
        _move(stage, x0, y0, nz, settle_ms)
        ns = score_fn(picam)
        ctx.update_graph('curve', nz, ns)
        total += 1
        if ns > cur: cur, best_z = ns, nz
        else:
            hill_dir *= -1; cur_step = round(cur_step / 2, 4)
            if cur_step < 0.001: break
    _move(stage, x0, y0, best_z, settle_ms)
    return best_z, cur, f'{len(coarse)} coarse + {total} fine'


def _brent(ctx, picam, score_fn, stage, x0, y0, z_start, z_end, step, settle_ms):
    n_coarse  = max(2, round(abs(z_end - z_start) / step))
    direction = 1 if z_end >= z_start else -1
    ctx.update_output('status', f'Brent: coarse {n_coarse} steps...')
    _move(stage, x0, y0, z_start, settle_ms * 2)
    coarse, z = [], z_start
    for _ in range(n_coarse + 1):
        if _stopped(): break
        s = score_fn(picam)
        coarse.append((z, s))
        ctx.update_graph('curve', z, s)
        next_z = round(z + direction * step, 4)
        if abs(next_z - z_start) > abs(z_end - z_start) + 1e-6: break
        _move(stage, x0, y0, next_z, settle_ms)
        z = next_z
    if not coarse: return z_start, 0.0, '0 steps'
    best_i = max(range(len(coarse)), key=lambda i: coarse[i][1])
    a = coarse[max(0, best_i-1)][0]; b = coarse[min(len(coarse)-1, best_i+1)][0]
    if abs(b - a) < step: a -= step; b += step
    ctx.update_output('status', f'Brent: refining [{a:.3f}, {b:.3f}]...')
    tol  = step / 4
    GOLD = 0.3819660112501051
    def feval(zz):
        if _stopped(): return 0.0
        _move(stage, x0, y0, zz, settle_ms)
        s = score_fn(picam); ctx.update_graph('curve', zz, s); return -s
    x = w = v = a + GOLD*(b-a); fx = fw = fv = feval(x)
    d = e = 0.0; n_b = 0
    for _ in range(50):
        if _stopped(): break
        mid = 0.5*(a+b); t1 = tol*abs(x)+1e-10; t2 = 2*t1
        if abs(x-mid) <= t2-0.5*(b-a): break
        use_p = False
        if abs(e) > t1:
            r=(x-w)*(fx-fv); q=(x-v)*(fx-fw); p=(x-v)*q-(x-w)*r; q=2*(q-r)
            if q>0: p=-p
            else: q=-q
            r=e; e=d
            if abs(p)<abs(0.5*q*r) and p>q*(a-x) and p<q*(b-x): d=p/q; use_p=True
        if not use_p: e=(b if x<mid else a)-x; d=GOLD*e
        u=x+(d if abs(d)>=t1 else (t1 if d>0 else -t1)); fu=feval(u); n_b+=1
        if fu<=fx:
            if u<x: b=x
            else: a=x
            v,fv=w,fw; w,fw=x,fx; x,fx=u,fu
        else:
            if u<x: a=u
            else: b=u
            if fu<=fw or w==x: v,fv=w,fw; w,fw=u,fu
            elif fu<=fv or v==x or v==w: v,fv=u,fu
    best_z = round(x, 4); best_score = -fx
    _move(stage, x0, y0, best_z, settle_ms)
    return best_z, best_score, f'{len(coarse)} coarse + {n_b} Brent'


# ── Entry points ──────────────────────────────────────────────────────────────

def stop(ctx, params):
    _stop_flag.set()
    ctx.update_output('status', 'Stopped.')
    return {'success': True}


def run(ctx, params):
    _stop_flag.clear()
    stage = ctx.stage; cam = ctx.cam
    if not stage: ctx.update_output('status', 'Stage not connected'); return {'success': False}
    if not cam:   ctx.update_output('status', 'Camera not available'); return {'success': False}
    picam, _ = cam._get_picam()
    if not picam: ctx.update_output('status', 'Camera not started'); return {'success': False}

    method    = params.get('method',    'linear')
    z0_role   = params.get('z0_role',   'center')
    rng       = float(params.get('range',     2.0))
    n_steps   = max(2, int(params.get('n_steps', 20)))
    settle_ms = float(params.get('settle_ms', 200))
    step      = round(rng / n_steps, 4)

    x0 = stage.position['X']; y0 = stage.position['Y']; z0 = stage.position['Z']
    if z0_role == 'min':    z_start, z_end = z0, round(z0 + rng, 4)
    elif z0_role == 'max':  z_start, z_end = round(z0 - rng, 4), z0
    else:                   z_start, z_end = round(z0 - rng/2, 4), round(z0 + rng/2, 4)

    ctx.log(f'AF [{method}] z0={z0:.3f} range={rng}mm n={n_steps} step={step:.3f}mm', level='info')
    ctx.reset_graph('curve')

    score_fn = _score_fft if method == 'fft' else _score_lap
    fn = {'linear': _linear, 'hill': _hill, 'brent': _brent, 'fft': _linear}.get(method, _linear)
    best_z, best_score, detail = fn(ctx, picam, score_fn, stage, x0, y0, z_start, z_end, step, settle_ms)

    if _stopped():
        ctx.update_output('status', f'Stopped at z={best_z:.3f}mm')
        return {'success': False, 'best_z': best_z}

    # Fine focus — linear 0.4mm @ 0.01mm around best_z
    fine_focus = int(params.get('fine_focus', 1))
    if fine_focus and not _stopped():
        ctx.log(f'Fine focus around z={best_z:.3f}mm', level='info')
        fine_step = 0.02
        fine_range = 0.4
        fz_start = round(best_z - fine_range/2, 4)
        fz_end   = round(best_z + fine_range/2, 4)
        best_z, best_score, fine_detail = _linear(ctx, picam, _score_lap, stage, x0, y0, fz_start, fz_end, fine_step, settle_ms)
        detail += f' + fine({fine_detail})'

    ctx.log(f'AF done -> z={best_z:.3f}mm score={best_score:.1f} ({detail})', level='ok')
    ctx.update_output('status', f'z={best_z:.3f}mm  score={best_score:.1f}  [{method}]  step={step:.3f}mm')
    return {'success': True, 'best_z': best_z, 'score': best_score}
