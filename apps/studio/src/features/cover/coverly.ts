// Adapted from Mystic-Stars/Coverly, src/lib/cover-types.ts and cover-renderer.ts
// (44c1f09, MIT, see Coverly.LICENSE). Work at Studio's full export resolution.
import { glyphs } from '../../icons';
import { drawKeyboard, drawFloating } from './keyboard';
import { fonts, type CoverDesign, type Layer } from './design';

export const gradients = [
  { name: '极光紫', color: '#6d5dfc', gradientEnd: '#2cc6d6', angle: 135 },
  { name: '日落珊瑚', color: '#ff5e62', gradientEnd: '#ff9966', angle: 125 },
  { name: '深海蓝', color: '#0f4c81', gradientEnd: '#2a9df4', angle: 145 },
  { name: '青柠绿', color: '#3f7d20', gradientEnd: '#7ed957', angle: 120 },
  { name: '午夜紫', color: '#160b28', gradientEnd: '#583d72', angle: 140 },
  { name: '芒果黄', color: '#ffb703', gradientEnd: '#ffd166', angle: 115 },
  { name: '冰川蓝', color: '#00c6ff', gradientEnd: '#5065e5', angle: 125 },
  { name: '蜜桃气泡', color: '#ff9a9e', gradientEnd: '#fecfef', angle: 135 },
  { name: '薰衣草', color: '#8e7dff', gradientEnd: '#d9a7ff', angle: 145 },
  { name: '薄荷海盐', color: '#2dd4bf', gradientEnd: '#99f6e4', angle: 120 },
  { name: '莓果酒红', color: '#7f1d4e', gradientEnd: '#e11d72', angle: 135 },
  { name: '暮色余烬', color: '#7c2d12', gradientEnd: '#fb7185', angle: 125 },
  { name: '赛博霓虹', color: '#312e81', gradientEnd: '#db2777', angle: 145 },
  { name: '翡翠森林', color: '#064e3b', gradientEnd: '#34d399', angle: 130 },
  { name: '香槟晨光', color: '#d4a574', gradientEnd: '#fff1c7', angle: 115 },
  { name: '墨蓝夜空', color: '#0f172a', gradientEnd: '#334e8d', angle: 150 },
  { name: '珊瑚海岸', color: '#fb7185', gradientEnd: '#38bdf8', angle: 125 },
  { name: '兰花紫雾', color: '#a855f7', gradientEnd: '#f0abfc', angle: 140 },
];

export class CoverAssets {
  images = new Map<string, HTMLImageElement>();
  fonts = new Map<string, FontFace>();

  async load(design: CoverDesign) {
    const images = new Set([design.background, ...design.layers.map((layer) => layer.image)]);
    const fonts = new Set(design.layers.map((layer) => layer.fontData));
    for (const data of images) {
      if (!data || this.images.has(data)) continue;
      const image = new Image();
      image.src = data;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('请选择支持的图片格式');
      this.images.set(data, image);
    }
    for (const data of fonts) {
      if (!data || this.fonts.has(data)) continue;
      const bytes = Uint8Array.from(atob(data.split(',')[1]), (character) => character.charCodeAt(0));
      const font = new FontFace('cover-' + crypto.randomUUID(), bytes);
      await font.load();
      document.fonts.add(font);
      this.fonts.set(data, font);
    }
    if (design.layers.some((layer) => layer.glyph)) await document.fonts.load('180px studio-icons');
  }

  retain(designs: CoverDesign[]) {
    const images = new Set(designs.map((design) => design.background));
    const fonts = new Set<string | undefined>();
    for (const design of designs) {
      for (const layer of design.layers) {
        images.add(layer.image);
        fonts.add(layer.fontData);
      }
    }
    for (const data of this.images.keys()) {
      if (!images.has(data)) this.images.delete(data);
    }
    for (const [data, font] of this.fonts) {
      if (!fonts.has(data)) {
        document.fonts.delete(font);
        this.fonts.delete(data);
      }
    }
  }

  release() {
    for (const font of this.fonts.values()) document.fonts.delete(font);
    this.fonts.clear();
    this.images.clear();
  }
}

type Context = CanvasRenderingContext2D;

function imageFilter(design: CoverDesign | Layer, scale: number) {
  return (
    'blur(' +
    design.blur * scale +
    'px) brightness(' +
    design.brightness +
    '%) saturate(' +
    design.saturation +
    '%)'
  );
}

