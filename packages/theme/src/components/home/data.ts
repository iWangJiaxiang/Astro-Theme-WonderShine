import type {Site,Document} from '../../lib/types';
import {articles,cover,isPublic,taxonomyDocuments,taxonomyName,taxonomySlug} from '../../lib/queries';
import {localizeConfig,localizeData,localizeUrl} from '../../lib/locale';
export function taxonomyTerms(site:Site,lang:string,kind:string,configuredOnly=false) {
  const docs=taxonomyDocuments(site,lang,kind),data=localizeData(site,lang);
  const configured=[...(data.post?.[kind]||[])].sort((a,b)=>(a.index||0)-(b.index||0));
  const terms=[...new Set(docs.flatMap(doc=>doc.taxonomies[kind]||[]))];
  const ordered=[...configured.map(item=>item.id).filter(id=>terms.includes(id)),...(configuredOnly?[]:terms.filter(term=>!configured.some(item=>item.id===term)).sort())];
  return ordered.map(term=>({term,name:taxonomyName(site,kind,term,lang),url:localizeUrl(`/${kind}/${taxonomySlug(site,term)}/`,lang,site),count:docs.filter(doc=>doc.taxonomies[kind]?.includes(term)).length}));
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
    ? {url:featured.url,title:featured.title,cover:cover(featured,site)}
    : !today.post_path && today.url ? {...today,url:localizeUrl(today.url,lang,site)} : undefined) : undefined;
  const limit = Number(settings.max_posts ?? 6);
  const posts=selected.filter(post=>post.url!==daily?.url).slice(0,Number.isFinite(limit) ? Math.max(0, Math.min(6, Math.trunc(limit))) : 6);
  return {daily,posts,today};
}
