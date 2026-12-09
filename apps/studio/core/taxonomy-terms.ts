import { parse } from 'smol-toml';
import type { Repository, RepositoryWrite } from '../shared/repository.js';
import type { FileSnapshot } from '../shared/types.js';
import { settingsSchemas } from '../shared/settings.js';
import { getValue, patchToml, splitDocument } from './content.js';
import { StudioError } from './errors.js';
import { settingsSource } from './localized-settings.js';
import { listRepositoryText } from './repository-text.js';
import { threadLanguages } from './threads.js';

const kinds = ['tags', 'categories'] as const;
const schema = settingsSchemas.find(group => group.id === 'taxonomies')!;
type Kind = typeof kinds[number];
type DocumentText = { path: string; text: string | null };

function termId(row: unknown) {
  return typeof row === 'string' ? row : getValue(row, 'id');
}

function references(metadata: unknown, kind: Kind, path: string): string[] {
  const ids = getValue(metadata, ['taxonomies', kind]);
  if (ids === undefined) return [];
  if (!Array.isArray(ids) || !ids.every(id => typeof id === 'string' && id.trim())) {
    throw new StudioError(400, '{path} 的 taxonomies.{kind} 必须是非空词条 ID 的列表', { path, kind });
  }
  return ids;
}

function documentLanguage(path: string, config: ReturnType<typeof threadLanguages>) {
  return config.languages.find(language => path.endsWith('.' + language + '.md')) ?? config.defaultLanguage;
}

// The document and any explicitly requested new terms share one revision-checked write.
export async function prepareDocumentTerms(repository: Repository, documents: DocumentText[], requested?: unknown, branch = false) {
  const entries: RepositoryWrite[] = [];
  const branchFiles: FileSnapshot[] = [];
  const refs = documents.flatMap(({ path, text }) => {
    if (text === null) return [];
    const { metadata } = splitDocument(text);
    return kinds.flatMap(kind => references(metadata, kind, path).map(id => ({ kind, id, path })));
  });
  if (!refs.length) return { entries, branchFiles, guard: undefined };
  const config = await repository.read('config.toml');
  const languages = threadLanguages(config ? parse(config.text) : {});
  const language = documentLanguage(documents[0].path, languages);
  const source = await settingsSource(repository, schema, language);
  const changes: Record<string, unknown> = {};
  const authored = branch && source.file ? parse(source.file.text) : {};
  let includeLocale = false;
  let includeBase = false;
  for (const kind of kinds) {
    const references = refs.filter(ref => ref.kind === kind);
    if (!references.length) continue;
    const field = 'post.' + kind;
    const rows = getValue(source.data, field) ?? [];
    if (!Array.isArray(rows)) throw new StudioError(400, '词条索引 {field} 必须是列表', { field });
    const existing = new Set(rows.map(termId));
    const additions = new Set<string>();
    const allowed = getValue(requested, kind);
    for (const ref of references) {
      if (existing.has(ref.id)) continue;
      if (ref.path === documents[0].path && Array.isArray(allowed) && allowed.includes(ref.id)) {
        additions.add(ref.id);
      } else if (!additions.has(ref.id)) {
        throw new StudioError(400, '{path} 引用了 {language} 的 {kind} 索引中不存在的词条「{id}」', { ...ref, language });
      }
    }
    if (additions.size) {
      changes[field] = [...rows, ...Array.from(additions, id => ({ id, name: id, index: 0 }))];
    } else if (branch) {
      if (source.path !== 'data.toml' && getValue(authored, field) === undefined) includeBase = true;
      else includeLocale = true;
    }
  }
  if (Object.keys(changes).length) {
    entries.push({ path: source.path, text: patchToml(source.file?.text ?? '', changes), expectedRevision: source.file?.revision ?? null });
  } else if (includeLocale && source.file) {
    branchFiles.push(source.file);
  }
  if (includeBase) {
    const base = await repository.read('data.toml');
    if (base) branchFiles.push(base);
  }
  return { entries, branchFiles, guard: source.guard };
}

export async function guardTermRemoval(repository: Repository, data: unknown, changes: Record<string, unknown>, language?: string) {
  const removals = new Map<Kind, Set<unknown>>();
  for (const kind of kinds) {
    const field = 'post.' + kind;
    const rows = changes[field];
    if (!Array.isArray(rows)) continue;
    const remaining = new Set<string>();
    for (const row of rows) {
      const id = termId(row);
      if (typeof id !== 'string' || !id.trim() || remaining.has(id)) {
        throw new StudioError(400, '{field} 中的词条 ID 必须非空且唯一', { field });
      }
      remaining.add(id);
    }
    const previous = getValue(data, field);
    if (!Array.isArray(previous)) continue;
    const removed = previous.map(termId).filter(id => typeof id === 'string' && !remaining.has(id));
    if (removed.length) removals.set(kind, new Set(removed));
  }
  if (!removals.size) return;
  const config = await repository.read('config.toml');
  const languages = threadLanguages(config ? parse(config.text) : {});
  const editedLanguage = language || languages.defaultLanguage;
  const affected = new Map<string, Kind[]>();
  for (const locale of languages.languages) {
    if (locale === editedLanguage) affected.set(locale, [...removals.keys()]);
    else if (editedLanguage === languages.defaultLanguage) {
      const overlay = await repository.read('data.' + locale + '.toml');
      const fields = overlay ? parse(overlay.text) : {};
      affected.set(locale, [...removals.keys()].filter(kind => getValue(fields, ['post', kind]) === undefined));
    }
  }
  const documents = await listRepositoryText(repository);
  // Library listings omit the site's root section and its translations.
  for (const [locale, fields] of affected) {
    if (!fields.length) continue;
    const path = locale === languages.defaultLanguage ? 'content/_index.md' : 'content/_index.' + locale + '.md';
    const root = await repository.read(path);
    if (root) documents.push(root);
  }
  for (const file of documents) {
    const fields = affected.get(documentLanguage(file.path, languages));
    if (!fields?.length || !file.path.startsWith('content/') || !file.path.endsWith('.md')) continue;
    const { metadata } = splitDocument(file.text);
    for (const kind of fields) {
      const id = references(metadata, kind, file.path).find(id => removals.get(kind)!.has(id));
      if (id) throw new StudioError(409, '词条「{id}」仍被 {path} 引用，请先移除或替换引用', { id, path: file.path });
    }
  }
}
