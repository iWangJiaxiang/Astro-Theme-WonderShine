# 部署博客和 Studio

WonderShine 默认生成静态网页，部署时只需把 `dist/` 里的文件上传到托管平台。无论是用本地编辑器写 Markdown，还是用 Studio App 直接连接仓库，都不需要在服务器上安装 Studio。

如果需要在浏览器里远程编辑博客，可以[自建 Studio 服务](#creator-studio)。博客也支持[按需渲染](on-demand.md)，这样更新文章时只需同步内容，无需重新构建整个站点。

## 静态博客

Studio 新建的博客首次安装时，在**博客根目录**运行 `npm run theme:install`，把更新后的 `package.json` 和新生成的 `package-lock.json` 一起提交。在「站点信息」将 `https://blog.invalid` 换成正式根网址。需要 AI 准备部署和人工操作步骤时，复制[部署提示词](ai-deployment.md)。

把 `config.toml` 的 `base_url` 设为正式域名，在博客根目录运行以下命令。

```sh
npm ci
npm run build
```

把托管平台的发布目录设为 `dist/`，或让 CI 直接上传这个目录里的文件。两种方式都不需要单独的静态分支。从 Zola [迁移](migration.md)后，请保留 `public/` 目录，因为 Astro 会从这里读取静态资源。

首次上线后，检查首页、文章和动态的链接，再[核对订阅、站点地图和抓取规则](reader-access.md#核对发布结果)。以后每次更新内容都要重新构建并部署。

### 初始化博客 CI

安装与主题同版本的 CLI 后，在博客根目录运行 `npx wondershine ci init --platform github`，即可生成 GitHub Actions 配置。[CI 模板](blog-ci.md)负责构建和检查，部署步骤需要另行配置。

### 发布前检查

[Starter](getting-started.md) 自带 `@wondershine/cli`，可以一次完成构建和检查。

```sh
npm ci
npm run verify
```

`verify` 使用博客项目中安装的 Astro 和主题。如果流水线已经包含构建步骤，只需在构建成功后运行 `npm run check:site`。名称相近的 `npm run check` 用于检查 Astro 源码。

| CLI 命令 | 用途 |
| --- | --- |
| `wondershine build` | 只构建 |
| `wondershine check` | 检查已有产物 |
| `wondershine verify` | 先构建再检查，任一步失败均返回非零退出码 |

用 `--root ./my-blog` 指定站点根目录，用 `--out-dir ./public-build` 或 `ASTRO_OUT_DIR` 指定输出目录。相对路径从站点根目录算起。构建结果和源码应分开存放。

CLI 会检查各语言的页面、分页、重定向、标题、规范网址、站内链接、锚点、资源、订阅源和站点地图。遇到失效链接时，日志会列出来源页和目标地址。历史网址、自定义兼容规则和外部服务仍要单独验证。详见 [CLI 的 Node.js API](../packages/cli/README.md)。

开启 [GEO](configuration.md#生成式引擎优化geo) 时，配套的 CLI 会检查有可索引页面的各语言目录和全文文件是否存在且非空。页面声明的 Markdown 链接也会随站内链接检查。旧版主题没有提供 GEO 清单时，CLI 会跳过目录和全文检查。

配套的 CLI 还会将主题生成的 `/robots.txt` 和 `/robot.txt` 与当前[抓取许可](configuration.md#抓取许可)对照，能发现改过开关后尚未重新构建的旧规则。手写文件只检查是否存在。托管平台可能另行提供 `/robots.txt`，发布后请再核对线上内容。

### 用 Studio 选择主题版本

在「主题维护 → 主题版本」中选择发行渠道，可选项有「最新」`latest`、「预览」`next` 和「开发」`canary`。Studio 会把所选渠道和固定版本设置写入 `config.toml`。如果开启「固定版本」但留空版本号，Studio 会锁定该渠道当前的版本。

Studio 把版本号写入 `package.json` 的 `dependencies["@wondershine/theme"]`，同时更新 npm v3 锁文件。如果依赖关系、Astro 版本要求或锁文件格式不允许直接更新，Studio 只记录更新请求，保留原来的依赖文件。这时可以在流水线里运行 `npm run theme:update`，也可以[手动升级](upgrading.md)。

「检查更新」会比较仓库里的版本和 npm 渠道的版本。选择「更新到此版本」后，在线 Git 模式会直接推送，持久化工作区会提交并同步当前分支。使用本地目录时需要自己提交和推送。同步失败可以在原页面重试。

`npm ci` 只安装锁文件指定的版本。要让流水线跟随发行渠道，需要加上 Starter 的 `theme:update` 脚本。未设置 `extra.theme.channel` 时，脚本默认跟随 `latest`，可能从预发行版退回[缺少部分功能的稳定版](upgrading.md#2-更新-npm-依赖)。旧站可以复制 [theme-channel.mjs](../examples/starter/scripts/theme-channel.mjs)，把 `theme:update` 命令设为 `node scripts/theme-channel.mjs --write-lock`。

1. 运行 `npm ci` 安装仓库锁定的依赖。
2. 运行 `npm run theme:update` 解析所选渠道或读取固定版本。
3. 仅当依赖清单或锁文件变更时，再运行一次 `npm ci`。
4. 构建并验证。如需记录实际部署版本，提交更新后的依赖清单和锁文件。

移除旧 `prebuild` 中重复的更新调用。本地源码包可按[安装说明](npm-releases.md#选择安装渠道)切换为 npm 依赖。

## Creator Studio

本机首次建站可在 Setup 选择 3。手动配置时，请把 `STUDIO_SITE_ROOT` 设为独立空目录或可创建的新目录，设置 `STUDIO_INIT_SITE=1`，清除 Git 连接配置，重启后登录。浏览器仅能在服务器预先指定的目录建站。该入口仅在本机 origin 的本地文件模式开放，不适用于公网服务或云函数。已有站点会直接打开。成功后可以移除 `STUDIO_INIT_SITE`，保留站点路径。该模式后续保存仅写入文件。

自建 Studio 服务可以直接读取本地目录中的博客内容，也可以连接 Git 仓库。以下命令都在 WonderShine 源码仓库的根目录运行。

1. 运行 `npm ci` 和 `npm run studio:build`。
2. 用 `npm run setup -w @wondershine/studio` 生成本地 `.env`，或参照 `.env.example` 配置服务端环境变量。
3. 本地模式用 `STUDIO_SITE_ROOT` 指定博客目录，建议填写绝对路径。Git 模式需要配置 `STUDIO_GIT_URL`、分支和访问凭据。
4. 使用反向代理时，把 `STUDIO_ORIGIN` 设为浏览器访问的公开地址。非本机部署使用 HTTPS。
5. 运行 `npm run start -w @wondershine/studio` 启动服务。

服务端使用的会话密钥、管理员密码哈希、OIDC 凭据、Git 令牌和 AI 密钥都要保密，不能写入公共资源、主题包或 `VITE_` 变量。保存时是否推送取决于[工作区类型](studio-workspaces.md)。要让博客自动部署，构建任务需要监听内容仓库的部署分支。

### Web Canary 自动发布到腾讯 EdgeOne Makers 国内版

`Studio apps & release` 工作流里的 `web-build` 负责构建 Studio 网页版。验证通过后，`deploy-canary` 把 `apps/studio/dist/makers/` 里的前端文件和云函数直接上传到独立 Canary 项目的 **Production** 环境。

#### 1. 准备内容分支与账号

在博客仓库创建 `studio-canary` 分支，确认根目录包含 `config.toml` 和 `content/`。在线保存会立即推送，所以正式博客的部署任务要排除这个测试分支。使用 GitHub 时，可以创建只允许访问内容仓库的 fine-grained PAT，把 Contents 权限设为 Read and write。

在源码仓库根目录用 Node.js 24 和 `npm ci` 安装依赖后，生成会话密钥和管理员密码哈希。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run password -w @wondershine/studio
```

管理员密码至少 12 个字符。第一条命令生成会话密钥，第二条命令输出的 `scrypt$…` 是密码哈希。保存时去掉变量名和外围引号，保留哈希里的所有 `$`。

#### 2. 在 EdgeOne 建项目

在[国内版 Makers](https://console.cloud.tencent.com/edgeone/makers) 选择**直接上传**，新建一个项目，例如 `wondershine-studio-canary`。首次上传可以用只含 `index.html` 的目录。Git 导入的项目不支持这种部署方式。

记录项目名和 ID，绑定无需临时访问令牌的 HTTPS 域名，例如 `https://studio-canary.example.com`。

#### 3. 在 EdgeOne 配置 Production 运行环境

确认项目支持 Node.js 云函数和 Pages Blob，云函数有权读写 `wondershine-studio-private`。将以下变量设在项目的生产环境，供云函数运行时读取。

| 变量 | 示例或来源 |
| --- | --- |
| `STUDIO_ORIGIN` | `https://studio-canary.example.com`，与浏览器实际访问地址一致，末尾无斜杠 |
| `STUDIO_STATE` | `blob` |
| `STUDIO_SESSION_SECRET` | 第 1 步的随机密钥 |
| `STUDIO_ADMIN_USER` | `owner` |
| `STUDIO_ADMIN_PASSWORD_HASH` | 第 1 步的密码哈希 |
| `STUDIO_GIT_URL` | `https://github.com/OWNER/BLOG.git`，填写博客内容仓库的 HTTPS 地址 |
| `STUDIO_GIT_BRANCH` | `studio-canary`，填写已存在的分支 |
| `STUDIO_GIT_USERNAME` | GitHub 填 `x-access-token`，CNB 填 `cnb` |
| `STUDIO_GIT_TOKEN` | 第 1 步的内容仓库令牌 |

可另设 `STUDIO_GIT_AUTHOR` 和 `STUDIO_GIT_EMAIL`。云函数模式请留空 `STUDIO_SITE_ROOT` 和 `STUDIO_GIT_WORKSPACE`。已有 OIDC 的部署可沿用[环境变量示例](../apps/studio/.env.example)中的认证配置。

在同一 Makers 工作空间的 **API Token** 页面创建 CI 部署令牌，与内容仓库令牌分开。

#### 4. 在 GitHub 配置发布环境

在源码仓库打开 **Settings → Environments → New environment**，创建 `studio-canary` 环境。在 **Deployment branches and tags** 中选择 **Selected branches and tags**，只允许 `main` 分支部署。要自动发布，环境不能要求人工审批。

| 位置 | 名称 | 值 |
| --- | --- | --- |
| Environment secrets | `EDGEONE_API_TOKEN` | 第 3 步的 Makers API Token |
| Environment variables | `EDGEONE_PROJECT` | 第 2 步的完整项目名 |
| Environment variables | `EDGEONE_PROJECT_ID` | 第 2 步的项目 ID，复制原值 |
| Environment variables | `EDGEONE_ORIGIN` | 与 `STUDIO_ORIGIN` 完全一致的 HTTPS 地址 |

#### 5. 自动发布与验收

在 GitHub Actions 中将仓库变量 `STUDIO_DEPLOY_CANARY` 设为 `true`，开启自动部署。默认规则只匹配旧仓库名 `iWangJiaxiang/Astro-Theme-WonderShine`，改名后的仓库和 fork 都需要显式开启。

Studio 网页版源码、主题共享库和资源（`packages/theme/src/lib/`、`packages/theme/assets/`）、根依赖清单、锁文件或 Studio 工作流有改动时，合入 `main` 后会触发部署检查。仅修改官网、文档站及其独有依赖、测试、Storybook 示例或 `src-tauri/` 时不会上传。

发布主题 Canary 时，主题、CLI 和两个示例的版本号会一起更新。如果锁文件只改了对应的五个版本字段，Studio 会跳过部署，已通过验证的构建也能继续发布。如果 `main` 上的 Studio 源码、构建输入或实际依赖又有变化，旧构建会停止发布。

工作流先在 `studio-canary` 环境中校验项目变量，只有部署步骤读取令牌。`EDGEONE_ORIGIN` 建议填写完整的 HTTPS 地址。只填域名时，工作流会自动加上 HTTPS。自动部署前，工作流会读取线上 `/studio-canary.json` 的构建摘要和 `/api/auth/config` 的认证配置。如果摘要一致且认证接口正常，就跳过上传。

在 Actions 中查看 `canary-config`、`verify` 和 `deploy-canary` 的结果。首次部署后，登录线上 Studio，刷新页面，确认能把草稿保存到测试分支，再退出登录。

如果只改了环境变量，或需要强制重新上传，可以在 Actions 中选择 `main` 分支手动运行工作流。将 `target` 设为 `studio`，不勾选 `publish`，其他文本框留空。

#### 6. 排查 Canary 部署失败

在 `deploy-canary` 的 `Deploy and verify Studio Canary` 步骤查看最后阶段、耗时和错误类别。CLI 原文可能含签名地址，排查时不要直接打印输出、令牌或环境变量。

| 最后阶段 | 排查方法 |
| --- | --- |
| `link`、`project lookup`、`API validation` | 尚未上传。HTTP 522 表示网关连接上游超时，即使没有 JSON 报告也可以识别。持续出现 401 或 403 时再核对工作空间和令牌权限。 |
| `COS upload`、`COS transfer` | 尚未创建部署。区分临时凭证申请失败和文件传输失败，此时控制台可能没有部署记录。 |
| `create deployment`、`poll deployment` | 先按时间或部署 ID 核对 Makers 记录，避免在结果未知时重复提交。自动推送取得部署 ID 且轮询只报 HTTP 522 或 524 时，脚本会核对 CLI 报告，再只读检查线上提交、产物摘要和认证接口。三者均符合才通过。缺失报告、标识冲突或另有故障时停止发布。手动部署仍须 CLI 确认成功。 |
| `Checking the Canary origin` | 核对线上版本标记的 digest 与日志中的产物摘要，以及认证配置接口。刚上线时短暂的版本差异会自动复查。 |

脚本仅对创建部署前识别出的临时故障进行重试，每条命令最多尝试三次。持续超时时，记录失败时间、阶段和状态码供平台排查。

| 线上问题 | 排查方法 |
| --- | --- |
| 项目关联失败 | 核对项目类型、项目名、ID 和令牌所属的工作空间 |
| 构建摘要不一致 | 检查域名指向和缓存 |
| 认证接口返回 503 | 检查生产环境变量 |
| 登录返回 403 | 核对 `STUDIO_ORIGIN` |
| 刷新后需要重新登录 | 检查 Blob 存储 |
| 无法保存 | 检查分支保护、仓库权限以及云函数到 Git 服务的网络连接 |

**暂停与回退**　把仓库变量 `STUDIO_DEPLOY_CANARY` 设为 `false` 可暂停后续自动发布，手动发布仍然可用。已启动的任务需要在 Actions 中单独检查。回退时，在 Makers 部署历史中恢复上一个可用版本，核对线上提交和登录状态。修复合入后，先手动验收，再恢复自动发布。

### EdgeOne 缓存与用量

在线 Git 模式下，每个云函数实例最多保留 5 分钟的只读快照。登录、重新加载浏览器页面或打开文稿时，Studio 会检查远程分支，方便接手其他作者刚推送的修改。如果分支没有变化，实例会继续使用原快照。列表等其他读取在检查后的 30 秒内直接复用快照，此后首次读取时再检查分支。

并发请求共用一次检查和下载，仪表盘、站点配置、文章摘要和媒体列表也按快照缓存。点击 Studio 中的刷新按钮会重新下载快照，保存前始终会检查远程版本。冷启动和写入仍会产生 Git 流量。

只对带内容哈希的 `/assets/*` 静态资源设置一年缓存。无查询参数的 `GET /api/auth/config` 仅含公开登录方式，允许缓存 60 秒。不要为整个 `/api/*` 配置强制 CDN 缓存。图片预览使用浏览器私有缓存，每次复用都要登录校验，Git 对象未变时返回 304。会话、草稿、配置内容和写入结果保持 `private, no-store`。

可在浏览器网络面板核对响应头与图片重复请求的状态码，在云函数日志中按 `Studio Git snapshot ready` 统计实际克隆次数。304 仍会调用云函数。评估额度时分别查看请求数、CPU 时间和加速流量。

## 桌面与移动 App

App 直接连接 Git 仓库时，工作区和 AI 配置都保存在设备上。连接自建 Studio 服务时，服务端负责身份验证和 Git 操作，你可以在设置中选择 AI 密钥的来源。

原生构建、签名和平台支持见 [Studio 客户端](studio-apps.md)。

## AI 密钥

在「设置 → AI 接口」选择密钥来源，点击「保存 API 配置」生效。切换来源会保留原有本地密钥。如需删除，切回设备或浏览器选项，点击「清除密钥」。

- **环境变量**是 Web、云函数和 App 远程连接的默认选项。部署时在服务端设置 `STUDIO_AI_BASE_URL`、`STUDIO_AI_MODEL` 和 `STUDIO_AI_API_KEY`，重启服务或重新部署。生图可另设 `STUDIO_AI_IMAGE_MODEL`、`STUDIO_AI_IMAGE_BASE_URL`、`STUDIO_AI_IMAGE_API_KEY` 和 `STUDIO_AI_IMAGE_SIZE`。图片接口和密钥默认复用文本配置。页面仅显示可用状态。请勿使用 `VITE_` 前缀。
- **此浏览器**适用于可信的个人设备。通过 HTTPS 或本机地址访问 Studio，在浏览器内填写兼容 OpenAI 的接口、模型与密钥。浏览器直连模型服务，需允许 Studio 来源跨域请求及 Authorization 请求头。服务端只接收生成后需要保存的内容。若提供商不支持跨域请求，请使用环境变量。
- **此设备**使用 App 的系统凭据库。直连 Git 时按工作区隔离，连接远程服务时还区分登录账号。重启后自动恢复。更换服务地址请重新输入密钥。

浏览器用 Web Crypto 的 AES-GCM 加密配置，把密文和不可导出的 CryptoKey 存在该站点的 IndexedDB 中。不同登录方式、账号和工作区各自保存密钥。退出登录后密钥仍在，清除站点数据会移除密钥。

密钥不会以明文写入磁盘，但同源恶意脚本仍能调用解密操作。共享设备建议使用环境变量。
