// Keycap lighting from 嘉祥机械键盘封面模板. The two layouts share the
// same mould. Cache its lighting separately so recoloring needs no geometry work.
const logicalSize = 336;
const scale = 1.5;
const resolution = logicalSize * scale;
const lighting = new Map<boolean, Float32Array>();
const surfaces = new Map<boolean, { color: string; canvas: HTMLCanvasElement }>();

export function clearKeycaps() {
  lighting.clear();
  surfaces.clear();
}

export function rgb(hex: string) {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
}

export function mix(color: string, target: string, amount: number) {
  const end = rgb(target);
  const channels = rgb(color).map((value, index) => Math.round(value * (1 - amount) + end[index] * amount));
  return '#' + channels.map((value) => value.toString(16).padStart(2, '0')).join('');
}

function keyLighting(colored: boolean) {
  const cached = lighting.get(colored);
  if (cached) return cached;
  const components = new Float32Array(resolution * resolution * 5);
  const square = (value: number) => value * value;
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  function smoothStep(value: number) {
    const amount = clamp(value);
    return (3 - 2 * amount) * amount * amount;
  }
  const gaussian = (x: number) => Math.exp(-x * x);
  const roundedBoxDistance = (x: number, y: number, radius: number) =>
    Math.min(0, Math.max(x, y)) + Math.sqrt(square(Math.max(x, 0)) + square(Math.max(y, 0))) - radius;
  let seed = 10109;
  for (let row = 0; row < resolution; row++) {
    const y = (row + 0.5) / scale - logicalSize / 2,
      faceY = y + 19;
    for (let column = 0; column < resolution; column++) {
      const x = (column + 0.5) / scale - logicalSize / 2,
        absoluteX = Math.abs(x);
      const outerDistance = roundedBoxDistance(absoluteX - 115, Math.abs(y - 1) - 114, 39);
      if (outerDistance > 0.45) continue;
      const faceDistance = roundedBoxDistance(absoluteX - 99, Math.abs(faceY) - 95, 34);
      const depth = clamp(faceDistance / (Math.max(0, faceDistance) - Math.min(outerDistance, -0.01)));
      let normalX = Math.max(0, absoluteX - 99 - 16 * depth) * Math.sign(x);
      let normalY =
        Math.max(0, Math.abs(faceY - 20 * depth) - 95 - 19 * depth) * Math.sign(faceY - 20 * depth);
      const length = Math.sqrt(normalX * normalX + normalY * normalY) || 1;
      normalX /= length;
      normalY /= length;
      const horizontal = x / 133,
        vertical = faceY / 129;
      const side = smoothStep((faceDistance + 2) / 7.2);
      const incidence = 0.77 * normalX + 0.63 * normalY;
      const front = Math.max(0, normalY);
      const darkSide = Math.max(0, normalX);
      const keyLight = clamp(-incidence * 1.65);
      const edge = smoothStep((outerDistance + 6.5) / 7);
      // Matte top, shallow scoop, wide softbox.
      const faceShadow =
        0.026 +
        0.02 * gaussian((x + 93) * 0.016) +
        0.037 * gaussian((faceY + 115) / 68) +
        0.036 * gaussian((faceDistance + 11) / 8) -
        0.023 * vertical -
        0.004 * horizontal;
      const faceLight =
        0.019 +
        0.053 * gaussian((x - 74) / 72) +
        0.05 * gaussian((faceY - 95) / 40) +
        0.026 * gaussian((x + faceY + 8) / 75);
      const midRim = gaussian((faceDistance - 1.5) / 3.4);
      const innerLip = gaussian((faceDistance + 3) / 2.7);
      // Sidewalls are tapered and the bottom front lip turns under.
      const shank =
        0.057 +
        0.232 * darkSide +
        0.036 * front +
        0.14 * depth -
        0.134 * keyLight +
        0.268 * edge +
        0.06 * gaussian((normalX - 0.9) / 0.12) * front +
        0.04 * gaussian((normalY - 0.78) / 0.12) * darkSide;
      const skirtLight =
        0.2 * keyLight +
        0.026 * front +
        0.23 * gaussian((normalX + 0.77) / 0.13) * front +
        0.104 * gaussian((normalX - 0.65) / 0.17) * front +
        0.054 * gaussian((outerDistance + 7) / 2.5);
      const glint =
        keyLight * (0.33 * midRim + 0.36 * gaussian((faceDistance - 0.2) / 1.08)) +
        0.06 * innerLip +
        0.22 * gaussian((normalX + 0.61) / 0.115) * front * side * (1 - edge) +
        0.052 * gaussian((normalX - 0.34) / 0.16) * front * side +
        0.1 * gaussian((outerDistance + 3.4) / 1.18) +
        0.076 * gaussian((incidence - 0.32) / 0.27) * midRim;
      let light = clamp(faceLight * (1 - side) + skirtLight * side + glint);
      let shadow = clamp(faceShadow * (1 - side) + shank * side + 0.046 * midRim * clamp(incidence));
      if (!colored) {
        light = clamp(light + 0.28 * keyLight * midRim);
        shadow *= 0.86;
      }
      const offset = 5 * (row * resolution + column);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = ((seed >>> 16) / 65535 - 0.5) * (colored ? 7.6 : 6.5);

      // Store the contributions of the face, rim, shadow and reflected light.
      const diffuse = (1 - shadow) * (1 - light);
      components[offset] = diffuse * (1 - side);
      components[offset + 1] = diffuse * side;
      components[offset + 2] = shadow * (1 - light);
      components[offset + 3] = grain;
      components[offset + 4] = 255 * clamp(0.5 - outerDistance * scale);
    }
  }
  lighting.set(colored, components);
  return components;
}

export function keycap(color: string, colored: boolean) {
  const cached = surfaces.get(colored);
  if (cached?.color === color) return cached.canvas;
  const canvas = cached?.canvas ?? document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d')!;
  const surface = context.createImageData(resolution, resolution);
  const pixels = surface.data;
  const base = rgb(colored ? color : '#F8F4EA');
  const rim = rgb(colored ? mix(color, '#0A102A', 0.25) : mix('#DFD7C9', color, 0.086));
  const dark = rgb(mix(color, '#151327', 0.63));
  const components = keyLighting(colored);
  for (let offset = 0, pixel = 0; pixel < pixels.length; offset += 5, pixel += 4) {
    const face = components[offset];
    const side = components[offset + 1];
    const shadow = components[offset + 2];
    const grain = components[offset + 3];
    if (!components[offset + 4]) continue;
    const highlight = 255 * (1 - face - side - shadow) + grain;
    for (let channel = 0; channel < 3; channel++) {
      pixels[pixel + channel] =
        face * base[channel] + side * rim[channel] + shadow * dark[channel] + highlight;
    }
    pixels[pixel + 3] = components[offset + 4];
  }
  context.putImageData(surface, 0, 0);
  surfaces.set(colored, { color, canvas });
  return canvas;
}
