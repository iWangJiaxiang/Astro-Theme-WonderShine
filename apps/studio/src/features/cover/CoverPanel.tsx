import { useLayoutEffect, useRef, useState } from 'react';
import { MAX_UPLOAD_SIZE } from '../../../shared/media';
import { apiTransportGeneration, errorMessage, identityEpoch } from '../../api';
import { Action, SwitchField } from '../../components/design/Controls';
import { ContentGroupSummary } from '../../components/ContentGroup';
import { ErrorNotice } from '../../components/ErrorNotice';
import FormField from '../../components/FormField';
import { Toast } from '../../components/Toast';
import { useTranslation, type Message } from '../../i18n';
import { media, setUploading, uploadCover, useMediaState } from '../../media-store';
import { drawGlass, gradients } from './coverly';
import { layouts, type CoverDesign, type Layout } from './design';
import { drawFloating, drawKeyboard } from './keyboard';
import { clearKeycaps } from './keycap';

const renderers = { keyboard: drawKeyboard, floating: drawFloating, glass: drawGlass };
const layoutOptions = Object.keys(layouts) as Layout[];
const validColor = /^#[\da-f]{6}$/i;

function initialDesign(title: string): CoverDesign {
  const text = Array.from(title.trim()).slice(0, 12);
  const middle = Math.ceil(text.length / 2);
  return {
    layout: 'keyboard',
    color: '#315ae0',
    gradientEnd: gradients[0].gradientEnd,
    angle: gradients[0].angle,
    left: text.slice(0, middle).join(''),
    right: text.slice(middle).join(''),
    wide: false,
    mark: '✦',
    glyph: '',
    scale: 100,
    rotation: 0,
    glass: true,
    zoom: 100,
  };
}

function encode(canvas: HTMLCanvasElement, format: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('无法导出封面，请重试'));
      },
      'image/' + format,
      0.94,
    );
  });
}

export interface CoverPanelProps {
  busy: boolean;
  title?: string;
  path?: string;
  onApply?(field: string, value: string): void;
  onWorking(busy: boolean): void;
  onClose?(): void;
}

