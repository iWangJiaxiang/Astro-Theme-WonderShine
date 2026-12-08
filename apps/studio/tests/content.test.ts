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
test('editing nested TOML fields preserves keys that contain literal dots', () => {
  const source = '"extra.cover" = "keep"\n[extra]\ncover = "old"\n';
  const updated = patchToml(source, { 'extra.cover': 'new' });
  assert.equal(updated, source.replace('"old"', '"new"'));
  const removed = parse(removeTomlFields(source, ['extra.cover']));
  assert.equal(removed['extra.cover'], 'keep');
  assert.deepEqual(removed.extra, {});
  const inline = 'extra = { label = "keep" }\n';
  assert.equal(removeTomlFields(inline, ['extra.nested.missing']), inline);
  const categories = '[taxonomies]\n"标签" = ["one"]\ntags = ["two"]\n';
  assert.deepEqual(parse(removeTomlFields(categories, ['taxonomies.标签'])).taxonomies, { tags: ['two'] });
});
test('removing metadata clears dotted fields, named tables and table arrays', () => {
  const source = 'extra.translation.draft = true\n[extra.translation.info]\nid = 1\n'
    + '[[extra.translation.sources]]\nid = "en"\n[extra.other]\ntitle = "keep"\n';
  assert.deepEqual(parse(removeTomlFields(source, ['extra.translation'])), { extra: { other: { title: 'keep' } } });
});
test('removing literal taxonomy names preserves neighboring inline TOML values', () => {
  const source = 'taxonomies = { "标签" = [], "a.b" = [1], a.b = [2], stamp = 2020-01-02, number = 0xff }';
  const edited = removeTomlFields(source, [['taxonomies', '标签'], ['taxonomies', 'a.b']]);
  assert.deepEqual(parse(edited), parse('taxonomies = { a.b = [2], stamp = 2020-01-02, number = 0xff }'));
  assert.ok(edited.includes('stamp = 2020-01-02, number = 0xff'));
  assert.deepEqual(parse(removeTomlFields('extra = { nested = { a.b = 1, a.c = 2 } }', ['extra.nested.a'])), { extra: { nested: {} } });
  assert.deepEqual(parse(removeTomlFields('extra = { a = 1, b = 2 }', ['extra.b'])), { extra: { a: 1 } });
});
test('inline edits preserve neighboring TOML types and token spelling', () => {
  const source = 'extra = { stamp = 2020-01-02, nested = { value = 1, number = 0xff }, "a.b" = 4 }';
  const edited = patchToml(source, { 'extra.nested.value': 2, 'extra.new.title': 'ok' });
  assert.ok(edited.includes('stamp = 2020-01-02, nested = { value = 2, number = 0xff }, "a.b" = 4'));
  assert.deepEqual((parse(edited).extra as Record<string, unknown>).new, { title: 'ok' });
  assert.deepEqual(parse(patchToml('extra = { a.b = 1, a.c = 2 }', { 'extra.a': ['new'] })).extra, { a: ['new'] });
});
test('replacing a table also replaces dotted assignments belonging to it', () => {
  const source = 'post.tags.name = "first"\npost.tags.rank = 1\npost.other = "keep"\n';
  assert.deepEqual(parse(patchToml(source, { 'post.tags': ['new'] })), { post: { tags: ['new'], other: 'keep' } });
});
test('adds missing fields to the correct table without reparenting existing keys', () => {
  const result = patchToml('title="A"\n[extra]\ncover="x"\n[other]\nx=1\n', { description: 'D', 'extra.enabled': true, 'taxonomies.tags': ['a'] });
  assert.deepEqual(parse(result), { title: 'A', description: 'D', extra: { cover: 'x', enabled: true }, other: { x: 1 }, taxonomies: { tags: ['a'] } });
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

test('editing nested paths preserves quoted keys containing dots', () => {
  const original = '"extra.cover" = "literal"\n[extra]\ncover = "old"\n["extra.about"]\ntitle = "literal table"\n';
  const edited = patchToml(original, { 'extra.cover': 'new', 'extra.about.title': 'nested' });
  assert.deepEqual(parse(edited), { 'extra.cover': 'literal', extra: { cover: 'new', about: { title: 'nested' } }, 'extra.about': { title: 'literal table' } });
  assert.deepEqual(parse(removeTomlFields(edited, ['extra.cover'])).extra, { about: { title: 'nested' } });
  assert.equal(parse(removeTomlFields(edited, ['extra.cover']))['extra.cover'], 'literal');
  const inline = 'extra = { keep = true }';
  assert.equal(removeTomlFields(inline, ['extra.absent.child']), inline);
});
