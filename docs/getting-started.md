# 新建博客

你可以用 Studio 在空文件夹中建站，也可以[下载官网建站包](https://wondershine.jiaxiang.wang/#get-starter)、[查看建站包用法](#使用官网建站包)或[从源码建站](#从源码建站)。

## 用 Studio 创建博客

| 当前情况 | 从哪里开始 |
| --- | --- |
| 还没有博客 | 选「从零新建博客」，指定一个专用空文件夹。Web Setup 选 3，登录后填写建站表单 |
| 博客在 GitHub 等远程仓库 | 选「接入 Git 仓库」，粘贴 HTTPS 克隆地址，选择源码分支。初次下载需要联网。Web Setup 选 2 |
| 博客已在电脑上 | 选「打开本地博客」，指定站点的 Git 根目录，直接编辑原文件。Web Setup 选 1，也可打开没有 Git 的站点目录 |
| 只有手机或平板 | 可以下载已推送的 Git 仓库，或连接自建 Studio。首次创建请先使用桌面 App 或本地 Web 版 |
| 从 Zola 迁移 | 先按[迁移指南](migration.md)准备新目录，保留旧站和历史 |

首次打开桌面 App 时，三个入口并列显示。再次启动时会重开最近的工作区。要添加另一个博客，请选「设置 → 切换工作区 → 添加工作区」。

桌面 App 建站可以离线完成，无需安装 Node.js、Git 或注册托管账号。要使用新建入口，请选 [1.0.0 Beta 桌面版](https://github.com/iWangJiaxiang/WonderShine/releases?q=studio-v1.0.0-beta)。请按[下载页](https://wondershine.jiaxiang.wang/download/)的说明选择系统和处理器对应的安装包。中文系统安装后可搜索「奇光Studio」，其他语言可搜索「WonderShine Studio」。如果系统拦截安装，请核对来源、发行说明和签名状态，保留安全保护。

在桌面 App 中选「从零新建博客」，新建一个专用的空文件夹。隐藏文件和已有的 `.git/` 也算内容，请保留原文件。选好后直接按下方[填写站点信息](#填写站点信息)继续。以下终端命令仅供安装本地 Web 版时使用。

正式版 1.0.0 没有新建入口。也可以用 main 分支的本地 Web 版创建博客。

本地 Web 版需要 Node.js 22.23.4 或更高版本和 npm。在下载的主题源码根目录运行以下命令。

```sh
npm ci
npm run setup -w @wondershine/studio
npm run doctor -w @wondershine/studio
npm run studio:dev
```

Setup 不预选模式。新站选择 3，指定一个可写的空目录，或在已有目录下指定新文件夹。保留默认地址 `http://localhost:5173`，设置管理员和至少 12 个字符的密码。按终端提示登录。已有 `apps/studio/.env` 时，Setup 会保留它，切换站点请参考[本地配置](deployment.md#creator-studio)并先备份配置。

### 填写站点信息

1. 填入公开显示的名称和作者，可选填简介。选择博客主语言，检查站点时区。主语言会决定无语言后缀文件的含义，与 Studio 的界面语言分开。
2. 选择初始导航。精简模式只有文章和关于，默认模式增加动态和时间线，完整模式再加入系列和话题。确认后点「创建并打开博客」。Studio 创建独立的 `main` 分支和首次提交，不下载依赖、不推送、不带演示文章。
3. 在「使用指南」检查站点信息、导航菜单和关于页。顶部、左侧、页脚链接可单独修改。自动添加的动态和时间线由「动态页面 → 全站」控制。检查手动添加的链接是否有对应页面。
4. [写第一篇文章](studio-first-article.md)。先保存草稿。准备公开时，检查发布时间和时区，在「发布设置」关闭「保留为草稿」并再次保存。回到「使用指南」点「重新检查」，确认已到发布时间的文章至少有一篇。此时文章仍在本机。
5. 在「使用指南」复制[首次部署提示词](ai-deployment.md)，让 AI 编程助手打开刚才的博客目录。它会指导你确认源码可见性、注册账号、配置仓库和托管。没有域名时可用平台分配的根域名，上线前把 `https://blog.invalid` 改成该网址。

### 预览、上线与第二次发文

1. **找回进度**。打开「使用指南 → 首次上线检查」。检查只读取已保存的配置、内容和锁文件。外部链接和未识别的菜单需手动验证。初次安装依赖或切换分支后，点「重新检查」。
2. **本机预览**。在桌面端使用「打开博客文件夹」。审阅依赖和脚本后，在新博客目录依次执行 `npm run theme:install` 和 `npm run dev`，保留生成的锁文件。默认端口是 4321，可从指南打开首页或所选文章。端口被占用时，请打开终端显示的地址。没有 Node.js 时，可先使用编辑器的正文预览。
3. **确认上线**。Studio 新建站点的 `npm run build` 和 `npm run verify` 会检查公开域名根网址，优先读取 `ASTRO_SITE_URL`，否则读取 `base_url`。占位域名和本机地址会阻止生产构建。用未登录的浏览器打开正式网址和首篇文章后，在指南中标记首次核验。此记录按设备、工作区和网址保存。
4. **继续写作**。AI 首次推送后，桌面本地工作区可在指南中「重新读取 origin」。没有远端时可添加纯 HTTPS 地址，这只改变本地 Git 配置。之后保存、提交、同步，再核对部署记录。本地 Web 版另用 Git 工具推送。手机选择「远程仓库」，只粘贴 HTTPS 地址，另行登录并选择源码分支。

### 保护原稿

升级网页版后，如果「使用指南」显示「单独导出旧版草稿」，请把这份备份另存到私密目录。早期草稿没有标明博客，未保存过或原文件已变更的草稿不会自动归入当前站点。试读后确认所属博客，再将正文复制到新草稿。导出不会删除旧稿。

新选的本地 JPEG 默认在上传前去掉常见定位和相机信息。其他格式、链接导入、历史照片和文件名需要自行检查。上传会保存文件，取消选图不会删除文件。请勿把私密照片放在 `public/` 下。

换设备前先同步，或在指南中「导出文稿备份」，把 JSON 保存在仓库外。选择该文件试读，分别确认本机草稿和已保存版本。恢复时将正文复制到新草稿，核对属性，避免覆盖原稿。首页和时间线索引、Studio 内容库以外的自定义页面、图片、配置和 Git 历史请另行备份。建站中断时保留原目录，换空目录重试。遇到问题可在[问题反馈](https://github.com/iWangJiaxiang/WonderShine/issues)提供脱敏信息。

新站使用精简导航时，首页横幅默认跟随站名和简介。Studio 保存站点信息时只更新仍与原值一致的横幅文字，保留自定义 HTML。需要完全独立编辑时，可将 `config.toml` 中 `[extra.top.banner_left]` 下的 `follow_site_info` 设为 `false`。

## 使用官网建站包

在[官网首页](https://wondershine.jiaxiang.wang/#get-starter)点「获取建站包」，填写博客名称并下载。试写和打包需要浏览器启用 JavaScript。无法启用时，可以在 Studio 中从零建站或[从源码建站](#从源码建站)。

官网提供的建站包包含一个已经配置好 WonderShine 主题的 Astro 项目。勾选「将试写的文章和动态存为草稿」后，英语稿下载为 `my-blog.zip`，简体中文稿下载为 `my-blog-zh-CN.zip`。每包包含两份试写草稿。Markdown 中的图片路径会保留，请另行添加图片文件。只要模板时，取消勾选即可下载 `my-blog-template.zip`。解压后，你可以直接编辑其中的 Markdown 文件，也可以[用 Studio 写作](#连接-studio-编辑器)。

如果你想自己导出模板，可以[从源码建站](#从源码建站)。已有的 Zola 版 WonderShine 博客可以按[迁移指南](migration.md)转换为 Astro 站点。

<a id="3-安装并预览"></a>

## 在本地预览

本地预览需要 Node.js **22.23.4+** 和 npm。解压建站包后，进入博客根目录（`package.json` 所在的目录），运行以下命令。

```sh
npm install
npm run dev
```

打开终端显示的地址（默认为 `http://127.0.0.1:4321/`），就能看到博客首页。模板的默认语言是英语，中文首页在 `/zh-CN/`。从中文首页打开《为想法留一个地方》，就能看到主题如何排版文章。

随建站包下载的[试写草稿](#导入官网试写的草稿)保存在 `content/` 目录中。博客预览只显示公开内容，因此页面上暂时看不到这些草稿。

<a id="4-换成自己的内容"></a>

## 换成自己的内容

在 `config.toml` 中填写站名（`title`）、简介（`description`）和作者（`author`）。本地预览可以沿用示例域名，上线前把 `base_url` 改为正式域名。

<a id="写第一条内容"></a>

### 新建 Markdown 文章

每篇文章可以单独放在一个目录里。例如，在 `content/articles/my-first-post/` 中新建 `index.md`，发布后就能通过 `/articles/my-first-post/` 访问这篇文章。

```markdown
+++
title = "My first post"
layout = "post"
date = 2026-01-01
draft = false
description = "A short introduction."

[taxonomies]
tags = ["design"]
categories = ["journal"]
+++

## Hello

This is my first post.
```

暂时不发布的文章设为 `draft = true`。引用同目录的图片时用相对路径，引用 `public/uploads/` 下的图片时用 `/uploads/文件名`。

删除示例内容时，保留各目录的 `_index.md` 和对应译文，同时清理其他文章、动态和话题中指向已删内容的链接。

<a id="直接写动态"></a>

### 修改一条动态

在 `content/threads/` 下找到示例动态的目录，打开其中的 `index.zh-CN.md`。第二个 `+++` 之后是动态正文，修改并保存后，刷新 `/zh-CN/threads/` 就能看到改动。

### 导入官网试写的草稿

如果下载建站包时勾选了「将试写的文章和动态存为草稿」，解压后就能在以下位置找到这两份文件。具体路径见包内的 `README.md`。文章目录的编号取自动态 UUID 的前八位。旧版包中的文章目录仍叫 `after-the-hike`。

| 草稿文件 | 默认语言下的公开网址 |
| --- | --- |
| `content/articles/post-<编号>/index.md` | `/articles/post-<编号>/` |
| `content/threads/<UUID>/index.md` | `/threads/<UUID>/` |

要把草稿导入已有博客，可以单独下载 `wondershine-drafts.zip`。每次下载会生成一对新路径。含稿建站包中已经有同一份试写内容，无需重复导入。确认博客中没有同名文件后，把压缩包解压到博客根目录，合并两个 `content/` 目录。

含稿建站包可选择草稿语言。选「简体中文」后，两份文件名都是 `index.zh-CN.md`，公开网址会加上 `/zh-CN/` 前缀。在 Studio 的内容语言中选择简体中文即可找到草稿。此选项只决定试写内容的归属，不会翻译正文或改变网站的默认语言。

每次下载都会生成新的文章编号和动态 UUID。要让读者在同一篇内容的语言版本间切换，先导入一份原稿。在 Studio 编辑原文，选择「添加语言」、目标语言和「创建译文」，再把译文的标题、摘要和正文填入新草稿。文章和引用它的动态要分别操作。

如果两种语言已经分两次下载，请保留两个原包。用一个包建站，把另一包的文字复制到相应的译文草稿，核对配图和引用后再发布。已有独立网址的文章可以用正文链接互相指引，创建译文不会合并两篇独立稿件。

动态通过 `extra.references[].path` 引用文章的各语言版本。即使选择简体中文，引用仍以 `index.md` 结尾。如果修改了文章目录名，也要更新这个路径。动态目录名、`extra.id` 和详情页路径中的 UUID 必须一致。

这两份 `index.md` 都使用博客的默认语言。Starter 默认使用英语，如果你主要用中文写作，可以先[把中文设为默认语言](#如果希望中文是默认语言)。如果保留英语作为默认语言，请将中文译文保存在同一目录的 `index.zh-CN.md` 中。手动设置顶层 `path` 时，中文路径要加上 `zh-CN/` 前缀。

导入后，可以在 [Studio 的「文章」列表](studio-first-article.md)里按标题查找并编辑草稿。要在博客预览中看到原文和文末的动态，两份文件都要设置 `draft = false`，且 `date` 不能晚于当前时间。

### 站点目录

| 文件或目录 | 用途 |
| --- | --- |
| [`astro.config.mjs`](../examples/starter/astro.config.mjs) | 用 `wondershine()` 接入主题路由 |
| `config.toml` | 站名、作者、正式域名、语言和主题设置 |
| `data.toml`、`data.<语言>.toml` | 导航、标签、分类及各语言的显示名称 |
| `content/articles/` | 文章 |
| `content/threads/` | 动态，公开网址为 `/threads/<UUID>/` |
| `content/topics/` | 文章和动态共用的话题 |
| `content/collections/` | 系列文章和章节等分组内容 |
| `content/pages/` | 「关于」等独立页面 |
| `public/` | 公共图片、图标和 `css/custom.css` |

### 如果希望中文是默认语言

主题把没有语言后缀的文件视为默认语言的内容。如果只修改 `default_language`，原有的英文内容就会被识别为中文。更换默认语言还会影响已经发布的网址，因此迁移已有博客时，建议保留原来的[语言配置](configuration.md)。

1. 给英文文件加上语言后缀，再去掉中文文件的语言后缀。例如先把 `index.md` 改为 `index.en.md`，再把 `index.zh-CN.md` 改为 `index.md`。`_index.md` 和 `pages/about.md` 也要改。
2. 把 `data.toml` 复制为 `data.en.toml`。用 `data.zh-CN.toml` 的中文菜单替换 `data.toml` 里的英文菜单，再移走 `data.zh-CN.toml`。保留 `[[post.tags]]` 里的 `design` 和 `[[post.categories]]` 里的 `journal`，示例内容引用了这两个词条。
3. 在 `config.toml` 中设置 `default_language = "zh-CN"`，把 `[languages.zh-CN]` 及其子表改为 `[languages.en]` 下的英文配置。核对标题、简介、`taxonomies` 和 `extra.locale`。
4. 调整菜单链接。例如 `data.toml` 中的中文文章列表从 `/zh-CN/articles/` 改为 `/articles/`，`data.en.toml` 中的英文列表改为 `/en/articles/`。
5. 更新正文链接和文件头顶层的 `path`、`aliases`。中文路径用 `about`、`threads/<UUID>`，英文路径用 `en/about`、`en/threads/<UUID>`。**不要批量替换 `extra.references[].path`**，它指向内容源文件。
6. 构建后检查 `/`、`/en/`、关于页、文章和动态，确认各页都能切换语言。

<a id="1-准备目录和环境"></a>

## 从源码建站

官网建站包和仓库中的 [Starter](../examples/starter/) 使用同一份模板。从仓库导出模板需要 Git 和 tar，以下命令适用于 Bash、Zsh 和 Windows 上的 Git Bash 或 WSL。

```sh
git clone --depth 1 https://github.com/iWangJiaxiang/WonderShine.git
cd WonderShine
```

<a id="2-复制最小-starter"></a>

把 `examples/starter` 导出到与 `WonderShine/` 同级的 `my-blog/` 目录，以后就用这个目录写作和部署博客。如果已有同名目录，请另取一个名字。

```sh
mkdir ../my-blog &&
  git archive HEAD:examples/starter | tar -x -C ../my-blog &&
  cd ../my-blog &&
  npm pkg set name=my-blog
```

进入 `my-blog/` 后，运行[预览命令](#在本地预览)。

<a id="5-连接创作中心"></a>
<a id="5-连接-studio-编辑器"></a>

## 连接 Studio 编辑器

<a id="浏览器本地模式直接编辑这个站点"></a>

### 在本机运行网页版

还没有博客目录时，请按[用 Studio 创建博客](#用-studio-创建博客)准备空文件夹，在设置向导选 3。已有博客目录时，按下面的步骤选 1。

官网建站包不包含 Studio。要在本机运行网页版，请先在博客根目录的上一级[克隆项目仓库](#从源码建站)。如果已经从源码建站，直接使用现有的 `WonderShine/` 目录即可。

在博客根目录运行以下命令。如果博客预览还在运行，可以另开一个终端。设置向导中的「站点根目录」填写 `pwd` 输出的绝对路径，使用 Git Bash 时填写 Windows 原生路径。

```sh
pwd
cd ../WonderShine
npm ci
npm run setup -w @wondershine/studio
npm run doctor -w @wondershine/studio
npm run studio:dev
```

在设置向导中选择 `1 打开本地博客` 作为内容来源。Studio 的管理员账号独立于 Git 账号，密码至少需要 12 个字符。

Studio 启动后，默认访问地址是 `http://localhost:5173`。本地模式下，Studio 会把改动直接写入博客目录，不会自动提交或推送。

设置向导会把配置写入 `apps/studio/.env`，但不会覆盖已有文件。沿用旧配置时，先检查 `STUDIO_SITE_ROOT` 是否指向当前博客，并移除 `STUDIO_INIT_SITE`。相对路径以 `apps/studio/` 为准。从 Git 模式切换到本地模式时，还要清除 `STUDIO_GIT_URL` 和 `STUDIO_GIT_WORKSPACE`。

### 用 App 连接 Git 仓库

- **打开本地博客**进入「本地文件夹」，仅限桌面端。App 直接编辑原仓库，读取当前分支和提交者信息。未配置远端也能提交。
- **接入 Git 仓库**进入「远程仓库」，手机直接显示仓库地址。App 通过 HTTPS 下载到设备的私有目录，支持离线编辑。分支、认证和提交者在「连接与提交设置」中配置。

新解压或导出的博客没有 `.git/`。用桌面版打开前，先在博客根目录初始化 Git 仓库。不使用 Git 时，可以用[本地网页版](#在本机运行网页版)编辑普通目录。

本地仓库根目录必须包含 `.git/`、`content/`、`config.toml` 和 `data.toml`。桌面版暂不支持用 `.git` 文件关联的 worktree 或 submodule。合并或变基期间不能写入。

本地保存和本地提交都不会推送。「同步」会推送工作区指定分支上的提交。点动态编辑器里的「发布」后，如果出现「工作区同步」，请先核对文件清单，确认是否要一起推送其他修改。选「稍后」不会撤销已写入工作区的修改。如果提示先同步再发布，同步后还要确认发布这条动态。

详见[工作区与保存](studio-workspaces.md)、[客户端要求](studio-apps.md)和 [AI 密钥配置](deployment.md#ai-密钥)。

### 在 Studio 写作

以下两篇指南以 `main` 分支的 Studio 网页版为准。桌面版和移动版单独发布，功能可能有差异。

- <a id="在-studio-写第一篇文章"></a>[编辑和发布文章](studio-first-article.md)
- <a id="发一条动态引用这篇文章"></a>[发布文字和图片动态](studio-first-thread.md)

<a id="6-验证生产构建"></a>

## 上线前的检查

在博客根目录构建站点，预览生成的 `dist/` 目录。

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4325
```

打开 `http://127.0.0.1:4325/` 查看结果。预览服务只读取最近一次构建的文件，改动源码后需要重新构建。

安装了 CLI 时，可以用 `npm run verify` 代替 `npm run build`，一次完成构建和[发布前检查](deployment.md#发布前检查)。只检查已有构建结果时，运行 `npm run check:site`。

上线前，将站点源码、`package.json` 和 `package-lock.json` 一起提交到博客仓库，排除 `.env`、状态目录和构建缓存。

- [静态部署](deployment.md#静态博客)用 `npm ci` 安装锁定的依赖。构建成功后，把 `dist/` 发布到静态托管平台。
- [按需渲染](on-demand.md)需要云函数和存储服务。以后只更新正文时，同步内容即可。

## 主题版本

[Starter](../examples/starter/package.json) 默认使用预发行版主题，配套的 CLI 和 Astro 版本已经写在 `package.json` 里。

要改用稳定版，运行 `npm run theme:install` 切换到 `latest`。主题 0.3.1 不支持文末回链、单独订阅文章或使用 CLI，切换前请先[核对版本差异](upgrading.md#2-更新-npm-依赖)。

<a id="7-可选用-submodule-固定主题源码"></a>

### 用 Git 子模块固定主题源码

要在博客仓库里开发主题或运行 Studio，可以把 WonderShine 源码作为 Git 子模块引入。

```sh
git submodule add https://github.com/iWangJiaxiang/WonderShine.git themes/wondershine
```

子模块只固定源码提交。博客实际使用的主题和 CLI 版本由 `package.json` 和 `package-lock.json` 决定。

## 下一步

- [分享订阅地址，设置抓取许可](reader-access.md)
- [配置导航](configuration.md#导航配置)和[首页推荐](configuration.md#首页推荐)
- [配置博客自动检查](blog-ci.md)
- [升级与回退](upgrading.md)
