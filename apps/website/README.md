# WonderShine 官网与作者指南

两个私有 Astro 工作区共用仓库根目录的 npm 锁文件、品牌标志和公开地址配置。博客主题包、Studio 和 Demo 都可以独立运行。

| 站点 | 根目录构建命令 | 静态产物 | 默认挂载路径 |
| --- | --- | --- | --- |
| 产品官网、Studio 介绍和下载 | `npm run build:website` | `apps/website/dist/` | `/` |
| Starlight 作者指南 | `npm run build:docs` | `apps/docs/dist/` | `/docs/` |

## 部署地址

同域部署时将官网产物放在站点根目录，将文档产物放在其 `docs/` 子目录。若托管平台支持路径转发，也可分别发布两个产物。保持各自的 `_astro/` 目录和文档的 `pagefind/` 索引。

两次构建都读取以下环境变量。正式构建时填写实际 HTTPS 地址，以生成对应的规范网址。未指定域名时使用站内路径。

| 变量 | 作用 |
| --- | --- |
| `WEBSITE_URL` | 官网根地址，默认 `/`。可用 `https://www.example.org/` 或 `/preview/`。 |
| `DOCS_URL` | 文档站根地址，默认在官网地址下追加 `docs/`。独立域名可用 `https://docs.example.org/`。 |
| `SITE_DEMO_URL` | 可选的 HTTPS 示例博客。留空时官网链接到仓库中的示例源码。 |
| `GITHUB_SHA` | CI 自动提供。文档原文链接定位到构建提交，其他环境默认指向 main。 |

## 更新内容

- 官网首屏可以试写动态和文章，点击动态下方的引用即可阅读文章。输入仅留在当前页面。示例站与 Studio 的截图来自 `assets/readme/`。
- 更换 Studio 下载版本时，同时核对 `src/pages/download.astro` 中的发行标签、真实附件名和签名说明。主题与 Studio 采用独立的发行标签。
- 作者指南使用仓库根目录的 `docs/`。在 `apps/docs/guides.mjs` 中登记公开章节。构建前 `prepare-guides.mjs` 生成 Starlight 所需的标题和摘要，工作区说明只摘录公开的保存方式。改动根目录 Markdown 后重新启动文档开发服务或重新构建。
- 文档正文中的相对 Markdown 链接会指向对应指南。其他仓库文件仍在 GitHub 打开。文档首页维护在 `apps/docs/src/content/docs/index.mdx`。

## 远程检查

`.github/workflows/site.yml` 构建两个工作区，分别上传静态产物，再按默认路径拼装临时预览，检查内部链接、章节锚点、交互示例、搜索和移动目录。Chrome 截图覆盖 390px 和 1440px。工作流不执行公开部署。
