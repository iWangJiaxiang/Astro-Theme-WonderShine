import type { zhCN } from './zh-CN';

// Build-fixture copy; adding this dictionary does not publish an English site.
export const en: typeof zhCN = {
  language: 'English', languages: 'Languages', home: 'Theme home', docs: 'Guides', skip: 'Skip to content', nav: 'Main navigation', license: 'License',
  title: 'WonderShine · Astro blog theme and writing studio', description: 'Publish articles and everyday notes from your own repository.',
  headline: ['Room for stories.', 'And everyday notes.'], intro: 'WonderShine is a static Astro blog theme. Articles and notes share a timeline while the originals stay in your repository.',
  preview: 'Explore the example', start: 'Get started', exhibit: 'Two days on the example blog', thread: 'Note', article: 'Article', note: 'A quick thought: small steps make room for new ideas.', entry: 'A small place for big ideas', entrySummary: 'A home for longer articles and short notes.',
  reader: 'What readers see', readerText: 'Explore articles, notes, topics and collections. This screenshot shows the fictional demo, not a personal blog.', demoAlt: 'Example homepage with a note, an article and author sidebar', demoSource: 'Explore the demo source', demoLink: 'Open live demo',
  writer: 'Where you write', writerText: 'Use WonderShine Studio to write, manage images and edit translations. Saving, pushing and deploying are separate steps.', studioAlt: 'Example Studio dashboard with a note editor and recent content', workspaces: 'Understand workspaces and saves',
  next: 'Write on your own site', nextText: 'Start with the minimal Starter. Moving from Zola? The migration guide covers content and old links.', migrate: 'Migrate from Zola', releases: 'Releases',
};
