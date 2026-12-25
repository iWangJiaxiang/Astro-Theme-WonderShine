import type {Site,Document} from '../../lib/types';
import {articles,cover,isPublic,groupTaxonomyDocuments,taxonomyDocuments,taxonomyName} from '../../lib/queries';
import {localizeConfig,localizeData,localizeUrl,taxonomyUrl} from '../../lib/locale';

export interface TermLink {
  term: string;
  name: string;
  url: string;
  count: number;
}

const linksByGroup = new WeakMap<Map<string, Document[]>, Map<string, TermLink>>();

// Lists, navigation and the sidebar use different orders but share the same
// public terms. Resolve their labels, counts and URLs once per language.
export function taxonomyLinks(site: Site, lang: string, kind: string) {
  const groups = groupTaxonomyDocuments(taxonomyDocuments(site, lang, kind), kind);
  const cached = linksByGroup.get(groups);
  if (cached) return cached;

  const links = new Map<string, TermLink>();
  for (const term of [...groups.keys()].sort()) {
    const url = taxonomyUrl(site, lang, kind, term);
    if (url) links.set(term, { term, name: taxonomyName(site, kind, term, lang), url, count: groups.get(term)!.length });
  }
  linksByGroup.set(groups, links);
  return links;
}

export function taxonomyTerms(site: Site, lang: string, kind: string, configuredOnly = false) {
  const links = taxonomyLinks(site, lang, kind);
  const dictionary = localizeData(site, lang).post?.[kind];
  const configured = Array.isArray(dictionary) ? [...dictionary].sort((a, b) => (a.index || 0) - (b.index || 0)) : [];
  const ordered = new Set<TermLink>();
  for (const item of configured) {
    const link = links.get(typeof item === 'string' ? item : item.id);
    if (link) ordered.add(link);
  }
  const hasDictionary = kind === 'tags' || kind === 'categories' || Array.isArray(dictionary);
  if (!configuredOnly || !hasDictionary) {
    for (const link of links.values()) ordered.add(link);
  }
  return [...ordered];
}

export function featuredDocument(site:Site,source:string|undefined,lang:string):Document|undefined {
  if(!source)return;
  const original=site.documents.find(doc=>doc.relativePath===source);
  if(!original)return;
  return [original,...original.translations].find(doc=>doc.lang===lang&&isPublic(doc,site));
}
export function pageNumbers(page:number,pages:number):(number|'…')[] {
  const selected=[...new Set([1,pages,page-2,page-1,page,page+1,page+2])].filter(value=>value>=1&&value<=pages).sort((a,b)=>a-b);
  const output:(number|'…')[]=[];
  selected.forEach((number,index)=>{if(index&&number-selected[index-1]>1)output.push('…');output.push(number)});
  return output;
}

export function homeRecommendations(site:Site,lang:string) {
  const top=localizeConfig(site,lang).extra.top, data=localizeData(site,lang);
  const settings=top.banner_right.recommend_post;
  const sources:string[]=data.post?.recommend_posts||[];
  const selected:Document[]=settings.type==='latest'||!sources.length ? articles(site,lang)
    : sources.map(source=>featuredDocument(site,source,lang)).filter((post):post is Document=>!!post);
  const today=data.post?.today_recommend||{};
  const featured=today.post_path ? featuredDocument(site,today.post_path,lang) : !today.url ? selected[0] : undefined;
  const daily=top.banner_right.today_recommend.enable ? (featured
    ? {url:featured.url,title:featured.title,cover:cover(featured,site),cover_color:featured.extra.cover_color}
    : !today.post_path && today.url ? {...today,url:localizeUrl(today.url,lang,site)} : undefined) : undefined;
  const limit = Math.max(0, Math.min(6, settings.max_posts ?? 6));
  const posts = selected.filter(post => post.url !== daily?.url).slice(0, limit);
  return {daily,posts,today};
}
