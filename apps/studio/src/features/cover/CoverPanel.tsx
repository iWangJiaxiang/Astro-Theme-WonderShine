import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isSection } from '../../../shared/library';
import { MAX_UPLOAD_SIZE, mediaFilenameError } from '../../../shared/media';
import { apiTransportGeneration, errorMessage, identityEpoch } from '../../api';
import { Action } from '../../components/design/Controls';
import { ErrorNotice } from '../../components/ErrorNotice';
import { Toast } from '../../components/Toast';
import { useTranslation, type Message } from '../../i18n';
import { media, newArticleMedia, setUploading, uploadCover, useMediaState } from '../../media-store';
import { CoverAssets } from './coverly';
import {
  coverTitle,
  layerNames,
  makeLayer,
  maxLayers,
  template,
  type CoverDesign,
  type Layer,
  type Layout,
} from './design';
import { clearKeycaps } from './keycap';
import { encode, download } from './exporter';
import { readProject } from './projects';
import { CanvasEditor } from './CanvasEditor';
import { Projects } from './ProjectLibrary';
import { Background, Inspector } from './Inspector';
import { Templates } from './Templates';

const tabs = ['模板', '图层', '背景', '封面项目'] as const;
const accept = {
  project: 'application/json,.json',
  font: '.ttf,.otf,.woff,.woff2',
  image: 'image/png,image/jpeg,image/webp,image/svg+xml,image/avif,image/gif',
};
type InputKind = keyof typeof accept | 'background' | 'icon' | 'replace';
const validColor = /^#[\da-f]{6}$/i;
const documentFormats = ['pdf', 'psd', 'json'];
function dataURL(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export interface CoverPanelProps {
  busy: boolean;
  title?: string;
  path?: string;
  publicCover?: boolean;
  applyLabel?: string;
  onApply?(field: string, value: string): void;
  onWorking(busy: boolean): void;
  onClose?(): void;
}

export default function CoverPanel({
  title,
  path,
  publicCover,
  applyLabel,
  busy,
  onWorking,
  onApply,
  onClose,
}: CoverPanelProps) {
  const t = useTranslation();
  const article = useContext(newArticleMedia);
  useMediaState();
  const name = title?.trim() || t('封面作品');
  const [assets] = useState(() => new CoverAssets());
  const [design, setDesign] = useState<CoverDesign>(() => ({
    ...template('keyboard', Array.from(name).slice(0, 12).join('')),
    projectName: name.slice(0, 100),
  }));
  const [tab, setTab] = useState<(typeof tabs)[number]>('模板');
  const [selectedId, setSelected] = useState('');
  const [format, setFormat] = useState('webp');
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Message>('');
  const [saved, setSaved] = useState('');
  const [publicName, setPublicName] = useState('');
  const publicStem = onApply ? '' : publicName.trim().replace(/\.(webp|png|jpe?g)$/i, '');
  const imageExtension = documentFormats.includes(format) ? 'webp' : format === 'jpeg' ? 'jpg' : format;
  const nameError = !onApply && publicName.trim()
    ? mediaFilenameError(publicStem ? publicStem + '.' + imageExtension : '')
    : undefined;
  const [previewError, setPreviewError] = useState('');
  const [storageError, setStorageError] = useState('');
  const [edited, setEdited] = useState(false);
  const [resumeHost, setResumeHost] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastControl = useRef<HTMLElement | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const redoButton = useRef<HTMLButtonElement>(null);
  const target = useRef<InputKind>('image');
  const history = useRef({ past: [] as CoverDesign[], future: [] as CoverDesign[], group: '' });
  const savedSelection = useRef(new WeakMap<CoverDesign, string>());
  const valid =
    validColor.test(design.color) &&
    validColor.test(design.gradientEnd) &&
    design.layers.every((layer) => validColor.test(layer.color) && validColor.test(layer.tint));
  const disabled = !valid || !!previewError || busy || loading;
  const full = design.layers.length >= maxLayers;
  const active = design.layers.findIndex((layer) => layer.id === selectedId);
  const selected = design.layers[active];
  const section = !!path && isSection({ path });

  useLayoutEffect(() => {
    if (busy || loading || !lastControl.current) return;
    // The browser blurs controls when their fieldset becomes disabled. Keep
    // subsequent undo and redo commands inside the active cover editor.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const previous = lastControl.current;
      const target = [previous, undoButton.current, redoButton.current].find(control =>
        control?.isConnected && !control.matches(':disabled') && control.getClientRects().length,
      );
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [busy, loading, design]);

  useEffect(
    () => () => {
      clearKeycaps();
      assets.release();
    },
    [assets],
  );

  function show(next: CoverDesign) {
    assets.retain([...history.current.past, ...history.current.future, next]);
    setDesign(next);
    setSaved('');
    setError('');
    setEdited(true);
  }
  function change(patch: Partial<CoverDesign>, group = '') {
    const state = history.current;
    if (!group || state.group !== group) {
      savedSelection.current.set(design, selectedId);
      state.past.push(design);
      if (state.past.length > 45) state.past.shift();
    }
    state.group = group;
    state.future = [];
    show({ ...design, ...patch });
  }
  function finish() {
    history.current.group = '';
  }
  function navigateHistory(redo: boolean) {
    const { past, future } = history.current;
    const next = (redo ? future : past).pop();
    if (!next) return;
    finish();
    savedSelection.current.set(design, selectedId);
    (redo ? past : future).push(design);
    show(next);
    setSelected(savedSelection.current.get(next) ?? '');
  }
  function select(id: string) {
    finish();
    setSelected(id);
    setTab(id ? '图层' : '背景');
  }
  function edit(layer: Layer, patch: Partial<Layer>, group?: string) {
    const layers = design.layers.map((item) => (item.id === layer.id ? { ...item, ...patch } : item));
    change({ layers }, group && layer.id + ':' + group);
  }
  function add(layer: Layer) {
    if (full) return;
    change({ layers: [...design.layers, layer] });
    select(layer.id);
  }
  function duplicateLayer() {
    if (!selected || full) return;
    add({
      ...selected,
      id: crypto.randomUUID(),
      locked: false,
      hidden: false,
      x: Math.min(1600, selected.x + 40),
      y: Math.min(1000, selected.y + 40),
    });
  }
  function deleteLayer() {
    if (!selected || selected.locked) return;
    change({ layers: design.layers.filter(layer => layer.id !== selectedId) });
    setSelected('');
  }
  function reorder(direction: number) {
    const layers = [...design.layers];
    layers.splice(active, 1);
    layers.splice(active + direction, 0, selected);
    change({ layers });
  }
  function choose(layout: Layout) {
    if (layout === design.layout) return;
    const { left, right, title } = coverTitle(design);
    const text = left || right ? title : name;
    const next = template(layout, Array.from(text).slice(0, 512).join(''));
    const mark = design.layers.find((layer) => layer.id === 'mark');
    const replacement = next.layers.find((layer) => layer.id === 'mark');
    if (mark && replacement && (mark.image || mark.glyph || !['✦', '✴', '✳', '♫'].includes(mark.text))) {
      replacement.image = mark.image;
      replacement.glyph = mark.glyph;
      replacement.text = mark.text;
    }
    change(next);
    setSelected('');
  }
  async function load(next: CoverDesign) {
    setLoading(true);
    try {
      await assets.load(next);
      if (!input.current) {
        assets.release();
        return;
      }
      change(next);
    } catch {
      setError('素材加载失败，请检查图片或字体。');
    } finally {
      setLoading(false);
    }
  }
  function browse(kind: InputKind) {
    target.current = kind;
    const field = input.current!;
    field.accept = kind === 'project' ? accept.project : kind === 'font' ? accept.font : accept.image;
    field.click();
  }
  async function importFile(file: File) {
    const kind = target.current;
    if (file.size > (kind === 'project' ? 128 * 1024 * 1024 : MAX_UPLOAD_SIZE)) {
      setError(kind === 'project' ? '项目文件超过 128 MB' : '单个素材不能超过 20 MB');
      return;
    }
    setLoading(true);
    try {
      if (kind === 'project') {
        await load(readProject(await file.text()));
        return;
      }
      const data = await dataURL(file);
      if (!input.current) return;
      if (kind === 'background') {
        await load({ ...design, background: data });
      } else if (kind === 'image') {
        const layer = makeLayer('image', { image: data, name: file.name.slice(0, 100), radius: 0 });
        await assets.load({ ...design, layers: [layer] });
        const image = assets.images.get(data)!;
        const scale = Math.min(850 / image.naturalWidth, 650 / image.naturalHeight);
        layer.width = Math.max(1, Math.round(image.naturalWidth * scale));
        layer.height = Math.max(1, Math.round(image.naturalHeight * scale));
        add(layer);
      } else {
        const patch = kind === 'font' ? { fontData: data } : { image: data };
        await load({
          ...design,
          layers: design.layers.map((layer) => (layer.id === selectedId ? { ...layer, ...patch } : layer)),
        });
      }
    } catch {
      setError(
        kind === 'project'
          ? '无法读取项目，请选择有效的封面 JSON 文件。'
          : '素材加载失败，请检查图片或字体。',
      );
    } finally {
      setLoading(false);
    }
  }

  async function exportCover(save: boolean) {
    if (disabled || media.uploading || (save && nameError)) return;
    const owner = identityEpoch.value;
    const connection = apiTransportGeneration.value;
    setError('');
    setSaved('');
    onWorking(true);
    if (save) setUploading(true);
    try {
      const output = save && documentFormats.includes(format) ? 'webp' : format;
      const { blob, extension } = await encode(
        design,
        assets,
        output,
        format === 'psd' || format === 'json' ? 1 : scale,
      );
      if (!input.current) return;
      if (owner !== identityEpoch.value || connection !== apiTransportGeneration.value) {
        setError('连接已更换，请重试');
        return;
      }
      if (!save) return download(blob, extension, design.projectName);
      const destination = publicCover || section ? '' : path || '';
      const filename = (publicStem || 'cover-' + crypto.randomUUID()) + '.' + extension;
      const cover = await uploadCover(destination, filename, blob, article?.path);
      if (!input.current) return;
      if (onApply) {
        onApply(section && !publicCover ? 'extra.cover' : cover.field, cover.value);
        onClose?.();
      } else {
        setSaved(cover.value);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      if (save) setUploading(false);
      if (input.current) onWorking(false);
    }
  }

  const quickText = design.layers.filter(
    (layer) => ['left', 'right', 'title'].includes(layer.id) && layer.kind === 'text',
  );
  return (
    <div
      className="cover-panel"
      onFocusCapture={event => {
        if (event.target instanceof HTMLElement) lastControl.current = event.target;
      }}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || busy || loading) return;
        if ((event.target as HTMLElement).matches('input,textarea')) return;
        event.preventDefault();
        event.stopPropagation();
        navigateHistory(event.shiftKey);
      }}
    >
      <input
        ref={input}
        hidden
        type="file"
        aria-label={t('导入素材')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void importFile(file);
        }}
      />
      <div className="cover-preview">
        <div className="cover-row cover-tools">
          <Action
            ref={undoButton}
            icon="reset"
            tone="quiet"
            disabled={busy || loading || !history.current.past.length}
            onClick={() => navigateHistory(false)}
          >
            {t('撤销')}
          </Action>
          <Action
            ref={redoButton}
            icon="redo"
            tone="quiet"
            disabled={busy || loading || !history.current.future.length}
            onClick={() => navigateHistory(true)}
          >
            {t('重做')}
          </Action>
          <Action icon="layers" aria-pressed={tab === '图层'} onClick={() => setTab('图层')}>
            {t('图层')} {design.layers.length}
          </Action>
        </div>
        <CanvasEditor
          design={design}
          assets={assets}
          selected={tab === '图层' ? selected : undefined}
          disabled={busy || loading}
          onSelect={select}
          onEdit={(layer, group) => edit(layer, layer, group)}
          onDuplicate={duplicateLayer}
          onDelete={deleteLayer}
          onFinish={finish}
          onError={setPreviewError}
        />
        {previewError && <ErrorNotice source="CoverGenerator" message={previewError} />}
        {storageError && <ErrorNotice source="CoverGenerator" message={storageError} />}
        <div className="cover-resume" ref={setResumeHost} />
        <div className="cover-export">
          {error && <ErrorNotice source="CoverGenerator" message={error} />}
          {saved && <Toast inline>{t('已保存到媒体库：{path}', { path: saved })}</Toast>}
          {!valid && <small role="alert">{t('请检查图层或背景的颜色值。')}</small>}
          {!onApply && (
            <label className="field">
              {t('媒体库文件名（可选）')}
              <input
                value={publicName}
                disabled={busy}
                placeholder={t('留空自动命名')}
                aria-invalid={Boolean(nameError)}
                onChange={event => {
                  setPublicName(event.currentTarget.value);
                  setSaved('');
                }}
              />
              <small className="muted" role="status">
                {nameError ? t(nameError) : t('保存到 public/uploads，文件名会公开。自动添加图片后缀，同名时自动编号。')}
              </small>
            </label>
          )}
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
                <option value="jpeg">JPG</option>
                <option value="pdf">PDF</option>
                <option value="psd">PSD</option>
                <option value="json">JSON</option>
              </select>
            </label>
            {format !== 'json' && format !== 'psd' && (
              <label className="field">
                <select
                  aria-label={t('导出倍率')}
                  disabled={busy}
                  value={scale}
                  onChange={(event) => setScale(Number(event.currentTarget.value))}
                >
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                </select>
              </label>
            )}
            <Action disabled={disabled || media.uploading} onClick={() => void exportCover(false)}>
              {t('下载')}
            </Action>
            <Action
              tone="primary"
              busy={busy}
              disabled={disabled || media.uploading || !!nameError}
              onClick={() => void exportCover(true)}
            >
              {t(onApply ? (publicCover ? '设为公共封面' : applyLabel || '应用到文章') : '保存到媒体库')}
            </Action>
          </div>
          {documentFormats.includes(format) && (
            <small className="muted">{t('此格式用于下载，应用或保存图片时使用 WebP。')}</small>
          )}
          {publicCover && <small className="muted">{t('应用公共封面将清空优先显示的文稿封面。')}</small>}
        </div>
      </div>
      <fieldset className="cover-controls" disabled={busy || loading} onBlur={finish} onPointerUp={finish}>
        <div className="cover-tabs" role="group" aria-label={t('封面编辑')}>
          {tabs.map((item) => (
            <Action
              tone={item === tab ? 'primary' : 'quiet'}
              key={item}
              aria-pressed={item === tab}
              onClick={() => setTab(item)}
            >
              {t(item)}
            </Action>
          ))}
        </div>
        <Projects
          open={tab === '封面项目'}
          resumeHost={resumeHost}
          disabled={busy || loading}
          design={design}
          draftKey={JSON.stringify([path || (onApply ? name : 'tool'), !!publicCover])}
          title={name}
          onRename={projectName => change({ projectName }, 'projectName')}
          onFinishRename={finish}
          edited={edited}
          valid={valid}
          onLoad={load}
          onImport={() => browse('project')}
          onError={setStorageError}
        />
        {tab === '模板' && (
          <>
            <div className={quickText.length > 1 ? 'cover-pair' : 'cover-controls'}>
              {quickText.map((layer) => (
                <label className="field" key={layer.id}>
                  {t(layer.id === 'left' ? '左侧文字' : layer.id === 'right' ? '右侧文字' : '标题')}
                  <input
                    value={layer.text}
                    disabled={layer.locked}
                    maxLength={512}
                    onChange={(event) => edit(layer, { text: event.currentTarget.value }, 'text')}
                  />
                </label>
              ))}
            </div>
            {Array.from(name).length > 12 && (
              <small className="muted">{t('初始封面仅使用标题前 12 个字。')}</small>
            )}
            <Templates
              layout={design.layout}
              assets={assets}
              title={Array.from(name).slice(0, 12).join('')}
              onChoose={choose}
            />
            <small className="muted">{t('切换模板会替换图层，可撤销。')}</small>
            <Action icon="palette" onClick={() => setTab('背景')}>
              {t('调整背景与配色')}
            </Action>
          </>
        )}
        {tab === '背景' && <Background design={design} change={change} upload={() => browse('background')} />}
        {tab === '图层' && (
          <>
            <div className="cover-add">
              {(['text', 'icon', 'shape', 'image'] as const).map((kind) => (
                <Action
                  key={kind}
                  disabled={full}
                  icon="plus"
                  onClick={() => {
                    if (kind === 'image') browse('image');
                    else if (kind === 'text') add(makeLayer(kind, { text: t('文字') }));
                    else add(makeLayer(kind));
                  }}
                >
                  {t(layerNames[kind])}
                </Action>
              ))}
            </div>
            {full && <small>{t('最多可添加 24 个图层。')}</small>}
            <div className="cover-stack">
              {[...design.layers].reverse().map((layer) => {
                const label = layer.name || layer.text || t(layerNames[layer.kind]);
                return (
                  <div key={layer.id} className="cover-layer" data-selected={layer.id === selectedId}>
                    <Action
                      tone="quiet"
                      icon={
                        layer.kind === 'text'
                          ? 'type'
                          : layer.kind === 'image'
                            ? 'image'
                            : layer.kind === 'icon'
                              ? 'star'
                              : 'layers'
                      }
                      aria-pressed={layer.id === selectedId}
                      onClick={() => select(layer.id)}
                    >
                      <span>{label}</span>
                    </Action>
                    <Action
                      tone="quiet"
                      icon={layer.hidden ? 'hidden' : 'eye'}
                      aria-label={t(layer.hidden ? '显示图层' : '隐藏图层')}
                      onClick={() => edit(layer, { hidden: !layer.hidden })}
                    />
                    <Action
                      tone="quiet"
                      icon={layer.locked ? 'lock' : 'unlock'}
                      aria-label={t(layer.locked ? '解锁图层' : '锁定图层')}
                      onClick={() => edit(layer, { locked: !layer.locked })}
                    />
                  </div>
                );
              })}
            </div>
            {selected && (
              <>
                <div className="cover-row cover-layer-tools">
                  <Action
                    icon="moveUp"
                    title={t('上移图层')}
                    aria-label={t('上移图层')}
                    disabled={selected.locked || active === design.layers.length - 1}
                    onClick={() => reorder(1)}
                  />
                  <Action
                    icon="moveDown"
                    title={t('下移图层')}
                    aria-label={t('下移图层')}
                    disabled={selected.locked || active === 0}
                    onClick={() => reorder(-1)}
                  />
                  <Action
                    icon="copy"
                    disabled={full}
                    onClick={duplicateLayer}
                  >
                    {t('复制')}
                  </Action>
                  <Action
                    icon="trash"
                    tone="quiet"
                    aria-label={t('删除图层')}
                    disabled={selected.locked}
                    onClick={deleteLayer}
                  />
                </div>
                {!selected.locked && (
                  <Inspector
                    layer={selected}
                    edit={(patch, group) => edit(selected, patch, group)}
                    upload={browse}
                    glyph={(glyph) => {
                      void load({
                        ...design,
                        layers: design.layers.map((layer) =>
                          layer.id === selectedId ? { ...layer, glyph } : layer,
                        ),
                      });
                    }}
                  />
                )}
              </>
            )}
            {!selected && <small className="muted">{t('选择一个图层以编辑属性。')}</small>}
          </>
        )}
      </fieldset>
    </div>
  );
}
