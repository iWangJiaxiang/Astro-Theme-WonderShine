import { pendingSiteAddress } from '../shared/site-setup.js';
import { parse } from 'smol-toml';
import { getValue, splitDocument } from './content.js';
import { translationLocation } from '../shared/translation.js';
import { publicationDue } from '../../../packages/theme/src/lib/date-display.js';
import { ContentService } from './content-service.js';
import { StudioError } from './errors.js';
import { validateUpload } from './media-validation.js';
import { revisionOf } from './portable.js';
import { threadLanguages, threadPath } from './threads.js';
import { saveMediaValues } from './save-media.js';
import { canonicalNativeThreadRoute } from '../shared/thread-routes.js';
import { documentDirectory, markdownImagePath, numberedImageName, storedMediaPath } from '../shared/media.js';
import type { Repository } from '../shared/repository.js';
import type { BranchFile } from '../shared/save.js';
import type { ThreadSubmission } from '../shared/publication.js';

export async function publishThread(repository: Repository, input: ThreadSubmission) {
  if (!repository.publishSelection) throw new StudioError(409, '当前站点尚未连接发布服务');
  return repository.publishSelection(async (snapshot) => {
    const { path, photos = [] } = input;
    const site = parse((await snapshot.read('config.toml'))?.text ?? '');
    if (input.siteAddress !== String(site.base_url ?? '/')) {
      throw new StudioError(409, '站点地址已变化，请刷新并重新确认发布目标');
    }
    const languages = threadLanguages(site);
    if (getValue(site, 'extra.activity.enable') === false) {
      throw new StudioError(409, '站点已关闭动态，请先启用动态再发布');
    }
    const { id, lang } = threadPath(path, languages);
    const route = canonicalNativeThreadRoute(id, lang, languages.defaultLanguage);
    let url = '';
    try {
      const base = new URL(String(site.base_url));
      if (base.origin !== pendingSiteAddress && ['https:', 'http:'].includes(base.protocol) && !base.username && !base.password)
        url = new URL(route, base).href;
    } catch {
      /* Old blogs may not have an absolute site address. */
    }

    if (!Array.isArray(photos) || photos.length > 20)
      throw new StudioError(400, '每次最多选择 20 张图片');
    const directory = documentDirectory(path);
    const attachments: BranchFile[] = [];
    const images: string[] = [];
    for (const photo of photos) {
      if (typeof photo?.name !== 'string' || !/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(photo.name))
        throw new StudioError(400, '图片文件名无效');
      const data = Uint8Array.from(atob(photo.base64), char => char.charCodeAt(0));
      validateUpload(directory.slice(0, -1), photo.name, data);
      let name = photo.name;
      let suffix = 0;
      while (attachments.some(file => file.path === directory + name) || await snapshot.readMedia(directory + name)) {
        if (!input.appendPhotos) throw new StudioError(409, '照片已变化，请重新选择');
        name = numberedImageName(photo.name, ++suffix);
      }
      attachments.push({ path: directory + name, data });
      if (input.appendPhotos) images.push('![](' + markdownImagePath(name) + ')');
    }
    const body = images.length ? [input.body, ...images].filter(Boolean).join('\n\n') : input.body;
    const files: BranchFile[] = [];
    const dependencies = new Set<string>();
    const service = new ContentService(snapshot);
    let fingerprint = '';
    // Let the regular editor prepare and validate the exact same document, but
    // divert persistence into the isolated tree. Never call writeBatch here.
    await service.saveDocument(
      path,
      { ...input.changes, draft: false },
      body,
      input.revision,
      undefined,
      input.newTerms,
      input.approvedTopics,
      undefined,
      async (source, entries, guard) => {
        await guard?.(source);
        const text = entries[0]?.text;
        if (!text || entries[0].path !== path) throw new StudioError(400, '动态内容无效');
        // The normal editor allows draft and untranslated relationships. Only
        // the one-post action requires a public version in the selected language.
        const { metadata } = splitDocument(text);
        const topics = getValue(metadata, 'extra.topics');
        const articles = getValue(metadata, 'extra.references');
        if (Array.isArray(topics)) {
          for (const topic of topics) {
            dependencies.add(
              translationLocation('content/topics/' + topic + '/index.md', lang, languages).path,
            );
          }
        }
        if (Array.isArray(articles)) {
          for (const article of articles) {
            if (article.kind === 'internal') {
              dependencies.add(translationLocation('content/' + article.path, lang, languages).path);
            }
          }
        }
        for (const dependency of dependencies) {
          const candidate = entries.find(entry => entry.path === dependency);
          const content = candidate?.text ?? (await source.read(dependency))?.text;
          const fields = content && splitDocument(content).metadata;
          const zone = typeof site.timezone === 'string' ? site.timezone : undefined;
          if (
            !fields ||
            fields.draft ||
            fields.render === false ||
            (fields.date && !publicationDue(String(fields.date), Date.now(), zone))
          ) {
            throw new StudioError(409, '关联内容尚未公开，请先发布对应语言版本或移除引用：{path}', {
              path: dependency,
            });
          }
        }
        for (const entry of entries) {
          if (
            entry.text === null ||
            ((await source.read(entry.path))?.revision ?? null) !== entry.expectedRevision
          )
            throw new StudioError(409, '文件已更新，请重新加载并合并修改');
          const data = new TextEncoder().encode(entry.text);
          if (data.length > 1024 * 1024) throw new StudioError(413, '文件超过 1 MB 编辑限制');
          files.push({ path: entry.path, data });
        }
        fingerprint = await revisionOf(text.replace(/\r\n/g, '\n'));
        const references = new Set(
          saveMediaValues(path, text)
            .map((value) => storedMediaPath(value, 'document', path))
            .filter(Boolean),
        );
        for (const attachment of attachments) {
          if (!references.delete(attachment.path) || (await source.readMedia(attachment.path)))
            throw new StudioError(409, '照片已变化，请重新选择');
          files.push(attachment);
        }
        for (const target of references) {
          if (target && !(await source.readMedia(target)))
            throw new StudioError(409, '找不到引用的照片，请重新选择');
        }
        return { revision: '', message: '' };
      },
    );
    return {
      files,
      dependencies: [...dependencies],
      message: 'content: publish ' + path,
      receipt: { path, url, fingerprint },
    };
  });
}
