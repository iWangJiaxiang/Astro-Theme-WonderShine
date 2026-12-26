# 按需渲染

默认的 `wondershine()` 继续生成纯静态站。想让 Git 发文跳过全站构建，可以在**独立博客仓库**开启按需模式。Studio 的保存方式不变。

| 发生了什么 | 谁来处理 |
| --- | --- |
| 改主题、代码、配置或站点资源 | Astro 构建一次，部署模板和静态资源，再同步内容 |
| 提交文章、动态、分类数据或上传文件 | CI 从 Git 读取内容，更新索引、正文和附件，刷新受影响的 URL |
| 有人访问，CDN 没有缓存 | 云函数读当前版本，按路由取正文，用同一套 Astro 组件输出 HTML |
| 再次访问 | CDN 命中时直接返回。示例缓存 300 秒，之后 600 秒内可先返回旧页并在后台刷新 |

## 在 EdgeOne Pages 启用

使用包含 `@wondershine/theme/publish` 的主题版本。保留原来的静态部署，先在新的 Pages 项目验证。生产和预览使用独立的存储。

1. 在博客根目录安装可选依赖，使用符合主题要求的 Node 22，提交清单与锁文件。

   ```sh
   npm install --save-exact @edgeone/astro@1.2.0 @edgeone/pages-blob@0.0.20
   ```

2. 合并[站点配置](../examples/edgeone/astro.config.mjs)，把[发布脚本](../examples/edgeone/publish-edgeone.mjs)放到 `scripts/publish-edgeone.mjs`。把[内容工作流](../examples/edgeone/publish-content.yml)放到 `.github/workflows/publish-content.yml`。示例生产分支为 `main`。将 `.edgeone/` 加入 `.gitignore`。
3. 配置环境变量。将正式域名设为 `config.toml` 的 `base_url`。如果使用 `ASTRO_SITE_URL`，部署和同步步骤应使用同一个值。

   | 放置位置 | 名称 | 用途 |
   | --- | --- | --- |
   | Pages 构建环境 | `WONDERSHINE_MODE=server` | 启用按需路由 |
   | Pages 云函数和 GitHub Actions Secrets | `PURGE_TOKEN` | 同一个高强度随机密钥，保护适配器的刷新接口 |
   | Pages 云函数，国内版 | `IS_MAINLAND=true` | 选择国内刷新服务 |
   | Actions Variables | `EDGEONE_PROJECT_ID`、`EDGEONE_ORIGIN` | 项目 ID 和完整 HTTPS 源，如 `https://blog.example.com` |
   | Actions Secrets | `EDGEONE_API_TOKEN` | 仅供发布任务写入 Pages Blob |

4. 为项目启用 Pages Blob，在 Actions 手动运行一次 **Publish blog content** 写入首个版本。然后用 Pages 的 Astro 适配器构建 `npm run build`，部署 `.edgeone/`。函数通过项目身份读取 `wondershine-blog`，不需要 Git 凭据。首次同步前请求会收到不可缓存的 503。
5. 给原有全站构建和 Pages 自动部署设置路径过滤，跳过只改 `content/**`、`data*.toml`、`public/uploads/**` 的提交。若托管平台无法按路径过滤，关闭自动构建，用独立部署流水线更新代码。配置、语言包、装备图片、`static/` 和其余 `public/` 文件变更需重新部署并再同步一次。保留 `npm run dev` 本地预览。

**验证** 在同一域名连续请求同一篇文章，检查 CDN 命中和函数调用日志。改正文后确认只有同步任务运行，日志里的 `rendered`、`uploaded`、`invalidated` 分别表示重新处理的 Markdown 数、上传的内容对象数和刷新的 URL 数。修改配置可能刷新全站。不要给全站设置覆盖主题响应头的强制缓存规则。

## 一致性和用量

- EdgeOne 适配器无法精确刷新路径中含有 `*`、`:`、`[`、`]` 的地址。这些页面和附件仍可访问，但每次请求都会回源。已有站点升级时，先部署新版云函数，再更新 `scripts/publish-edgeone.mjs` 并重跑同步。同步会移除旧队列里的此类地址。若 CDN 已缓存这些地址，需在控制台清理旧缓存或等它过期。
- 同步仍需扫描源文件、校验引用和生成订阅源。CI 可以复用 `.astro/wondershine/markdown.json`，只重算变化的正文及链接目标发生变化的正文。只使用可信分支的缓存。草稿和未来文章不进入公开版本，定时文章到期后需要再次同步。
- 每次回源都校验版本指针。同一函数实例复用当前版本索引，最多缓存 8 篇较短的正文。正文按内容摘要读取，改稿后会使用新键。附件和订阅源支持 `ETag`，命中时返回 304，跳过文件读取。
- 发布时同一份附件只读一次，多语言路径共用存储对象。函数不克隆 Git，不编译 Markdown，不进行封面取色和文章图片转码。图片沿用原图，可在 CDN 配置图片优化。
- 文章目录里的样式表、脚本和字体按文件类型提供给浏览器。只把可信代码放进内容目录。`public/uploads/` 沿用媒体类型清单，其中的脚本按普通下载文件提供。
- 同一个存储只允许一个发布任务写入。先上传不可变对象，最后切换 `current`。切换前失败继续使用上一版。切换后刷新失败可重跑同一任务，待刷新的路径会保留。旧对象不会自动删除，按回滚和缓存保留期管理存储。
- 发布任务通过 `POST /__edgeone_revalidate` 分批提交具体路径，包括已删除的路由和附件。普通编辑按页面依赖刷新，共享侧栏和推荐可能等到缓存过期才更新。撤回文档、改址或更换语言时，还会刷新原语言的所有页面，清除这些位置的旧标题与节选。升级旧发布记录后第一次内容变更会刷新所有页面。
- 脚本会核对适配器返回的域名和每个网址。刷新仅作用于 `EDGEONE_ORIGIN`，同一项目的其他域名需单独清理。撤回敏感内容时还需核查 CDN 刷新结果并清理历史对象。不要在站点数据里写入密钥，`public/uploads/` 的内容均视为公开文件。
- 回退到纯静态时暂停同步工作流，去掉 `WONDERSHINE_MODE`，恢复静态构建触发条件，部署 `dist/` 并清理旧缓存。也可以直接还原为 `wondershine()`，移除平台依赖。

## 接入其他平台

保留 `publishSite({ root, store, invalidate })` 和页面组件。切换 Astro 适配器，使用 `wondershine({ mode: 'server', platform: 'astro', source: './source.mjs' })`。可用 Vercel、Netlify 或 Cloudflare 的 Astro 适配器与对应的 `cache.provider`。主题调用 `Astro.cache.set({ maxAge, swr })`，未配置缓存提供方时返回标准共享缓存头。请确认目标 CDN 支持 HTML 缓存和 SWR。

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
