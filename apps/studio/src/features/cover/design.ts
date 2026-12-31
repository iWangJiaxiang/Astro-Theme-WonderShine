import { z } from 'zod';
import { mix, rgb } from './keycap';

export const layouts = {
  keyboard: '满版反白',
  floating: '三键悬浮',
  glass: '玻璃渐变',
  orbit: '星轨',
  editorial: '杂志标题',
  ticket: '唱片专辑',
  poster: '极简海报',
  code: '终端窗口',
  sunrise: '日出山海',
} as const;
export type Layout = keyof typeof layouts;
export const fonts = {
  system: '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Heiti SC", "Noto Sans CJK JP", sans-serif',
  serif: '"Songti SC", "Noto Serif CJK SC", serif',
  mono: 'ui-monospace, monospace',
};
export const layerNames = { text: '文字', icon: '图标', image: '图片', shape: '形状' };
export const maxLayers = 24;
const color = z.string().regex(/^#[\da-f]{6}$/i);
const percent = z.number().min(0).max(100);
const image = z
  .string()
  .regex(/^data:image\/(png|jpeg|webp|svg\+xml|avif|gif);base64,/i)
  .optional();
const layerSchema = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(Object.keys(layerNames) as (keyof typeof layerNames)[]),
  name: z.string().max(100),
  x: z.number().min(0).max(1600),
  y: z.number().min(0).max(1000),
  width: z.number().min(1).max(3200),
  height: z.number().min(1).max(2000),
  scale: z.number().min(5).max(400),
  rotation: z.number().min(-180).max(180),
  opacity: percent,
  hidden: z.boolean(),
  locked: z.boolean(),
  color,
  text: z.string().max(512),
  titleSeparator: z.string().max(512).regex(/^\s*$/u).optional(),
  glyph: z.string().max(100),
  image,
  cropZoom: z.number().min(100).max(400).default(100),
  cropX: z.number().min(-100).max(100).default(0),
  cropY: z.number().min(-100).max(100).default(0),
  font: z.enum(['system', 'serif', 'mono']),
  fontData: z
    .string()
    .regex(/^data:[\w.+/-]*;base64,/)
    .optional(),
  fontSize: z.number().min(10).max(700),
  weight: z.number().min(100).max(1000),
  spacing: z.number().min(-10).max(80),
  stacked: z.boolean(),
  glass: z.boolean(),
  tint: color,
  strength: percent,
  radius: percent,
  blur: z.number().min(0).max(60),
  brightness: z.number().min(0).max(200),
  saturation: z.number().min(0).max(200),
});
export const designSchema = z.object({
  projectName: z.string().max(100).optional(),
  layout: z.enum(Object.keys(layouts) as Layout[]),
  color,
  gradientEnd: color,
  angle: z.number().min(0).max(360),
  background: image,
  zoom: z.number().min(100).max(400),
  offsetX: z.number().min(-100).max(100),
  offsetY: z.number().min(-100).max(100),
  brightness: z.number().min(0).max(200),
  saturation: z.number().min(0).max(200),
  blur: z.number().min(0).max(60),
  overlay: percent,
  glow: z.boolean(),
  transparent: z.boolean(),
  noise: z.boolean().default(false),
  layers: z
    .array(layerSchema)
    .max(maxLayers)
    .refine((layers) => new Set(layers.map((layer) => layer.id)).size === layers.length),
});
export type Layer = z.infer<typeof layerSchema>;
export type CoverDesign = z.infer<typeof designSchema>;

export function makeLayer(kind: Layer['kind'], options: Partial<Layer> = {}): Layer {
  return {
    id: crypto.randomUUID(),
    name: '',
    kind,
    x: 800,
    y: 500,
    width: kind === 'text' ? 1060 : 320,
    height: kind === 'text' ? 180 : 320,
    scale: 100,
    opacity: 100,
    rotation: 0,
    hidden: false,
    locked: false,
    color: '#ffffff',
    text: kind === 'icon' ? '✦' : '',
    glyph: '',
    cropZoom: 100,
    cropX: 0,
    cropY: 0,
    font: 'system',
    weight: 800,
    fontSize: 144,
    spacing: 0,
    stacked: false,
    glass: false,
    tint: '#ffffff',
    strength: 65,
    radius: 40,
    blur: kind === 'image' ? 0 : 15,
    brightness: 100,
    saturation: 100,
    ...options,
  };
}

