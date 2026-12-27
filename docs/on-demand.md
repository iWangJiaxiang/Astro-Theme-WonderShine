# 按需渲染

只改文章、动态或上传文件时，CI 把改动同步到存储，读者访问时由云函数渲染页面。适合发文频繁、全站构建耗时较长的博客。需维护云函数、对象存储和 CDN 缓存。Studio 的保存方式不变。

默认的 [`wondershine()` 静态构建](deployment.md#静态博客)只需托管 `dist/`。升级主题不会自动开启按需渲染，静态站无需安装以下依赖或配置云函数。

| 发生了什么 | 谁来处理 |
| --- | --- |
| 改主题、代码、配置或站点资源 | Astro 构建一次，部署模板和静态资源，再同步内容 |
| 提交文章、动态、分类数据或上传文件 | CI 从 Git 读取内容，更新索引、正文和附件，刷新受影响的 URL |
| 有人访问，CDN 没有缓存 | 云函数读当前版本，按路由取正文，用同一套 Astro 组件输出 HTML |
| 再次访问 | CDN 命中时直接返回。示例缓存 300 秒，之后 600 秒内可先返回旧页并在后台刷新 |

## 在 EdgeOne Pages 启用

在独立博客仓库操作。先保留原站，在新的 Pages 项目验证，预览和生产使用独立的存储。

### 确认主题版本

在已安装依赖的博客根目录检查发布接口。

```sh
node --input-type=module -e "console.log(Object.keys(await import('@wondershine/theme/publish')))"
```

当前示例需要同时列出 `publishSite` 和 `isEdgeOneCacheablePath`。若导入失败或缺少其中一项，先[核对并升级主题](upgrading.md#2-更新-npm-依赖)。已有站点请按[升级步骤](#升级已有-edgeone-站点)更新复制到博客仓库的脚本。

使用符合主题要求的 Node.js 22 安装适配器和 Blob SDK，提交依赖清单和锁文件。

```sh
npm install --save-exact @edgeone/astro@1.2.0 @edgeone/pages-blob@0.0.20
```

### 接入博客仓库

1. 将[示例配置](../examples/edgeone/astro.config.mjs)合入 `astro.config.mjs`，将 `.edgeone/` 加入 `.gitignore`。
2. 将[发布脚本](../examples/edgeone/publish-edgeone.mjs)保存为 `scripts/publish-edgeone.mjs`。
3. 将[内容工作流](../examples/edgeone/publish-content.yml)保存为 `.github/workflows/publish-content.yml`。示例从 `main` 发布。改用其他分支时，同步修改触发条件、任务的 `if` 和检出的 `ref`。

在 `config.toml` 中把 `base_url` 设为正式域名。若用 `ASTRO_SITE_URL` 覆盖它，请给 Pages 构建和内容工作流的发布步骤设置相同的值，确保规范网址、订阅地址和 AI 索引指向同一站点。

| 配置位置 | 变量 |
| --- | --- |
| Pages 构建环境 | `WONDERSHINE_MODE=server` 启用按需路由 |
| Pages 云函数 | `PURGE_TOKEN` 保护缓存刷新接口。国内版另设 `IS_MAINLAND=true` |
| Actions Variables | `EDGEONE_PROJECT_ID` 为项目 ID，`EDGEONE_ORIGIN` 为完整 HTTPS 源，如 `https://blog.example.com` |
| Actions Secrets | `EDGEONE_API_TOKEN` 供发布任务写入 Pages Blob。`PURGE_TOKEN` 与云函数端使用同一个高强度随机密钥 |

### 首次部署

1. 在项目中启用 Pages Blob。
2. 在 Actions 手动运行 **Publish blog content**，写入首个版本。首次同步前请求会收到不可缓存的 503。
3. 在 Pages 用 `npm run build` 构建并部署 `.edgeone/`。云函数通过项目身份读取 `wondershine-blog`，无需 Git 凭据。
4. 连续访问同一篇可缓存的文章，检查 CDN 命中和函数调用日志，再[核对订阅和抓取规则](reader-access.md#核对发布结果)。不要给全站配置覆盖主题响应头的强制缓存规则。

### 后续发布

全站构建和 Pages 自动部署应跳过只改 `content/**`、`data*.toml`、`public/uploads/**` 的提交。平台无法按路径过滤时，关闭自动构建，用独立流水线部署代码。本地预览继续用 `npm run dev`。

- **只改正文**，推送到生产分支后应只运行内容同步。日志里的 `rendered`、`uploaded`、`invalidated` 分别是重新处理的 Markdown 数、上传的内容对象数和刷新的 URL 数。
- **改配置、代码或资源**，先部署站点，再运行一次内容同步。语言包、装备图片、`static/` 和其余 `public/` 文件也按这一流程发布。配置变化可能刷新全站。

### 升级已有 EdgeOne 站点

1. [确认主题版本](#确认主题版本)后，先用新主题构建并部署云函数。路径含 `*`、`:`、`[`、`]` 的页面和附件仍可访问。适配器无法精确刷新这些地址，云函数会返回 `no-store`，每次请求都会回源。
2. 对照[发布脚本](../examples/edgeone/publish-edgeone.mjs)更新博客的 `scripts/publish-edgeone.mjs`，让 `publishSite` 使用 `isCacheable: isEdgeOneCacheablePath`。升级 npm 依赖不会替换这个文件。
3. 手动运行一次 **Publish blog content**。即使正文没变，同步也会从旧队列中移除上述地址，继续重试其他刷新失败的地址。CDN 里已有的旧副本要在控制台清理，或等缓存过期。

## 一致性和用量

- 开启 [GEO](configuration.md#生成式引擎优化geo) 时，同步任务为允许收录的内容生成各语言的目录、全文和单篇 Markdown，并生成全站的 ARD 资源清单 `/.well-known/ard.json`。它们与订阅源共用版本和缓存刷新机制。改稿会更新对应语言的全文，撤稿会移除该页的 Markdown。升级云函数后，新增的资源入口要等新版主题首次同步内容后才会显示。
- 同步任务按[抓取许可](configuration.md#抓取许可)生成 `/robots.txt` 和 `/robot.txt`，默认禁止 GPTBot、ClaudeBot 和 CCBot 抓取。手写同名文件优先。`public/` 或 `static/` 中的手写规则随服务器部署，增删这些文件后也要重新同步内容。
- 同步仍需扫描源文件、校验引用和生成订阅源。CI 可以复用 `.astro/wondershine/markdown.json`，只重算变化的正文及链接目标发生变化的正文。只使用可信分支的缓存。草稿和未来文章不进入公开版本，定时文章到期后需要再次同步。
- 每次回源都校验版本指针。同一函数实例复用当前版本索引，最多缓存 8 篇较短的正文。正文按内容摘要读取，改稿后会使用新键。附件和订阅源支持 `ETag`，命中时返回 304，跳过文件读取。
- 发布时同一份附件只读一次，多语言路径共用存储对象。函数不克隆 Git，不编译 Markdown，不进行封面取色和文章图片转码。图片沿用原图，可在 CDN 配置图片优化。
- 文章目录里的样式表、脚本和字体按文件类型提供给浏览器。只把可信代码放进内容目录。`public/uploads/` 沿用媒体类型清单，其中的脚本按普通下载文件提供。

### 切换版本与刷新缓存

- 同一个存储只允许一个发布任务写入。先上传不可变对象，最后切换 `current`。切换前失败继续使用上一版。切换后刷新失败可重跑同一任务，待刷新的路径会保留。旧对象不会自动删除，按回滚和缓存保留期管理存储。
- 发布任务通过 `POST /__edgeone_revalidate` 分批提交具体路径，包括已删除的路由和附件。普通编辑按页面依赖刷新，共享侧栏和推荐可能等到缓存过期才更新。撤回文档、改址或更换语言时，还会刷新原语言的所有页面，清除这些位置的旧标题与节选。升级旧发布记录后第一次内容变更会刷新所有页面。
- 脚本会核对适配器返回的域名和每个网址。刷新仅作用于 `EDGEONE_ORIGIN`，同一项目的其他域名需单独清理。撤回敏感内容时还需核查 CDN 刷新结果并清理历史对象。不要在站点数据里写入密钥，`public/uploads/` 的内容均视为公开文件。

### 恢复静态部署

暂停同步工作流，去掉 `WONDERSHINE_MODE`，恢复静态构建触发条件，部署 `dist/` 并清理旧缓存。也可以直接还原为 `wondershine()`，移除平台依赖。

## 接入其他平台

其他平台可复用 `publishSite({ root, store, invalidate })` 和页面组件。使用 Vercel、Netlify 或 Cloudflare 时，需接入对应的 Astro 适配器，自行实现存储读写。若要主动刷新缓存，还需提供 `invalidate`。将主题配置为 `wondershine({ mode: 'server', platform: 'astro', source: './source.mjs' })`。

配置 `cache.provider` 后，主题调用 `Astro.cache.set({ maxAge, swr })`。未启用 Astro 缓存时返回标准共享缓存头。请确认目标 CDN 支持 HTML 缓存和 SWR。EdgeOne 的路径过滤规则仅适用于对应的适配器。

| 接口 | 约定 |
| --- | --- |
| 发布端 `store.get(key)` | 强一致读取字符串，不存在时返回 `null` |
| 发布端 `store.set(key, value)` | 原子写入字符串或 ArrayBuffer。只有 `current` 和 `publish-state` 可变 |
| 发布端 `invalidate(paths)` | 可选。收到站内路径数组，刷新失败时抛错。省略则等缓存自然过期 |
| 发布端 `isCacheable(pathname)` | 可选。仅将返回 `true` 的路径传给 `invalidate`，包括失败重试。必须与运行端的缓存策略一致 |
| 运行端 `source.mjs` 导出的 `read(key)` | 强一致读取 `current`，索引和正文返回字符串，`files/` 可返回流或 ArrayBuffer。缺失返回 `null` |

示例使用平台的私有对象存储，按实际 SDK 替换 `bucket`。只允许服务器访问存储，密钥不进入浏览器。

```js
export async function read(key) {
  const object = await bucket.get(key);
  if (!object) return null;
  if (key.startsWith('files/')) return object.body;
  return object.text();
}
```

参考 [EdgeOne Astro 适配器](https://www.npmjs.com/package/@edgeone/astro)、[Pages Blob SDK](https://www.npmjs.com/package/@edgeone/pages-blob) 和 [Astro 缓存](https://docs.astro.build/en/guides/caching/)。
