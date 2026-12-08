import { parse } from 'smol-toml';

export function splitDocument(source: string) {
  const opening = /^\uFEFF?\+\+\+[ \t]*\r?\n/.exec(source);
  if (!opening) throw new Error('文章需要使用 +++ 包裹 TOML 元数据');
  const delimiters = /^\+\+\+[ \t]*(?:\r?\n|$)/gm;
  delimiters.lastIndex = opening[0].length;
  for (let match = delimiters.exec(source); match; match = delimiters.exec(source)) {
    const header = source.slice(opening[0].length, match.index);
    let metadata: ReturnType<typeof parse>;
    try {
      metadata = parse(header);
    } catch {
      // A line containing +++ can be part of a multiline TOML string.
      continue;
    }
    return { header, metadata, body: source.slice(delimiters.lastIndex), start: opening[0].length, end: match.index };
  }
  throw new Error('文章 TOML 元数据格式不正确');
}
