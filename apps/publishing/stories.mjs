// Each chapter describes the result, so it also works as a still when jumping or reducing motion.
export const publishing = {
  title: '从 Markdown 到博客',
  accent: 'Markdown',
  summary: 'WonderShine 默认生成静态网站。原稿留在你的仓库里，部署时只需上传 dist/ 中的文件。',
  stations: ['文章原稿', 'Astro 主题', '静态托管', '读者'],
  overview: ['Markdown', '生成网页', '发布 dist/', '浏览与订阅'],
  chapters: [
    {
      id: 'write', label: '写作',
      caption: '用 Studio 或你惯用的编辑器写作。正文和配图可以放在同一个文章目录里。',
      states: ['保存为 .md', '等待构建', '尚未部署', '尚未访问'],
    },
    {
      id: 'build', label: '构建',
      caption: 'Astro 按主题的布局生成文章页，同时更新博客首页和 RSS 订阅源。',
      states: ['保留原稿', '生成 dist/', '尚未部署', '尚未访问'],
    },
    {
      id: 'deploy', label: '部署',
      caption: '把 dist/ 里的文件部署到自己的服务器或静态托管平台。服务器无需运行 Studio。',
      states: ['保留原稿', '构建完成', '网页已上线', '尚未访问'],
    },
    {
      id: 'read', label: '阅读',
      caption: '读者通过你的域名打开文章。托管平台直接返回构建好的网页。',
      states: ['保留原稿', '构建完成', '返回 HTML', '打开文章'],
    },
  ],
};

export const onDemand = {
  title: '读者会看到哪一版？',
  accent: '哪一版',
  summary: '以 EdgeOne 为例，正文保存在 Pages Blob，CDN 缓存的是已经生成的网页。',
  stations: ['Pages Blob', '云函数', 'CDN', '读者'],
  overview: ['正文与索引', '按需生成网页', '缓存 HTML', '打开文章'],
  chapters: [
    {
      id: 'miss', label: '首次访问', short: '首访',
      caption: 'CDN 没有缓存。云函数从 Pages Blob 读取正文，生成这一页并交给 CDN。',
      states: ['清晨版正文', '生成 HTML', '缓存清晨版', '看到清晨版'],
    },
    {
      id: 'hit', label: '命中缓存', short: '命中',
      caption: '下一位读者访问同一网址时，CDN 直接返回缓存的网页，无需调用云函数。',
      states: ['清晨版正文', '未调用', '命中缓存', '看到清晨版'],
    },
    {
      id: 'edit', label: '修改封面', short: '改稿',
      caption: '只同步内容，暂不清缓存。封面已换成黄昏，读者看到的仍是缓存里的清晨版。',
      states: ['黄昏版正文', '未调用', '仍是清晨版', '看到清晨版'],
    },
    {
      id: 'purge', label: '主动刷新', short: '刷新',
      caption: '示例工作流会主动清除受影响网址的缓存。下次访问时，云函数用新内容生成网页。',
      states: ['黄昏版正文', '重新生成', '缓存黄昏版', '看到黄昏版'],
    },
  ],
};
