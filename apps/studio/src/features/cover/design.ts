import { glyphs } from '../../icons';

export const layouts = {
  keyboard: '满版反白',
  floating: '三键悬浮',
  glass: '玻璃渐变',
};

export type Layout = keyof typeof layouts;

export interface CoverDesign {
  layout: Layout;
  color: string;
  gradientEnd: string;
  angle: number;
  left: string;
  right: string;
  wide: boolean;
  mark: string;
  glyph: string;
  icon?: HTMLImageElement;
  scale: number;
  rotation: number;
  glass: boolean;
  background?: HTMLImageElement;
  zoom: number;
}

export const fontFamily =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Heiti SC", "Noto Sans CJK JP", sans-serif';

export function drawMark(
  context: CanvasRenderingContext2D,
  design: CoverDesign,
  size: number,
  ink: string,
) {
  context.save();
  context.rotate((design.rotation * Math.PI) / 180);
  const extent = (size * design.scale) / 100;
  if (design.icon) {
    const { naturalWidth, naturalHeight } = design.icon;
    const ratio = extent / Math.max(naturalWidth, naturalHeight);
    if (design.layout === 'floating') {
      const backing = extent * 1.17;
      context.fillStyle = '#fffef6';
      context.beginPath();
      context.roundRect(-backing / 2, -backing / 2, backing, backing, backing * 0.18);
      context.fill();
    }
    context.scale(ratio, ratio);
    context.drawImage(design.icon, -naturalWidth / 2, -naturalHeight / 2, naturalWidth, naturalHeight);
  } else {
    const text = glyphs.get(design.glyph) ?? design.mark;
    context.font = design.glyph ? '180px studio-icons' : '800 180px ' + fontFamily;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    const metrics = context.measureText(text);
    const ratio =
      extent /
      Math.max(metrics.width, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent, 1);
    context.scale(ratio, ratio);
    context.fillStyle = ink;
    context.fillText(text, 0, (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
  }
  context.restore();
}