export function keyColors(layout: Layout, color: string) {
  const [red, green, blue] = rgb(color);
  const light = 0.255 * red + 0.64 * green + 0.105 * blue > 173;
  const ink = mix(color, '#171629', 0.81);
  const contrast = light ? ink : '#fffef9';
  return layout === 'floating'
    ? { label: ink, mark: contrast }
    : { label: contrast, mark: mix(color, '#111527', 0.22) };
}

export function coverTitle(design: CoverDesign) {
  const left = design.layers.find((layer) => layer.id === 'left' || layer.id === 'title');
  const right = design.layers.find((layer) => layer.id === 'right');
  const first = left?.text ?? '';
  const second = right?.text ?? '';
  const needsSeparator = first && second && !/\s$/u.test(first) && !/^\s/u.test(second);
  const separator = needsSeparator ? left?.titleSeparator ?? '' : '';
  return { left, right, title: first + separator + second };
}

function keyLabels(title: string) {
  // Split a new CJK title between words, keeping saved projects' layer text intact.
  if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(title)) {
    const language = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title) ? 'ja' : 'zh';
    const words = new Intl.Segmenter(language, { granularity: 'word' }).segment(title);
    let boundary = 0;
    for (const word of words) {
      if (Math.abs(word.index - title.length / 2) < Math.abs(boundary - title.length / 2)) {
        boundary = word.index;
      }
    }
    if (boundary) return [title.slice(0, boundary), title.slice(boundary)];
  }
  const text = title.slice(0, 512);
  const letters = Array.from(text);
  const half = Math.ceil(letters.length / 2);
  let split = half;
  let closest = Infinity;
  for (let index = 1; index < letters.length; index++) {
    const previous = letters[index - 1];
    const current = letters[index];
    const wordStart = /\s/u.test(previous) || (/\p{Ll}/u.test(previous) && /\p{Lu}/u.test(current));
    if (wordStart && Math.abs(index - half) < closest) {
      split = index;
      closest = Math.abs(index - half);
    }
  }
  const left = letters.slice(0, split).join('').trimEnd();
  const right = letters.slice(split).join('').trimStart();
  // Keep the original gap for rejoining without shifting either centered key label.
  return [left, right, text.slice(left.length, text.length - right.length)];
}

