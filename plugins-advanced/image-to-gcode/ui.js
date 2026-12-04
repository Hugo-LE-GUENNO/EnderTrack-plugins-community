// plugins-advanced/image-to-gcode/ui.js

class ImageToGcodePluginUI {
  constructor(manifest, bridge) {
    this.manifest = manifest;
    this.bridge   = bridge;
    this._els     = [];
    this._img     = null;   // original ImageData
    this._contours = [];    // [{points:[{x,y},...]}]
    this._gcodeLines = [];  // [{type,x,y}]
  }

  init() {
    this._injectTab();
    this._injectPanel();
  }

  destroy() {
    this._els.forEach(el => el.remove());
    this._els = [];
  }

  // ── Tab button ─────────────────────────────────────────────────────────────

  _injectTab() {
    const tabs = document.querySelector('.tab-bar') || document.querySelector('.tabs');
    if (!tabs) return;
    const btn = document.createElement('button');
    btn.id        = 'itgTab';
    btn.className = 'tab-btn';
    btn.textContent = '✏️ Draw';
    btn.onclick = () => this._showPanel();
    tabs.appendChild(btn);
    this._els.push(btn);
  }

  // ── Main panel ─────────────────────────────────────────────────────────────

  _injectPanel() {
    const panel = document.createElement('div');
    panel.id = 'itgPanel';
    panel.style.cssText = 'display:none; position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:9000; width:820px; max-width:96vw; max-height:90vh; overflow-y:auto; background:var(--container-bg); border:1px solid var(--border); border-radius:8px; box-shadow:0 8px 32px rgba(0,0,0,0.6); padding:16px; box-sizing:border-box;';
    panel.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span style="font-size:13px; font-weight:600; color:var(--text-selected);">✏️ Image to G-code</span>
        <button id="itgClose" style="background:none; border:none; color:var(--text-general); font-size:16px; cursor:pointer;">✕</button>
      </div>

      <!-- Drop zone -->
      <div id="itgDrop" style="border:2px dashed var(--border); border-radius:6px; padding:24px; text-align:center; color:var(--text-general); font-size:12px; cursor:pointer; margin-bottom:12px;">
        Drop image here or click to browse
        <input type="file" id="itgFile" accept="image/*" style="display:none;">
      </div>

      <!-- Canvases row -->
      <div style="display:flex; gap:8px; margin-bottom:12px;">
        <div style="flex:1;">
          <div style="font-size:9px; color:var(--text-general); margin-bottom:4px; text-transform:uppercase;">Original</div>
          <canvas id="itgCanvasOrig" style="width:100%; background:#111; border-radius:4px; display:block;"></canvas>
        </div>
        <div style="flex:1;">
          <div style="font-size:9px; color:var(--text-general); margin-bottom:4px; text-transform:uppercase;">Threshold + Contours</div>
          <canvas id="itgCanvasThresh" style="width:100%; background:#111; border-radius:4px; display:block;"></canvas>
        </div>
      </div>

      <!-- Controls -->
      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-bottom:12px;">
        <div class="input-group">
          <label>Threshold (0–255)</label>
          <input type="range" id="itgThresh" min="0" max="255" value="128" style="width:100%;">
          <span id="itgThreshVal" style="font-size:10px; color:var(--coordinates-color);">128</span>
        </div>
        <div class="input-group">
          <label>Scale (mm/px)</label>
          <input type="number" id="itgScale" value="0.1" step="0.01" min="0.001" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Min contour area (px²)</label>
          <input type="number" id="itgMinArea" value="50" min="1" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Z pen down (mm)</label>
          <input type="number" id="itgZDown" value="0" step="0.1" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Z pen up (mm)</label>
          <input type="number" id="itgZUp" value="2" step="0.1" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Feedrate (mm/min)</label>
          <input type="number" id="itgFeed" value="3000" step="100" min="100" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Z feedrate (mm/min)</label>
          <input type="number" id="itgZFeed" value="500" step="100" min="100" style="width:100%;">
        </div>
        <div class="input-group">
          <label>Contour approx ε</label>
          <input type="number" id="itgEpsilon" value="1.5" step="0.5" min="0" style="width:100%;">
        </div>
      </div>

      <!-- Action buttons -->
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <button id="itgBtnZero"     class="action-btn">📍 Set Zero XY</button>
        <button id="itgBtnGenerate" class="action-btn primary" disabled>⚙️ Generate</button>
        <button id="itgBtnRun"      class="action-btn primary" disabled>▶ Run</button>
        <button id="itgBtnPause"    class="action-btn" disabled>⏸ Pause</button>
        <button id="itgBtnResume"   class="action-btn" disabled style="display:none;">▶ Resume</button>
        <button id="itgBtnStop"     class="action-btn" disabled style="background:#c0392b; color:#fff;">■ Stop</button>
      </div>

      <!-- Status + progress -->
      <div style="display:flex; align-items:center; gap:8px;">
        <div id="itgStatus" style="flex:1; font-size:10px; font-family:monospace; color:var(--coordinates-color); padding:4px 6px; background:var(--app-bg); border-radius:4px; min-height:20px;">Ready.</div>
        <div style="width:120px; background:var(--app-bg); border-radius:4px; height:8px; overflow:hidden;">
          <div id="itgProgress" style="height:100%; width:0%; background:var(--text-selected); transition:width 0.2s;"></div>
        </div>
        <span id="itgProgressTxt" style="font-size:10px; color:var(--text-general); width:32px;">0%</span>
      </div>
    `;
    document.body.appendChild(panel);
    this._els.push(panel);
    this._panel = panel;
    this._bindEvents(panel);
  }

  _showPanel() {
    this._panel.style.display = '';
    // Pre-fill feedrate from EnderTrack state
    const state = window.EnderTrack?.State?.get?.() || {};
    if (state.feedrate) document.getElementById('itgFeed').value = state.feedrate;
  }

  // ── Events ─────────────────────────────────────────────────────────────────

  _bindEvents(panel) {
    panel.querySelector('#itgClose').onclick = () => { panel.style.display = 'none'; };

    // Drop zone
    const drop = panel.querySelector('#itgDrop');
    const file = panel.querySelector('#itgFile');
    drop.onclick = () => file.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--text-selected)'; };
    drop.ondragleave = () => { drop.style.borderColor = 'var(--border)'; };
    drop.ondrop = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--border)'; if (e.dataTransfer.files[0]) this._loadImage(e.dataTransfer.files[0]); };
    file.onchange = () => { if (file.files[0]) this._loadImage(file.files[0]); };

    // Threshold slider — live preview
    const slider = panel.querySelector('#itgThresh');
    const sliderVal = panel.querySelector('#itgThreshVal');
    slider.oninput = () => { sliderVal.textContent = slider.value; if (this._img) this._updatePreview(); };

    // Epsilon / minArea — live preview
    panel.querySelector('#itgEpsilon').oninput = () => { if (this._img) this._updatePreview(); };
    panel.querySelector('#itgMinArea').oninput  = () => { if (this._img) this._updatePreview(); };

    // Buttons
    panel.querySelector('#itgBtnZero').onclick     = () => this._setZero();
    panel.querySelector('#itgBtnGenerate').onclick  = () => this._generate();
    panel.querySelector('#itgBtnRun').onclick       = () => this._run();
    panel.querySelector('#itgBtnPause').onclick     = () => this._pause();
    panel.querySelector('#itgBtnResume').onclick    = () => this._resume();
    panel.querySelector('#itgBtnStop').onclick      = () => this._stop();
  }

  // ── Image loading ──────────────────────────────────────────────────────────

  _loadImage(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const cOrig   = document.getElementById('itgCanvasOrig');
        const cThresh = document.getElementById('itgCanvasThresh');
        cOrig.width   = img.width;
        cOrig.height  = img.height;
        cThresh.width = img.width;
        cThresh.height = img.height;
        const ctx = cOrig.getContext('2d');
        ctx.drawImage(img, 0, 0);
        this._img = ctx.getImageData(0, 0, img.width, img.height);
        document.getElementById('itgDrop').textContent = file.name + ` (${img.width}×${img.height})`;
        document.getElementById('itgBtnGenerate').disabled = false;
        this._updatePreview();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ── Threshold + contour preview ────────────────────────────────────────────

  _updatePreview() {
    const thresh   = parseInt(document.getElementById('itgThresh').value);
    const minArea  = parseFloat(document.getElementById('itgMinArea').value) || 50;
    const epsilon  = parseFloat(document.getElementById('itgEpsilon').value) || 1.5;
    const data     = this._img.data;
    const w        = this._img.width;
    const h        = this._img.height;

    // Grayscale + threshold → binary
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const gray = 0.299 * data[i*4] + 0.587 * data[i*4+1] + 0.114 * data[i*4+2];
      binary[i] = gray < thresh ? 1 : 0;
    }

    // Find contours (simple border tracing)
    this._contours = this._findContours(binary, w, h, minArea, epsilon);

    // Draw threshold preview
    const cThresh = document.getElementById('itgCanvasThresh');
    const ctx = cThresh.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = binary[i] ? 0 : 255;
      imgData.data[i*4]   = v;
      imgData.data[i*4+1] = v;
      imgData.data[i*4+2] = v;
      imgData.data[i*4+3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);

    // Draw contours overlay
    ctx.strokeStyle = '#00ff88';
    ctx.lineWidth = 1;
    for (const c of this._contours) {
      if (!c.points.length) continue;
      ctx.beginPath();
      ctx.moveTo(c.points[0].x, c.points[0].y);
      for (let i = 1; i < c.points.length; i++) ctx.lineTo(c.points[i].x, c.points[i].y);
      ctx.closePath();
      ctx.stroke();
    }

    this._setStatus(`${this._contours.length} contour(s) found.`);
  }

  // ── Simple contour finder (no OpenCV in browser) ───────────────────────────

  _findContours(binary, w, h, minArea, epsilon) {
    const visited = new Uint8Array(w * h);
    const contours = [];

    const neighbors8 = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (!binary[idx] || visited[idx]) continue;
        // Check if it's a border pixel (has at least one 0-neighbor)
        let isBorder = false;
        for (const [dy, dx] of neighbors8) {
          if (!binary[(y+dy)*w + (x+dx)]) { isBorder = true; break; }
        }
        if (!isBorder) continue;

        // Flood-fill border pixels to get contour
        const pts = [];
        const stack = [[x, y]];
        while (stack.length) {
          const [cx, cy] = stack.pop();
          const ci = cy * w + cx;
          if (visited[ci]) continue;
          visited[ci] = 1;
          pts.push({ x: cx, y: cy });
          for (const [dy, dx] of neighbors8) {
            const nx = cx+dx, ny = cy+dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const ni = ny*w+nx;
            if (!visited[ni] && binary[ni]) {
              let nb = false;
              for (const [dy2, dx2] of neighbors8) {
                if (!binary[(ny+dy2)*w+(nx+dx2)]) { nb = true; break; }
              }
              if (nb) stack.push([nx, ny]);
            }
          }
        }

        // Area filter
        if (pts.length < minArea) continue;

        // Douglas-Peucker simplification
        const simplified = this._douglasPeucker(pts, epsilon);
        contours.push({ points: simplified });
      }
    }
    return contours;
  }

  _douglasPeucker(pts, epsilon) {
    if (pts.length <= 2) return pts;
    let maxDist = 0, maxIdx = 0;
    const p1 = pts[0], p2 = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = this._pointLineDistance(pts[i], p1, p2);
      if (d > maxDist) { maxDist = d; maxIdx = i; }
    }
    if (maxDist > epsilon) {
      const l = this._douglasPeucker(pts.slice(0, maxIdx + 1), epsilon);
      const r = this._douglasPeucker(pts.slice(maxIdx), epsilon);
      return [...l.slice(0, -1), ...r];
    }
    return [p1, p2];
  }

  _pointLineDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx*dx + dy*dy);
    return Math.hypot(p.x - (a.x + t*dx), p.y - (a.y + t*dy));
  }

  // ── Generate G-code moves ──────────────────────────────────────────────────

  _generate() {
    if (!this._contours.length) { this._setStatus('No contours. Load an image first.'); return; }
    const scale = parseFloat(document.getElementById('itgScale').value) || 0.1;
    const lines = [];

    for (const c of this._contours) {
      if (!c.points.length) continue;
      // Move to first point (pen up)
      lines.push({ type: 'move', x: c.points[0].x * scale, y: c.points[0].y * scale });
      // Draw contour (pen down)
      for (const pt of c.points) {
        lines.push({ type: 'draw', x: pt.x * scale, y: pt.y * scale });
      }
      // Close contour
      lines.push({ type: 'draw', x: c.points[0].x * scale, y: c.points[0].y * scale });
    }

    this._gcodeLines = lines;
    document.getElementById('itgBtnRun').disabled = false;
    this._setStatus(`G-code ready: ${lines.length} moves, ${this._contours.length} contour(s).`);
  }

  // ── Actions ────────────────────────────────────────────────────────────────

  async _setZero() {
    await this.bridge.setZero();
    this._setStatus('Zero XY set at current position (G92 X0 Y0).');
  }

  async _run() {
    if (!this._gcodeLines.length) { this._setStatus('Generate first.'); return; }
    const zDown    = parseFloat(document.getElementById('itgZDown').value);
    const zUp      = parseFloat(document.getElementById('itgZUp').value);
    const feed     = parseFloat(document.getElementById('itgFeed').value);
    const zFeed    = parseFloat(document.getElementById('itgZFeed').value);

    this._setBtns('running');
    this._setProgress(0);

    await this.bridge.runGcode(
      this._gcodeLines, zDown, zUp, feed, zFeed,
      (pct) => this._setProgress(pct),
      (msg) => this._setStatus(msg)
    );
    this._setBtns('idle');
  }

  _pause()  { this.bridge.pause();  this._setBtns('paused'); }
  _resume() { this.bridge.resume(); this._setBtns('running'); }
  _stop()   { this.bridge.stop();   this._setStatus('Stopping…'); }

  // ── UI helpers ─────────────────────────────────────────────────────────────

  _setStatus(msg) {
    const el = document.getElementById('itgStatus');
    if (el) el.textContent = msg;
  }

  _setProgress(pct) {
    const bar = document.getElementById('itgProgress');
    const txt = document.getElementById('itgProgressTxt');
    if (bar) bar.style.width = pct + '%';
    if (txt) txt.textContent = pct + '%';
  }

  _setBtns(state) {
    const run    = document.getElementById('itgBtnRun');
    const pause  = document.getElementById('itgBtnPause');
    const resume = document.getElementById('itgBtnResume');
    const stop   = document.getElementById('itgBtnStop');
    const gen    = document.getElementById('itgBtnGenerate');
    if (state === 'running') {
      run.disabled = true; gen.disabled = true;
      pause.disabled = false; pause.style.display = '';
      resume.style.display = 'none';
      stop.disabled = false;
    } else if (state === 'paused') {
      pause.style.display = 'none'; resume.style.display = '';
      resume.disabled = false;
    } else { // idle
      run.disabled = !this._gcodeLines.length; gen.disabled = !this._img;
      pause.disabled = true; resume.style.display = 'none'; pause.style.display = '';
      stop.disabled = true;
    }
  }
}

window.ImageToGcodePluginUI = ImageToGcodePluginUI;
