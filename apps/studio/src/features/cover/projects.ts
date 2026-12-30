// Coverly v1 maps two title runs and one material onto the Studio layer stack.
// The extra Studio data preserves arbitrary layers, including fonts, on a round trip.
import { getMany, setMany, delMany, keys, createStore } from 'idb-keyval';
import { z } from 'zod';
import { designSchema, template, type CoverDesign } from './design';

export function projectFile(design: CoverDesign) {
  const left = design.layers.find((layer) => layer.id === 'left' || layer.id === 'title');
  const right = design.layers.find((layer) => layer.id === 'right');
  const icon = design.layers.find((layer) => layer.id === 'mark');
  const title = (left?.text ?? '') + (right?.text ?? '');
  const project = {
    version: 1,
    width: 1600,
    height: 1000,
    name: design.projectName?.trim() || title,
    title,
    titleLeft: left?.text || '',
    titleRight: right?.text || '',
    backgroundStart: design.color,
    backgroundEnd: design.gradientEnd,
    gradientAngle: design.angle,
    backgroundImageData: design.background || '',
    backgroundImageZoom: design.zoom / 100,
    backgroundImagePositionX: design.offsetX / 100,
    backgroundImagePositionY: design.offsetY / 100,
    backgroundImageBrightness: design.brightness,
    backgroundImageSaturation: design.saturation,
    backgroundImageBlur: design.blur,
    backgroundGradientOverlay: design.overlay,
    glow: design.glow,
    noise: design.noise,
    transparent: design.transparent,
    fontSize: left?.fontSize,
    fontWeight: left?.weight,
    textColor: left?.color,
    textOpacity: (left?.opacity ?? 100) / 100,
    letterSpacing: left?.spacing,
    titleGlassEnabled: left?.glass,
    textX: 800,
    textY: left?.y ?? 500,
    iconX: icon?.x ?? 800,
    iconY: icon?.y ?? 500,
    iconData: icon?.image || '',
    iconRotation: icon?.rotation,
    iconScale: (icon?.scale ?? 100) / 100,
    glassSize: icon?.width,
    glassTint: icon?.tint,
    glassOpacity: icon?.strength,
    glassEnabled: !!icon?.glass,
    glassShape: icon?.radius === 100 ? 'circle' : 'rounded',
    blur: icon?.blur,
    materialScale: 1,
  };
  return new Blob([JSON.stringify({ app: 'Coverly', project, studio: design })], {
    type: 'application/json',
  });
}

const coverlyProject = z
  .object({
    width: z.number().positive(),
    height: z.number().positive(),
    title: z.string(),
  })
  .catchall(z.unknown());

export function readProject(source: string): CoverDesign {
  const data = JSON.parse(source);
  const name = (data?.project ?? data)?.name;
  const projectName = typeof name === 'string' ? name.trim().slice(0, 100) : undefined;
  if (data?.studio) {
    const design = designSchema.parse(data.studio);
    return { ...design, projectName: design.projectName?.trim() || projectName };
  }
  const project = coverlyProject.parse(data?.project ?? data);
  const design = template('glass', project.title);
  const scaleX = 1600 / project.width;
  const scaleY = 1000 / project.height;
  const scale = Math.min(scaleX, scaleY);
  const [left, right, icon] = design.layers;
  const embedded = (value: unknown) =>
    typeof value === 'string' && value.startsWith('data:image/') ? value : undefined;
  for (const layer of [left, right]) {
    const side = layer === left ? project.titleLeft : project.titleRight;
    layer.text = typeof side === 'string' ? side : layer.text;
    layer.x += Math.round(Number(project.textX ?? project.width / 2) * scaleX - 800);
    layer.y = Math.round(Number(project.textY ?? project.height / 2) * scaleY);
    layer.fontSize = Math.round(Number(project.fontSize ?? 130) * scale);
    layer.weight = Number(project.fontWeight ?? 400);
    layer.spacing = Number(project.letterSpacing ?? 0);
    layer.opacity = Math.round(Number(project.textOpacity ?? 1) * 100);
    layer.glass = project.titleGlassEnabled !== false;
    layer.color = String(project.textColor ?? '#ffffff');
  }
  icon.image = embedded(project.iconData);
  icon.x = Math.round(Number(project.iconX ?? project.width / 2) * scaleX);
  icon.y = Math.round(Number(project.iconY ?? project.height / 2) * scaleY);
  icon.rotation = (((Number(project.iconRotation ?? 0) % 360) + 540) % 360) - 180;
  icon.width = icon.height = Math.round(Number(project.glassSize ?? 155) * scale);
  icon.scale = Math.round(Number(project.iconScale ?? 1) * 100);
  icon.glass = project.glassEnabled !== false;
  icon.tint = String(project.glassTint ?? '#ffffff');
  icon.strength = Number(project.glassOpacity ?? 80);
  icon.blur = Number(project.blur ?? 10);
  if (project.glassShape === 'circle') icon.radius = 100;
  return designSchema.parse({
    ...design,
    projectName,
    color: project.backgroundStart ?? design.color,
    gradientEnd: project.backgroundEnd ?? design.gradientEnd,
    angle: project.gradientAngle ?? design.angle,
    background: embedded(project.backgroundImageData),
    zoom: Math.round(Number(project.backgroundImageZoom ?? 1) * 100),
    offsetX: Math.round(Number(project.backgroundImagePositionX ?? 0) * 100),
    offsetY: Math.round(Number(project.backgroundImagePositionY ?? 0) * 100),
    brightness: project.backgroundImageBrightness ?? 100,
    saturation: project.backgroundImageSaturation ?? 100,
    blur: project.backgroundImageBlur ?? 0,
    overlay: project.backgroundGradientOverlay ?? 18,
    glow: project.glow ?? true,
    noise: project.noise ?? false,
    transparent: project.transparent ?? false,
  });
}

export interface ProjectInfo {
  id: string;
  name: string;
  archived: boolean;
  updated: number;
  layerCount?: number;
}

// Keep large embedded images out of the project picker and out of localStorage.
const store = createStore('studio-cover-projects', 'projects');

export function coverLibrary(scope: string) {
  const prefix = JSON.stringify(scope) + '/';
  return {
    async list() {
      const names = (await keys<string>(store)).filter((key) => key.startsWith(prefix + 'info/'));
      const items = await getMany<ProjectInfo>(names, store);
      return items.filter((item) => !!item).sort((first, second) => second.updated - first.updated);
    },
    async read(id: string) {
      // Projects saved before names became part of the design keep them in the index.
      const [stored, info] = await getMany([prefix + 'data/' + id, prefix + 'info/' + id], store);
      const design = designSchema.parse(stored);
      const name = typeof info?.name === 'string' ? info.name.slice(0, 100) : undefined;
      return { ...design, projectName: name ?? design.projectName };
    },
    async save(info: ProjectInfo, design?: CoverDesign) {
      const summary = design ? { ...info, layerCount: design.layers.length } : info;
      const entries: [string, ProjectInfo | CoverDesign][] = [[prefix + 'info/' + info.id, summary]];
      if (design) entries.push([prefix + 'data/' + info.id, design]);
      await setMany(entries, store);
    },
    async remove(id: string) {
      await delMany([prefix + 'info/' + id, prefix + 'data/' + id], store);
    },
  };
}