function templateLayers(layout: Layout, title: string, color: string) {
  function text(
    id: string,
    value: string,
    x: number,
    y: number,
    width: number,
    fontSize: number,
    options: Partial<Layer> = {},
  ) {
    return makeLayer('text', { id, text: value, x, y, width, height: fontSize * 1.25, fontSize, ...options });
  }
  function shape(
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string,
    options: Partial<Layer> = {},
  ) {
    return makeLayer('shape', {
      id: 'shape-' + x + '-' + y + '-' + width,
      x,
      y,
      width,
      height,
      color: fill,
      radius: 0,
      ...options,
    });
  }
  function icon(x: number, y: number, size: number, options: Partial<Layer> = {}) {
    return makeLayer('icon', { id: 'mark', x, y, width: size, height: size, ...options });
  }
  const circle = { radius: 100 };
  switch (layout) {
    case 'keyboard':
    case 'floating':
    case 'glass': {
      const keyboard = layout === 'keyboard';
      const glass = layout === 'glass';
      const ink = keyColors(layout, color);
      const rotation = glass ? 0 : keyboard ? -6.42 : -6;
      const gap = glass ? 458 : keyboard ? 409 : 324;
      const rise = glass ? 0 : keyboard ? 46 : 34;
      const middle = glass ? 500 : keyboard ? 475 : 485;
      const [left, right, titleSeparator] = keyLabels(title);
      const options = (label: string) => ({
        rotation,
        color: glass ? '#ffffff' : ink.label,
        stacked: !glass && /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{3,}$/u.test(label),
        glass,
        height: glass ? 260 : keyboard ? 246 : 200,
      });
      const width = glass ? 530 : keyboard ? 276 : 218;
      const fontSize = glass ? 222 : keyboard ? 118 : 94;
      return [
        text('left', left, 800 - gap, middle + rise, width, fontSize, {
          ...options(left),
          titleSeparator,
        }),
        text('right', right, 800 + gap, middle - rise, width, fontSize, options(right)),
        icon(800, glass ? 500 : keyboard ? 468 : 476, glass ? 332 : keyboard ? 222 : 169, {
          rotation,
          glass,
          color: glass ? '#ffffff' : ink.mark,
        }),
      ];
    }
    case 'orbit':
      return [
        shape(800, 410, 750, 750, '#ffffff', { ...circle, opacity: 14 }),
        shape(800, 410, 565, 565, '#ffffff', { ...circle, opacity: 22 }),
        icon(800, 410, 410, { ...circle, glass: true, text: '✴' }),
        text('title', title, 800, 860, 1370, 130, { spacing: 10 }),
      ];
    case 'editorial':
      return [
        shape(170, 500, 12, 670, '#ffce67'),
        text('kicker', 'VOL. 01   /   EDITION', 534, 202, 570, 42, { spacing: 5, font: 'mono' }),
        text('title', title, 860, 500, 1240, 230, { font: 'serif' }),
        shape(839, 795, 1170, 4, '#ffffff'),
        icon(1390, 204, 90),
      ];
    case 'ticket':
      return [
        shape(1180, 500, 810, 810, '#11101f', circle),
        shape(1180, 500, 690, 690, '#252338', circle),
        shape(1180, 500, 590, 590, '#11101f', circle),
        shape(1180, 500, 330, 330, '#ef6144', circle),
        icon(1180, 500, 148, { text: '♫' }),
        text('title', title, 404, 450, 668, 148),
        text('kicker', 'SIDE A   /   33 RPM', 404, 635, 516, 44, { font: 'mono', spacing: 4 }),
      ];
    case 'poster':
      return [
        shape(800, 516, 1370, 776, '#fff8ea', { radius: 6 }),
        icon(800, 316, 175, { color: '#ee5f37', text: '✳' }),
        text('title', title, 800, 572, 1180, 196, { color: '#162744' }),
        text('kicker', '—   01   —', 800, 779, 500, 52, { color: '#162744', font: 'serif' }),
      ];
    case 'code':
      return [
        shape(800, 500, 1350, 672, '#111827', { radius: 13 }),
        ...['#ff6659', '#ffbd44', '#00ca4e'].map((fill, index) =>
          shape(210 + index * 64, 248, 35, 35, fill, circle),
        ),
        text('kicker', '> _', 290, 460, 170, 86, { font: 'mono', color: '#57efbc' }),
        text('title', title, 800, 600, 1180, 160, { font: 'mono' }),
      ];
    case 'sunrise':
      return [
        shape(800, 574, 670, 670, '#ffdf95', circle),
        shape(280, 992, 1760, 800, '#44597d', { ...circle, rotation: 12 }),
        shape(1300, 982, 1860, 740, '#162d52', { ...circle, rotation: -12 }),
        text('title', title, 800, 165, 1400, 155, { font: 'serif', spacing: 10 }),
      ];
  }
}

const palettes: Record<Layout, [string, string]> = {
  keyboard: ['#315ae0', '#2cc6d6'],
  floating: ['#315ae0', '#2cc6d6'],
  glass: ['#6d5dfc', '#2cc6d6'],
  orbit: ['#150d49', '#8357f1'],
  editorial: ['#1e293b', '#345e6a'],
  ticket: ['#9f2c45', '#ff7e53'],
  poster: ['#ed643e', '#ee9355'],
  code: ['#0e7490', '#9333ea'],
  sunrise: ['#f2716b', '#5c4a9e'],
};

export function template(layout: Layout, title: string): CoverDesign {
  const [color, gradientEnd] = palettes[layout];
  return {
    layout,
    color,
    gradientEnd,
    angle: 135,
    zoom: 100,
    offsetX: 0,
    offsetY: 0,
    brightness: 100,
    saturation: 100,
    noise: false,
    blur: 0,
    overlay: 35,
    glow: true,
    transparent: false,
    layers: templateLayers(layout, title, color),
  };
}
