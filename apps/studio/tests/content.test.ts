import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parse as parseToml } from 'smol-toml';
const parse = (text: string) => JSON.parse(JSON.stringify(parseToml(text)));
import { patchToml, removeTomlFields, splitDocument, updateDocument } from '../server/content.js';

test('patches one scalar without rewriting comments, unknown fields or multiline strings', () => {
  const source = '# title comment\ntitle = "Old" # inline\nunknown = 42\n[extra]\ntext = """hello\nworld"""\n';
  const result = patchToml(source, { title: '新标题' });
  assert.equal(result, source.replace('"Old"', '"新标题"'));
});
test('adds missing fields to the correct table without reparenting existing keys', () => {
  const result = patchToml('title="A"\n[extra]\ncover="x"\n[other]\nx=1\n', { description: 'D', 'extra.enabled': true, 'taxonomies.tags': ['a'] });
  assert.deepEqual(parse(result), { title: 'A', description: 'D', extra: { cover: 'x', enabled: true }, other: { x: 1 }, taxonomies: { tags: ['a'] } });
});
test('replacing a settings group clears dotted definitions and explicit subtables together', () => {
  const source = 'post.tags.enabled=true\npost.other=2 # keep\n[post.tags.labels]\nen="Old"\n[unrelated]\nvalue=3\n';
  const patched = patchToml(source, { 'post.tags': ['new'] });
  assert.deepEqual(parse(patched), { post: { tags: ['new'], other: 2 }, unrelated: { value: 3 } });
  assert.ok(patched.includes('post.other=2 # keep'));
  const withinTable = patchToml('[post]\ntags.enabled=true\nother=2\n', { 'post.tags': ['new'] });
  assert.deepEqual(parse(withinTable), { post: { tags: ['new'], other: 2 } });
});
test('replaces an array of tables without removing adjacent tables or comments', () => {
  const source = '[post]\na=1\n[[post.tags]]\nid="old"\n# keep between\n[[post.tags]]\nid="two"\n# next section\n[menu]\nnav=[]\n';
  const result = patchToml(source, { 'post.tags': [{ id: 'new', name: '新标签', index: 1 }] });
  assert.deepEqual((parse(result).post as Record<string, unknown>).tags, [{ id: 'new', name: '新标签', index: 1 }]);
  assert.ok(result.includes('# next section\n[menu]\nnav=[]'));
});
test('preserves nested inline-table siblings when updating one member', () => {
  const result = patchToml('extra = { cover = "a", unknown = 12 }\n', { 'extra.cover': 'b' });
  assert.deepEqual(parse(result), { extra: { cover: 'b', unknown: 12 } });
});
test('dotted quoted keys remain independent of nested settings during edits and removal', () => {
  const source = '"extra.cover"="literal"\n[extra]\ncover="old"\n["extra.section"]\nkeep=true\n';
  const tables = '["extra.section"]\nname="literal"\n[extra.section]\nname="real"\n';
  assert.equal(patchToml(tables, { 'extra.section.name': 'new' }), tables.replace('"real"', '"new"'));
  assert.equal(removeTomlFields(tables, ['extra.section.name']), tables.replace('name="real"', ''));
  const edited = patchToml(source, { 'extra.cover': 'new', 'extra.section': { enabled: true } });
  assert.deepEqual(parse(edited), { 'extra.cover': 'literal', extra: { cover: 'new', section: { enabled: true } }, 'extra.section': { keep: true } });
  assert.equal(removeTomlFields(source, ['extra.cover']), source.replace('cover="old"', ''));
});
test('removing a missing nested field leaves an inline table byte-for-byte intact', () => {
  const source = 'extra = { other = 1 } # keep formatting\n';
  assert.equal(removeTomlFields(source, ['extra.site.seo']), source);
  const localized = '[taxonomies]\n"专题"=["a"]\ntags=["b"]\n';
  assert.deepEqual(parse(removeTomlFields(localized, ['taxonomies.专题'])), { taxonomies: { tags: ['b'] } });
});
test('clearing translation metadata removes explicit tables, arrays and dotted descendants', () => {
  for (const fields of ['[extra.translation_source]\nlang="en"', '[[extra.translation_source]]\nlang="en"', 'extra.translation_source.lang="en"']) {
    const source = fields + '\n[extra.other]\nkeep=1\n';
    const result = removeTomlFields(source, ['extra.translation_source']);
    assert.deepEqual(parse(result), { extra: { other: { keep: 1 } } });
    assert.ok(result.includes('[extra.other]\nkeep=1'));
  }
});
test('rejects overlapping paths and prototype keys instead of corrupting TOML', () => {
  assert.throws(() => patchToml('', { 'extra': {}, 'extra.cover': 'x' }));
  assert.throws(() => patchToml('', { '__proto__.x': 'x' }));
});
test('Markdown roundtrip preserves shortcodes and TOML containing delimiter-like strings', () => {
  const source = '+++\ntitle="文章"\ndescription="""\n+++\ninside\n"""\n[extra]\ncustom=12\n+++\n\n{{ image(src="x.png") }}\n';
  const doc = splitDocument(source);
  assert.equal(doc.body, '\n{{ image(src="x.png") }}\n');
  assert.equal(updateDocument(source, {}, doc.body), source);
  assert.equal(updateDocument(source, { title: 'Changed' }, doc.body), source.replace('"文章"', '"Changed"'));
});
test('every theme sample Markdown document roundtrips unchanged', async () => {
  const base = new URL('../../../examples/demo/content/', import.meta.url);
  const names = await readdir(base, { recursive: true });
  for (const name of names.filter(n => n.endsWith('.md'))) {
    const source = await readFile(new URL(name, base), 'utf8');
    assert.equal(updateDocument(source, {}, splitDocument(source).body), source, name);
  }
});
