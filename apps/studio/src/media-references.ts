import { documentOwner, saveContext } from './save-preferences';
import { articleFilePath, newArticleDirectory } from './content-model';
import { session } from './api';
import { languageName, t } from './i18n';
import { MediaReferences } from '../core/media-references';
import { pageSettingsSchemas } from '../shared/page-settings';
import { settingsSchemas } from '../shared/settings';

// Server-side validation cannot see drafts that never left this browser.
export function draftMediaReferences() {
  const identity = session.value?.identity;
  if (!identity) throw new Error('请先登录');
  const owner = documentOwner(identity);
  const threadOwner = saveContext.value.threadOwner;
  const legacyOwner = identity.method + ':' + identity.id;
  const prefixes = [owner, threadOwner, legacyOwner].map((key) => 'studio-draft:' + key + ':');
  const references = new MediaReferences();
  for (const key of Object.keys(localStorage)) {
    const prefix = prefixes.find((prefix) => key.startsWith(prefix));
    if (!prefix) continue;
    const draft = JSON.parse(localStorage.getItem(key) || 'null');
    if (!draft) continue;
    // New articles share a temporary editor key. Their relative images already
    // live in the real article directory, even before the first Markdown save.
    let path = key.slice(prefix.length);
    if (path.startsWith(newArticleDirectory)) {
      const filename = path.split('/').at(-1)!;
      if (typeof draft.documentPath === 'string' && draft.documentPath.startsWith('content/')) {
        path = draft.documentPath;
      } else if (draft.articleCollection && draft.values?.slug) {
        path = `content/collections/${draft.articleCollection}/${draft.values.slug}/${filename}`;
      } else if (typeof draft.values?.title === 'string') {
        path = articleFilePath(draft.values.title, filename) || path;
      }
    }
    references.add(path, draft.body || '', draft.values);
  }
  const pending = JSON.parse(
    localStorage.getItem('studio-thread-session:' + threadOwner + ':unsaved') || '[]',
  );
  for (const draft of pending) references.add(draft.path, draft.initialBody || '', draft.initial);
  // Settings use tab storage. A temporarily hidden override can still be restored.
  const settingsPrefixes = [owner, legacyOwner].map(key => 'studio-settings:' + key + ':');
  for (const key of Object.keys(sessionStorage)) {
    const prefix = settingsPrefixes.find(prefix => key.startsWith(prefix));
    if (!prefix) continue;
    const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!draft?.values) continue;
    const [group, language] = key.slice(prefix.length).split(':');
    const schema = settingsSchemas.find(item => item.id === group) ?? pageSettingsSchemas.find(item => item.id === group);
    const title = schema ? t(schema.title) : group;
    const source = t('当前标签页的设置草稿（{group}）', {
      group: language && language !== 'default' ? title + ' / ' + languageName(language) : title,
    });
    references.add(source, '', [draft.values, draft.previousOverrides]);
  }
  return references;
}

export function privateReferences(target: string, editing?: unknown): string[] {
  const references = draftMediaReferences();
  if (editing) references.add(t('当前表单'), '', editing);
  return [...new Set(references.referencesTo(target))];
}
