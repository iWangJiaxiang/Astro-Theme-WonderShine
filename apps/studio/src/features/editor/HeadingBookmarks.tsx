import { useEffect, useMemo, useState } from 'react';
import { headingRedirects, legacyHeadingIds } from '../../../../../packages/theme/src/lib/alias-redirect';
import { aliasPath } from '../../../../../packages/theme/src/lib/content-paths';
import type { Article } from '../../../shared/types';
import { ContentGroupSummary } from '../../components/ContentGroup';
import { useTranslation } from '../../i18n';
import { prepareMarkdown } from '../../markdown-preview';

export function useHeadingBookmarks(
  body: string,
  previewing: boolean,
  path: string | undefined,
  aliases: string[] | undefined,
  headingAliases: Article['headingAliases'],
) {
  // Parse mapped documents after typing pauses. Preview needs the latest text
  // immediately and reuses the very same tokens and heading IDs.
  const [settledBody, setSettledBody] = useState<string>();
  useEffect(() => {
    if (!headingAliases || body === settledBody) return;
    if (settledBody === undefined || previewing) {
      setSettledBody(body);
      return;
    }
    const timeout = window.setTimeout(() => setSettledBody(body), 350);
    return () => window.clearTimeout(timeout);
  }, [body, settledBody, headingAliases, previewing]);

  const source = previewing ? body : settledBody ?? body;
  return useMemo(() => {
    if (headingAliases === null) return null;
    if (!path || !headingAliases) return;
    const previous = [...new Set(aliases?.map(aliasPath))].filter(alias => alias !== path);
    const legacyIds = legacyHeadingIds({ headingAliases }, { path, aliases: previous });
    if (!legacyIds.size) return;
    const markdown = prepareMarkdown(source, legacyIds);
    const titles = new Map(markdown.headings.map(({ id, title }) => [id, title]));
    const ids = new Set(titles.keys());
    const redirects = previous.map(address => ({
      address,
      redirectsByFragment: headingRedirects(legacyIds, ids, headingAliases[address]),
    }));
    const bookmarks = new Map<string, Set<string>>();
    for (const [current, legacy] of legacyIds) {
      for (const fragment of legacy) {
        const targets = bookmarks.get(fragment) ?? new Set<string>();
        targets.add(current);
        bookmarks.set(fragment, targets);
      }
    }
    const entries = Array.from(bookmarks, ([fragment, targets]) => {
      const current = markdown.hiddenAnchors.get(fragment) ?? fragment;
      const destinations = new Map<string, string[]>([[current, [path]]]);
      for (const { address, redirectsByFragment } of redirects) {
        const id = redirectsByFragment.get(fragment) ?? current;
        const paths = destinations.get(id) ?? [];
        paths.push(address);
        destinations.set(id, paths);
      }
      return { fragment, targets, destinations };
    });
    return { markdown, titles, path, entries, hasRedirects: previous.length > 0 };
  }, [source, path, aliases, headingAliases]);
}

export default function HeadingBookmarks({ bookmarks }: { bookmarks: ReturnType<typeof useHeadingBookmarks> }) {
  const t = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (bookmarks === undefined) return null;
  if (!bookmarks) {
    return <p className="notice">{t('无法核对旧书签。请检查 compatibility/heading-aliases.json 后重新打开文稿。')}</p>;
  }
  const { titles, path, entries, hasRedirects } = bookmarks;
  const conflict = entries.find(entry => entry.destinations.size > 1);
  const unresolved = entries.some(entry => [...entry.targets].some(id => !entry.destinations.has(id) || !titles.has(id)));
  let summary = t('旧书签与对应章节');
  if (conflict) summary = t('旧书签 #{id} 在新旧网址指向不同章节', { id: conflict.fragment });
  else if (unresolved) summary = t('旧书签未指向原章节，请核对');

  return (
    <details className="heading-bookmarks" onToggle={event => setExpanded(event.currentTarget.open)}>
      <ContentGroupSummary>{summary}</ContentGroupSummary>
      <p>{t('按当前正文和已保存的网址预览。')}</p>
      {expanded && entries.map(({ fragment, targets, destinations }) => (
        <div className="bookmark-entry" key={fragment}>
          {Array.from(destinations, ([id, paths]) => (
            <div key={id}>
              {paths.map(address => (
                <div key={address}>
                  {t(address === path ? '当前网址' : '旧址')} <code dir="ltr">{address}#{fragment}</code>
                </div>
              ))}
              {titles.has(id) ? (
                <strong>{t('前往「{title}」', { title: titles.get(id) || '#' + id })}</strong>
              ) : (
                <strong>{t(bookmarks.markdown.usedIds.has(id) ? '此锚点由正文中的 HTML 占用。' : '正文中找不到此锚点。')}</strong>
              )}
              {titles.has(id) && (id !== fragment || !paths.includes(path)) && <code dir="ltr">{path}#{id}</code>}
            </div>
          ))}
          {Array.from(targets, id => {
            if (destinations.has(id) && titles.has(id)) return null;
            return <p key={id}>{titles.has(id)
              ? t('原章节「{title}」的链接是 {link}。请改用其他锚点，留出旧书签的位置。', { title: titles.get(id) || id, link: path + '#' + id })
              : t('旧书签原本对应 #{id}。请恢复标题锚点或更新迁移映射。', { id })}</p>;
          })}
        </div>
      ))}
      {hasRedirects && <p>{t('从旧址跳到对应章节需要启用 JavaScript。')}</p>}
    </details>
  );
}
