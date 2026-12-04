// plugins-advanced/image-to-gcode/ui.js

class ImageToGcodePluginUI {
  constructor(manifest, bridge) {
    this.manifest    = manifest;
    this.bridge      = bridge;
    this._img        = null;
    this._contours   = [];
    this._gcodeLines = [];
    this._els        = [];
    this._overlayId  = null;
  }

  init() {
    this._injectAutomation();
    this._injectNav();
  }

  destroy() {
    if (this._overlayId != null) window.EnderTrack?.Overlays?.remove(this._overlayId);
    this._els.forEach(el => el.remove());
    this._els = [];
  }

  // ── Automation panel ────────────────────────────────────────────────────────

  _injectAutomation() {
    const zone = document.getElementById('automationPluginZone');
    if (!zone) return;

    const div = document.createElement('div');
    div.style.cssText = 'display:flex; flex-direction:column; gap:6px; padding:6px 0;';
    div.innerHTML = `
      <div style="font-size:9px; text-transform:uppercase; letter-spacing:1px; color:#666; border-bottom:1px solid #333; padding-bottom:4px;">✏️ Image to G-code</div>

      <div id="itgDrop" style="border:2px dashed var(--border); border-radius:5px; padding:10px; text-align:center; color:var(--text-general); font-size:11px; cursor:pointer;">
        Drop image or click to browse
        <input type="file" id="itgFile" accept="image/*" style="display:none;">
      </div>

      <div style="display:flex; gap:4px;">
        <canvas id="itgCanvasOrig"   style="flex:1; width:50%; background:#111; border-radius:3px; display:block;"></canvas>
        <canvas id="itgCanvasThresh" style="flex:1; width:50%; background:#111; border-radius:3px; display:block;"></canvas>
      </div>

      <div class="input-group">
        <label>Threshold <span id="itgThreshVal" style="color:var(--coordinates-color);">128</span></label>
        <input type="range" id="itgThresh" min="0" max="255" value="128" style="width:100%;">
      </div>
      <div style="display:flex; gap:12px;">
        <label style="font-size:11px; display:flex; align-items:center; gap:4px; cursor:pointer;">
          <input type="checkbox" id="itgInvert"> Invert
        </label>
        <label style="font-size:11px; display:flex; align-items:center; gap:4px; cursor:pointer;">
          <input type="checkbox" id="itgContoursOnly" checked> Contours only
        </label>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px;">
        <div class="input-group"><label>Width on stage (mm)</label><input type="number" id="itgWidthMm" value="50" step="1" min="1"></div>
        <div class="input-group"><label>Min area (px²)</label><input type="number" id="itgMinArea" value="50" min="1"></div>
        <div class="input-group"><label>Z down (mm)</label><input type="number" id="itgZDown" value="0" step="0.1"></div>
        <div class="input-group"><label>Z up (mm)</label><input type="number" id="itgZUp" value="2" step="0.1"></div>
        <div class="input-group"><label>Feed (mm/min)</label><input type="number" id="itgFeed" value="3000" step="100" min="100"></div>
        <div class="input-group"><label>Z feed (mm/min)</label><input type="number" id="itgZFeed" value="500" step="100" min="100"></div>
        <div class="input-group"><label>Approx ε</label><input type="number" id="itgEpsilon" value="1.5" step="0.5" min="0"></div>
      </div>

      <button id="itgBtnGenerate" class="action-btn primary" disabled>⚙️ Generate G-code</button>
      <div id="itgStatus" style="font-size:10px; font-family:monospace; color:var(--coordinates-color); padding:3px 5px; background:var(--app-bg); border-radius:3px;">Ready.</div>
    `;
    zone.appendChild(div);
    this._els.push(div);
    this._bindAutomation(div);
  }

  // ── Nav panel ───────────────────────────────────────────────────────────────

