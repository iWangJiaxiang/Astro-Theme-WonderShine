import type { ArticleSummary, ContentLanguages, Settings } from '../shared/types';
import { geoRecommendationsPath } from '../shared/settings';
import type { Choice } from '../shared/choices';
import { api } from './api';
import { isScheduledContent } from './thread-detail';

// Keep the saved source path, even when the reader sees a translated version.
export function localizedPostChoices(posts: ArticleSummary[], language?: string, timezone?: string) {
  const candidates = posts.filter(item => !language || !item.lang || item.lang === language);
  const byPath = new Map(posts.map(item => [item.path.replace(/^content\//, ''), item]));
  const translations = new Map(candidates.filter(item => item.translationKey).map(item => [item.translationKey, item]));
  const titles = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of candidates) {
    if (titles.has(item.title)) duplicates.add(item.title);
    titles.add(item.title);
  }
  function resolve(path: string) {
    const source = byPath.get(path);
    if (!source || !language || !source.lang || source.lang === language) return source;
    return source.translationKey ? translations.get(source.translationKey) : undefined;
  }
  function choice(item: ArticleSummary, value = item.path.replace(/^content\//, '')): Choice {
    const path = item.path.replace(/^content\//, '');
    return {
      value, draft: item.draft, parentDraft: item.parentDraft, scheduled: isScheduledContent(item, timezone),
      label: duplicates.has(item.title) ? `${item.title} (${path})` : item.title || path,
      searchTerms: [path, byPath.get(value)?.title || ''],
    };
  }
  function options(current?: string) {
    const selected = current ? resolve(current) : undefined;
    return candidates.map(item => choice(item, item === selected ? current : undefined));
  }
  return { byPath, resolve, choice, options };
}

export type RecommendationUsage = {
  section: '首页推荐' | '今日推荐' | 'GEO 管理';
  language: string;
  inheritedFrom?: string;
  position?: number;
  source: string;
  translation?: string;
};

// A saved pick needs both the original file and the version for the reader's language.
export async function recommendationUsage(versions: ArticleSummary[], languages: ContentLanguages) {
  if (!versions.length) return [];
  const includeGeo = versions.some(item => item.kind === 'article' || item.kind === 'collection');
  const byLanguage = await Promise.all(languages.languages.map(async language => {
    const query = '?language=' + encodeURIComponent(language);
    const [home, geo] = await Promise.all([
      api<Settings>('/settings/recommendations' + query),
      includeGeo ? api<Settings>('/settings/geo' + query) : undefined,
    ]);
    const choices = localizedPostChoices(versions, language);
    const usages: RecommendationUsage[] = [];
    function collect(settings: Settings, field: string, section: RecommendationUsage['section']) {
      const value = settings.values[field];
      const picks = Array.isArray(value) ? value : [value];
      const localization = settings.localization;
      const inherited = localization && !localization.overrides.includes(field);
      picks.forEach((pick, index) => {
        if (typeof pick !== 'string') return;
        const source = choices.byPath.get(pick);
        if (!source) return;
        usages.push({
          section, language,
          inheritedFrom: inherited ? localization.defaultLanguage : undefined,
          position: Array.isArray(value) ? index + 1 : undefined,
          source: source.path,
          translation: choices.resolve(pick)?.path,
        });
      });
    }
    collect(home, 'post.recommend_posts', '首页推荐');
    collect(home, 'post.today_recommend.post_path', '今日推荐');
    // GEO in home mode has no separate pick to repair.
    if (geo && Array.isArray(geo.values[geoRecommendationsPath])) collect(geo, geoRecommendationsPath, 'GEO 管理');
    return usages;
  }));
  return byLanguage.flat();
}
