// The visitor: first-person walking with collision, drag-to-look, click-to-walk,
// plus two kinds of scripted camera move — "travel" (a path through doorways)
// and "focus" (settling in front of an exhibit).
import * as THREE from 'three';

const EYE = 1.62;
const WALK = 2.5;
const RUN = 4.6;
const STRIDE = 0.78;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
/** shortest signed angle from a to b */
const angleDelta = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Player {
  constructor(camera, walkable) {
    this.camera = camera;
    this.walkable = walkable;         // { ok(x,z), clamp(x,z) }
    this.pos = new THREE.Vector3(0, EYE, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.yawT = 0;
    this.pitchT = 0;
    this.fov = 58;
    this.fovT = 58;
    this.bobPhase = 0;
    this.bobAmt = 0;
    this.strideAcc = 0;
    this.distance = 0;

    /** @type {null | {kind:'travel'|'focus'|'walk', ...}} */
    this.move = null;
    this.onFootstep = null;           // (x, z, strength)
    this.onArrive = null;             // (move)
    this.lookTarget = null;           // Vector3 the camera eases toward (focus mode)
    this.enabled = true;

    this._tmp = new THREE.Vector3();
    this._v = new THREE.Vector3();
  }

  get busy() { return !!this.move; }
  get focusing() { return !!this.move && this.move.kind === 'focus'; }

  /* ── placement ─────────────────────────────────────────────────── */
  place(x, z, yaw = 0, pitch = 0) {
    this.pos.set(x, EYE, z);
    this.vel.set(0, 0, 0);
    this.yaw = this.yawT = yaw;
    this.pitch = this.pitchT = pitch;
    this.move = null;
    this.lookTarget = null;
    this.fov = this.fovT = 58;
  }

  /* ── scripted moves ────────────────────────────────────────────── */

  /**
   * Glide along a list of waypoints (world XZ + eye height), looking ahead.
   * @param {THREE.Vector3[]} points
   * @param {{duration?:number, fov?:number, endYaw?:number, endPitch?:number, onDone?:Function}} o
   */
  travel(points, { duration, fov = 58, endYaw, endPitch, onDone, ease = easeInOut } = {}) {
    if (points.length < 2) return;
    const pts = points.map((p) => new THREE.Vector3(p.x, p.y ?? EYE, p.z));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const len = curve.getLength();
    const dur = duration ?? clamp(len / 5.2, 1.4, 9);
    this.move = {
      kind: 'travel', curve, len, dur, t: 0, ease, fov,
      endYaw, endPitch, onDone,
      startFov: this.fov,
      startPos: this.pos.clone(),
    };
    this.lookTarget = null;
  }

  /**
   * Settle in front of an exhibit.
   * @param {THREE.Vector3} eye   where the visitor stands
   * @param {THREE.Vector3} look  what they look at
   */
  focus(eye, look, { fov = 40, duration, onDone } = {}) {
    const from = this.pos.clone();
    const to = new THREE.Vector3(eye.x, eye.y ?? EYE, eye.z);
    const dist = from.distanceTo(to);
    this.move = {
      kind: 'focus', from, to, dur: duration ?? clamp(dist / 3.4, 0.9, 3.4), t: 0,
      fov, startFov: this.fov, onDone, look,
    };
    this.lookTarget = look.clone();
    this.vel.set(0, 0, 0);
  }

  /** Walk (on foot, with collision) toward a floor point. */
  walkTo(x, z, { onDone } = {}) {
    const p = this.walkable.clamp(x, z, this.pos);
    const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    if (d < 0.15) { onDone?.(); return; }
    this.move = { kind: 'walk', x: p.x, z: p.z, onDone, t: 0, best: Infinity, stall: 0 };
    this.lookTarget = null;
  }

  /** Abandon any scripted move and hand control back. */
  release() {
    this.move = null;
    this.lookTarget = null;
    this.fovT = 58;
  }

  /* ── per-frame ─────────────────────────────────────────────────── */
  update(dt, input) {
    const look = input.consumeLook();
    const wheel = input.consumeWheel();

    if (this.move && this.move.kind === 'travel') this._updateTravel(dt);
    else if (this.move && this.move.kind === 'focus') this._updateFocus(dt);
    else this._updateWalk(dt, input, look, wheel);

    // --- orientation ----------------------------------------------------
    if (this.lookTarget) {
      const dx = this.lookTarget.x - this.pos.x;
      const dz = this.lookTarget.z - this.pos.z;
      const dy = this.lookTarget.y - this.pos.y;
      const wantYaw = Math.atan2(-dx, -dz);
      const wantPitch = Math.atan2(dy, Math.hypot(dx, dz));
      const k = 1 - Math.exp(-dt * 6.5);
      this.yaw += angleDelta(this.yaw, wantYaw) * k;
      this.pitch += (wantPitch - this.pitch) * k;
      this.yawT = this.yaw; this.pitchT = this.pitch;
    } else {
      const k = 1 - Math.exp(-dt * 16);
      this.yaw += angleDelta(this.yaw, this.yawT) * k;
      this.pitch += (this.pitchT - this.pitch) * k;
    }
    this.pitch = clamp(this.pitch, -1.15, 1.15);
    this.pitchT = clamp(this.pitchT, -1.15, 1.15);

    // --- field of view --------------------------------------------------
    this.fov += (this.fovT - this.fov) * (1 - Math.exp(-dt * 5));
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }

    // --- apply ----------------------------------------------------------
    const bob = Math.sin(this.bobPhase * Math.PI * 2) * 0.034 * this.bobAmt;
    const sway = Math.cos(this.bobPhase * Math.PI) * 0.018 * this.bobAmt;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.camera.position.set(
      this.pos.x + cy * sway,
      this.pos.y + bob,
      this.pos.z - sy * sway,
    );
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bobPhase * Math.PI) * 0.004 * this.bobAmt);
  }

  /* ── walking ────────────────────────────────────────────────────── */
  _updateWalk(dt, input, look, wheel) {
    if (!this.enabled) { this.bobAmt += (0 - this.bobAmt) * Math.min(1, dt * 6); return; }

    // a pending walk target is cancelled the moment the visitor steers
    if (this.move && this.move.kind === 'walk' && (input.move.x || input.move.y)) {
      this.move = null;
    }

    this.yawT += look.x;
    this.pitchT += look.y;
    if (wheel) this.fovT = clamp(this.fovT + wheel * 0.012, 34, 72);

    let tx = 0, tz = 0, speed = 0;
    if (this.move && this.move.kind === 'walk') {
      const m = this.move;
      const dx = m.x - this.pos.x, dz = m.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      m.t += dt;
      // give up if a plinth or a wall has stopped us making progress
      if (d < m.best - 0.02 || m.t < 0.5) { m.best = Math.min(m.best, d); m.stall = 0; } else { m.stall += dt; }
      if (d < 0.22 || m.t > 14 || m.stall > 1.1) {
        this.move = null;
        this.vel.set(0, 0, 0);
        m.onDone?.();
        return;
      }
      const s = Math.min(WALK * 1.15, d * 2.2 + 0.5);
      tx = (dx / d) * s; tz = (dz / d) * s;
      // turn to face the direction of travel, gently
      const wantYaw = Math.atan2(-dx, -dz);
      this.yawT += angleDelta(this.yawT, wantYaw) * Math.min(1, dt * 2.4);
      this.pitchT += (0 - this.pitchT) * Math.min(1, dt * 2.0);
    } else {
      const fwd = input.move.y, right = input.move.x;
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      speed = input.running ? RUN : WALK;
      tx = (-sy * fwd + cy * right) * speed;
      tz = (-cy * fwd - sy * right) * speed;
    }

    // accelerate toward the target velocity
    const acc = 1 - Math.exp(-dt * 9);
    this.vel.x += (tx - this.vel.x) * acc;
    this.vel.z += (tz - this.vel.z) * acc;

    const stepX = this.vel.x * dt, stepZ = this.vel.z * dt;
    if (Math.abs(stepX) + Math.abs(stepZ) > 1e-5) {
      const nx = this.pos.x + stepX, nz = this.pos.z + stepZ;
      if (this.walkable.ok(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
      else if (this.walkable.ok(nx, this.pos.z)) { this.pos.x = nx; this.vel.z *= 0.4; }
      else if (this.walkable.ok(this.pos.x, nz)) { this.pos.z = nz; this.vel.x *= 0.4; }
      else { this.vel.set(0, 0, 0); }
    }

    // head bob + footsteps
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.distance += sp * dt;
    const moving = sp > 0.25;
    this.bobAmt += ((moving ? Math.min(1, sp / WALK) : 0) - this.bobAmt) * Math.min(1, dt * 7);
    if (moving) {
      this.bobPhase += (sp * dt) / STRIDE;
      this.strideAcc += sp * dt;
      if (this.strideAcc >= STRIDE) {
        this.strideAcc -= STRIDE;
        this.onFootstep?.(this.pos.x, this.pos.z, clamp(sp / RUN, 0.35, 1));
      }
    }
  }

  /* ── travel along a spline ──────────────────────────────────────── */
  _updateTravel(dt) {
    const m = this.move;
    m.t = Math.min(1, m.t + dt / m.dur);
    const e = m.ease(m.t);

    const p = m.curve.getPointAt(e, this._tmp);
    this.pos.set(p.x, p.y, p.z);

    // look a little way down the path so the camera leads into each doorway
    const ahead = m.curve.getPointAt(Math.min(1, e + Math.min(0.09, 2.6 / Math.max(m.len, 1))), this._v);
    let wantYaw, wantPitch;
    if (m.endYaw !== undefined && m.t > 0.82) {
      const k = (m.t - 0.82) / 0.18;
      wantYaw = this.yaw + angleDelta(this.yaw, m.endYaw) * k;
      wantPitch = lerp(this.pitch, m.endPitch ?? 0, k);
    } else {
      const dx = ahead.x - p.x, dz = ahead.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        wantYaw = Math.atan2(-dx, -dz);
        wantPitch = Math.atan2(ahead.y - p.y, dist) * 0.5;
      } else { wantYaw = this.yaw; wantPitch = this.pitch; }
    }
    const k = 1 - Math.exp(-dt * 4.2);
    this.yaw += angleDelta(this.yaw, wantYaw) * k;
    this.pitch += (wantPitch - this.pitch) * k;
    this.yawT = this.yaw; this.pitchT = this.pitch;

    this.fovT = m.fov;
    this.bobAmt += (0 - this.bobAmt) * Math.min(1, dt * 5);

    if (m.t >= 1) {
      this.move = null;
      this.fovT = 58;
      this.vel.set(0, 0, 0);
      m.onDone?.();
      this.onArrive?.(m);
    }
  }

  /* ── settle in front of an exhibit ──────────────────────────────── */
  _updateFocus(dt) {
    const m = this.move;
    m.t = Math.min(1, m.t + dt / m.dur);
    const e = easeOut(m.t);
    this.pos.lerpVectors(m.from, m.to, e);
    // a slight arc so the move never feels like a linear slide
    this.pos.y += Math.sin(e * Math.PI) * 0.12;
    this.fovT = lerp(m.startFov, m.fov, e);
    this.bobAmt += (0 - this.bobAmt) * Math.min(1, dt * 6);
    if (m.t >= 1) {
      const done = m.onDone;
      this.move = null;
      done?.();
      this.onArrive?.(m);
    }
  }
}
