// Adapted from Coverly's cover-exporter.ts (MIT). Load document encoders only on download.
import { render, type CoverAssets } from './coverly';
import { layerNames, type CoverDesign } from './design';
import { projectFile } from './projects';
import { t } from '../../i18n';

export function download(blob: Blob, extension: string, projectName?: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  const label = Array.from(projectName?.trim() || '').slice(0, 32).join('').replace(/[^\p{L}\p{N}_-]+/gu, '-');
  link.download = label ? `cover-${label}.${extension}` : 'cover.' + extension;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export async function encode(design: CoverDesign, assets: CoverAssets, format: string, scale: number) {
  if (format === 'json') return { blob: projectFile(design), extension: 'coverly.json' };
  const canvas = document.createElement('canvas');
  canvas.width = 1600 * scale;
  canvas.height = 1000 * scale;
  if (format === 'psd') {
    const { writePsd } = await import('ag-psd');
    // ag-psd writes the first layer at the bottom, matching the canvas draw order.
    const children: import('ag-psd').Layer[] = [];
    render(canvas, design, assets, (context, layer) => {
      children.push({
        name: layer ? layer.name || layer.text || t(layerNames[layer.kind]) : t('背景'),
        hidden: layer?.hidden,
        imageData: context.getImageData(0, 0, canvas.width, canvas.height),
      });
    });
    const bytes = writePsd(
      { width: canvas.width, height: canvas.height, canvas, children },
      { trimImageData: true },
    );
    return { blob: new Blob([bytes], { type: 'image/vnd.adobe.photoshop' }), extension: format };
  }
  render(canvas, design, assets);
  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'px',
      format: [canvas.width, canvas.height],
      hotfixes: ['px_scaling'],
    });
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height, undefined, 'FAST');
    return { blob: pdf.output('blob'), extension: format };
  }
  if (format === 'jpeg' && design.transparent) {
    const context = canvas.getContext('2d')!;
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('无法导出封面，请重试'));
      },
      'image/' + format,
      0.94,
    );
  });
  const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png';
  return { blob, extension };
}
