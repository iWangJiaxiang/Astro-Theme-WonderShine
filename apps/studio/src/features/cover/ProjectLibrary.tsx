import { useEffect, useRef, useState } from 'react';
import { Action, SwitchField } from '../../components/design/Controls';
import { locale, useTranslation } from '../../i18n';
import { saveContext } from '../../save-preferences';
import { coverLibrary, type ProjectInfo } from './projects';
import type { CoverDesign } from './design';

interface Props {
  open: boolean;
  draftKey: string;
  title: string;
  design: CoverDesign;
  edited: boolean;
  valid: boolean;
  onLoad(design: CoverDesign): Promise<void>;
  onImport(): void;
  onError(message: string): void;
}

export function Projects({ open, draftKey, title, design, edited, valid, onLoad, onImport, onError }: Props) {
  const t = useTranslation();
  const [library] = useState(() => coverLibrary(saveContext.value.scope));
  const [name, setName] = useState(title);
  const [archived, setArchived] = useState(false);
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  // Flush the last change when the modal closes before the debounce expires.
  const pending = useRef<(() => void) | undefined>(undefined);

  async function update(action?: () => Promise<void>) {
    setBusy(true);
    try {
      await action?.();
      setProjects(await library.list());
      setConfirm('');
    } catch {
      onError('无法访问本地项目，请检查浏览器存储空间。');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (open) {
      pending.current?.();
      void update();
    }
  }, [open]);

  useEffect(() => {
    if (!edited || !valid) return;
    const info = { id: 'draft-' + draftKey, name: title, archived: false, updated: Date.now() };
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
  }, [design, edited, valid, title, draftKey, library, onError]);

  useEffect(() => {
    const flush = () => pending.current?.();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  if (!open) return null;
  const filtered = projects.filter((project) => project.archived === archived);
  return (
    <fieldset className="cover-controls" disabled={busy}>
      <label className="field">
        {t('项目名称')}
        <input value={name} maxLength={100} onChange={(event) => setName(event.currentTarget.value)} />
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
      {filtered.map((project) => (
        <div key={project.id} className="cover-project">
          <strong>{project.name}</strong>
          <small className="muted">
            {t(project.id.startsWith('draft-') ? '自动草稿' : '自定义模板')}{' '}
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
                  {t('打开')}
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
