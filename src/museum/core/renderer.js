// Renderer + post-processing: bloom for the luminous paper, then an ink grade
// (vignette, grain, slight split-tone, focus dim) that ties the frame together.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { theme } from './theme.js';

const GradeShader = {
  name: 'InkGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 1.0 },
    uGrain: { value: 0.045 },
    uFocus: { value: 0.0 },      // 0 = roaming, 1 = inspecting an exhibit
    uFade: { value: 0.0 },       // 0 = visible, 1 = black
    uInk: { value: 0.0 },        // ink-bleed reveal amount
    uAspect: { value: 1.6 },
    uPaper: { value: new THREE.Color(0xe9e3d5) },
    uInkTint: { value: new THREE.Color(0x05070a) },
    uLift: { value: 0.012 },
    uDesat: { value: 0.86 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uFocus, uFade, uInk, uAspect, uLift, uDesat;
    uniform vec3 uPaper, uInkTint;
    varying vec2 vUv;

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float s = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { s += vnoise(p) * a; p *= 2.03; a *= 0.5; }
      return s;
    }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;

      // --- ink-bleed reveal: the frame resolves out of a wash of ink -------
      if (uInk > 0.001) {
        float n = fbm(uv * vec2(uAspect, 1.0) * 3.2);
        float n2 = fbm(uv * vec2(uAspect, 1.0) * 9.0 + 11.0);
        float edge = n * 0.75 + n2 * 0.25;
        float t = smoothstep(0.0, 1.0, uInk);
        // noise field gets swallowed from the outside in
        float m = smoothstep(t * 1.35 - 0.35, t * 1.35 + 0.02, edge + 0.18);
        uv += (vec2(vnoise(uv * 22.0), vnoise(uv * 22.0 + 7.0)) - 0.5) * 0.035 * (1.0 - t);
        vec3 col0 = texture2D(tDiffuse, uv).rgb;
        vec3 ink = mix(uInkTint, uPaper * 0.16, smoothstep(0.35, 0.9, n2) * 0.5);
        gl_FragColor = vec4(mix(col0, ink, m), 1.0);
        return;
      }

      // --- subtle chromatic split, stronger at the frame edge --------------
      float r2 = dot(c, c);
      float ca = (0.0016 + uFocus * 0.0012) * r2 * 4.0;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;

      // --- split-tone: cool ink in the shadows, warm paper in the highs ----
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.92, 0.98, 1.08);
      vec3 highTint = vec3(1.05, 1.0, 0.93);
      col *= mix(shadowTint, highTint, smoothstep(0.02, 0.7, l));
      // gentle desaturation toward monochrome ink
      col = mix(vec3(l), col, uDesat);
      // lifted blacks so darkness still has depth
      col = col + uLift * (1.0 - col);

      // --- vignette --------------------------------------------------------
      vec2 vc = c * vec2(min(uAspect, 2.4) * 0.62, 1.0);
      float v = smoothstep(1.02, 0.22, length(vc) * (1.0 + uFocus * 0.22));
      col *= mix(1.0, v, uVignette * 0.9);

      // --- film grain (animated, luminance-weighted) -----------------------
      float g = hash(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5;
      col += g * uGrain * (0.35 + 0.65 * (1.0 - l));

      // --- fade to black ---------------------------------------------------
      col = mix(col, vec3(0.0), uFade);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const T = theme();

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,           // we render to an MSAA composer target instead
      powerPreference: 'high-performance',
      stencil: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = T.exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(T.sky, 1);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(T.sky);
    this.scene.fog = new THREE.FogExp2(T.fog, T.fogDensity);

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.08, 260);
    this.camera.rotation.order = 'YXZ';

    /* ── composer ─────────────────────────────────────────────────── */
    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, target);
    this.composer = composer;

    composer.addPass(new RenderPass(this.scene, this.camera));

    const B = T.look.bloom;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), B.strength, B.radius, B.threshold);
    composer.addPass(this.bloom);

    // Tone-map + encode first, so the grade below works in display space
    // (grain and lifted blacks behave the way the eye expects there).
    composer.addPass(new OutputPass());

    this.grade = new ShaderPass(GradeShader);
    const G = T.look.grade;
    const u = this.grade.uniforms;
    u.uVignette.value = G.vignette;
    u.uGrain.value = G.grain;
    u.uLift.value = G.lift;
    u.uDesat.value = G.desat;
    u.uInkTint.value.set(G.reveal);
    composer.addPass(this.grade);

    this.quality = 1;
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    const pr = Math.min(window.devicePixelRatio || 1, 2) * q;
    this.renderer.setPixelRatio(pr);
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.grade.uniforms.uAspect.value = w / h;
  }

  render(dt, time) {
    this.grade.uniforms.uTime.value = time;
    this.composer.render(dt);
  }
}
