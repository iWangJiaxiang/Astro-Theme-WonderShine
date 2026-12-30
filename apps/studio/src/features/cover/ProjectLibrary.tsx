import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Action, SwitchField } from '../../components/design/Controls';
import { locale, useTranslation } from '../../i18n';
import { saveContext } from '../../save-preferences';
import { coverLibrary, type ProjectInfo } from './projects';
import type { CoverDesign } from './design';

interface Props {
  open: boolean;
  resumeHost: HTMLElement | null;
  disabled: boolean;
  draftKey: string;
  title: string;
  onRename(name: string): void;
  onFinishRename(): void;
  design: CoverDesign;
  edited: boolean;
  valid: boolean;
  onLoad(design: CoverDesign): Promise<void>;
  onImport(): void;
  onError(message: string): void;
}

export function Projects({
  open, resumeHost, disabled, draftKey, title, design, edited, valid,
  onLoad, onImport, onRename, onFinishRename, onError,
}: Props) {
  const t = useTranslation();
  const [library] = useState(() => coverLibrary(saveContext.value.scope));
  const name = design.projectName ?? title;
  const [archived, setArchived] = useState(false);
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  // Flush the last change when the modal closes before the debounce expires.
  const pending = useRef<(() => void) | undefined>(undefined);

  async function update(action?: () => Promise<void>) {
    // A background draft refresh must not blur the active project control.
    if (action) setBusy(true);
    try {
      await action?.();
      setProjects(await library.list());
      if (action) setConfirm('');
    } catch {
      onError('无法访问本地项目，请检查浏览器存储空间。');
    } finally {
      if (action) setBusy(false);
    }
  }

  useEffect(() => {
    if (open) pending.current?.();
    if (open || !edited) void update();
  }, [open, draftKey]);

  useEffect(() => {
    if (!edited || !valid) return;
    const info = { id: 'draft-' + draftKey, name: name.trim() || title, archived: false, updated: Date.now() };
    function save() {
      pending.current = undefined;
      void library
        .save(info, design)
        .then(() => {
          onError('');
          if (open) void update();
        })
        .catch(() => onError('无法访问本地项目，请检查浏览器存储空间。'));
    }
    pending.current = save;
    const timer = window.setTimeout(() => pending.current?.(), 500);
    return () => clearTimeout(timer);
  }, [design, edited, valid, title, name, draftKey, library, onError]);

  useEffect(() => {
    const flush = () => pending.current?.();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  if (!open) {
    const draft = projects.find(project => project.id === 'draft-' + draftKey && !project.archived);
    if (!draft || edited || !resumeHost) return null;
    return createPortal(
      <div className="notice">
        <span>{t('当前是新模板。修改后将替换本机草稿「{name}」。', { name: draft.name })}</span>
        <Action disabled={busy || disabled} onClick={() => void update(async () => onLoad(await library.read(draft.id)))}>
          {t('继续编辑上次封面')}
        </Action>
      </div>,
      resumeHost,
    );
  }
  const filtered = projects.filter((project) => project.archived === archived);
  const drafts = filtered.filter(project => project.id.startsWith('draft-'));
  const templates = filtered.filter(project => !project.id.startsWith('draft-'));
  return (
    <fieldset className="cover-controls" disabled={busy}>
      <label className="field">
        {t('项目名称')}
        <input value={name} maxLength={100} onChange={event => onRename(event.currentTarget.value)} onBlur={onFinishRename} />
      </label>
      <div className="cover-pair">
        <Action
          icon="save"
          disabled={!valid || !name.trim()}
          onClick={() =>
            void update(async () => {
              await library.save(
                { id: crypto.randomUUID(), name: name.trim(), archived: false, updated: Date.now() },
                design,
              );
              setArchived(false);
            })
          }
        >
          {t('存为模板')}
        </Action>
        <Action icon="upload" onClick={onImport}>
          {t('导入项目')}
        </Action>
      </div>
      <small className="muted">
        {t('自动草稿和模板仅保存在此设备，可下载 JSON 备份。打开项目将替换画布，可撤销。')}
      </small>
      <SwitchField label={t('查看归档')} checked={archived} onChange={setArchived} />
      {!filtered.length && <small className="muted">{t('暂无本地项目')}</small>}
      {[...drafts, ...templates].map((project) => (
        <div key={project.id} className="cover-project">
          <strong>{t(project.id.startsWith('draft-') ? '自动草稿' : '自定义模板')} / {project.name}</strong>
          <small className="muted">
            {project.layerCount !== undefined && <>{t('{count} 个图层', { count: project.layerCount })} / </>}
            {new Date(project.updated).toLocaleString(locale.value)}
          </small>
          <div className="cover-row">
            {confirm === project.id ? (
              <>
                <Action tone="danger" onClick={() => void update(() => library.remove(project.id))}>
                  {t('确认删除')}
                </Action>
                <Action onClick={() => setConfirm('')}>{t('取消')}</Action>
              </>
            ) : (
              <>
                <Action onClick={() => void update(async () => onLoad(await library.read(project.id)))}>
                  {t(project.id.startsWith('draft-') ? '打开草稿' : '打开模板')}
                </Action>
                <Action onClick={() => void update(() => library.save({ ...project, archived: !archived }))}>
                  {t(archived ? '取消归档' : '归档')}
                </Action>
                <Action
                  icon="trash"
                  tone="quiet"
                  aria-label={t('删除')}
                  onClick={() => setConfirm(project.id)}
                />
              </>
            )}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
