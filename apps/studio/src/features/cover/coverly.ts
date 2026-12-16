// Adapted from Mystic-Stars/Coverly, src/lib/cover-types.ts and cover-renderer.ts
// (44c1f09, MIT, see Coverly.LICENSE). Work at Studio's full export resolution.
import { drawMark, fontFamily, type CoverDesign } from './design';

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

export function drawGlass(context: CanvasRenderingContext2D, design: CoverDesign) {
  const { width, height } = context.canvas;
  const centerX = width / 2;
  const centerY = height / 2;
  const radians = (design.angle * Math.PI) / 180;
  const horizontal = Math.cos(radians);
  const vertical = Math.sin(radians);
  const length = Math.abs(centerX * horizontal) + Math.abs(centerY * vertical);
  const gradient = context.createLinearGradient(
    centerX - horizontal * length,
    centerY - vertical * length,
    centerX + horizontal * length,
    centerY + vertical * length,
  );
  gradient.addColorStop(0, design.color);
  gradient.addColorStop(1, design.gradientEnd);
  if (design.background) {
    const { naturalWidth, naturalHeight } = design.background;
    const scale = (Math.max(width / naturalWidth, height / naturalHeight) * design.zoom) / 100;
    const drawWidth = naturalWidth * scale;
    const drawHeight = naturalHeight * scale;
    context.drawImage(
      design.background,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    context.globalAlpha = 0.35;
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 1;
  const glow = context.createRadialGradient(
    width * 0.72,
    height * 0.16,
    0,
    width * 0.72,
    height * 0.16,
    width * 0.55,
  );
  glow.addColorStop(0, 'rgba(255,255,255,.28)');
  glow.addColorStop(0.45, 'rgba(255,255,255,.05)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);

  context.translate(centerX, centerY);
  // Fit both halves at the same font size. Canvas maxWidth alone squeezes
  // one half of a long title more than the other.
  const size = 332;
  const edge = size / 2 + 24;
  const available = centerX - edge - 64;
  const maxFontSize = 228;
  context.font = '800 ' + maxFontSize + 'px ' + fontFamily;
  const widest = Math.max(context.measureText(design.left).width, context.measureText(design.right).width);
  const fontSize = maxFontSize * Math.min(1, available / Math.max(1, widest));
  const textGlass = context.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.55);
  textGlass.addColorStop(0, 'rgba(255,255,255,.98)');
  textGlass.addColorStop(0.3, 'rgba(255,255,255,.87)');
  textGlass.addColorStop(0.68, 'rgba(255,255,255,.54)');
  textGlass.addColorStop(1, 'rgba(255,255,255,.9)');
  context.save();
  context.fillStyle = design.glass ? textGlass : '#ffffff';
  context.textBaseline = 'middle';
  context.font = '800 ' + fontSize + 'px ' + fontFamily;
  context.shadowColor = 'rgba(45,24,35,.2)';
  context.shadowBlur = fontSize * 0.05;
  context.shadowOffsetY = fontSize * 0.025;
  context.textAlign = 'right';
  context.fillText(design.left, -edge, 0, available);
  context.textAlign = 'left';
  context.fillText(design.right, edge, 0, available);
  context.restore();

  if (design.glass) {
    const radius = size / 2;
    context.save();
    context.beginPath();
    context.roundRect(-radius, -radius, size, size, 72);
    // Draw the text and background beneath the lens back through its clip.
    context.save();
    context.clip();
    context.filter = 'blur(15px) saturate(80%) brightness(110%)';
    context.drawImage(
      context.canvas,
      centerX - radius + 10,
      centerY - radius + 5,
      size - 20,
      size - 20,
      -radius - 10,
      -radius - 10,
      size + 20,
      size + 20,
    );
    context.restore();
    context.shadowColor = 'rgba(75,35,35,.28)';
    context.shadowBlur = size * 0.2;
    context.shadowOffsetY = size * 0.08;
    const tint = context.createLinearGradient(-radius, -radius, radius, radius);
    tint.addColorStop(0, 'rgba(255,255,255,.56)');
    tint.addColorStop(0.48, 'rgba(244,240,255,.32)');
    tint.addColorStop(1, 'rgba(225,230,255,.24)');
    context.fillStyle = tint;
    context.fill();
    context.shadowColor = 'transparent';
    const shine = context.createRadialGradient(
      -size * 0.25,
      -size * 0.38,
      0,
      -size * 0.22,
      -size * 0.32,
      size * 0.72,
    );
    shine.addColorStop(0, 'rgba(255,255,255,.45)');
    shine.addColorStop(0.36, 'rgba(255,255,255,.035)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = shine;
    context.fill();
    context.restore();
  }
  drawMark(context, design, size * 0.56, '#ffffff');
}
