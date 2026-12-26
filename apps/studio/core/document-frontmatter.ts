import { readDocumentHeader } from '../../../packages/theme/src/lib/document-header.js';

export function splitDocument(source: string) {
  const document = readDocumentHeader(source);
  if (document.issue === 'opening') throw new Error('文章需要使用 +++ 包裹 TOML 元数据');
  if (document.issue) throw new Error('文章 TOML 元数据格式不正确');
  return document;
}
