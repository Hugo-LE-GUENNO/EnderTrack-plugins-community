// plugins-advanced/image-to-gcode/bridge.js

class ImageToGcodeBridge {
  constructor() {
    this._server = () => window.ENDERTRACK_SERVER || 'http://localhost:5000';
    this._running = false;
    this._paused  = false;
    this._stopReq = false;
  }

  async gcode(cmd) {
    return fetch(this._server() + '/api/gcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmd })
    }).then(r => r.json());
  }

  async moveAbs(x, y, feedrate) {
    return fetch(this._server() + '/api/move/absolute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x, y, z: null, feedrate })
    }).then(r => r.json());
  }

  async getState() {
    return fetch(this._server() + '/api/state').then(r => r.json()).catch(() => ({}));
  }

  async setZero() {
    return this.gcode('G92 X0 Y0');
  }

  async moveZ(z, feedrate) {
    return fetch(this._server() + '/api/move/absolute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ x: null, y: null, z, feedrate })
    }).then(r => r.json());
  }

  async runGcode(lines, zDown, zUp, feedrate, zFeedrate, onProgress, onStatus) {
    this._running = true;
    this._paused  = false;
    this._stopReq = false;

    try {
      // Lift pen before starting
      await this.moveZ(zUp, zFeedrate);
      onStatus('Running…');

      for (let i = 0; i < lines.length; i++) {
        if (this._stopReq) break;
        while (this._paused) {
          if (this._stopReq) break;
          await new Promise(r => setTimeout(r, 100));
        }
        if (this._stopReq) break;

        const line = lines[i];
        if (line.type === 'move') {
          await this.moveZ(zUp, zFeedrate);
          await this.moveAbs(line.x, line.y, feedrate);
        } else if (line.type === 'draw') {
          await this.moveZ(zDown, zFeedrate);
          await this.moveAbs(line.x, line.y, feedrate);
        }

        onProgress(Math.round((i + 1) / lines.length * 100));
      }

      // Lift pen at end
      await this.moveZ(zUp, zFeedrate);
      onStatus(this._stopReq ? 'Stopped.' : 'Done ✓');
    } catch(e) {
      onStatus('Error: ' + e.message);
    } finally {
      this._running = false;
    }
  }

  pause()  { this._paused  = true;  }
  resume() { this._paused  = false; }
  stop()   { this._stopReq = true; this._paused = false; }
  isRunning() { return this._running; }
  isPaused()  { return this._paused;  }
}

window.ImageToGcodeBridge = ImageToGcodeBridge;
