// A fixed pool of real lights, re-aimed as the visitor moves between rooms.
// The number of lights in the scene never changes, so no shader ever recompiles
// mid-walk; rooms simply "wake up" as you approach and dim behind you.
//
// Two banks cross-fade: the room you are leaving fades out while the room you
// are entering fades in.

import * as THREE from 'three';
import { theme } from './theme.js';

const SPOTS_PER_BANK = 4;
const POINTS_PER_BANK = 2;
const FADE_OUT = 0.55;
const FADE_IN = 1.5;

export class LightPool {
  constructor(scene) {
    this.scene = scene;
    this.banks = [];
    this.active = 0;
    this.currentKey = null;
    this.global = 1;      // master multiplier (dims while inspecting an exhibit)
    this.globalT = 1;

    const T = theme();
    this.lampScale = T.lamps;        // 房间灯具的全局倍率（白天调低）
    this.ambientKeep = T.ambientKeep; // 聚焦展品时环境光保留多少

    for (let b = 0; b < 2; b++) {
      const spots = [], points = [];
      for (let i = 0; i < SPOTS_PER_BANK; i++) {
        const l = new THREE.SpotLight(0xffffff, 0, 30, 0.6, 0.7, 1.4);
        l.castShadow = false;
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.bias = -0.0006;
        l.shadow.normalBias = 0.03;
        l.shadow.camera.near = 0.6;
        l.shadow.camera.far = 40;
        scene.add(l); scene.add(l.target);
        spots.push({ light: l, base: 0 });
      }
      for (let i = 0; i < POINTS_PER_BANK; i++) {
        const l = new THREE.PointLight(0xffffff, 0, 18, 1.6);
        scene.add(l);
        points.push({ light: l, base: 0 });
      }
      this.banks.push({ spots, points, level: 0, target: 0, key: null });
    }

    // Daylight: a sky/ground hemisphere plus one soft sun. No shadows from the
    // sun (the rooms have ceilings) — it only shapes the walls, which is what
    // makes the space read as daylit rather than lit by lamps.
    this.hemi = new THREE.HemisphereLight(T.hemi.sky, T.hemi.ground, T.hemi.intensity);
    scene.add(this.hemi);
    this.hemiBase = T.hemi.intensity;

    this.sunBase = T.sun.intensity;
    this.sun = new THREE.DirectionalLight(T.sun.color, T.sun.intensity);
    this.sun.position.set(...T.sun.dir).multiplyScalar(60);
    this.sun.castShadow = false;
    scene.add(this.sun); scene.add(this.sun.target);
  }

  /**
   * @param {string} key   stable id for the preset (usually the room id)
   * @param {Array<object>} specs  up to 4 spot + 2 point descriptions
   */
  apply(key, specs = []) {
    if (key === this.currentKey) return;
    this.currentKey = key;

    const next = this.banks[1 - this.active];
    const prev = this.banks[this.active];
    prev.target = 0;

    // reset the incoming bank
    for (const s of next.spots) { s.base = 0; s.light.castShadow = false; }
    for (const p of next.points) p.base = 0;

    let si = 0, pi = 0;
    for (const spec of specs) {
      if (spec.type === 'spot') {
        const slot = next.spots[si++];
        if (!slot) continue;
        const l = slot.light;
        l.position.set(...spec.pos);
        l.target.position.set(...(spec.target || [spec.pos[0], 0, spec.pos[2]]));
        l.target.updateMatrixWorld();
        l.color.set(spec.color ?? 0xffffff);
        l.distance = spec.distance ?? 30;
        l.angle = spec.angle ?? 0.6;
        l.penumbra = spec.penumbra ?? 0.75;
        l.decay = spec.decay ?? 1.4;
        if (spec.shadow) {
          l.castShadow = true;
          l.shadow.mapSize.set(spec.shadowSize ?? 1024, spec.shadowSize ?? 1024);
          l.shadow.camera.far = spec.distance ?? 30;
          l.shadow.camera.updateProjectionMatrix();
        }
        slot.base = spec.intensity ?? 1;
      } else {
        const slot = next.points[pi++];
        if (!slot) continue;
        const l = slot.light;
        l.position.set(...spec.pos);
        l.color.set(spec.color ?? 0xffffff);
        l.distance = spec.distance ?? 16;
        l.decay = spec.decay ?? 1.6;
        slot.base = spec.intensity ?? 1;
      }
    }

    next.key = key;
    next.target = 1;
    next.level = 0;
    this.active = 1 - this.active;
  }

  /** Dim (or restore) everything — used while an exhibit is being inspected. */
  dim(amount) { this.globalT = amount; }

  update(dt) {
    this.global += (this.globalT - this.global) * Math.min(1, dt * 3.2);
    for (const bank of this.banks) {
      const rate = bank.target > bank.level ? dt / FADE_IN : dt / FADE_OUT;
      bank.level += Math.sign(bank.target - bank.level) * Math.min(Math.abs(bank.target - bank.level), rate);
      const k = bank.level * this.global * this.lampScale;
      for (const s of bank.spots) s.light.intensity = s.base * k;
      for (const p of bank.points) p.light.intensity = p.base * k;
    }
    // daylight barely dims when an exhibit is inspected — the grade does that
    const keep = this.ambientKeep + (1 - this.ambientKeep) * this.global;
    this.hemi.intensity = this.hemiBase * keep;
    this.sun.intensity = this.sunBase * keep;
  }
}
