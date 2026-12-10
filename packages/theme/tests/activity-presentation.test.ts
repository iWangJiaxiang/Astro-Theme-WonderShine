import assert from 'node:assert/strict';
import test from 'node:test';
import {activityIndex,formatDateTime,topicStatistics} from '../src/lib/queries';
import {dateTitle} from '../src/lib/date-display';
import type {Document,Site} from '../src/lib/types';

const doc=(overrides:Partial<Document>={}):Document=>({id:'source',relativePath:'threads/example/index.md',path:'/threads/example/',url:'/threads/example/',lang:'en',title:'Example',description:'',draft:false,extra:{},taxonomies:{},body:'',html:'',toc:[],aliases:[],translations:[],kind:'thread',slug:'example',weight:0,render:true,transparent:false,paginateBy:0,ancestors:[],frontmatter:{},assets:[],wordCount:0,readingTime:0,...overrides});
const site=():Site=>({root:'/nonexistent-fixture',config:{extra:{activity:{enable:true}}},data:{},localizedData:{en:{menu:{nav_menu:[]}}},documents:[],sections:[],languages:['zh-CN','en'],defaultLanguage:'zh-CN',assets:[]});

test('seconds use Shanghai time including midnight, without mutating source precision',()=>{
  const original='2026-01-01T16:00:09.123Z';
  for(const lang of ['en','zh-CN']) {
    assert.match(formatDateTime(original,lang),/2026/);
    assert.match(formatDateTime(original,lang),/00:00:09$/);
  }
  assert.equal(dateTitle(original),'2026-01-02 00:00:09');
  assert.equal(dateTitle('2026-01-02T00:00:09+08:00'),'2026-01-02 00:00:09');
  assert.equal(dateTitle(original, 'America/New_York'), '2026-01-01 11:00:09');
  assert.equal(dateTitle('2026-01-01', 'America/Los_Angeles'), '2026-01-01');
  for (const lang of ['en', 'zh-CN']) assert.match(formatDateTime('2026-07-01T12:00:00Z', lang, 'America/New_York'), /08:00:00$/);
  assert.equal(dateTitle('invalid'),undefined);
  assert.equal(formatDateTime('invalid'),'');
  assert.equal(formatDateTime(), '');
});

test('sidebar counts and topics share the language and publication boundary',()=>{
  const source=site();
  source.sections=[doc({relativePath:'threads/_index.md',draft:true})];
  source.documents=[doc({extra:{topics:['public','public']}}),doc({kind:'article',extra:{topics:['public']}}),doc({kind:'topic',extra:{id:'public'}}),
    ...[{draft:true},{render:false},{date:'2999-01-01'},{lang:'zh-CN'},{ancestors:['threads/_index.md']}].flatMap(overrides=>[
      doc(overrides),doc({...overrides,kind:'topic',extra:{id:'private'}}),doc({...overrides,kind:'article'}),
    ])];
  const {summary} = activityIndex(source, 'en');
  assert.equal(summary.articleCount,1);
  assert.equal(summary.threadCount,1);
  assert.equal(summary.topics.length,1);
  assert.equal(summary.topics[0].count,2);
  assert.equal(summary.recent.length,1);
  const sevenThreads = Array.from({length: 7}, (_, i) => doc({url: `/threads/${i}/`}));
  assert.equal(activityIndex({...source, documents: sevenThreads}, 'en').summary.recent.length, 4);
  assert.deepEqual(activityIndex(site(), 'en').summary, {articleCount:0,threadCount:0,recent:[],topics:[]});
});

test('recent threads use update precision within the same second', () => {
  const source = site();
  source.documents = [
    doc({ id: 'older', date: '2025-01-01', updated: '2025-02-01T00:00:00.900Z' }),
    doc({ id: 'newer', date: '2025-01-15', updated: '2025-02-01T00:00:00.100Z' }),
  ];
  assert.deepEqual(activityIndex(source, 'en').summary.recent.map(item => item.id), ['older', 'newer']);
});

test('topic cards count an event once and use its latest public activity', () => {
  const items = [
    doc({ date: '2025-01-01', updated: '2025-02-01', extra: { topics: ['alpha', 'beta', 'alpha'] } }),
    doc({ date: '2025-01-10', updated: '2999-01-01', extra: { topics: ['beta'] } }),
  ];
  const stats = topicStatistics(items);
  const active = Date.parse('2025-02-01') / 1000;
  assert.deepEqual(stats.get('alpha'), { count: 1, active });
  assert.deepEqual(stats.get('beta'), { count: 2, active });
});
