# 按需渲染

[静态博客](deployment.md#静态博客)每次更新内容后都要重新构建和部署。启用按需渲染后，修改文章、动态或附件时，CI 只需同步内容。你在 Studio 中保存和发布的方式不变。

读者访问页面时，CDN 会先查找缓存，未命中时再由云函数生成 HTML。按需渲染可以减少全站构建的次数，但需要维护云函数、对象存储和 CDN 缓存。如果托管平台只提供静态文件服务，保留 `wondershine()` 的默认配置，发布 `dist/` 即可。升级主题不会自动开启按需渲染。

| 操作 | 处理方式 |
| --- | --- |
| 修改主题、代码、配置或站点资源 | 用 Astro 构建站点，部署模板和静态资源，再同步内容 |
| 提交文章、动态、分类数据或上传文件 | CI 从 Git 读取内容，更新索引、正文和附件，刷新受影响的网址 |
| 访问未缓存的页面 | 云函数读取当前版本，根据路由取出正文，用博客的 Astro 组件生成 HTML |
| 访问已缓存的页面 | 示例配置的缓存有效期为 300 秒。过期后的 600 秒内，CDN 可以先返回旧页面，同时在后台刷新缓存 |

## 在 EdgeOne Pages 启用

以下改动都在博客仓库中完成。建议先保留原站，用新的 Pages 项目验证部署，并为预览和生产环境分别配置存储。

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

1. 把[示例配置](../examples/edgeone/astro.config.mjs)合入 `astro.config.mjs`，在 `.gitignore` 中排除 `.edgeone/`。
2. 把[发布脚本](../examples/edgeone/publish-edgeone.mjs)保存为 `scripts/publish-edgeone.mjs`。
3. 把[内容同步工作流](../examples/edgeone/publish-content.yml)保存为 `.github/workflows/publish-content.yml`。示例从 `main` 发布。如果使用其他分支，触发条件、任务的 `if` 和检出的 `ref` 都要改。

在 `config.toml` 中把 `base_url` 设为正式域名。如果使用 `ASTRO_SITE_URL`，部署和同步步骤应使用同一个值。

| 配置位置 | 变量 |
| --- | --- |
| Pages 构建环境 | `WONDERSHINE_MODE=server` 启用按需路由 |
| Pages 云函数 | `PURGE_TOKEN` 保护缓存刷新接口。国内版另设 `IS_MAINLAND=true` |
| Actions Variables | `EDGEONE_PROJECT_ID` 为项目 ID，`EDGEONE_ORIGIN` 为完整 HTTPS 源，如 `https://blog.example.com` |
| Actions Variables | `ASTRO_SITE_URL` 可选，与 Pages 构建环境中的同名变量保持一致 |
| Actions Secrets | `EDGEONE_API_TOKEN` 供发布任务写入 Pages Blob。`PURGE_TOKEN` 与云函数端使用同一个高强度随机密钥 |

### 首次部署

1. 在 Pages 项目中启用 Pages Blob。
2. 在 Pages 运行 `npm run build`，部署生成的 `.edgeone/` 目录。云函数使用项目身份读取 `wondershine-blog`，无需 Git 凭据。首次同步完成前，页面请求会返回不可缓存的 503。
3. 确认部署已生效，在 GitHub Actions 从 `main` 手动运行 **Publish blog content**，记录当前模板和静态资源的版本并同步内容。验证完成后再切换正式域名。
4. 连续访问同一篇可缓存的文章，通过 CDN 命中记录和函数调用日志确认缓存生效，再[核对订阅和抓取规则](reader-access.md#核对发布结果)。避免用全站强制缓存规则覆盖主题的响应头。

### 后续发布

提交只涉及 `content/**`、`data*.toml` 或 `public/uploads/**` 时，只需同步内容。全站构建和 Pages 自动部署都应跳过这类提交。如果平台不支持按路径过滤，可以关闭自动构建，改用单独的流水线部署代码。本地预览仍使用 `npm run dev`。

同步日志里的 `rendered` 是重新处理的 Markdown 文件数，`uploaded` 是上传的内容对象数，`invalidated` 是刷新的网址数。

如果改动涉及配置、代码或站点资源，先部署站点，再从 `main` 手动运行一次 **Publish blog content**。手动运行代表你已确认对应的部署上线，工作流不会查询 Pages 的部署状态。即使正文没变，同步也会刷新可缓存的 HTML。语言包、装备图片、`static/` 和 `public/` 下除 `uploads/` 外的文件都属于站点资源。

GitHub 的路径过滤会匹配同时修改代码和文章的提交。示例工作流对比本次检出的部署文件和上次手动确认的版本。若两者不一致，自动同步会在写入前停止，后续只改文章的提交也会等待确认。若手动运行排队期间分支前移，核对最新部署后重新发起手动运行。示例忽略 `docs/`、`.github/` 和根目录的 `README*`，自定义构建若依赖这些文件，请调整工作流中的排除项。

### 升级已有 EdgeOne 站点

1. [确认主题版本](#确认主题版本)后，先用新主题构建并部署云函数。路径含 `*`、`:`、`[`、`]` 的页面和附件仍可访问。适配器无法精确刷新这些地址，云函数会返回 `no-store`，每次请求都会回源。
2. 同时更新博客的[发布脚本](../examples/edgeone/publish-edgeone.mjs)和[内容同步工作流](../examples/edgeone/publish-content.yml)。工作流计算 `WONDERSHINE_DEPLOYMENT_ID`，手动运行时设置 `WONDERSHINE_CONFIRM_DEPLOYMENT=true`。升级 npm 依赖不会替换这两个文件。
3. 手动运行一次 **Publish blog content**。同步会记录部署版本，从旧队列中移除无法刷新的地址，继续重试其他刷新失败的地址。CDN 里已有的旧副本要在控制台清理，或等缓存过期。

## 一致性和用量

开启 [GEO](configuration.md#生成式引擎优化geo) 时，同步任务为允许收录的内容生成各语言的目录、全文、单篇 Markdown 和全站的 ARD 资源清单 `/.well-known/ard.json`。它们与订阅源共用版本和缓存刷新机制。改稿会更新对应语言的全文文件，撤稿时还会移除该页的 Markdown 路径。升级后若仍在读取不支持 GEO 的旧内容版本，页面会等到首次用新主题同步内容后再显示入口。

同步任务按[抓取许可](configuration.md#抓取许可)生成 `/robots.txt` 和 `/robot.txt`，默认禁止 GPTBot、ClaudeBot 和 CCBot 抓取。手写同名文件优先。`public/` 或 `static/` 中的手写规则随服务器部署，增删这些文件后也要重新同步内容。

每次同步都要扫描源文件、校验引用并生成订阅源。CI 可以复用可信分支的 `.astro/wondershine/markdown.json` 缓存，只重新处理正文或链接目标有变化的文件。草稿和未到发布时间的文章不会进入公开版本，定时文章到期后需要再次同步。

每次回源时，云函数都会核对当前版本。同一实例可以复用这个版本的索引，并缓存最多 8 篇较短的正文。正文按内容摘要读取，改稿后会使用新键。文章的 `HEAD` 请求跳过正文读取和渲染。附件和订阅源支持 `ETag`，命中时返回 304，跳过文件读取。

刷新只针对精确路径。带查询参数的请求和短链返回 `no-store`，会增加回源次数。修改短链目标不会触发全站 HTML 刷新。若在 CDN 另设缓存规则，确保短链能收到原始查询参数。

发布时，同一份附件只读取一次，不同语言的路径共用同一个存储对象。云函数无需克隆 Git 仓库或编译 Markdown，也不提取封面颜色或转码文章图片。默认返回原图，需要压缩时可以启用 CDN 图片优化。

文章目录里的样式表、脚本和字体会按文件类型提供给浏览器，因此只能放入可信代码。`public/uploads/` 则按媒体类型清单处理文件，其中的脚本只能下载。

Pages 优先提供静态文件。若同步报 `Static file shadows published`，检查报错路径对应的静态文件。例如 `static/uploads/photo.jpg` 会遮住 `public/uploads/photo.jpg`。把旧副本移走，重新部署后再手动同步。

装备页引用的图片要先放在 `src/assets/equipments/` 下，随站点部署。同步前会检查各语言公开装备页的图片路径，缺图会中止本次发布，保留原版本。

### 切换版本与刷新缓存

同一时间只能有一个发布任务写入同一个存储。任务先上传不可变对象，最后切换版本指针 `current`。如果在切换前发布失败，读者仍会看到上一版。EdgeOne 每批最多刷新 50 个地址。若接口报错或确认不完整，任务会保留失败批次和后续批次，重新运行即可。若进程意外中断，重试可能重复刷新已完成的批次。

旧版本的对象不会自动删除。清理前要确认这些对象是否仍在缓存有效期内，或是否需要保留以便回退。

发布脚本通过 `POST /__edgeone_revalidate` 分批提交要刷新的路径，包括已删除的路由和附件。普通修改只刷新依赖这些内容的页面，共享侧栏和推荐内容可能要等缓存过期才更新。撤回内容、修改网址或切换语言时，脚本还会刷新原语言的所有页面，清除旧标题和摘要。升级旧版发布记录后的第一次内容变更会刷新全站。

脚本逐一核对适配器返回的域名和网址。刷新只对 `EDGEONE_ORIGIN` 生效，同一项目下的其他域名需要单独清理。撤回敏感内容时，还要核查 CDN 刷新结果并清理历史对象。`public/uploads/` 下的文件都视为公开文件，站点数据中不要写入密钥。

### 恢复静态部署

先暂停内容同步工作流，移除 `WONDERSHINE_MODE`，恢复静态构建的触发条件，再部署 `dist/` 并清理旧缓存。如果不再使用按需渲染，也可以把主题配置改回 `wondershine()`，移除平台依赖。

## 接入其他平台

其他平台可复用 `publishSite({ root, store, invalidate })` 和页面组件。使用 Vercel、Netlify 或 Cloudflare 时，需接入对应的 Astro 适配器，自行实现存储读写。若要主动刷新缓存，还需提供 `invalidate`。将主题配置为 `wondershine({ mode: 'server', platform: 'astro', source: './source.mjs' })`。

配置 `cache.provider` 后，主题只对完整的公开响应调用 `Astro.cache.set({ maxAge, swr })`。未启用 Astro 缓存时，主题用 `CDN-Cache-Control` 设置 SWR，浏览器每次复用前都要重新验证。仅识别 `Cache-Control` 的共享缓存仍可按 `s-maxage` 缓存。请确认目标 CDN 支持 HTML 缓存和 SWR。

| 接口 | 约定 |
| --- | --- |
| 发布端 `store.get(key)` | 强一致读取字符串，不存在时返回 `null` |
| 发布端 `store.set(key, value)` | 原子写入字符串或 ArrayBuffer。只有 `current` 和 `publish-state` 可变 |
| 发布端 `deployment` | 可选。传入 `{ id, confirmed }`。用部署输入的稳定摘要作为 `id`，只在确认部署生效后将 `confirmed` 设为 `true` |
| 发布端 `invalidate(paths)` | 可选。收到站内路径数组，刷新失败时抛错。省略则等缓存自然过期 |
| 发布端 `invalidateBatchSize` | 可选。每批最多刷新的路径数，须为正整数。默认一次提交全部路径 |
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
