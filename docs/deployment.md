# 独立部署

博客默认生成静态文件。想把发文和站点部署分开，可以选[按需渲染](on-demand.md)。两种方式都能直接编辑 Markdown，只有自建 Web 编辑器才需要部署 [Studio 服务](#creator-studio)。

## 静态博客

Studio 新建的博客首次安装时，在**博客根目录**运行 `npm run theme:install`，把更新后的 `package.json` 和新生成的 `package-lock.json` 一起提交。在「站点信息」将 `https://blog.invalid` 换成正式根网址。需要 AI 准备部署和人工操作步骤时，复制[部署提示词](ai-deployment.md)。

把 `config.toml` 的 `base_url` 设为正式域名，在博客根目录运行以下命令。

```sh
npm ci
npm run build
```

将托管平台的发布目录设为 `dist/`，或由 CI 直接上传该目录的内容，无需单独的静态分支。`public/` 存放源文件，从 Zola [迁移](migration.md)后也要保留。

首次上线后，检查首页、文章和动态的链接，再[核对订阅、站点地图和抓取规则](reader-access.md#核对发布结果)。以后每次更新内容都要重新构建并部署。

### 初始化博客 CI

博客安装配套 CLI 后，在根目录执行 `npx wondershine ci init --platform github` 生成 GitHub Actions 配置。[CI 模板](blog-ci.md)只负责构建和检查，需另加部署步骤。

### 发布前检查

使用带 `@wondershine/cli` 的 [Starter](getting-started.md) 时，可将构建和检查合并为一步。

```sh
npm ci
npm run verify
```

`verify` 使用博客安装的 Astro 和主题。已有构建步骤时，在其后运行 `npm run check:site` 即可。`npm run check` 仍用于 Astro 源码检查。

| CLI 命令 | 用途 |
| --- | --- |
| `wondershine build` | 只构建 |
| `wondershine check` | 检查已有产物 |
| `wondershine verify` | 先构建再检查，任一步失败均返回非零退出码 |

`--root ./my-blog` 指定站点根目录。`--out-dir ./public-build` 或 `ASTRO_OUT_DIR` 指定产物目录，相对路径以站点根目录为准。产物目录与源码分开。

检查覆盖各语言的页面、分页、重定向、标题、规范网址、站内链接、锚点、资源、订阅源和站点地图。失效链接会标明来源页和目标地址。历史 URL、自定义兼容规则和外部服务需另行验证。参见 [CLI 的 Node.js API](../packages/cli/README.md)。

开启 [GEO](configuration.md#生成式引擎优化geo) 时，配套的 CLI 会检查有可索引页面的各语言目录和全文文件是否存在且非空。页面声明的 Markdown 链接也会随站内链接检查。旧版主题没有提供 GEO 清单时，CLI 会跳过目录和全文检查。

配套的 CLI 还会将主题生成的 `/robots.txt` 和 `/robot.txt` 与当前[抓取许可](configuration.md#抓取许可)对照，能发现改过开关后尚未重新构建的旧规则。手写文件只检查是否存在。托管平台可能另行提供 `/robots.txt`，发布后请再核对线上内容。

### 用 Studio 选择主题版本

「主题维护 → 主题版本」支持「最新」`latest`、「预览」`next` 和「开发」`canary`。渠道和固定版本偏好保存在 `config.toml`。开启「固定版本」时，留空表示锁定该渠道当前版本。

Studio 将具体版本写入 `package.json` 的 `dependencies["@wondershine/theme"]`，并同步 npm v3 锁文件。如果依赖项、Astro 版本要求或锁文件格式不允许直接更新，Studio 只记录更新请求，原依赖文件保持不变。此时需在流水线运行 `npm run theme:update` 或[手动升级](upgrading.md)。

「检查更新」比较仓库版本与 npm 渠道版本。选择「更新到此版本」后，在线 Git 模式直接推送，持久工作区提交并同步当前分支。本地目录需自行提交和推送。同步失败可在原页重试。

直接用 `npm ci` 部署会保留锁定版本。若要跟随渠道，再使用 Starter 的 `theme:update` 脚本。未配置 `extra.theme.channel` 时默认跟随 `latest`，可能从预发行版退回[缺少部分功能的稳定版](upgrading.md#2-更新-npm-依赖)。旧站可复制 [theme-channel.mjs](../examples/starter/scripts/theme-channel.mjs)，将命令设为 `node scripts/theme-channel.mjs --write-lock`。

1. 运行 `npm ci` 安装仓库锁定的依赖。
2. 运行 `npm run theme:update` 解析所选渠道或读取固定版本。
3. 仅当依赖清单或锁文件变更时，再运行一次 `npm ci`。
4. 构建并验证。如需记录实际部署版本，提交更新后的依赖清单和锁文件。

移除旧 `prebuild` 中重复的更新调用。本地源码包可按[安装说明](npm-releases.md#选择安装渠道)切换为 npm 依赖。

## Creator Studio

本机首次建站可在 Setup 选择 3。手动配置时，请把 `STUDIO_SITE_ROOT` 设为独立空目录或可创建的新目录，设置 `STUDIO_INIT_SITE=1`，清除 Git 连接配置，重启后登录。浏览器仅能在服务器预先指定的目录建站。该入口仅在本机 origin 的本地文件模式开放，不适用于公网服务或云函数。已有站点会直接打开。成功后可以移除 `STUDIO_INIT_SITE`，保留站点路径。该模式后续保存仅写入文件。

以下命令在 WonderShine 源码仓库根目录执行。

1. 运行 `npm ci` 和 `npm run studio:build`。
2. `npm run setup -w @wondershine/studio` 生成本地 `.env`，或参照 `.env.example` 配置服务端环境变量。
3. 本地模式明确指定 `STUDIO_SITE_ROOT`，建议用绝对路径。Git 模式指定 `STUDIO_GIT_URL`、分支和访问凭据。
4. 运行 `npm run start -w @wondershine/studio`。
5. 反向代理的公开地址与 `STUDIO_ORIGIN` 一致，非本机部署使用 HTTPS。

会话密钥、管理员密码哈希、OIDC 凭据、Git 令牌和 AI 密钥只放在服务端。禁止写入公共资源、主题包或 `VITE_` 变量。[工作区类型](studio-workspaces.md)决定保存是否触发推送。自动部署需监听内容仓库的部署分支。

### Web Canary 自动发布到腾讯 EdgeOne Makers 国内版

`Studio apps & release` 的 `web-build` 生成 Web Studio 产物。验证通过后，`deploy-canary` 将 `apps/studio/dist/makers/` 中的前端和云函数直传到独立 Canary 项目的 **Production** 环境。

#### 1. 准备内容分支与账号

在博客仓库创建测试分支 `studio-canary`，根目录需有 `config.toml` 和 `content/`。在线保存会立即推送，测试分支应避开正式部署。GitHub 可用仅授权内容仓库的 fine-grained PAT，Contents 权限设为 Read and write。

在源码仓库根目录用 Node.js 24 和 `npm ci` 安装依赖后，生成会话密钥和管理员密码哈希。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run password -w @wondershine/studio
```

密码至少 12 个字符。保存第一条命令的输出和第二条命令输出中完整的 `scrypt$…` 值，去掉变量名和外围引号，保留所有 `$`。

#### 2. 在 EdgeOne 建项目

在[国内版 Makers](https://console.cloud.tencent.com/edgeone/makers) 创建**直接上传**项目，例如 `wondershine-studio-canary`。Git 导入项目不适用。首次上传可用只含 `index.html` 的目录。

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

在运行 Studio 工作流的源码仓库打开 **Settings → Environments → New environment**，名称填 `studio-canary`。在 Deployment branches and tags 选择 Selected branches and tags，添加分支规则 `main`。如需无人值守自动发布，使用无需人工审批的环境。

| 位置 | 名称 | 值 |
| --- | --- | --- |
| Environment secrets | `EDGEONE_API_TOKEN` | 第 3 步的 Makers API Token |
| Environment variables | `EDGEONE_PROJECT` | 第 2 步的完整项目名 |
| Environment variables | `EDGEONE_PROJECT_ID` | 第 2 步的项目 ID，复制原值 |
| Environment variables | `EDGEONE_ORIGIN` | 与 `STUDIO_ORIGIN` 完全一致的 HTTPS 地址 |

#### 5. 自动发布与验收

上游仓库在 Studio Web 源码、主题共享库或资源（`packages/theme/src/lib/`、`packages/theme/assets/`）、根依赖清单、锁文件或 Studio 工作流变更合入 `main` 后自动部署。fork 需将 Actions 变量 `STUDIO_DEPLOY_CANARY` 设为 `true`。仅修改官网、文档站、测试、Storybook stories 或 `src-tauri/` 不触发上传。官网与文档站独有的依赖变更也会跳过自动发布。

主题准备 Canary 时会同步更新主题、CLI 和两个示例的版本号。仅这五个锁文件字段同步变化时，Studio 不会重新部署，也不会中断已通过验证的当前构建。若主线上出现更新的 Studio 源码、构建输入或实际依赖变化，旧构建仍会停止发布。

工作流先在 `studio-canary` 环境中校验项目变量。建议 `EDGEONE_ORIGIN` 填完整 HTTPS 源，也接受裸域名并自动补上 HTTPS。仅部署步骤读取令牌。验证通过后，自动推送会检查线上 `/studio-canary.json` 的产物摘要和 `/api/auth/config` 的认证配置。摘要一致且认证接口健康时跳过上传。

在 Actions 检查 `canary-config`、`verify`、`deploy-canary` 结果。首次启用后应核对线上登录、刷新、退出及测试分支草稿保存。仅修改环境变量或需要强制重新上传时可从 main 选择 `target=studio`，不勾选 publish，其他文本输入留空。

#### 6. 排查 Canary 部署失败

在 `deploy-canary` 的 `Deploy and verify Studio Canary` 步骤查看最后阶段、耗时和错误类别。CLI 原文可能含签名地址，排查时不要直接打印输出、令牌或环境变量。

| 最后阶段 | 排查方法 |
| --- | --- |
| `link`、`project lookup`、`API validation` | 尚未上传。HTTP 522 表示网关连接上游超时，即使没有 JSON 报告也可以识别。持续出现 401 或 403 时再核对工作空间和令牌权限。 |
| `COS upload`、`COS transfer` | 尚未创建部署。区分临时凭证申请失败和文件传输失败，此时控制台可能没有部署记录。 |
| `create deployment`、`poll deployment` | 先按时间或部署 ID 核对 Makers 记录，避免在结果未知时重复提交。自动推送取得部署 ID 且轮询只报 HTTP 522 或 524 时，脚本会核对 CLI 报告，再只读检查线上提交、产物摘要和认证接口。三者均符合才通过。缺失报告、标识冲突或另有故障时停止发布。手动部署仍须 CLI 确认成功。 |
| `Checking the Canary origin` | 核对线上版本标记的 digest 与日志中的产物摘要，以及认证配置接口。刚上线时短暂的版本差异会自动复查。 |

脚本仅对创建部署前识别出的临时故障进行重试，每条命令最多尝试三次。持续超时时，记录失败时间、阶段和状态码供平台排查。

**暂停与恢复**　把仓库变量 `STUDIO_DEPLOY_CANARY` 设为 `false` 暂停后续自动发布，手动入口仍可用。已开始的任务需在 Actions 中单独查看。若要回退，在 Makers 部署历史中选择上一次可用版本回滚，核对线上提交和登录。修复合入后手动验收，再开启自动发布。

**排查**　项目关联失败时先核对项目类型、项目名、ID 和 Token 所属工作空间。摘要不匹配时检查域名指向和缓存，认证接口 503 时查生产环境变量，登录 403 时核对 `STUDIO_ORIGIN`，登录后无法保持会话时检查 Blob，保存失败时核对分支保护、仓库权限和云函数到 Git 服务的连通性。

### EdgeOne 缓存与用量

在线 Git 云函数的只读快照按实例缓存，最长 5 分钟。30 秒内直接复用，之后首次读取核对远端分支，未变则继续复用。并发请求共享检查和下载，仪表盘、站点配置、文章摘要和媒体列表按快照缓存。手动刷新强制下载，保存前始终核对远端版本。冷启动和写入仍产生 Git 流量。

只对带内容哈希的 `/assets/*` 静态资源设置一年缓存。无查询参数的 `GET /api/auth/config` 仅含公开登录方式，允许缓存 60 秒。不要为整个 `/api/*` 配置强制 CDN 缓存。图片预览使用浏览器私有缓存，每次复用都要登录校验，Git 对象未变时返回 304。会话、草稿、配置内容和写入结果保持 `private, no-store`。

可在浏览器网络面板核对响应头与图片重复请求的状态码，在云函数日志中按 `Studio Git snapshot ready` 统计实际克隆次数。304 仍会调用云函数。评估额度时分别查看请求数、CPU 时间和加速流量。

## 桌面与移动 App

直连 Git 时，工作区和 AI 配置保存在设备上。连接自建 Studio 时，服务端处理认证和 Git，AI 密钥来源可选。

原生构建、签名和平台支持见 [Studio 客户端](studio-apps.md)。

## AI 密钥

在「设置 → AI 接口」选择密钥来源，点击「保存 API 配置」生效。切换来源会保留原有本地密钥。如需删除，切回设备或浏览器选项，点击「清除密钥」。

- **环境变量**是 Web、云函数和 App 远程连接的默认选项。部署时在服务端设置 `STUDIO_AI_BASE_URL`、`STUDIO_AI_MODEL` 和 `STUDIO_AI_API_KEY`，重启服务或重新部署。生图可另设 `STUDIO_AI_IMAGE_MODEL`、`STUDIO_AI_IMAGE_BASE_URL`、`STUDIO_AI_IMAGE_API_KEY` 和 `STUDIO_AI_IMAGE_SIZE`。图片接口和密钥默认复用文本配置。页面仅显示可用状态。请勿使用 `VITE_` 前缀。
- **此浏览器**适用于可信的个人设备。通过 HTTPS 或本机地址访问 Studio，在浏览器内填写兼容 OpenAI 的接口、模型与密钥。浏览器直连模型服务，需允许 Studio 来源跨域请求及 Authorization 请求头。服务端只接收生成后需要保存的内容。若提供商不支持跨域请求，请使用环境变量。
- **此设备**使用 App 的系统凭据库。直连 Git 时按工作区隔离，连接远程服务时还区分登录账号。重启后自动恢复。更换服务地址请重新输入密钥。

浏览器使用 Web Crypto 的 AES-GCM 加密配置，密文和不可导出的 CryptoKey 保存在该站点的 IndexedDB 中，按登录方式、账号和工作区隔离。清除站点数据会移除密钥。此方式可避免明文落盘，但同源恶意脚本仍能调用解密操作。共享设备建议选用环境变量。退出登录会结束会话，本地保存的密钥会保留。
