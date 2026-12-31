import {
  Action,
  ContentLibrary,
  LocalizedContentLibrary,
  Modal,
} from '../src/components';
import { useState } from 'react';
import type { ArticleSummary } from '../shared/types';
import { setMediaResolver } from '../shared/media';
import { articleExamples, exampleImage } from './studio-fixture';
import { session, setApiTransport } from '../src/api';
import { locale, setLocale } from '../src/i18n';
import type { LibraryKind } from '../src/library-state';
import { saveContext } from '../src/save-preferences';
import './studio.css';

const titles = {
  article: ['在潮水退去之前', '旧城的公共空间', '一人工作室的周末', '雨季的车站'],
  page: ['关于本站', '读者来信', '书架', '项目存档'],
  thread: [
    '天刚亮，码头已经很热闹。',
    '翻出了一张旧照片。',
    '回家的路上，遇到了今年第一场雪。',
    '在车站喝了杯咖啡。',
  ],
  topic: ['设计笔记', '街头摄影', '周末散步', '读书摘录'],
  collection: ['山间手记', '漫游南方', '书与生活', '旅行的声音'],
};

function examples(kind: LibraryKind, longTitle: boolean) {
  const entries: ArticleSummary[] = [];
  for (const lang of ['zh-CN', 'en']) {
    const suffix = lang === 'en' ? '.en.md' : '.md';
    for (let index = 0; index < 26; index++) {
      const number = index + 1;
      const folder = 'content/collections/series-' + number;
      const title = lang === 'en' ? 'Field notes' : titles[kind][index % 4];
      const item: ArticleSummary = {
        path:
          kind === 'collection'
            ? folder + '/_index' + suffix
            : 'content/' + kind + 's/note-' + number + '/index' + suffix,
        title: title + ' / ' + number,
        kind,
        lang,
        draft: index % 4 === 1,
        tags: kind === 'article' ? ['摄影', '城市'] : [],
        categories: [],
        date: new Date(Date.UTC(2026, 10, 27 - index)).toISOString(),
        updated: index === 2 ? '2026-11-29' : undefined,
        weight: number,
      };
      const article = articleExamples[index];
      if (kind === 'article' && article) {
        item.title = title;
        item.cover = article.cover;
        item.availableLanguages = ['zh-CN', 'en'];
        item.tags = article.tags;
        item.categories = article.categories;
        if (lang === 'zh-CN') item.description = article.description;
      }
      if (longTitle && !index) {
        item.title = '多语言站点迁移手记 / 从旧版目录整理到新的内容结构，以及保留历史链接的几个细节';
        item.tags = ['设计', 'a-tag-with-an-unusually-long-unbroken-name', '摄影', '旅行', '书', '日记'];
      }
      if (index === 3) item.error = '内容格式异常，请打开检查';
      if (kind === 'collection') {
        item.layout = 'collection-detail';
        if (index === 2) item.render = false;
        entries.push({
          ...item,
          path: folder + '/one' + suffix,
          title: '第一章 / 初见',
          layout: 'collection-content',
          render: true,
        });
      }
      entries.push(item);
    }
  }
  for (const entry of entries) entry.translationKey = entry.path.replace(/\.en\.md$/, '.md');
  return entries;
}

export function prepareLibrary(kind: LibraryKind, mode = 'normal') {
  let content = mode === 'empty' ? [] : examples(kind, mode === 'long');
  const previousSession = session.value;
  const previousSaving = saveContext.value;
  const previousLocale = locale.value;
  setMediaResolver(exampleImage);
  if (mode === 'english') setLocale('en');
  setApiTransport(async (address, options) => {
    const url = new URL(address, 'https://studio.example');
    const path = url.searchParams.get('path');
    const document = content.find((item) => item.path === path);
    if (options.method === 'DELETE' && ['/document', '/document/versions'].includes(url.pathname)) {
      const request = JSON.parse(String(options.body));
      const paths = request.revisions ? Object.keys(request.revisions) : [request.path];
      content = content.filter((item) => !paths.includes(item.path));
      return Response.json({ message: '演示内容已删除' });
    }
    if (options.method !== 'GET') return Response.json({ error: '示例不写入站点。' }, { status: 403 });
    switch (url.pathname) {
      case '/document':
        if (document)
          return Response.json({ path, revision: 'example', metadata: { title: document.title }, body: '' });
        return Response.json({ error: '找不到示例文件。' }, { status: 404 });
      case '/document/versions': {
        const base = (file: string) => file.replace(/(\.en)?\.md$/, '');
        const versions = content.filter((item) => path && base(item.path) === base(path));
        return Response.json(
          versions.map((item) => ({ path: item.path, language: item.lang, revision: 'example' })),
        );
      }
      case '/content':
        return Response.json(content);
      case '/content-languages':
        return Response.json({
          defaultLanguage: 'zh-CN',
          languages: ['zh-CN', 'en'],
          timezone: 'Asia/Shanghai',
        });
      case '/settings/recommendations': {
        const firstPick = kind === 'collection' ? 'collections/series-1/one.md' : kind + 's/note-1/index.md';
        return Response.json({
          values: { 'post.recommend_posts': [firstPick] },
          localization: url.searchParams.get('language') === 'en' ? { defaultLanguage: 'zh-CN', overrides: [] } : undefined,
        });
      }
      case '/settings/geo':
      case '/settings/taxonomies':
        return Response.json({ values: {} });
      case '/translation/config':
        return Response.json({ enabled: false });
      case '/ai/config':
        return Response.json({ text: false, image: false });
      case '/media':
        return Response.json({ items: [], truncated: false });
      default:
        return Response.json({ error: '示例不访问真实文件。' }, { status: 404 });
    }
  });
  session.value = {
    identity: { id: 'storybook', name: 'Storybook', method: 'password' },
    csrf: 'storybook-only',
    expires: Date.now() + 3600000,
  };
  saveContext.value = { ...previousSaving, scope: 'storybook-' + kind };
  return () => {
    saveContext.value = previousSaving;
    session.value = previousSession;
    setLocale(previousLocale);
    setApiTransport();
    setMediaResolver();
  };
}

export function LibraryExample({ kind }: { kind: LibraryKind }) {
  const [path, setPath] = useState('');
  return (
    <main className="spec-page">
      {kind === 'thread' || kind === 'topic' ? (
        <LocalizedContentLibrary
          kind={kind}
          draftPaths={kind === 'thread' ? new Set(['content/threads/note-1/index.md']) : undefined}
          onOpen={setPath}
          onCreate={setPath}
        />
      ) : (
        <ContentLibrary kind={kind} onOpen={setPath} onCreate={setPath} />
      )}
      {path && (
        <Modal label="内容路径" className="spec-modal" onCancel={() => setPath('')}>
          <h2>内容路径</h2>
          <p>{path}</p>
          <p>这里仅演示列表入口。编辑与保存请查看 Editors / Studio。</p>
          <Action onClick={() => setPath('')}>返回列表</Action>
        </Modal>
      )}
    </main>
  );
}