// A repeatable grain tile keeps the preview and every exported format identical.
let grain: HTMLCanvasElement | undefined;
function grainPattern(context: Context) {
  if (!grain) {
    grain = document.createElement('canvas');
    grain.width = grain.height = 192;
    const tile = grain.getContext('2d')!;
    const pixels = tile.createImageData(grain.width, grain.height);
    let seed = 42;
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const shade = seed >>> 24;
      pixels.data.fill(shade, offset, offset + 3);
      pixels.data[offset + 3] = 26;
    }
    tile.putImageData(pixels, 0, 0);
  }
  return context.createPattern(grain, 'repeat')!;
}

function background(context: Context, design: CoverDesign, assets: CoverAssets) {
  if (design.transparent) return;
  if (design.layout === 'keyboard') return drawKeyboard(context, design);
  if (design.layout === 'floating') return drawFloating(context, design);

  const radians = (design.angle * Math.PI) / 180;
  const horizontal = Math.cos(radians);
  const vertical = Math.sin(radians);
  const length = Math.abs(800 * horizontal) + Math.abs(500 * vertical);
  const gradient = context.createLinearGradient(
    800 - horizontal * length,
    500 - vertical * length,
    800 + horizontal * length,
    500 + vertical * length,
  );
  gradient.addColorStop(0, design.color);
  gradient.addColorStop(1, design.gradientEnd);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1600, 1000);
  const image = design.background && assets.images.get(design.background);
  if (image) {
    const ratio = (Math.max(1600 / image.naturalWidth, 1000 / image.naturalHeight) * design.zoom) / 100;
    const width = image.naturalWidth * ratio;
    const height = image.naturalHeight * ratio;
    context.save();
    context.filter = imageFilter(design, context.canvas.width / 1600);
    context.globalAlpha = 1 - design.overlay / 100;
    context.drawImage(
      image,
      ((1600 - width) * (1 - design.offsetX / 100)) / 2,
      ((1000 - height) * (1 - design.offsetY / 100)) / 2,
      width,
      height,
    );
    context.restore();
  }
  if (design.glow) {
    const glow = context.createRadialGradient(1152, 160, 0, 1152, 160, 880);
    glow.addColorStop(0, 'rgba(255,255,255,.28)');
    glow.addColorStop(0.45, 'rgba(255,255,255,.05)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 1600, 1000);
  }
  if (design.noise) {
    context.fillStyle = grainPattern(context);
    context.fillRect(0, 0, 1600, 1000);
  }
}

function drawText(context: Context, layer: Layer, assets: CoverAssets) {
  const characters = Array.from(layer.text);
  const middle = Math.ceil(characters.length / 2);
  const lines =
    layer.stacked && characters.length > 1
      ? [characters.slice(0, middle).join(''), characters.slice(middle).join('')]
      : layer.text.split('\n');
  const family = layer.fontData ? assets.fonts.get(layer.fontData)?.family : fonts[layer.font];
  context.font = layer.weight + ' ' + layer.fontSize + 'px ' + family;
  context.letterSpacing = layer.spacing + 'px';
  context.textAlign = 'center';
  const lineHeight = layer.fontSize * 1.1;
  const widest = Math.max(1, ...lines.map((line) => context.measureText(line).width));
  const scale = Math.min(1, layer.width / widest, layer.height / (lineHeight * lines.length));
  context.scale(scale, scale);
  context.fillStyle = layer.color;
  if (layer.glass) {
    const gradient = context.createLinearGradient(0, -lineHeight / 2, 0, lineHeight / 2);
    gradient.addColorStop(0, layer.color);
    gradient.addColorStop(0.68, layer.color + Math.round(255 - layer.strength * 1.75).toString(16));
    gradient.addColorStop(1, layer.color);
    context.fillStyle = gradient;
    context.shadowColor = 'rgba(45,24,35,.27)';
    context.shadowBlur = layer.fontSize * 0.05;
  }
  lines.forEach((line, index) => {
    const metrics = context.measureText(line);
    const center = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    context.fillText(line, 0, center + (index - (lines.length - 1) / 2) * lineHeight);
  });
}

