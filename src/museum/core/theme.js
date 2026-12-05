// 观感主题 —— 「昼」与「夜」的全部颜色与强度集中在这里。
//
// 房间、展品、界面只引用语义名（theme().stone、theme().picture、theme().text…），
// 所以换一套观感不需要改任何房间代码。默认是白天；
// 地址栏加 ?theme=night 可以切回夜晚版本对比。
//
// 数值分四类：
//   天光  sky / fog / hemi / sun / lamps   —— 真实光源与雾
//   材质  stone / dark / picture / scroll  —— 墙与展品怎么反光
//   假光  fx.pool / fx.shaft / fx.portal   —— 加色贴花，在亮场景里要收着
//   后期  look.bloom / look.grade / text    —— 调色与文字颜色

const THEMES = {
  /* ── 白天：宣纸色的墙，天光从穹顶落下 ─────────────────────────── */
  day: {
    id: 'day',

    // 天光
    sky: 0xdde6ef,
    fog: 0xd7e0e8,
    fogDensity: 0.0105,
    exposure: 1.0,
    hemi: { sky: 0xf2f6fb, ground: 0xc9bda9, intensity: 2.15 },
    sun: { color: 0xfff1d6, intensity: 2.3, dir: [0.46, 1.0, 0.34] },
    lamps: 0.2,             // 房间灯具强度的全局倍率：白天不需要那么亮
    ambientKeep: 0.86,      // 聚焦展品时，环境光保留的比例（夜晚会压得更暗）

    // 材质
    stone: { base: 0.74, streak: 0.3, lo: 0.44, hi: 0.96, tint: [250, 245, 235] },
    dark: 0x1b1d21,
    lacquer: 0x0e0f12,
    bronze: 0x55442d,
    mount: 0xe6dfd0,        // 画框里的卡纸
    cinnabar: { color: 0xa5301f, emissive: 0x7a1d12, intensity: 0.1 },
    paperGlow: 0.0,
    drum: 0xbdb5a5,

    // 自发光展品：白天主要靠漫反射，夜晚靠自发光
    glow: { diffuse: 0.92, scale: 0.24 },      // 墙面上的字与壁画
    picture: { diffuse: 0.84, glow: 0.16 },    // 画框里的照片
    scroll: { diffuse: 0.92, glow: 0.14 },     // 诗卷
    stele: { glow: 0.26 },                     // 碑文
    screen: { diffuse: 0.05, glow: 1.25 },     // 终端屏（屏幕在白天也自发光）
    screenImage: { diffuse: 0.3, glow: 0.75 }, // 屏幕上显示的截图

    // 假光（加色）：亮场景里叠在浅色墙面上很容易过曝，所以整体收一半
    fx: { pool: 0.5, shaft: 0.6, portal: 0.5, wash: 0.45 },

    // 水
    water: { color: 0x8b98a3, reflect: 0.8, glint: 0.05 },

    // 后期
    look: {
      bloom: { strength: 0.16, radius: 0.55, threshold: 0.95 },
      grade: { vignette: 0.42, grain: 0.026, lift: 0.012, desat: 0.8, reveal: 0xf0ebe0 },
    },

    // 墙上的字：墨色
    text: {
      wall: '#1c1914',                          // 直接写在浅色墙上的字：墨
      wallGlow: 'rgba(28,25,20,0.16)',
      wallSub: 'rgba(28,25,20,0.58)',
      gold: '#8a6a3a',
      dim: 'rgba(28,25,20,0.42)',
      rule: 'rgba(28,25,20,0.14)',
      stone: '#f4efe4',                         // 刻在深色石碑上的字：始终是纸色
      stoneGlow: 'rgba(244,239,228,0.28)',
      stoneBlur: 0.05,                         // 白天不要光晕，字要利落
    },
  },

  /* ── 夜晚：墨色的墙，只有灯与发光的纸 ─────────────────────────── */
  night: {
    id: 'night',

    sky: 0xc9d8f0,
    fog: 0x06080a,
    fogDensity: 0.021,
    exposure: 1.15,
    hemi: { sky: 0x8fa3c0, ground: 0x0a0806, intensity: 0.16 },
    sun: { color: 0xcfe0ff, intensity: 0, dir: [0.46, 1.0, 0.34] },
    lamps: 1,
    ambientKeep: 0.55,

    stone: { base: 0.185, streak: 0.5, lo: 0.05, hi: 0.5, tint: [238, 243, 255] },
    dark: 0x0b0d10,
    lacquer: 0x08090b,
    bronze: 0x3a2f22,
    mount: 0x6f6a60,
    cinnabar: { color: 0x9c2c1f, emissive: 0x7a1d12, intensity: 0.35 },
    paperGlow: 0.06,
    drum: 0x20252c,

    glow: { diffuse: 0.14, scale: 1 },
    picture: { diffuse: 0.16, glow: 0.82 },
    scroll: { diffuse: 0.2, glow: 0.62 },
    stele: { glow: 1 },
    screen: { diffuse: 0.12, glow: 1.15 },
    screenImage: { diffuse: 0.12, glow: 0.58 },

    fx: { pool: 1, shaft: 1, portal: 1, wash: 1 },

    water: { color: 0x040507, reflect: 0.86, glint: 0.035 },

    look: {
      bloom: { strength: 0.55, radius: 0.72, threshold: 0.72 },
      grade: { vignette: 1.0, grain: 0.045, lift: 0.012, desat: 0.86, reveal: 0x05070a },
    },

    text: {
      wall: '#efe9dc',
      wallGlow: 'rgba(239,233,220,0.55)',
      wallSub: 'rgba(233,227,213,0.62)',
      gold: '#b89768',
      dim: 'rgba(207,200,184,0.72)',
      rule: 'rgba(233,227,213,0.1)',
      stone: '#f4efe4',
      stoneGlow: 'rgba(244,239,228,0.5)',
      stoneBlur: 0.2,
    },
  },
};

// 写在深色底板（铜背板、石碑）上的字：两套主题通用，始终是纸色。
// 墙上的字会随主题变墨/变纸，底板上的字不能变——否则白天就成了深色字压深色板。
const PLATE_TEXT = {
  plate: '#f4efe4',
  plateSub: 'rgba(233,227,213,0.84)',
  plateGold: '#c9a877',
  plateDim: 'rgba(207,200,184,0.66)',
  plateRule: 'rgba(233,227,213,0.12)',
};
for (const t of Object.values(THEMES)) Object.assign(t.text, PLATE_TEXT);

export const DEFAULT_THEME = 'day';

let current = THEMES[DEFAULT_THEME];

/** 选定主题；必须在建场景之前调用。 */
export function setTheme(id) {
  if (THEMES[id]) current = THEMES[id];
  return current;
}

/** 当前主题。 */
export function theme() {
  return current;
}

export const THEME_IDS = Object.keys(THEMES);