export default function CoverPanel({ title, path, busy, onWorking, onApply, onClose }: CoverPanelProps) {
  const t = useTranslation();
  useMediaState();
  const canvas = useRef<HTMLCanvasElement>(null);
  const iconInput = useRef<HTMLInputElement>(null);
  const backgroundInput = useRef<HTMLInputElement>(null);
  const [design, setDesign] = useState(() => initialDesign(title?.trim() || t('封面作品')));
  const [crop, setCrop] = useState('1600 / 1000');
  const [format, setFormat] = useState('webp');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Message>('');
  const [saved, setSaved] = useState('');
  const [previewError, setPreviewError] = useState<Message>('');
  const isGlass = design.layout === 'glass';
  const valid = validColor.test(design.color) && (!isGlass || validColor.test(design.gradientEnd));
  const disabled = !valid || !!previewError || busy || loading;

  function change(patch: Partial<CoverDesign>) {
    setDesign((previous) => ({ ...previous, ...patch }));
    setSaved('');
    setError('');
  }

  // Release the lighting buffers when returning to the article or another tool.
  useLayoutEffect(() => clearKeycaps, []);

  useLayoutEffect(() => {
    if (!valid) return;
    const context = canvas.current?.getContext('2d');
    if (!context) {
      setPreviewError('无法绘制封面，请检查浏览器支持');
      return;
    }
    context.save();
    try {
      context.clearRect(0, 0, context.canvas.width, context.canvas.height);
      context.imageSmoothingQuality = 'high';
      renderers[design.layout](context, design);
      setPreviewError('');
    } catch (cause) {
      setPreviewError(errorMessage(cause));
    } finally {
      context.restore();
    }
  }, [design, valid]);

  async function chooseGlyph(glyph: string) {
    if (!glyph) {
      change({ glyph });
      return;
    }
    setLoading(true);
    try {
      await document.fonts.load('180px studio-icons');
      change({ glyph });
    } catch {
      setError('图标无法加载，请重新选择');
    } finally {
      setLoading(false);
    }
  }

  async function importImage(target: 'icon' | 'background', file: File) {
    if (file.size > MAX_UPLOAD_SIZE) {
      setError('图片超过 20 MB 预览限制');
      return;
    }
    setLoading(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      change({ [target]: image });
    } catch {
      setError('请选择支持的图片格式');
    } finally {
      URL.revokeObjectURL(url);
      setLoading(false);
    }
  }

  async function exportCover(download: boolean) {
    if (disabled || !canvas.current || media.uploading) return;
    const owner = identityEpoch.value;
    const connection = apiTransportGeneration.value;
    setError('');
    setSaved('');
    onWorking(true);
    if (!download) setUploading(true);
    try {
      const blob = await encode(canvas.current, format);
      if (!canvas.current) return;
      if (owner !== identityEpoch.value || connection !== apiTransportGeneration.value) {
        setError('连接已更换，请重试');
        return;
      }
      // Browsers without a WebP encoder fall back to PNG.
      const extension = blob.type === 'image/webp' ? 'webp' : 'png';
      if (download) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'cover.' + extension;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        return;
      }
      const cover = await uploadCover(path || '', `cover-${crypto.randomUUID()}.${extension}`, blob);
      if (!canvas.current) return;
      if (onApply) {
        onApply(cover.field, cover.value);
        onClose?.();
      } else {
        setSaved(cover.value);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      if (!download) setUploading(false);
      if (canvas.current) onWorking(false);
    }
  }

  function imageControl(target: 'icon' | 'background') {
    const input = target === 'icon' ? iconInput : backgroundInput;
    const label = target === 'icon' ? t('导入图标') : t('导入背景图');
    return (
      <div className="cover-image-control">
        <input
          hidden
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          aria-label={label}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importImage(target, file);
          }}
        />
        <Action
          icon={design[target] ? 'close' : 'upload'}
          onClick={() => {
            if (design[target]) change({ [target]: undefined });
            else input.current?.click();
          }}
        >
          {design[target] ? t(target === 'icon' ? '移除图标' : '移除背景图') : label}
        </Action>
      </div>
    );
  }

  function slider(key: 'scale' | 'rotation' | 'angle' | 'zoom', label: string, min: number, max: number) {
    const unit = key === 'scale' || key === 'zoom' ? '%' : '°';
    return (
      <label className="cover-slider">
        <span>{label}</span>
        <input
          type="range"
          min={min}
          max={max}
          value={design[key]}
          aria-label={label}
          onChange={(event) => change({ [key]: event.currentTarget.valueAsNumber })}
        />
        <output>
          {design[key]}
          {unit}
        </output>
      </label>
    );
  }

  const preset = gradients.find(
    (item) =>
      item.color === design.color && item.gradientEnd === design.gradientEnd && item.angle === design.angle,
  );
  return (
    <div className="cover-panel">
      <div className="cover-preview">
        <canvas
          ref={canvas}
          width={1600}
          height={1000}
          role="img"
          aria-label={t('封面预览')}
          style={{ aspectRatio: crop }}
        />
        <div className="cover-caption">
          <span>1600 × 1000</span>
          <label className="field">
            <select
              aria-label={t('预览裁切')}
              value={crop}
              onChange={(event) => setCrop(event.currentTarget.value)}
            >
              <option value="1600 / 1000">{t('完整封面')}</option>
              <option value="508 / 225">{t('文章卡片')}</option>
              <option value="938 / 350">{t('首页轮播')}</option>
              <option value="1 / 1">{t('方形缩略图')}</option>
            </select>
          </label>
        </div>
        {previewError && <ErrorNotice source="CoverGenerator" message={previewError} />}
      </div>
      <fieldset className="cover-controls" disabled={busy || loading}>
        <div className="cover-layouts" role="group" aria-label={t('封面模板')}>
          {layoutOptions.map((layout) => (
            <Action
              key={layout}
              tone={layout === design.layout ? 'primary' : 'secondary'}
              aria-pressed={layout === design.layout}
              onClick={() => change({ layout })}
            >
              {t(layouts[layout])}
            </Action>
          ))}
        </div>
        {isGlass && (
          <label className="field">
            {t('渐变预设')}
            <select
              value={preset?.name ?? ''}
              onChange={(event) => {
                const selected = gradients.find((item) => item.name === event.currentTarget.value);
                if (selected)
                  change({
                    color: selected.color,
                    gradientEnd: selected.gradientEnd,
                    angle: selected.angle,
                  });
              }}
            >
              <option value="" disabled>
                {t('自定义')}
              </option>
              {gradients.map((item) => (
                <option key={item.name} value={item.name}>
                  {t(item.name)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={isGlass ? 'cover-pair' : ''}>
          <FormField
            name="cover_skin"
            label="主题色"
            value={design.color}
            onChange={(color) => change({ color: String(color) })}
          />
          {isGlass && (
            <FormField
              name="end_skin"
              label="渐变结束色"
              value={design.gradientEnd}
              onChange={(value) => change({ gradientEnd: String(value) })}
            />
          )}
        </div>
        <div className="cover-pair">
          {(['left', 'right'] as const).map((side) => (
            <label key={side} className="field">
              {t(side === 'left' ? '左侧文字' : '右侧文字')}
              <input
                value={design[side]}
                maxLength={6}
                onChange={(event) => change({ [side]: event.currentTarget.value })}
              />
            </label>
          ))}
        </div>
        {title && Array.from(title.trim()).length > 12 && (
          <small className="muted">{t('已截取标题前 12 个字，可分别修改两侧文字。')}</small>
        )}
        <div className="cover-pair">
          <label className="field">
            {t('中心短字')}
            <input
              disabled={!!design.icon}
              maxLength={4}
              value={design.icon || design.glyph ? '' : design.mark}
              onChange={(event) => change({ mark: event.currentTarget.value, glyph: '' })}
            />
          </label>
          {imageControl('icon')}
        </div>
        {isGlass ? (
          <SwitchField
            label={t('玻璃效果')}
            checked={design.glass}
            onChange={(glass) => change({ glass })}
          />
        ) : (
          <SwitchField
            label={t('左右键横排')}
            checked={design.wide}
            onChange={(wide) => change({ wide })}
          />
        )}
        {slider('scale', t('图标大小'), 65, 110)}
        <details>
          <ContentGroupSummary>{t('更多调整')}</ContentGroupSummary>
          <FormField
            name="cover.icon"
            label="中心图标"
            value={design.glyph}
            disabled={!!design.icon}
            onChange={(value) => void chooseGlyph(String(value))}
          />
          {slider('rotation', t('图标旋转'), -180, 180)}
          {isGlass && (
            <>
              {slider('angle', t('渐变角度'), 0, 360)}
              {imageControl('background')}
              {design.background && slider('zoom', t('背景缩放'), 100, 250)}
            </>
          )}
        </details>
      </fieldset>
      <div className="cover-export">
        {error && <ErrorNotice source="CoverGenerator" message={error} />}
        {saved && <Toast inline>{t('已保存到媒体库：{path}', { path: saved })}</Toast>}
        <div className="cover-actions">
          <label className="field">
            <select
              aria-label={t('导出格式')}
              disabled={busy}
              value={format}
              onChange={(event) => setFormat(event.currentTarget.value)}
            >
              <option value="webp">WebP</option>
              <option value="png">PNG</option>
            </select>
          </label>
          <Action disabled={disabled || media.uploading} onClick={() => void exportCover(true)}>
            {t('下载')}
          </Action>
          <Action
            tone="primary"
            busy={busy}
            disabled={disabled || media.uploading}
            onClick={() => void exportCover(false)}
          >
            {t(onApply ? '应用到文章' : '保存到媒体库')}
          </Action>
        </div>
      </div>
    </div>
  );
}
