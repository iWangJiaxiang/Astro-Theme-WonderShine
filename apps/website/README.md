# WonderShine 官网与作者指南

两个静态站点从同一个仓库构建，产物可以分开部署。官网和文档站都是私有 npm 工作区，不写入博客主题包，也不向仓库提交构建产物。

| 站点 | 根目录构建命令 | 静态产物 | 默认挂载路径 |
| --- | --- | --- | --- |
| 官网、Studio 和下载 | `npm run build:website` | `apps/website/dist/` | `/` |
| Starlight 作者指南 | `npm run build:docs` | `apps/docs/dist/` | `/docs/` |

## 部署

托管平台接入源码分支或从 **Verify public sites** 下载 `website-preview`、`docs-preview` 两份产物。无需静态分支。

- **同域**。在一个干净的发布目录放入官网产物，再将文档产物放入其中的 `docs/`。托管平台也可以将 `/docs/*` 转到独立的文档产物。保留两套 `_astro/` 和文档的 `pagefind/` 索引。
- **独立域名**。创建两个静态站点项目，根目录均为仓库根目录。两次构建都设置相同的 `WEBSITE_URL` 和 `DOCS_URL`，使用完整 HTTPS 地址，保证两站之间能往返。

自行构建时，先在 CI 中用 Node.js 24 安装依赖，再执行表中的命令。

```sh
npm ci --include=dev --workspace @wondershine/docs --workspace @wondershine/website --include-workspace-root
```

| 环境变量 | 作用 |
| --- | --- |
| `WEBSITE_URL` | 官网根地址，默认 `/`。支持 `https://www.example.org/` 或 `/preview/`。 |
| `DOCS_URL` | 文档根地址，默认在官网根地址下追加 `docs/`。独立域名示例为 `https://docs.example.org/`。 |
| `SITE_DEMO_URL` | 可选的 HTTPS 示例博客地址。留空时官网链接到示例源码。 |
| `GITHUB_SHA` | GitHub Actions 自动提供。文档原文链接定位到该次构建的提交，未设置时指向 main。 |

使用完整地址构建才能生成正式的规范网址和官网分享图地址。上线后从官网打开文档，再从文档页头返回官网。检查深层链接、搜索和安装包下载。

## 本地编辑

在仓库根目录安装依赖。要同时预览两个站点，在两个终端分别设置以下地址，然后各启动一个服务。

```sh
export WEBSITE_URL=http://127.0.0.1:4321/
export DOCS_URL=http://127.0.0.1:4322/docs/
```

```sh
# 终端一
npm run dev -w @wondershine/website -- --port 4321 --host 127.0.0.1

# 终端二
npm run dev -w @wondershine/docs -- --port 4322 --host 127.0.0.1
```

- 试写内容留在页面内存中。下载时浏览器将动态和文章写入 `wondershine-drafts.zip`，两份 Markdown 都标记为草稿。变更格式时同步[导入指南](../../docs/getting-started.md#导入官网试写的草稿)。
- 两站共用 `apps/public-sites.css` 中的配色和字体。浅蓝 `#B5DAFF` 取自 Logo 中 W 的下半部。
- 官网和指南首页共用内联 SVG `apps/Coastline.astro`。官网的纸飞机和海潮共用 SVG 时间轴，`src/coast.ts` 负责构图、暂停和重播。文档首页只渲染静态海岸。官网分享卡片沿用 `assets/readme/theme-home.png`，页面不加载这张截图。
- 建站包 `my-blog.zip` 来自 `examples/starter/`。`src/starter.ts` 只读取列出的公开文件，用户点击下载后才加载。增删模板文件时，用 `git ls-files examples/starter` 核对清单和数量。不要用目录通配符打包本地草稿或环境配置。
- Studio 工作台截图来自同一工作流的 `apps/studio/test-results/dashboard-desktop.png`。选界面已稳定的帧，更新 `studio-dashboard.png` 后核对 `src/pages/studio.astro` 的三处控件标记。安装包单独发版。更新下载页时同时核实发行标签、附件名、签名及公证状态。
- 指南复用仓库的 `docs/`。在 `apps/docs/guides.mjs` 登记章节，`prepare-guides.mjs` 生成标题和摘要。工作区说明只摘录保存方式。改动 Markdown 后重启文档开发服务。站内 Markdown 链接指向对应指南，其他仓库文件在 GitHub 打开。

## 检查与发布隔离

`.github/workflows/site.yml` 构建两站并检查内部链接、锚点、试写、下载文件、搜索与移动目录。截图由 `site-browser-screenshots` 留存。工作流不部署站点。

只改站点文件时不会命中产品发布路径。修改根依赖清单或锁文件时，npm 和 Studio 工作流会先比较变更范围。只有两站构建脚本、独立工作区依赖和文档变更时，跳过自动发版与客户端打包。产品源码和共享依赖的变更仍按原流程处理。

新增站点构建依赖时，用 `npm install -D --install-strategy=shallow -w @wondershine/website <包名>`，文档站替换为 `@wondershine/docs`。检查根锁文件，避免顺带更新共享版本。仓库只保留一份 `package-lock.json`。
