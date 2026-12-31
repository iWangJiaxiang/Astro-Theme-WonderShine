import { parse } from 'smol-toml';
import { splitDocument } from './document-frontmatter.js';
import { parseForESLint, type AST } from 'toml-eslint-parser';
import { isDeepStrictEqual } from './portable.js';

export { splitDocument };

const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
function segments(path: string): string[] {
  const parts = path.split('.');
  if (parts.some(p => !/^[\w-]+$/.test(p) || forbidden.has(p))) throw new Error('不支持的配置路径');
  return parts;
}
export function getValue(object: unknown, path: string | string[]): unknown {
  const parts = typeof path === 'string' ? segments(path) : path;
  return parts.reduce<unknown>((value, key) => value && typeof value === 'object'
    && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined, object);
}
function inline(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)} = ${inline(v)}`).join(', ')} }`;
  throw new Error('配置值只能包含文本、数字、布尔值、列表或对象');
}
// Quote path components that could be confused with separators or quoted names.
function keyComponent(name: string): string {
  return !name || /[."\\]/.test(name) ? JSON.stringify(name) : name;
}
function keyPath(key: AST.TOMLKey): string {
  return key.keys.map(part => keyComponent(part.type === 'TOMLBare' ? part.name : part.value)).join('.');
}

function fieldEntries(nodes: (AST.TOMLKeyValue | AST.TOMLTable)[]) {
  const entries: { path: string; node: AST.TOMLKeyValue }[] = [];
  for (const node of nodes) {
    if (node.type === 'TOMLKeyValue') {
      entries.push({ path: keyPath(node.key), node });
    } else if (node.kind === 'standard' && !node.resolvedKey.some(part => typeof part === 'number')) {
      for (const field of node.body) {
        entries.push({ path: keyPath(node.key) + '.' + keyPath(field.key), node: field });
      }
    }
  }
  return entries;
}

/** Patch syntax ranges, never serialize the whole source document. */
export function patchToml(source: string, changes: Record<string, unknown>): string {
  const paths = Object.keys(changes);
  for (const path of paths) {
    segments(path);
    if (paths.some(other => other !== path && other.startsWith(`${path}.`))) throw new Error('配置路径重叠');
  }
  let result = source;
  for (const [path, value] of Object.entries(changes)) {
    const data = parse(result);
    if (isDeepStrictEqual(JSON.parse(JSON.stringify(getValue(data, path) ?? null)), JSON.parse(JSON.stringify(value)))) continue;
    const nodes = parseForESLint(result).ast.body[0].body;
    const entries = fieldEntries(nodes);
    const entry = entries.find(e => e.path === path);
    if (entry) {
      const [start, end] = entry.node.value.range;
      result = result.slice(0, start) + inline(value) + result.slice(end);
      continue;
    }
    const ancestor = entries.find(e => path.startsWith(`${e.path}.`) && e.node.value.type === 'TOMLInlineTable');
    if (ancestor?.node.value.type === 'TOMLInlineTable') {
      let table = ancestor.node.value;
      let relative = path.slice(ancestor.path.length + 1);
      while (true) {
        const member = table.body.find(item => relative === keyPath(item.key) || relative.startsWith(keyPath(item.key) + '.'));
        if (!member) {
          if (table.body.some(item => keyPath(item.key).startsWith(relative + '.'))) {
            result = patchToml(removeTomlFields(result, [path]), { [path]: value });
          } else {
            const start = table.range[0] + 1;
            const assignment = ` ${relative} = ${inline(value)}${table.body.length ? ',' : ' '}`;
            result = result.slice(0, start) + assignment + result.slice(start);
          }
          break;
        }
        const name = keyPath(member.key);
        const tail = relative.slice(name.length + 1);
        if (tail && member.value.type === 'TOMLInlineTable') {
          table = member.value;
          relative = tail;
          continue;
        }
        const [start, end] = member.value.range;
        const replacement = tail ? `{ ${tail} = ${inline(value)} }` : inline(value);
        result = result.slice(0, start) + replacement + result.slice(end);
        break;
      }
      continue;
    }
    const tables = nodes.filter((node): node is AST.TOMLTable => node.type === 'TOMLTable');
    if (getValue(data, path) !== undefined) {
      // A table can also be defined by several dotted assignments.
      const cleared = removeTomlFields(result, [path]);
      if (cleared === result) throw new Error('不支持的配置路径');
      result = patchToml(cleared, { [path]: value });
      continue;
    }
    const parent = tables.filter(t => t.kind === 'standard' && !t.resolvedKey.some(part => typeof part === 'number') && path.startsWith(`${keyPath(t.key)}.`))
      .sort((a, b) => keyPath(b.key).length - keyPath(a.key).length)[0];
    let position = result.length;
    if (parent) {
      const lineEnd = result.indexOf('\n', parent.range[1]);
      if (lineEnd !== -1) position = lineEnd + 1;
    } else if (tables.length) {
      // Insert before the table's indentation, leaving its line intact.
      position = tables[0].range[0] - tables[0].loc.start.column;
    }
    const relative = parent ? path.slice(keyPath(parent.key).length + 1) : path;
    const assignment = `${relative} = ${inline(value)}`;
    const newline = result.includes('\r\n') ? '\r\n' : '\n';
    if (position === result.length && result && !result.endsWith('\n')) {
      result += newline + assignment;
    } else {
      result = result.slice(0, position) + assignment + newline + result.slice(position);
    }
  }
  parse(result);
  return result;
}

/** Remove selected fields without reserializing unrelated TOML metadata. */
export function removeTomlFields(source: string, paths: (string | string[])[]): string {
  let result = source;
  for (const field of paths) {
    const parts = typeof field === 'string' ? field.split('.') : field;
    const path = parts.map(keyComponent).join('.');
    const tree = parseForESLint(result).ast;
    const nodes = tree.body[0].body;
    const entries = fieldEntries(nodes);
    const matches = (name: string) => name === path || name.startsWith(path + '.');
    const depth = parts.length;
    const tables = nodes.filter((node): node is AST.TOMLTable =>
      node.type === 'TOMLTable' && matches(keyPath(node.key))
      && !node.resolvedKey.slice(0, depth).some(part => typeof part === 'number'));
    const fields = entries.filter(entry => matches(entry.path)
      && !(entry.node.parent.type === 'TOMLTable' && tables.includes(entry.node.parent)));
    const removals = [...tables, ...fields.map(entry => entry.node)];
    if (removals.length) {
      for (const node of removals.sort((left, right) => right.range[0] - left.range[0])) {
        let [start, end] = node.range;
        // Undo one assignment and its separator, never surrounding blank lines or comments.
        if (node.type === 'TOMLKeyValue' && node.loc.start.column === 0) {
          if (result.startsWith('\r\n', end)) end += 2;
          else if (result.startsWith('\n', end)) end++;
          else if (end === result.length && result[start - 1] === '\n') {
            const separator = start - (result[start - 2] === '\r' ? 2 : 1);
            if (separator > 0 && result[separator - 1] !== '\n') start = separator;
          }
        }
        result = result.slice(0, start) + result.slice(end);
      }
      continue;
    }
    const ancestor = entries.find(entry => path.startsWith(entry.path + '.') && entry.node.value.type === 'TOMLInlineTable');
    if (ancestor?.node.value.type !== 'TOMLInlineTable') continue;

    // Delete syntax ranges so dates, integer bases and quoted keys in siblings survive.
    const ranges: [number, number][] = [];
    const followingCommas = new Map<number, [number, number]>();
    for (const [index, token] of tree.tokens.entries()) {
      if (token.type === 'Punctuator' && token.value === ',' && index > 0) {
        followingCommas.set(tree.tokens[index - 1].range[1], token.range);
      }
    }
    function collectInlineRemovals(table: AST.TOMLInlineTable, prefix: string) {
      const names = table.body.map(member => prefix + '.' + keyPath(member.key));
      const lastKept = names.map(matches).lastIndexOf(false);
      for (const [index, member] of table.body.entries()) {
        const name = names[index];
        const removed = matches(name);
        if (removed) ranges.push(member.range);
        else if (path.startsWith(name + '.') && member.value.type === 'TOMLInlineTable') {
          collectInlineRemovals(member.value, name);
        }
        if (removed || (index === lastKept && index < table.body.length - 1)) {
          const comma = followingCommas.get(member.range[1]);
          if (comma) ranges.push(comma);
        }
      }
    }
    collectInlineRemovals(ancestor.node.value, ancestor.path);
    for (const [start, end] of ranges.sort((left, right) => right[0] - left[0])) {
      result = result.slice(0, start) + result.slice(end);
    }
  }
  parse(result);
  return result;
}

export function updateDocument(source: string, changes: Record<string, unknown>, body: string): string {
  const doc = splitDocument(source);
  const delimiterEnd = source.length - doc.body.length;
  // Clearing the editor's path override restores the generated URL. An explicit "/" still selects home.
  const cleared = Object.keys(changes).filter(key =>
    (['date', 'updated', 'path'].includes(key) && changes[key] === '') ||
    (['generate_feeds', 'slug'].includes(key) && changes[key] === null));
  const header = removeTomlFields(doc.header, cleared);
  const edits = Object.fromEntries(Object.entries(changes).filter(([key]) => !cleared.includes(key)));
  return source.slice(0, doc.start) + patchToml(header, edits) + source.slice(doc.end, delimiterEnd) + body;
}

/** Expose calendar values exactly as authored, including offsets and sub-millisecond precision. */
export function formDocumentMetadata(source: string, metadata: Record<string, unknown> = parse(source)): Record<string, unknown> {
  for (const node of parseForESLint(source).ast.body[0].body) {
    if (node.type !== 'TOMLKeyValue' || !['date', 'updated'].includes(keyPath(node.key))) continue;
    const value = node.value;
    if (value.type === 'TOMLValue' && ['offset-date-time', 'local-date-time', 'local-date'].includes(value.kind)) metadata[keyPath(node.key)] = source.slice(...value.range);
  }
  return metadata;
}
