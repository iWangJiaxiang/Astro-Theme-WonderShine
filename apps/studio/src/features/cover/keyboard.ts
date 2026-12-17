// Layouts A and C from 嘉祥机械键盘封面模板, in the original 1600 × 1000 coordinate space.
import { fonts, type CoverDesign } from './design';
import { keycap, mix } from './keycap';

type Context = CanvasRenderingContext2D;

function letter(context: Context, text: string, baseline: number, size: number, width: number, ink: string) {
  context.font = '800 ' + size + 'px ' + fonts.system;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  const metrics = context.measureText(text);
  context.fillStyle = ink;
  context.fillText(
    text,
    0,
    baseline + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    width,
  );
}

function indicator(context: Context, shade: string, floating: boolean) {
  function strip(width: number, top: number, height: number, color: string) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(-width / 2, top, width, height, height / 2);
    context.fill();
  }
  strip(floating ? 52 : 58, floating ? 125 : 123, floating ? 10 : 11, shade);
  context.save();
  context.shadowColor = floating ? '#FF9226' : '#ff7d22';
  context.shadowBlur = floating ? 9 : 10;
  if (floating) strip(48, 127, 6, '#FFA525');
  else strip(52, 125, 7, '#ff8927');
  context.restore();
  if (floating) strip(44, 127.7, 2.7, '#FFE893');
  else strip(48, 126, 2.7, '#fff098');
}

export function drawKeyboard(context: Context, design: CoverDesign) {
  const { color } = design;
  const dark = mix(color, '#090920', 0.71);
  const shell = mix(color, '#00041b', 0.06);
  const normal = keycap(shell, true);
  const center = keycap(color, false);
  const gradient = context.createLinearGradient(205, 0, 1360, 1000);
  gradient.addColorStop(0, mix(color, '#050714', 0.42));
  gradient.addColorStop(0.58, dark);
  gradient.addColorStop(1, mix(dark, '#050517', 0.25));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1600, 1000);
  context.translate(800, 500);
  context.rotate(-0.112);

  function drawKey(column: number, row: number) {
    const primary = column === 0 && row === 0;
    context.save();
    context.translate(column * 443, row * 428 - (primary ? 7 : 0));
    context.scale(1.38, 1.33);
    context.save();
    context.shadowColor = '#060614ba';
    context.shadowOffsetX = 6;
    context.shadowOffsetY = 14;
    context.shadowBlur = 21;
    context.fillStyle = dark;
    context.beginPath();
    context.roundRect(-151, -144, 302, 300, 38);
    context.fill();
    context.restore();
    context.drawImage(primary ? center : normal, -168, -168, 336, 336);
    if (primary) {
      indicator(context, dark, false);
    } else if (row && Math.abs(column) < 2) {
      const symbols = row < 0 ? ['⌘', '↑', '+'] : ['−', '↓', '='];
      letter(context, symbols[column + 1], -17, 77, 159, '#fffef66b');
    }
    context.restore();
  }

  for (let row = -1; row <= 1; row++) {
    for (let column = -2; column <= 2; column++) {
      if (column || row) drawKey(column, row);
    }
  }
  drawKey(0, 0);
}

export function drawFloating(context: Context, design: CoverDesign) {
  const { color } = design;
  const shade = mix(color, '#07081F', 0.73);
  context.fillStyle = color;
  context.fillRect(0, 0, 1600, 1000);
  context.translate(800, 500);
  context.rotate(-Math.PI / 30);

  function shadow(offsetX: number, offsetY: number, blur: number, alpha: string, inset: number) {
    context.shadowColor = shade + alpha;
    context.shadowOffsetX = offsetX;
    context.shadowOffsetY = offsetY;
    context.shadowBlur = blur;
    context.fillStyle = shade;
    context.beginPath();
    context.roundRect(-154 + inset, -152 + inset, 308 - 2 * inset, 306 - 2 * inset, 40);
    context.fill();
  }
  for (const column of [-1, 0, 1]) {
    context.save();
    context.translate(column * 326, column ? 4 : -5);
    shadow(13, 39, 37, '73', 9);
    shadow(8, 21, 20, '79', 5);
    shadow(3, 9, 7, '88', 3);
    context.restore();
  }
  for (const column of [-1, 1, 0]) {
    context.save();
    context.translate(column * 326, column ? 4 : -5);
    context.drawImage(keycap(color, column === 0), -168, -168, 336, 336);
    if (!column) indicator(context, shade, true);
    context.restore();
  }
}
