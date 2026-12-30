# WonderShine 官网与作者指南

两个静态站点从同一个仓库构建，产物可以分开部署。官网和文档站都是私有 npm 工作区，不写入博客主题包，也不向仓库提交构建产物。

| 站点 | 根目录构建命令 | 静态产物 | 默认挂载路径 |
| --- | --- | --- | --- |
| 官网、Studio 和下载 | `npm run build:website` | `apps/website/dist/` | `/` |
| Starlight 作者指南 | `npm run build:docs` | `apps/docs/dist/` | `/docs/` |

## 正式站部署

[Verify public sites](../../.github/workflows/site.yml) 在 GitHub Actions 构建和验收同一份站点目录。EdgeOne 直接接收 `public-sites` 产物，官网挂在 [wondershine.jiaxiang.wang](https://wondershine.jiaxiang.wang/)，作者指南挂在 [/docs/](https://wondershine.jiaxiang.wang/docs/)。无需 GitHub Pages、静态分支或第二次构建。

### EdgeOne 和 DNS

1. 在[腾讯云 EdgeOne Makers](https://console.cloud.tencent.com/edgeone/makers) 新建**直接上传**项目，建议命名为 `wondershine`。域名已备案且套餐支持中国大陆节点时选全球加速，否则选全球（不含中国大陆）。CI 不会更改加速区域。记录项目名和项目 ID。若创建时需要上传文件，可先用只含 `index.html` 的目录。无需关联 Git 仓库、配置构建命令、云函数或 Blob。
2. 在项目中绑定 `wondershine.jiaxiang.wang`。在 `jiaxiang.wang` 的 DNS 添加主机记录 `wondershine`，默认线路的 CNAME 目标照抄控制台给出的值。按提示完成域名验证，等 HTTPS 证书生效。国内外共用这条解析。
3. 保留静态目录的 `index.html` 和尾斜杠。正式域名应能匿名访问，关闭 SPA 首页兜底和 HTML 内容改写。不要给 HTML、`/public-site.json` 和 `/docs/pagefind/pagefind-entry.json` 设置长期缓存。
4. 在该项目所属工作空间的 **API Token** 页面为官网单独创建部署令牌。若支持项目授权，只授权这个项目。与 Studio 分开保管。

### GitHub

在 [Settings → Environments](https://github.com/iWangJiaxiang/WonderShine/settings/environments) 创建 `website-production`。在 **Deployment branches and tags** 选择指定分支，只添加分支 `main`。在这个环境中填写以下三项。

| 类型 | 名称 | 值 |
| --- | --- | --- |
| Environment variable | `WEBSITE_EDGEONE_PROJECT` | EdgeOne 项目名，如 `wondershine` |
| Environment variable | `WEBSITE_EDGEONE_PROJECT_ID` | 该项目的完整 ID |
| Environment secret | `WEBSITE_EDGEONE_API_TOKEN` | 官网专用的 Makers API Token |

首次上线先保留自动发布关闭。工作流合入 `main` 后，打开 [Actions → Verify public sites](https://github.com/iWangJiaxiang/WonderShine/actions/workflows/site.yml)，选择 **Run workflow**，分支选 `main`，勾选 `deploy`。未勾选时只验收。正式域名已写在工作流中，GitHub 无需配置域名变量或额外的 PAT。

手动发布成功后，在 [Settings → Secrets and variables → Actions → Variables](https://github.com/iWangJiaxiang/WonderShine/settings/variables/actions) 添加**仓库变量** `WEBSITE_AUTO_DEPLOY=true`。工作流在进入部署环境前读取开关，放在环境变量里不会生效。

暂停自动发布时将开关设为 `false`，另行检查正在运行或排队的任务。回滚时在 EdgeOne 的部署历史中恢复上一个可用版本，再核对 `/public-site.json` 中的 `commit`。线上检查失败时，先按 Actions 日志中的部署 ID 确认是否已经发布。

## 其他托管方式

可从工作流下载 `public-sites`，或分开下载 `website-preview`、`docs-preview`。这三份产物都使用正式站规范网址。更换正式域名时重新构建。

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
- 建站包来自 `examples/starter/`。含英语试写草稿的文件名为 `my-blog.zip`，含简体中文草稿的为 `my-blog-zh-CN.zip`，纯模板为 `my-blog-template.zip`。`src/starter.ts` 只读取列出的公开文件，用户点击下载后才加载。增删模板文件时，用 `git ls-files examples/starter` 核对清单和数量，同步更新 `site.yml` 中的触发路径。不要用目录通配符打包本地草稿或环境配置。
- Studio 工作台截图来自同一工作流的 `apps/studio/test-results/dashboard-desktop.png`。选界面已稳定的帧，更新 `studio-dashboard.png` 后核对 `src/pages/studio.astro` 的三处控件标记。安装包单独发版。更新下载页时同时核实发行标签、附件名、签名及公证状态。
- 指南复用仓库的 `docs/`。增删章节时同步更新 `apps/docs/guides.mjs` 和 `site.yml` 的文档清单，CI 会比对两者。`prepare-guides.mjs` 生成标题和摘要。改动 Markdown 后重启文档开发服务。站内 Markdown 链接指向对应指南，其他仓库文件在 GitHub 打开。

## 检查与发布隔离

站点工作流监听以 `main` 为目标的 PR 和 `main` 推送。自动 Canary 发布成功后，主题工作流也会调用同一套站点验收。同一个 PR 更新时会取消旧的验收任务。其他分支可从 **Run workflow** 手动验收。

| 变更 | 站点 CI | 自动发布 |
| --- | --- | --- |
| 两站源码、工作区依赖、公开指南、引用的图片和建站模板 | 构建并验收 | 仅上游 `main` 常规推送且已开启开关 |
| 主题和 CLI 自动发布 Canary，更新 Starter 的版本 | 按 npm 发布提交重新构建，核对下载包的依赖 | 仅上游 `main` 已开启开关且两个包均可下载 |
| 站点工作流、验收和发布脚本、浏览器字体、草稿文件头解析器 | 构建并验收 | 跳过 |
| 只改 `docs/studio-workspaces.md` 中「保存方式与默认值」以外的内容 | 只比较公开段落 | 跳过 |
| 只改根依赖清单或锁文件、内部文档、未引用的图片、其他产品代码 | 不触发 | 跳过 |

单独升级根目录的共享依赖或修改根构建命令时，如需验证站点，手动运行工作流。验收覆盖规范网址、内部链接、锚点、试写、下载文件、搜索与移动目录。完整产物 `public-sites` 和截图 `site-browser-screenshots` 保留 14 天。

[发布脚本](../../scripts/deploy-public-sites.mjs) 复用 Studio 的 EdgeOne CLI 封装。部署前先核对来源，等 Starter 指定的两个 Canary 包都能下载后再进正式部署队列。出队后重新读取 `main`，核对提交、产物摘要和目标项目 ID。只有部署步骤能读取官网令牌。

若站点输入中只有 Starter 的主题与 CLI 版本同步升到下一版 Canary，自动任务会记录原因并跳过旧包。新版本由 **Theme npm package → public-sites** 接续，使用同一发布提交重新构建两站。其他站点内容或部署代码变化、版本不匹配、手动重跑过期提交仍会拦截。若 npm 尚未完成处理，等待步骤会自动重试下载。持续失败时先检查两个包的可用性，再重跑失败的任务，无需重复发布 npm 包。

发布后从正式域名比对版本文件、官网、Studio 介绍页、下载页、指南首页、入门页和搜索索引入口。等待生效期间只重试读取。自动任务重跑时，线上内容与本次产物一致就跳过上传。手动发布会重新上传。

只改站点文件时不会命中产品发布路径。修改根依赖清单或锁文件时，npm 和 Studio 工作流会先比较变更范围。只有两站构建脚本、独立工作区依赖和文档变更时，跳过自动发版与客户端打包。产品源码和共享依赖的变更仍按原流程处理。

新增站点构建依赖时，用 `npm install -D --install-strategy=shallow -w @wondershine/website <包名>`，文档站替换为 `@wondershine/docs`。检查根锁文件，避免顺带更新共享版本。仓库只保留一份 `package-lock.json`。
