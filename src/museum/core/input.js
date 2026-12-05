// Unified input: keyboard, mouse (pointer-locked or dragged), wheel and touch,
// reduced to a small state object the player rig polls each frame.
//
// 鼠标：进入展馆后锁定指针（pointer lock）——移动鼠标就是转头，鼠标图标消失；
// 按 Esc 浏览器会解除锁定，图标回来，点一下画面又锁定。触屏没有锁定，仍是单指拖拽。
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };     // -1..1, y = forward
    this.look = { x: 0, y: 0 };     // accumulated look delta (radians), consumed by player
    this.wheel = 0;
    this.dragging = false;
    this.moved = 0;                 // pixels travelled during the current press
    this.pressedAt = 0;

    /** @type {null | {x:number,y:number}} pointer position at click release, if it was a click */
    this.click = null;
    this.pointer = { x: -1, y: -1, inside: false };
    /** Where picking looks: the mouse when free, the screen centre when locked. */
    this.aim = { x: window.innerWidth / 2, y: window.innerHeight / 2, inside: false };
    this.locked = false;
    this.touch = false;             // the last press came from a finger
    this.canLock = typeof canvas.requestPointerLock === 'function'
      && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    this.onKey = null;              // (code, event) => void, for one-shot shortcuts
    this.onClick = null;            // (clientX, clientY) => void
    this.onPress = null;            // (clientX, clientY) => void
    this.onRelease = null;          // (clientX, clientY) => void
    this.onLockChange = null;       // (locked) => void

    this._pointers = new Map();
    this._pinch = 0;
    this._bind();
  }

  /* ── pointer lock ─────────────────────────────────────────────── */
  /** Ask the browser to lock the pointer (needs a user gesture; failures are ignored). */
  lock() {
    if (this.locked || !this.canLock || this.touch) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* not allowed right now — the next click will try again */ }
  }

  /** Give the cursor back (used when a panel or a dialog needs the mouse). */
  unlock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  _syncAim() {
    if (this.locked) {
      this.aim.x = window.innerWidth / 2;
      this.aim.y = window.innerHeight / 2;
      this.aim.inside = true;
    } else {
      this.aim.x = this.pointer.x;
      this.aim.y = this.pointer.y;
      this.aim.inside = this.pointer.inside;
    }
  }

  _bind() {
    const c = this.canvas;

    const kd = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat && this.onKey) this.onKey(e.code, e);
    };
    const ku = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('resize', () => this._syncAim());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === c;
      c.classList.toggle('is-locked', this.locked);
      if (!this.locked) {
        this.dragging = false;
        this._pointers.clear();
        c.classList.remove('is-dragging');
      }
      this._syncAim();
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this._syncAim();
      if (this.onLockChange) this.onLockChange(false);
    });

    c.addEventListener('pointerdown', (e) => {
      this.touch = e.pointerType === 'touch';
      this.moved = 0;
      this.pressedAt = performance.now();
      this.dragging = true;

      if (this.locked) {
        // while locked a click is aimed at the reticle, wherever the mouse is
        this._pointers.set(e.pointerId, { x: 0, y: 0 });
        if (this.onPress) this.onPress(this.aim.x, this.aim.y);
        return;
      }

      c.setPointerCapture?.(e.pointerId);
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this._last = { x: e.clientX, y: e.clientY };
      c.classList.add('is-dragging');
      if (this.onPress) this.onPress(e.clientX, e.clientY);
      if (this._pointers.size === 2) this._pinch = this._pinchDist();
    });

    c.addEventListener('pointermove', (e) => {
      if (this.locked) {
        // mouse-look: raw movement, clamped so a browser hiccup cannot spin the view
        const mx = Math.max(-240, Math.min(240, e.movementX || 0));
        const my = Math.max(-240, Math.min(240, e.movementY || 0));
        const k = 0.0022;
        this.look.x -= mx * k;
        this.look.y -= my * k;
        this.moved += Math.abs(mx) + Math.abs(my);
        return;
      }

      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.inside = true;
      this._syncAim();
      const p = this._pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);

      if (this._pointers.size === 2) {
        const d = this._pinchDist();
        this.wheel += (this._pinch - d) * 3;
        this._pinch = d;
        return;
      }
      if (this.dragging) {
        const k = 0.0022 * (e.pointerType === 'touch' ? 1.35 : 1);
        this.look.x -= dx * k;
        this.look.y -= dy * k;
      }
    });

    const up = (e) => {
      if (!this._pointers.has(e.pointerId)) return;
      this._pointers.delete(e.pointerId);

      if (this.locked) {
        this.dragging = false;
        const quick = performance.now() - this.pressedAt < 500;
        if (this.moved < 9 && quick) {
          this.click = { x: this.aim.x, y: this.aim.y };
          if (this.onClick) this.onClick(this.aim.x, this.aim.y);
        }
        if (this.onRelease) this.onRelease(this.aim.x, this.aim.y);
        return;
      }

      c.releasePointerCapture?.(e.pointerId);
      if (this._pointers.size === 0) {
        this.dragging = false;
        c.classList.remove('is-dragging');
        const quick = performance.now() - this.pressedAt < 500;
        if (this.moved < 7 && quick) {
          this.click = { x: e.clientX, y: e.clientY };
          if (this.onClick) this.onClick(e.clientX, e.clientY);
        }
        if (this.onRelease) this.onRelease(e.clientX, e.clientY);
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.pointer.inside = false; this._syncAim(); });

    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += e.deltaY;
    }, { passive: false });

    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _pinchDist() {
    const [a, b] = [...this._pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** Call once per frame; returns true if a click was registered this frame. */
  poll() {
    const k = this.keys;
    let x = 0, y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    const l = Math.hypot(x, y) || 1;
    this.move.x = x / l; this.move.y = y / l;
    this.running = k.has('ShiftLeft') || k.has('ShiftRight');
    return !!this.click;
  }

  consumeClick() { const c = this.click; this.click = null; return c; }
  consumeLook() { const l = { ...this.look }; this.look.x = 0; this.look.y = 0; return l; }
  consumeWheel() { const w = this.wheel; this.wheel = 0; return w; }
}
