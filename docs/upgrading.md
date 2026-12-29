# 升级和回退博客主题

升级 Astro 版博客只需更新 `@wondershine/theme` 和配套依赖。不要用新版 Starter 覆盖博客目录，以免丢失已有配置。仍在使用 Zola 的博客请参阅[迁移指南](migration.md)。

升级前先记下线上版本，并将当前的配置、内容、资源和依赖文件一起提交或备份，方便回退。

## 1. 确认实际使用的版本

先检查 `astro.config.mjs` 是否导入了 `@wondershine/theme` 并调用了 `wondershine()`，再查看 `package.json` 中的主题来源。主题可以来自 npm、本地归档（`file:vendor/*.tgz`）或本地源码目录。

`package-lock.json` 记录实际安装的版本。单独更新 Git 子模块不会改变 npm 依赖。升级前，核对目标版本的 `engines.node` 和 `peerDependencies.astro`，确认 Node.js 和 Astro 版本兼容。如果安装了 `@wondershine/cli`，它的版本号要与主题一致。

## 2. 更新 npm 依赖

用 Studio 管理版本时，在「主题维护 → 主题版本」里选择发行渠道或固定版本。要让部署流水线跟随所选渠道，见[部署设置](deployment.md#用-studio-选择主题版本)。

在 [Starter](getting-started.md) 中，`npm install` 安装模板指定的版本，`npm run theme:install` 则切换到 `latest` 渠道的主题和匹配的 Astro。**从预发行版切换到稳定版可能会降级。** 例如，稳定版 0.3.1 不支持文末回链、`/articles.xml`、单页抓取设置、GEO、训练爬虫开关、CLI 和按需渲染。切换到这个版本时，脚本会移除 CLI 依赖。

手动升级前，先查询[目标版本](npm-releases.md#选择安装渠道)。下面以 `latest` 为例，也可以换成 `next`、`canary` 或具体版本号。

```sh
npm view @wondershine/theme@latest version engines peerDependencies exports --json
```

检查返回的 `exports`。配套 CLI 依赖 `./site`，按需渲染还需要 `./publish`。EdgeOne 站点还要[核对发布脚本使用的接口](on-demand.md#确认主题版本)。把下面命令里的占位符分别换成查询到的 `version` 和 `peerDependencies.astro`。不用 CLI 时，去掉最后一个依赖。

```sh
npm install --save-exact "@wondershine/theme@<主题版本>" "astro@<Astro版本>" "@wondershine/cli@<主题版本>"
```

从 `file:vendor/...` 切换到 npm 时也可以使用这条命令。更新后核对依赖清单和锁文件，保留旧归档以便回退。

继续使用本地包时，用不同的文件名保存新版 `.tgz`，再更新依赖路径和锁文件。`npm ci` 只会安装锁定的版本。Starter 没有 `theme:sync` 命令。

## 3. 核对配置与公开内容

站点配置会覆盖主题默认值，数组会整体替换。没有显式配置的选项将采用新版本的默认值。请在博客 CI 中用锁定的依赖构建站点，再检查预览结果。

升级到支持 [GEO](configuration.md#生成式引擎优化geo) 的版本后，主题默认生成 `llms.txt`、`llms-full.txt` 和允许收录的正文页面的 `index.md`。同名手写文件优先。即使已有 `public/llms.txt`，主题仍会生成其他文件。如果不希望汇集全文，请在升级前将 `config.toml` 的 `[extra.geo]` 下的 `enable` 设为 `false`，并检查手写文件。

主题默认通过[抓取许可](configuration.md#抓取许可)禁止 GPTBot、ClaudeBot 和 CCBot 抓取全站。旧站无需补配置。若已在 `[extra.robots]` 中写入 `block_ai_training = false`，主题会保留这个选择。此设置独立于 GEO。升级后请检查线上 `/robots.txt`，尤其留意手写文件或托管平台覆盖规则的情况。

升级后未设置 `geo.recommend_posts` 的站点仍沿用首页手选列表。[独立推荐](configuration.md#单独设置-ai-索引推荐)和[作者别名与公开资料](configuration.md#作者身份)均可选。自动生成的目录和全文会追加 WonderShine 技术栈说明。如果已有脚本解析全文，请按二级标题识别篇名，一级标题现在只用于站名。单篇正文标题层级也会自动调整，无需修改源文件。

升级不会改写你的站点文件。以前依赖主题示例邮箱、项目 GitHub 或示例个人标签的站点，升级后这些位置会留空。已经保存到站点文件里的示例内容仍会显示，请按需检查作者资料和社交链接。

动态友链按以下顺序读取第一份存在的清单，Studio 也在原文件中保存修改。默认语言同样适用。

1. `public/data/friends.<语言>.json`
2. `public/data/friends.json`
3. `static/data/friends.<语言>.json`
4. `static/data/friends.json`

译文没有独立清单时，编辑译文会单独保存该语言的文件。如果移除译文文件会让另一份旧译文重新生效，Studio 会保留两份文件并提示合并。

先升级主题，再用新版 Studio 管理[社交媒体](configuration.md#社交媒体)。打开设置或只修改简介不会迁移链接。未设置 `extra.social.links` 时，侧栏继续读取 `extra.sidebar.profile.socialMedia`，页脚读取 `extra.footer.social_media.left` 和 `right`。旧站已有的 `extra.site.author.same_as` 在未指定社交开关时仍显示于作者行。设置 `extra.geo.show_social_links = false` 可关闭自动添加的外链。

旧站若给某种语言单独写过 `same_as`，首次迁移会保留该语言的主页列表，包括明确设置的空列表。后来单独选入 GEO 的链接仍按 GEO 设置显示。已经迁移并删除的旧账号不会因升级重新显示。

首次修改并保存链接时，Studio 按网址合并，保留各位置的顺序、显示差异和旧字段。只有旧站已填写作者姓名时，原来指定的本人主页才会预选进入 GEO。未署名的站点仍保留本人主页标记，网站图标和主题自带的示例不会自动公开。新列表接管后，即使写入 `links = []` 也不会重新显示旧链接。旧版针对某种语言单独设置的网页位置继续优先，确认网址后可删除对应的旧语言覆盖。回退版本前要核对保留的旧字段，它们不会跟着新表更新。

| 检查项 | 需要确认的内容 |
| --- | --- |
| 网址 | 首页、文章、关于页和系列页面可以打开，历史链接和标题锚点仍然有效 |
| 首页动态 | 自定义过首页样式时，检查[动态面板](configuration.md#首页动态)收起后的链接和展开按钮。桌面端推荐区默认高度为 380 像素，手机上与封面搭配的动态面板最小高度为 240 像素 |
| 多语言 | 默认语言和译文之间能切换，各语言的 `data*.toml` 都有完整的导航列表 |
| 动态 | `/threads/`、动态详情、`/timeline/` 和话题页正常。旧的 `/notes/` 和 `/thread/` 需要另设重定向 |
| 公开范围 | 公开站点里没有草稿、`render = false` 的内容、未到发布时间的文章或草稿目录下的内容 |
| 资源和服务 | 同目录图片、公共资源和自定义 CSS 加载正常，评论标识、搜索和其他外部服务仍然有效 |

使用当前 Starter 的主题时，`/atom.xml` 和 `/rss.xml` 收录文章、动态和有日期的合集章节，普通独立页面不在其中。只订阅文章和章节可以用 `/articles.xml`。如果配置过 `feed_filenames`，要补齐所需的文件名或恢复默认值。详见[动态与订阅](configuration.md#动态与订阅)。

已有[订阅页](configuration.md#订阅页)可以保留原网址和正文中的 `{{ subscribe_list() }}`。未配置 `channels` 时，主题仍读取 `[extra.subscribe]` 下的 `wechat_url`、`follow_url` 和 `rss_url`。

普通页面上的旧短代码沿用原来的订阅顺序。自定义 `rss_url` 只替换首个订阅源，已生成的「文章 RSS」和「动态 RSS」仍会列出。未配置 `wechat_url` 时，Studio 和主题只在当前语言有公开的公众号页时自动补上入口，支持自定义地址。手写的渠道列表仍按原顺序生效。

新站的订阅页默认只提供订阅源。保存渠道列表后，该语言按列表显示，旧链接不会再自动追加。

[静态博客](deployment.md#静态博客)只需发布新构建的 `dist/` 目录，[按需站点](on-demand.md#后续发布)部署新版后还要手动同步一次内容。EdgeOne 用户请核对[云函数、发布脚本和工作流的升级顺序](on-demand.md#升级已有-edgeone-站点)。

## 4. 回退与 Studio 的边界

先备份升级后新增的文章，再恢复上个版本配套的 `package.json`、`package-lock.json` 和本地主题包，重新安装依赖、构建并发布。静态博客也可以直接恢复上一次的构建结果。

Studio 和主题独立发行，升级或回退主题不会改变 Studio 的版本。详见 [Studio 客户端](studio-apps.md)和 [Studio 发行](studio-releases.md)。
