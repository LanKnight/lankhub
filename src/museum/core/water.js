// 墨池 — the flooded floor. A planar reflection distorted by slow swell plus
// interactive ripples that spread from wherever the visitor (or a click) lands.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { theme } from './theme.js';

const MAX_RIPPLES = 14;

const waterShader = {
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uFogColor: { value: new THREE.Color(0x06080a) },
    uFogDensity: { value: 0.03 },
    uReflect: { value: 0.86 },
    uGlint: { value: 0.035 },
    uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uGlow: { value: new THREE.Vector3(0, 0, 0) },
    uGlowColor: { value: new THREE.Color(0xc8402f) },
  },

  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv4;
    varying vec3 vWorld;
    void main() {
      vUv4 = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform vec3 color;
    uniform float uTime;
    uniform vec3 uCamPos;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uReflect;
    uniform float uGlint;
    uniform vec4 uRipples[${MAX_RIPPLES}];
    uniform vec3 uGlow;
    uniform vec3 uGlowColor;

    varying vec4 vUv4;
    varying vec3 vWorld;

    // --- cheap value noise -------------------------------------------------
    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }

    // slope of a slowly breathing surface
    vec2 swell(vec2 p, float t) {
      vec2 n = vec2(0.0);
      n += vec2(cos(p.x * 0.33 + t * 0.31), cos(p.y * 0.29 - t * 0.26)) * 0.0100;
      n += vec2(cos(p.x * 1.17 + p.y * 0.61 + t * 0.55), cos(p.y * 1.03 - p.x * 0.47 - t * 0.48)) * 0.0065;
      n += vec2(cos(p.x * 3.10 - p.y * 2.20 + t * 0.90), cos(p.y * 2.70 + p.x * 1.90 - t * 0.80)) * 0.0028;
      // drifting fine chop
      vec2 q = p * 1.6 + vec2(t * 0.07, -t * 0.05);
      float e = 0.35;
      float n0 = vnoise(q);
      n += vec2(vnoise(q + vec2(e, 0.0)) - n0, vnoise(q + vec2(0.0, e)) - n0) * 0.030;
      return n;
    }

    void main() {
      vec2 p = vWorld.xz;
      vec2 n = swell(p, uTime);

      // --- interactive ripples -------------------------------------------
      float ringLight = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 r = uRipples[i];
        if (r.w <= 0.0) continue;
        float age = uTime - r.z;
        if (age < 0.0 || age > 5.0) continue;
        vec2 d = p - r.xy;
        float dist = length(d) + 1e-4;
        float radius = age * 1.55 + 0.05;
        float band = dist - radius;
        float fade = exp(-age * 0.85) * r.w;
        float env = exp(-band * band * 2.6) * fade;
        // a couple of trailing rings behind the wavefront
        float wave = sin(band * 7.5 - age * 2.0);
        n += (d / dist) * wave * env * 0.085;
        ringLight += abs(wave) * env;
      }

      vec3 N = normalize(vec3(-n.x, 1.0, -n.y));
      vec3 V = normalize(uCamPos - vWorld);
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      float fres = pow(1.0 - ndv, 3.6);
      fres = mix(0.16, 1.0, fres);

      // --- reflection ------------------------------------------------------
      vec4 uv = vUv4;
      uv.xy += n * 0.42 * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      // soften the mirror a touch so it reads as water, not glass
      refl = mix(refl, vec3(dot(refl, vec3(0.299, 0.587, 0.114))), 0.10);

      vec3 col = mix(color, refl, fres * uReflect);

      // faint glint riding the ripple crests
      col += vec3(0.62, 0.66, 0.72) * ringLight * uGlint;

      // ambient cinnabar bloom on the water around the atrium stele
      float gd = length(p - uGlow.xy);
      col += uGlowColor * uGlow.z * exp(-gd * gd * 0.045) * (0.35 + 0.65 * fres);

      // --- fog (matches scene.fog = FogExp2) ------------------------------
      float dist = length(uCamPos - vWorld);
      float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
      col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export class Water {
  /**
   * @param {object} o
   * @param {number} o.width  metres along X
   * @param {number} o.depth  metres along Z
   * @param {number} o.res    reflection resolution scale (0.5 = half of drawing buffer)
   */
  constructor({ width, depth, res = 0.6, fogColor, fogDensity }) {
    this.time = 0;
    const W = theme().water;

    const geo = new THREE.PlaneGeometry(width, depth);
    const size = new THREE.Vector2();
    this.reflector = new Reflector(geo, {
      shader: waterShader,
      clipBias: 0.02,
      color: W.color,
      textureWidth: 1024,
      textureHeight: 1024,
      multisample: 0,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.name = 'water';
    this.material = this.reflector.material;
    this.uniforms = this.material.uniforms;
    // UniformsUtils.clone() slices arrays but keeps element references,
    // so we can keep writing into these Vector4s directly.
    this.ripples = this.uniforms.uRipples.value;
    this._cursor = 0;

    this.uniforms.uReflect.value = W.reflect;
    this.uniforms.uGlint.value = W.glint;
    if (fogColor) this.uniforms.uFogColor.value.copy(fogColor);
    if (fogDensity) this.uniforms.uFogDensity.value = fogDensity;
    this.res = res;
    this.resize();
  }

  /** Re-size the reflection target to track the drawing buffer. */
  resize() {
    const w = Math.max(256, Math.round(window.innerWidth * this.res));
    const h = Math.max(256, Math.round(window.innerHeight * this.res));
    const rt = this.reflector.getRenderTarget();
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  }

  /**
   * Drop a ripple at a world position.
   * @param {number} x
   * @param {number} z
   * @param {number} strength 0..1
   */
  ripple(x, z, strength = 1) {
    const r = this.ripples[this._cursor];
    r.set(x, z, this.time, strength);
    this._cursor = (this._cursor + 1) % MAX_RIPPLES;
  }

  setGlow(x, z, strength, color) {
    this.uniforms.uGlow.value.set(x, z, strength);
    if (color) this.uniforms.uGlowColor.value.copy(color);
  }

  update(dt, camera) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.uniforms.uCamPos.value.copy(camera.position);
  }
}