  _injectNav() {
    const zone = document.getElementById('navPluginZone');
    if (!zone) return;

    const div = document.createElement('div');
    div.style.cssText = 'display:flex; flex-direction:column; gap:4px; padding:4px 0;';
    div.innerHTML = `
      <div style="font-size:9px; text-transform:uppercase; letter-spacing:1px; color:#666; border-bottom:1px solid #333; padding-bottom:4px;">✏️ Image to G-code</div>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">
        <button id="itgBtnZero"   class="action-btn">📍 Set Zero XY</button>
        <button id="itgBtnRun"    class="action-btn primary" disabled>▶ Run</button>
        <button id="itgBtnPause"  class="action-btn" disabled>⏸</button>
        <button id="itgBtnResume" class="action-btn" disabled style="display:none;">▶</button>
        <button id="itgBtnStop"   class="action-btn" disabled style="background:#c0392b;color:#fff;">■</button>
      </div>
      <div style="display:flex; align-items:center; gap:6px;">
        <div style="flex:1; background:var(--app-bg); border-radius:3px; height:5px; overflow:hidden;">
          <div id="itgProgress" style="height:100%; width:0%; background:var(--text-selected); transition:width 0.2s;"></div>
        </div>
        <span id="itgProgressTxt" style="font-size:10px; color:var(--text-general); width:28px;">0%</span>
      </div>
    `;
    zone.appendChild(div);
    this._els.push(div);
    this._bindNav(div);
  }

  // ── Bind ────────────────────────────────────────────────────────────────────

