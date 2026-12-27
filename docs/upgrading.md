# 升级已有 Astro 站点的主题

适用于已接入 `@wondershine/theme` 的 Astro 博客。Zola 站点见[迁移指南](migration.md)。

## 1. 确认实际使用的版本

- `astro.config.mjs` 应导入 `@wondershine/theme` 并调用 `wondershine()`。
- `package.json` 中的主题来源可能是 npm、`file:vendor/*.tgz` 或本地源码路径。
- `package-lock.json` 记录实际安装的版本。更新源码 submodule 不会改变 npm 依赖。
- 目标版本的 `engines.node` 和 `peerDependencies.astro` 决定可用的 Node.js 和 Astro。安装了 `@wondershine/cli` 时，CLI 与主题使用同一版本。

升级前提交或备份配置、内容、资源和依赖文件，记录部署版本。不要用新版 Starter 覆盖站点文件。

## 2. 更新 npm 依赖

通过 Studio 管理版本时，在「主题维护 → 主题版本」选择渠道或固定版本。流水线跟随渠道的配置见[部署设置](deployment.md#用-studio-选择主题版本)。

[Starter](getting-started.md) 用 `npm install` 安装模板指定的版本。运行 `npm run theme:install` 会切换到 `latest` 和匹配的 Astro，有可能降级。稳定版 0.3.1 缺少文末回链、`/articles.xml`、单页抓取控制、GEO、训练爬虫开关、CLI 和按需渲染入口。切换到这个版本时脚本会移除 CLI 依赖。

其他站点或需要固定版本时，先查询目标[发行渠道](npm-releases.md#选择安装渠道)。以下命令以 `latest` 为例，也可以换成 `next`、`canary` 或具体版本号。

```sh
npm view @wondershine/theme@latest version engines peerDependencies exports --json
```

- `exports` 中有 `./site` 才能使用配套 CLI。按需渲染还需 `./publish`。EdgeOne 站点还要[核对发布脚本使用的接口](on-demand.md#确认主题版本)。
- 将下列占位符换成查询结果中的 `version` 和 `peerDependencies.astro`。不使用 CLI 时，去掉最后一个依赖。

```sh
npm install --save-exact "@wondershine/theme@<主题版本>" "astro@<Astro版本>" "@wondershine/cli@<主题版本>"
```

从 `file:vendor/...` 切换到 npm 也用这条命令。核对依赖清单和锁文件，保留旧归档供回退。

继续使用本地包时，用新的文件名保存 tgz，更新依赖路径和锁文件。`npm ci` 只安装锁定版本。Starter 不提供 `theme:sync`。

## 3. 核对配置与公开内容

站点配置覆盖主题默认值，数组整体替换。未显式设置的选项会沿用新版默认值。

升级到支持 [GEO](configuration.md#生成式引擎优化geo) 的版本后，主题默认生成 `llms.txt`、`llms-full.txt` 和允许收录的正文页面的 `index.md`。同名手写文件优先。即使已有 `public/llms.txt`，主题仍会生成其他文件。如果不希望汇集全文，请在升级前将 `config.toml` 的 `[extra.geo]` 下的 `enable` 设为 `false`，并检查手写文件。

主题默认通过[抓取许可](configuration.md#抓取许可)禁止 GPTBot、ClaudeBot 和 CCBot 抓取全站。旧站无需补配置。若已在 `[extra.robots]` 中写入 `block_ai_training = false`，主题会保留这个选择。此设置独立于 GEO。升级后请检查线上 `/robots.txt`，尤其留意手写文件或托管平台覆盖规则的情况。

升级后未设置 `geo.recommend_posts` 的站点仍沿用首页手选列表。[独立推荐](configuration.md#单独设置-ai-索引推荐)和[作者别名与公开资料](configuration.md#作者身份)均可选。自动生成的目录和全文会追加 WonderShine 技术栈说明。如果已有脚本解析全文，请按二级标题识别篇名，一级标题现在只用于站名。单篇正文标题层级也会自动调整，无需修改源文件。

先升级主题，再用新版 Studio 管理[社交媒体](configuration.md#社交媒体)。打开设置或只修改简介不会迁移链接。未设置 `extra.social.links` 时，侧栏继续读取 `extra.sidebar.profile.socialMedia`，页脚读取 `extra.footer.social_media.left` 和 `right`。旧站已有的 `extra.site.author.same_as` 在未指定社交开关时仍显示于作者行。设置 `extra.geo.show_social_links = false` 可关闭自动添加的外链。

首次修改并保存链接时，Studio 按网址合并，保留各位置的顺序、显示差异和旧字段。只有旧站已填写作者姓名时，原来指定的本人主页才会预选进入 GEO。未署名的站点仍保留本人主页标记，网站图标和主题自带的示例不会自动公开。新列表接管后，即使写入 `links = []` 也不会重新显示旧链接。旧版针对某种语言单独设置的网页位置继续优先，确认网址后可删除对应的旧语言覆盖。回退版本前要核对保留的旧字段，它们不会跟着新表更新。

升级后逐项核对以下内容。

- 首页、文章、关于页、系列，以及已有历史 URL 和标题锚点。自定义过首页样式时，检查[动态面板](configuration.md#首页动态)收起后的链接和展开按钮。桌面端推荐区默认高度从 350 像素调整为 380 像素，手机上与封面搭配的动态面板最小高度为 240 像素。
- 默认语言与译文、语言切换、各语言 `data*.toml` 的完整导航列表。
- `/threads/`、动态详情、`/timeline/` 和话题。不要把旧 `/notes/` 或 `/thread/` 当作自动兼容入口。
- 使用当前 Starter 的主题时，`/atom.xml` 和 `/rss.xml` 都收录文章、动态和有日期的合集章节，不含普通独立页面。仅订阅文章和章节用 `/articles.xml`。已配置 `feed_filenames` 的站点需补齐文件名或恢复默认值。见[动态与订阅](configuration.md#动态与订阅)。
- 草稿、`render = false`、未来发布和草稿目录下的内容应从公开构建中排除。
- 同目录图片、公共资源、自定义 CSS、评论标识、搜索及其他外部服务。

在博客 CI 中用锁定依赖构建并核对预览。[静态站](deployment.md#静态博客)仍发布 `dist/`，无需引入云函数。[EdgeOne 站点](on-demand.md#升级已有-edgeone-站点)先部署新版云函数，再更新发布脚本并同步内容。其他按需站点也需在部署后重新同步。

## 4. 回退与 Studio 的边界

回退时恢复配套的 `package.json`、`package-lock.json` 和本地 tgz，重新安装并构建发布。静态站也可直接恢复旧构建产物。单独保留升级后新增的文章。

Studio 和主题独立发行，升级一方不会更新另一方。参见 [Studio 客户端](studio-apps.md)和 [Studio 发行](studio-releases.md)。
