import type {DataRecord,Document} from './types';

export function commentsEnabled(config:DataRecord,document?:Pick<Document,'extra'>):boolean {
  const comments = config.extra.comments;
  // Older sites may still explicitly select a different service.
  return Boolean(comments?.enable && (comments.system === undefined || comments.system === 'twikoo') && !document?.extra.disable_comment);
}

export function visitCounter(config: DataRecord, document: Document) {
  const visit = document.frontmatter.visit ?? document.extra.visit;
  if (typeof visit === 'number' || (typeof visit === 'string' && visit.trim())) {
    return { id: 'visit', value: visit };
  }
  if (commentsEnabled(config, document) && config.extra.comments.twikoo?.env_id) {
    return { id: 'twikoo_visitors', value: '—' };
  }
}

// Keep this aligned with the layouts that include Comments, not the SDK readiness.
export function hasCommentArea(pageType:string,config:DataRecord,document?:Pick<Document,'extra'>):boolean {
  if (!commentsEnabled(config,document)) return false;
  if (pageType==='links') return config.extra.friend?.enable_comment !== false;
  if (pageType==='equipment') return true;
  return Boolean(document && ['post','thread','collection-detail','collection-content'].includes(pageType));
}