  _bindAutomation(root) {
    const drop = root.querySelector('#itgDrop');
    const file = root.querySelector('#itgFile');
    drop.onclick     = () => file.click();
    drop.ondragover  = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--text-selected)'; };
    drop.ondragleave = ()  => { drop.style.borderColor = 'var(--border)'; };
    drop.ondrop      = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--border)'; if (e.dataTransfer.files[0]) this._loadImage(e.dataTransfer.files[0]); };
    file.onchange    = () => { if (file.files[0]) this._loadImage(file.files[0]); };

    const slider = root.querySelector('#itgThresh');
    slider.oninput  = () => { root.querySelector('#itgThreshVal').textContent = slider.value; if (this._img) this._updateThreshold(); };
    slider.onchange = () => { if (this._img) this._updatePreview(); };

    root.querySelector('#itgEpsilon').oninput      = () => { if (this._img) this._updatePreview(); };
    root.querySelector('#itgMinArea').oninput       = () => { if (this._img) this._updatePreview(); };
    root.querySelector('#itgWidthMm').oninput       = () => { if (this._img) this._updateOverlay(); };
    root.querySelector('#itgInvert').onchange       = () => { if (this._img) this._updatePreview(); };
    root.querySelector('#itgContoursOnly').onchange = () => { if (this._img) this._updatePreview(); };
    root.querySelector('#itgBtnGenerate').onclick = () => this._generate();
  }

  _bindNav(root) {
    root.querySelector('#itgBtnZero').onclick   = () => this._setZero();
    root.querySelector('#itgBtnRun').onclick     = () => this._run();
    root.querySelector('#itgBtnPause').onclick   = () => this._pause();
    root.querySelector('#itgBtnResume').onclick  = () => this._resume();
    root.querySelector('#itgBtnStop').onclick    = () => this._stop();
  }

  // ── Image loading ────────────────────────────────────────────────────────────

  _loadImage(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const cOrig   = document.getElementById('itgCanvasOrig');
        const cThresh = document.getElementById('itgCanvasThresh');
        cOrig.width = cThresh.width   = img.width;
        cOrig.height = cThresh.height = img.height;
        const ctx = cOrig.getContext('2d');
        ctx.drawImage(img, 0, 0);
        this._img = ctx.getImageData(0, 0, img.width, img.height);
        document.getElementById('itgDrop').textContent = `${file.name} (${img.width}×${img.height})`;
        document.getElementById('itgBtnGenerate').disabled = false;
        this._updatePreview();
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ── Preview ──────────────────────────────────────────────────────────────────

  _getBinary() {
    const thresh  = parseInt(document.getElementById('itgThresh').value);
    const invert  = document.getElementById('itgInvert')?.checked;
    const { data, width: w, height: h } = this._img;
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const gray = 0.299*data[i*4] + 0.587*data[i*4+1] + 0.114*data[i*4+2];
      binary[i] = (gray < thresh) ^ invert ? 1 : 0;
    }
    return binary;
  }

  _renderBinary(binary) {
    const invert = document.getElementById('itgInvert')?.checked;
    const contoursOnly = document.getElementById('itgContoursOnly')?.checked;
    const { width: w, height: h } = this._img;
    const cThresh = document.getElementById('itgCanvasThresh');
    const ctx = cThresh.getContext('2d');
    const imgData = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      let on = binary[i] ? 1 : 0;
      if (invert) on = 1 - on;
      const v = contoursOnly ? 0 : (on ? 255 : 0);
      imgData.data[i*4] = imgData.data[i*4+1] = imgData.data[i*4+2] = v;
      imgData.data[i*4+3] = contoursOnly ? 0 : 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return ctx;
  }

  // Fast: pixel only, no contours
  _updateThreshold() {
    this._renderBinary(this._getBinary());
  }

  // Full: pixel + contours + overlay
  _updatePreview() {
    const minArea = parseFloat(document.getElementById('itgMinArea').value) || 50;
    const epsilon = parseFloat(document.getElementById('itgEpsilon').value) || 1.5;
    const { width: w, height: h } = this._img;
    const binary = this._getBinary();
    this._contours = this._findContours(binary, w, h, minArea, epsilon);

    const ctx = this._renderBinary(binary);
    ctx.strokeStyle = '#00ff88'; ctx.lineWidth = 1;
    for (const c of this._contours) {
      if (!c.points.length) continue;
      ctx.beginPath(); ctx.moveTo(c.points[0].x, c.points[0].y);
      for (let i = 1; i < c.points.length; i++) ctx.lineTo(c.points[i].x, c.points[i].y);
      ctx.closePath(); ctx.stroke();
    }
    this._setStatus(`${this._contours.length} contour(s) found.`);
    this._updateOverlay();
  }

  // ── Overlay ──────────────────────────────────────────────────────────────────

  _updateOverlay() {
    if (!this._img) return;
    const overlays = window.EnderTrack?.Overlays;
    if (!overlays) return;

    const widthMm  = parseFloat(document.getElementById('itgWidthMm').value) || 50;
    const heightMm = widthMm * (this._img.height / this._img.width);

    // Render off-screen: white bg + black contours (always visible as overlay)
    const { width: w, height: h } = this._img;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const ctx = off.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    // Draw contours in black
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 1;
    for (const c of this._contours) {
      if (!c.points.length) continue;
      ctx.beginPath(); ctx.moveTo(c.points[0].x, c.points[0].y);
      for (let i = 1; i < c.points.length; i++) ctx.lineTo(c.points[i].x, c.points[i].y);
      ctx.closePath(); ctx.stroke();
    }
    const dataUrl = off.toDataURL('image/png');

    if (this._overlayId != null) {
      const g = overlays._activeGroup();
      const o = g?.overlays.find(o => o.id === this._overlayId);
      if (o) {
        o.img = new Image();
        o.img.src = dataUrl;
        o.width  = widthMm;
        o.height = heightMm;
        overlays.save();
        window.EnderTrack.Canvas?.requestRender?.();
        return;
      }
    }

    // First time: create overlay at current stage position
    const pos = window.EnderTrack?.State?.get()?.pos || { x: 0, y: 0 };
    overlays.add('img2gcode', dataUrl);
    const g    = overlays._activeGroup();
    const last = g?.overlays[g.overlays.length - 1];
    if (last) {
      this._overlayId = last.id;
      overlays.update(last.id, { x: pos.x, y: pos.y, width: widthMm, height: heightMm, opacity: 0.7 });
    }
  }

  // ── Contour finder ───────────────────────────────────────────────────────────

  _findContours(binary, w, h, minArea, epsilon) {
    const visited = new Uint8Array(w * h);
    const contours = [];
    const n8 = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    for (let y = 1; y < h-1; y++) {
      for (let x = 1; x < w-1; x++) {
        const idx = y*w+x;
        if (!binary[idx] || visited[idx]) continue;
        let isBorder = false;
        for (const [dy,dx] of n8) { if (!binary[(y+dy)*w+(x+dx)]) { isBorder=true; break; } }
        if (!isBorder) continue;
        const pts = []; const stack = [[x,y]];
        while (stack.length) {
          const [cx,cy] = stack.pop(); const ci = cy*w+cx;
          if (visited[ci]) continue; visited[ci]=1; pts.push({x:cx,y:cy});
          for (const [dy,dx] of n8) {
            const nx=cx+dx, ny=cy+dy;
            if (nx<0||ny<0||nx>=w||ny>=h) continue;
            const ni=ny*w+nx;
            if (!visited[ni] && binary[ni]) {
              let nb=false;
              for (const [dy2,dx2] of n8) { if (!binary[(ny+dy2)*w+(nx+dx2)]) { nb=true; break; } }
              if (nb) stack.push([nx,ny]);
            }
          }
        }
        if (pts.length < minArea) continue;
        contours.push({ points: this._douglasPeucker(pts, epsilon) });
      }
    }
    return contours;
  }

  _douglasPeucker(pts, epsilon) {
    if (pts.length <= 2) return pts;
    let maxDist=0, maxIdx=0;
    const p1=pts[0], p2=pts[pts.length-1];
    for (let i=1; i<pts.length-1; i++) {
      const d=this._ptLineDist(pts[i],p1,p2);
      if (d>maxDist) { maxDist=d; maxIdx=i; }
    }
    if (maxDist > epsilon) {
      return [...this._douglasPeucker(pts.slice(0,maxIdx+1),epsilon).slice(0,-1),
              ...this._douglasPeucker(pts.slice(maxIdx),epsilon)];
    }
    return [p1, p2];
  }

  _ptLineDist(p, a, b) {
    const dx=b.x-a.x, dy=b.y-a.y;
    if (!dx && !dy) return Math.hypot(p.x-a.x, p.y-a.y);
    const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy);
    return Math.hypot(p.x-(a.x+t*dx), p.y-(a.y+t*dy));
  }

  // ── Generate G-code ──────────────────────────────────────────────────────────

  _generate() {
    if (!this._contours.length) { this._setStatus('No contours.'); return; }
    const widthMm = parseFloat(document.getElementById('itgWidthMm').value) || 50;
    const scale   = widthMm / this._img.width;
    const lines   = [];
    for (const c of this._contours) {
      if (!c.points.length) continue;
      lines.push({ type:'move', x:c.points[0].x*scale, y:c.points[0].y*scale });
      for (const pt of c.points) lines.push({ type:'draw', x:pt.x*scale, y:pt.y*scale });
      lines.push({ type:'draw', x:c.points[0].x*scale, y:c.points[0].y*scale });
    }
    this._gcodeLines = lines;
    document.getElementById('itgBtnRun').disabled = false;
    this._setStatus(`Ready: ${lines.length} moves, ${this._contours.length} contour(s).`);
  }

  // ── Actions ──────────────────────────────────────────────────────────────────

  async _setZero() {
    await this.bridge.setZero();
    this._setStatus('Zero XY set (G92 X0 Y0).');
  }

  async _run() {
    if (!this._gcodeLines.length) { this._setStatus('Generate first.'); return; }
    this._setBtns('running'); this._setProgress(0);
    await this.bridge.runGcode(
      this._gcodeLines,
      parseFloat(document.getElementById('itgZDown').value),
      parseFloat(document.getElementById('itgZUp').value),
      parseFloat(document.getElementById('itgFeed').value),
      parseFloat(document.getElementById('itgZFeed').value),
      (pct) => this._setProgress(pct),
      (msg) => this._setStatus(msg)
    );
    this._setBtns('idle');
  }

  _pause()  { this.bridge.pause();  this._setBtns('paused'); }
  _resume() { this.bridge.resume(); this._setBtns('running'); }
  _stop()   { this.bridge.stop();   this._setStatus('Stopping…'); }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  _setStatus(msg) { const el = document.getElementById('itgStatus'); if (el) el.textContent = msg; }

  _setProgress(pct) {
    const bar = document.getElementById('itgProgress');
    const txt = document.getElementById('itgProgressTxt');
    if (bar) bar.style.width = pct+'%';
    if (txt) txt.textContent = pct+'%';
  }

  _setBtns(state) {
    const run=document.getElementById('itgBtnRun'), pause=document.getElementById('itgBtnPause');
    const resume=document.getElementById('itgBtnResume'), stop=document.getElementById('itgBtnStop');
    const gen=document.getElementById('itgBtnGenerate');
    if (state==='running') {
      run.disabled=gen.disabled=true; stop.disabled=false;
      pause.disabled=false; pause.style.display=''; resume.style.display='none';
    } else if (state==='paused') {
      pause.style.display='none'; resume.style.display=''; resume.disabled=false;
    } else {
      run.disabled=!this._gcodeLines.length; gen.disabled=!this._img;
      pause.disabled=stop.disabled=true; resume.style.display='none'; pause.style.display='';
    }
  }
}

window.ImageToGcodePluginUI = ImageToGcodePluginUI;
