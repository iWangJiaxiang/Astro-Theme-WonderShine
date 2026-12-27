# 从零搭建 WonderShine 博客

Starter 是 WonderShine 的博客模板。Astro 主题从仓库中的 Markdown 文件生成页面。文章和动态可以用 [Studio](#5-连接-studio-编辑器) 或其他 Markdown 编辑器维护。已有 Zola 站点见[迁移指南](migration.md)。

## 用 Studio 创建博客

| 当前情况 | 从哪里开始 |
| --- | --- |
| 博客在 GitHub 等远程仓库 | 选「接入 Git 仓库」，粘贴 HTTPS 克隆地址，选择源码分支。初次下载需要联网。Web Setup 选 2 |
| 博客已在电脑上 | 选「打开本地博客」，指定站点的 Git 根目录，直接编辑原文件。Web Setup 选 1，也可打开没有 Git 的站点目录 |
| 还没有博客 | 选「从零新建博客」，指定一个专用空文件夹。Web Setup 选 3，登录后填写建站表单 |
| 只有手机或平板 | 可以下载已推送的 Git 仓库，或连接自建 Studio。首次创建请先使用桌面 App 或本地 Web 版 |
| 从 Zola 迁移 | 先按[迁移指南](migration.md)准备新目录，保留旧站和历史 |

首次打开桌面 App 时，三个入口并列显示。再次启动时会重开最近的工作区。要添加另一个博客，请选「设置 → 切换工作区 → 添加工作区」。

桌面 App 建站可以离线完成，无需安装 Node.js、Git 或注册托管账号。从 [Studio 下载页](https://wondershine.jiaxiang.wang/download/) 选择系统和处理器对应的安装包。中文系统安装后可搜索「奇光Studio」，其他语言可搜索「WonderShine Studio」。如果系统拦截安装，请核对来源、发行说明和签名状态，保留安全保护。

在桌面 App 中选「从零新建博客」，新建一个专用的空文件夹。隐藏文件和已有的 `.git/` 也算内容，请保留原文件。选好后直接按下方[填写站点信息](#填写站点信息)继续。以下终端命令仅供安装本地 Web 版时使用。

以下功能以 main 分支为准。已发行的旧版 App 如无新建入口，请使用本地 Web 版。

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
5. 在「工具与帮助 → 使用指南」复制[首次部署提示词](ai-deployment.md)，让 AI 编程助手打开刚才的博客目录。它会指导你确认源码可见性、注册账号、配置仓库和托管。没有域名时可用平台分配的根域名，上线前把 `https://blog.invalid` 改成该网址。

### 预览、上线与第二次发文

1. **找回进度**。打开「工具与帮助 → 使用指南 → 首次上线检查」。检查只读取已保存的配置、内容和锁文件。外部链接和未识别的菜单需手动验证。初次安装依赖或切换分支后，点「重新检查」。
2. **本机预览**。在桌面端使用「打开博客文件夹」。审阅依赖和脚本后，在新博客目录依次执行 `npm run theme:install` 和 `npm run dev`，保留生成的锁文件。默认端口是 4321，可从指南打开首页或所选文章。端口被占用时，请打开终端显示的地址。没有 Node.js 时，可先使用编辑器的正文预览。
3. **确认上线**。Studio 新建站点的 `npm run build` 和 `npm run verify` 会检查公开域名根网址，优先读取 `ASTRO_SITE_URL`，否则读取 `base_url`。占位域名和本机地址会阻止生产构建。用未登录的浏览器打开正式网址和首篇文章后，在指南中标记首次核验。此记录按设备、工作区和网址保存。
4. **继续写作**。AI 首次推送后，桌面本地工作区可在指南中「重新读取 origin」。没有远端时可添加纯 HTTPS 地址，这只改变本地 Git 配置。之后保存、提交、同步，再核对部署记录。本地 Web 版另用 Git 工具推送。手机选择「远程仓库」，只粘贴 HTTPS 地址，另行登录并选择源码分支。

### 保护原稿

新选的本地 JPEG 默认在上传前去掉常见定位和相机信息。其他格式、链接导入、历史照片和文件名需要自行检查。上传会保存文件，取消选图不会删除文件。请勿把私密照片放在 `public/` 下。

换设备前先同步，或在指南中「导出文稿备份」，把 JSON 保存在仓库外。选择该文件试读，分别确认本机草稿和已保存版本。恢复时将正文复制到新草稿，核对属性，避免覆盖原稿。图片、配置和 Git 历史请另行备份。建站中断时保留原目录，换空目录重试。遇到问题可在[问题反馈](https://github.com/iWangJiaxiang/WonderShine/issues)提供脱敏信息。

新站使用精简导航时，首页横幅默认跟随站名和简介。Studio 保存站点信息时只更新仍与原值一致的横幅文字，保留自定义 HTML。需要完全独立编辑时，可将 `config.toml` 中 `[extra.top.banner_left]` 下的 `follow_site_info` 设为 `false`。

## 1. 准备目录和环境

安装 Node.js **22.23.4+** 和 npm。已从官网下载 `my-blog.zip` 的话，解压后在包含 `package.json` 的目录里[安装并预览](#3-安装并预览)。

从源码建站还需要 Git 和 tar。以下命令适用于 Bash、Zsh 和 Windows 上的 Git Bash 或 WSL。

```sh
git clone --depth 1 https://github.com/iWangJiaxiang/WonderShine.git
cd WonderShine
```

## 2. 复制最小 Starter

将 `examples/starter` 导出到同级新目录 `my-blog`。下文的博客根目录均指 `my-blog`，主题和 Studio 源码留在 `WonderShine`。已有同名目录时，换一个目录名再继续。

```sh
mkdir ../my-blog &&
  git archive HEAD:examples/starter | tar -x -C ../my-blog &&
  cd ../my-blog &&
  npm pkg set name=my-blog
```

## 3. 安装并预览

本指南使用 `main` 分支 [Starter 指定的版本](../examples/starter/package.json)，包括预发行版主题、同版本 CLI 和匹配的 Astro。

```sh
npm install
npm run dev
```

预览地址以终端输出为准，默认 `http://127.0.0.1:4321/`。打开 `/zh-CN/threads/`，从示例动态进入《为想法留一个地方》，文末可回到这条动态。

上线前将 `package.json` 和生成的 `package-lock.json` 一起提交到博客仓库。只需要稳定版时，可用 `npm run theme:install` 切换到 `latest`。稳定版 0.3.1 没有文末回链、独立文章订阅和 CLI，详见[版本选择](upgrading.md#2-更新-npm-依赖)。

## 4. 换成自己的内容

### 写第一条内容

#### 直接写动态

在 `content/threads/` 下打开示例动态目录里的 `index.zh-CN.md`，替换第二个 `+++` 之后的正文，刷新 `/zh-CN/threads/` 查看结果。

#### 导入官网试写的草稿

如果下载建站包时勾选了「将试写的文章和动态存为草稿」，解压后在 `content/` 下就能找到这两份文件。单独下载的 `wondershine-drafts.zip` 可以导入已有博客。

两份 `index.md` 都使用站点默认语言。Starter 默认为英语，要以中文为主，请先[调整默认语言](#如果希望中文是默认语言)。

| 文件 | 默认语言的公开网址 |
| --- | --- |
| `content/articles/after-the-hike/index.md` | `/articles/after-the-hike/` |
| `content/threads/<UUID>/index.md` | `/threads/<UUID>/` |

1. 单独导入草稿时，确认上述路径没有重名文件，再将 `wondershine-drafts.zip` 解压到博客根目录，合并 `content/`。改过文章目录时，同步更新动态的 `extra.references[].path`。动态目录名须与 `extra.id` 和详情路径中的 UUID 一致。
2. 核对 `date`，将准备公开的文件改为 `draft = false`。两份文件都公开且发布时间已到，才能在文章末尾看到动态回链。
3. 在本地预览打开 `/threads/`，点动态中的文章标题。读到文末再点这条动态，检查往返链接。

保留英语为默认语言时，中文译文放在同目录的 `index.zh-CN.md`。译文有显式的顶层 `path` 时，为它加上 `zh-CN/` 前缀。

### 站点目录

| 文件或目录 | 用途 |
| --- | --- |
| [`astro.config.mjs`](../examples/starter/astro.config.mjs) | 用 `wondershine()` 接入主题路由 |
| `config.toml` | 站名、作者、正式域名、语言、主题功能 |
| `data.toml`、`data.<语言>.toml` | 导航、标签、分类和对应语言的展示数据 |
| `content/articles/` | 文章 |
| `content/threads/` | 动态，公开网址使用 `/threads/<UUID>/` |
| `content/topics/` | 连接文章与动态的话题 |
| `content/collections/` | 系列与章节等分组内容 |
| `content/pages/` | 关于等独立页面 |
| `public/` | 公共图片、图标和 `css/custom.css` |

在 `config.toml` 设置 `title`、`description`、`author` 和 `base_url`。未确定域名时可暂用示例值，上线前换成正式域名。

### 新建 Markdown 文章

在 `content/articles/my-first-post/index.md` 新建文章，对应 `/articles/my-first-post/`。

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

`draft = true` 的文章不进入公开构建。同目录图片使用相对路径，`public/uploads/` 下的图片用 `/uploads/文件名` 引用。

清理示例内容时，保留目录的 `_index.md` 和对应译文，检查其他文章、动态和话题对已删内容的引用。

### 如果希望中文是默认语言

无语言后缀的文件属于默认语言。只改 `default_language` 会把英文内容识别为中文。

1. 将英文文件改为 `.en.md`，再去掉中文文件的 `.zh-CN` 后缀。包括 `_index.md` 和 `pages/about.md`。
2. 复制 `data.toml` 为 `data.en.toml`。用 `data.zh-CN.toml` 的中文菜单替换 `data.toml` 中的英文菜单，保留 `[[post.tags]]` 的 `design` 和 `[[post.categories]]` 的 `journal`，否则示例内容会引用未定义的词条。移走 `data.zh-CN.toml`。
3. 设置 `default_language = "zh-CN"`。将 `[languages.zh-CN]` 及其子表改为 `[languages.en]` 下的英文配置，核对标题、简介、taxonomy 和 `extra.locale`。
4. `data.toml` 的中文菜单把 `/zh-CN/articles/` 改成 `/articles/`，`data.en.toml` 的英文菜单改成 `/en/articles/`。其他菜单同样处理。
5. 手动更新 frontmatter 顶层的 `path`、`aliases` 和正文链接。例如中文路径改为 `about`、`threads/<UUID>`，英文改为 `en/about`、`en/threads/<UUID>`。**不要批量替换 `extra.references[].path`**，它指向内容源文件。
6. 构建后核对 `/`、`/en/`、关于页、文章、动态和语言切换。

更改默认语言会影响已发布的 URL，迁移时建议保留原[语言配置](configuration.md)。

<a id="5-连接创作中心"></a>

## 5. 连接 Studio 编辑器

### 浏览器本地模式：直接编辑这个站点

官网建站包只包含博客。要运行 Studio 网页版，先在博客目录的上一级[下载项目源码](#1-准备目录和环境)，让 `WonderShine` 与博客目录并列。

在博客目录另开终端。将 `pwd` 输出的绝对路径填入 Setup 的「站点根目录」。Git Bash 用户填 Windows 原生路径。

```sh
pwd
cd ../WonderShine
npm ci
npm run setup -w @wondershine/studio
npm run doctor -w @wondershine/studio
npm run studio:dev
```

- 内容来源选 `1 打开本地博客`。
- 后台地址默认 `http://localhost:5173`。
- Studio 管理员账号独立于 Git 账号，密码至少 12 个字符。

Setup 写入 `apps/studio/.env`，不覆盖已有文件。复用配置时核对 `STUDIO_SITE_ROOT`，相对路径以 `apps/studio/` 为基准。连接已有站点时使用选项 1，取消 STUDIO_INIT_SITE。从 Git 模式切换时，清除 `STUDIO_GIT_URL` 和 `STUDIO_GIT_WORKSPACE`。

本地模式直接写入博客目录，不执行 Git 提交或推送。保留博客的 `npm run dev` 进程即可预览修改。

### 用 App 连接 Git 仓库

前面导出的 `my-blog` 没有 `.git/`。桌面版打开前，先在博客根目录初始化独立 Git 仓库。普通目录可直接用[本地网页版](#5-连接-studio-编辑器)。

- **打开本地博客**进入「本地文件夹」，仅限桌面端。App 直接编辑原仓库，读取当前分支和提交者信息。未配置远端也能提交。
- **接入 Git 仓库**进入「远程仓库」，手机直接显示仓库地址。App 通过 HTTPS 下载到设备的私有目录，支持离线编辑。分支、认证和提交者在「连接与提交设置」中配置。

本地仓库根目录须包含 `.git/`、`content/`、`config.toml` 和 `data.toml`。暂不支持以 `.git` 文件关联的 worktree 或 submodule。合并或变基期间禁止写入。

本地保存和本地提交都不会推送。「同步」会推送本地提交。支持直接发布的工作区中，动态的「发布」会直接提交并推送到目标分支。详见[工作区与保存](studio-workspaces.md)、[客户端要求](studio-apps.md)和 [AI 密钥配置](deployment.md#ai-密钥)。

### 在 Studio 写作

以下两篇指南以 `main` 分支的 Studio 网页版为准。桌面和移动安装包独立发版。

- <a id="发一条动态引用这篇文章"></a>[动态与文章引用](studio-first-thread.md)
- <a id="在-studio-写第一篇文章"></a>[文章编辑与发布](studio-first-article.md)

## 6. 验证生产构建

以下命令在博客根目录执行。

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4325
```

已安装 CLI 时，可用 `npm run verify` 替代 `npm run build`。已有产物只需运行 `npm run check:site`。详见[发布前检查](deployment.md#发布前检查)。

`http://127.0.0.1:4325/` 预览最近一次构建的 `dist/`，不会自动重建。

提交站点源码、`package.json` 和 `package-lock.json`，排除 `.env`、状态目录和构建缓存。

- [静态部署](deployment.md#静态博客)使用 `npm ci` 安装锁定依赖，构建通过后将 `dist/` 发布到静态托管平台。
- [按需渲染](on-demand.md)需部署云函数和存储。启用后，单独更新正文只需同步内容，无需重新部署整个站点。

## 7. 可选：用 submodule 固定主题源码

要在博客仓库中开发主题或运行 Studio，可将主题源码作为 submodule 引入。

```sh
git submodule add https://github.com/iWangJiaxiang/WonderShine.git themes/wondershine
```

submodule 只固定源码提交。博客实际使用的主题和 CLI 版本由 `package.json` 和 `package-lock.json` 决定。

## 下一步

- [分享订阅地址，控制公开范围](reader-access.md)
- [配置导航](configuration.md#导航配置)和[首页推荐](configuration.md#首页推荐)
- [配置博客自动检查](blog-ci.md)
- [升级与回退](upgrading.md)