function glassPanel(context: Context, layer: Layer, backdrop: HTMLCanvasElement) {
  const { width, height } = layer;
  context.save();
  context.clip();
  context.resetTransform();
  context.filter = 'blur(' + (layer.blur * backdrop.width) / 1600 + 'px) saturate(120%) brightness(110%)';
  context.drawImage(backdrop, 0, 0);
  context.restore();
  context.save();
  context.shadowColor = 'rgba(40,22,61,.32)';
  context.shadowBlur = width * 0.15;
  context.shadowOffsetY = height * 0.07;
  context.globalAlpha *= layer.strength / 100;
  const tint = context.createLinearGradient(-width / 2, -height / 2, width / 2, height / 2);
  tint.addColorStop(0, layer.tint + 'ef');
  tint.addColorStop(0.48, layer.tint + '77');
  tint.addColorStop(1, layer.tint + '42');
  context.fillStyle = tint;
  context.fill();
  context.strokeStyle = '#ffffffad';
  context.lineWidth = 3;
  context.stroke();
  context.restore();
}

function drawLayer(context: Context, layer: Layer, assets: CoverAssets, backdrop: HTMLCanvasElement) {
  context.translate(layer.x, layer.y);
  context.rotate((layer.rotation * Math.PI) / 180);
  context.scale(layer.scale / 100, layer.scale / 100);
  context.globalAlpha = layer.opacity / 100;
  if (layer.kind === 'text') return drawText(context, layer, assets);

  const { width, height } = layer;
  const radius = (Math.min(width, height) * layer.radius) / 200;
  context.beginPath();
  context.roundRect(-width / 2, -height / 2, width, height, radius);
  if (layer.glass) glassPanel(context, layer, backdrop);
  if (layer.kind === 'shape') {
    if (!layer.glass) {
      context.fillStyle = layer.color;
      context.fill();
    }
    return;
  }
  const image = layer.image && assets.images.get(layer.image);
  if (image) {
    if (layer.kind === 'image') {
      context.clip();
      context.filter = imageFilter(layer, context.canvas.width / 1600);
      const ratio =
        (Math.max(width / image.naturalWidth, height / image.naturalHeight) * layer.cropZoom) / 100;
      const drawWidth = image.naturalWidth * ratio;
      const drawHeight = image.naturalHeight * ratio;
      context.drawImage(
        image,
        -drawWidth / 2 + ((drawWidth - width) * layer.cropX) / 200,
        -drawHeight / 2 + ((drawHeight - height) * layer.cropY) / 200,
        drawWidth,
        drawHeight,
      );
      return;
    }
    const ratio =
      Math.min(width / image.naturalWidth, height / image.naturalHeight) * (layer.glass ? 0.74 : 1);
    context.scale(ratio, ratio);
    context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    return;
  }
  const text = glyphs.get(layer.glyph) ?? layer.text;
  context.font = layer.glyph ? '180px studio-icons' : '800 180px ' + fonts.system;
  context.textAlign = 'center';
  const metrics = context.measureText(text);
  const scale =
    (Math.min(width, height) * (layer.glass ? 0.56 : 1)) /
    Math.max(metrics.width, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent, 1);
  context.scale(scale, scale);
  context.fillStyle = layer.color;
  context.fillText(text, 0, (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
}

// Only the PSD exporter needs separate pixel buffers. Preview and raster export draw directly.
export function render(
  canvas: HTMLCanvasElement,
  design: CoverDesign,
  assets: CoverAssets,
  capture?: (context: Context, layer?: Layer) => void,
) {
  const composite = canvas.getContext('2d');
  if (!composite) throw new Error('无法绘制封面，请检查浏览器支持');
  composite.clearRect(0, 0, canvas.width, canvas.height);
  const surface = capture ? document.createElement('canvas') : canvas;
  if (capture) {
    surface.width = canvas.width;
    surface.height = canvas.height;
  }
  const context = surface.getContext('2d', { willReadFrequently: !!capture });
  if (!context) throw new Error('无法绘制封面，请检查浏览器支持');
  for (const layer of [undefined, ...design.layers]) {
    if (layer?.hidden && !capture) continue;
    if (capture) context.clearRect(0, 0, surface.width, surface.height);
    context.save();
    try {
      context.scale(canvas.width / 1600, canvas.height / 1000);
      context.imageSmoothingQuality = 'high';
      if (layer) drawLayer(context, layer, assets, canvas);
      else background(context, design, assets);
    } finally {
      context.restore();
    }
    if (capture) {
      capture(context, layer);
      if (!layer?.hidden) composite.drawImage(surface, 0, 0);
    }
  }
}
