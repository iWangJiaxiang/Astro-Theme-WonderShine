import { parseFragment, serialize } from 'parse5';

// Trusted site administrators may install arbitrary tracker code. This constrains the
// surrounding markup only. Never evaluate a saved snippet in Studio or during a build.
export function trackingScript(snippet: string): string {
  if (!snippet?.trim()) return '';
  const fragment = parseFragment(snippet, { sourceCodeLocationInfo: true });
  for (const node of fragment.childNodes) {
    if (node.nodeName === '#comment' || ('value' in node && !node.value.trim())) continue;
    if (!('tagName' in node) || node.tagName !== 'script' || !node.sourceCodeLocation?.endTag) {
      throw new Error('请仅粘贴完整的 script 标签');
    }
    for (const attribute of node.attrs) {
      if (attribute.name.startsWith('on')) throw new Error('脚本标签不支持内联事件属性');
      if (attribute.name !== 'src') continue;
      const source = attribute.value;
      if (!/^(https:\/\/|\/(?!\/))/i.test(source) || /[\s\\]/.test(source) ||
          !URL.canParse(source, 'https://example.org')) {
        throw new Error('脚本地址必须使用 HTTPS 或本站绝对路径');
      }
    }
  }
  return serialize(fragment);
}
