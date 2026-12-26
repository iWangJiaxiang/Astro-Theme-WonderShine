import type {Document,Site} from '../../lib/types';
import {isPublic} from '../../lib/queries';

// A section without its own HTML page can still organize public chapters.
export function visibleFolder(section: Document, site: Site): boolean {
  return isPublic(section.render ? section : { ...section, render: true }, site);
}

export function childSections(site: Site, section: Document, renderedOnly = false): Document[] {
  return site.sections.filter(child => child.lang === section.lang && child.parent === section.relativePath
    && (renderedOnly ? isPublic(child, site) : visibleFolder(child, site)))
    .sort((a, b) => a.weight - b.weight || a.relativePath.localeCompare(b.relativePath));
}
export function sectionPages(site:Site,section:Document):Document[] {
  return site.documents.filter(item=>item.lang===section.lang&&item.parent===section.relativePath&&isPublic(item,site))
    .sort((a,b)=>a.title.localeCompare(b.title,section.lang));
}
export function collectionAncestors(site:Site,doc:Document):Document[] {
  return doc.ancestors.map(source=>site.sections.find(section=>section.relativePath===source&&section.lang===doc.lang))
    .filter((section):section is Document=>Boolean(section&&section.relativePath.startsWith('collections/')&&!/^collections\/_index(?:\.[^/]+)?\.md$/.test(section.relativePath)&&isPublic(section,site)));
}
export function ownerCollection(site: Site, doc: Document): Document {
  if (doc.kind === 'section') return doc;
  const parent = site.sections.find(section => section.relativePath === doc.parent && section.lang === doc.lang);
  if (parent && visibleFolder(parent, site)) return parent;
  return collectionAncestors(site, doc).at(-1) || doc;
}
