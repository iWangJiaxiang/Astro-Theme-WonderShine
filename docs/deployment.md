# 独立部署

部署前先完成 [从零搭建](getting-started.md) 或 [Zola 迁移](migration.md)，确认独立站点能在本机构建。

默认使用静态博客。希望发文时跳过全站构建，可以选择[按需渲染与 EdgeOne 部署](on-demand.md)。

## 静态博客

在独立站点目录运行 `npm ci && npm run build`，部署 `dist/`。可用任意静态托管，不依赖 Zola 或运行中的 Node.js 网站服务器。Demo 的 CI 只构建和验证，不会自动发布到个人站点。

### 初始化博客 CI

如果已安装的 CLI 支持 `ci init`，在博客根目录运行 `npx wondershine ci init --platform github` 即可生成 GitHub Actions 配置。其他平台、运行条件和已有流水线的接入方法见[为博客配置多平台 CI](blog-ci.md)。模板只负责构建和检查，部署步骤由博客自行配置。

### 发布前检查

装有 `@wondershine/cli` 的 Starter 可在 GitHub Actions、CNB 或其他流水线中使用同一组命令。先提交站点的 `package.json` 和 `package-lock.json`，再在博客根目录运行以下命令。

```sh
npm ci
npm run verify
```

`verify` 用站点安装的 Astro 构建，再用站点安装的主题读取配置与内容。命令成功后即可部署 `dist/`。如果流水线已有构建步骤，在它后面加 `npm run check:site` 即可，无需重复构建。原先的 `npm run check` 仍执行 Astro 源码检查。

| CLI 命令 | 用途 |
| --- | --- |
| `wondershine build` | 只构建 |
| `wondershine check` | 检查已有产物 |
| `wondershine verify` | 先构建再检查，任一步失败均返回非零退出码 |

从其他目录调用时可以加 `--root ./my-blog`。自定义输出目录可用 `--out-dir ./public-build` 或环境变量 `ASTRO_OUT_DIR` 指定，相对路径以站点根目录为准。输出目录应专用于构建，避免包含源文件。

检查范围包括各语言的实际页面、分页和重定向、标题与规范网址、站内链接和锚点、图片及附件、已启用的订阅和站点地图。某种语言没有动态时，不要求存在动态详情页。若导航或正文仍链接已删除的内容，错误输出会给出来源页面和目标地址。外部服务、历史网址清单和站点自定义兼容规则由站点自行检查。需要程序化调用时参阅 [CLI 的 Node.js API](../packages/cli/README.md)。

### 用 Studio 选择主题版本

在 Studio 的「主题维护 → 主题版本」选择「最新」(`latest`)、「预览」(`next`) 或「开发」(`canary`)，然后保存。Studio 查询 npm，将具体版本写入博客 `package.json` 的 `dependencies["@wondershine/theme"]`，并同步已有的 npm v3 锁文件。如果目标版本增删了依赖、更改了 Astro 版本要求，或现有锁文件格式不支持直接更新，Studio 会保留原有依赖文件并保存更新请求。可以继续本地编辑和同步。部署流水线可按下文运行 `npm run theme:update` 解析依赖。手动管理的站点请按[主题升级说明](upgrading.md)安装目标版本，并提交清单和锁文件。渠道和固定偏好保存在 `config.toml`。开启「固定版本」时可以填写已发布的版本号，留空则固定到该渠道的当前版本。

「检查更新」可以比较仓库版本和 npm 渠道版本。点击「更新到此版本」后，Studio 保存新版本。在线 Git 模式会推送。支持同步的持久工作区会在主题维护页提交修改并同步当前分支，日志显示每一步的结果。推送失败后可以在原页重试同步。本地目录仍需自行提交并推送。普通 `npm ci` 安装仓库锁定的版本。

要在每次流水线启动时跟随渠道，可使用 Starter 提供的 `npm run theme:update`。已有站点可复制 [theme-channel.mjs](../examples/starter/scripts/theme-channel.mjs)，将该 npm 命令设为 `node scripts/theme-channel.mjs --write-lock`。流水线先用 `npm ci` 安装已提交的依赖，再运行更新命令。关闭固定版本时会查询所选渠道，开启时直接使用保存的版本。只有依赖清单或锁文件发生变化时才需再次执行 `npm ci`，随后按原流程构建。需要记录实际部署版本的站点，可在构建和验证成功后提交这两个文件。手机上的 Studio 可以关闭。

如已使用旧的 `prebuild` 钩子，改用上述流水线步骤时请移除重复调用，保留其他构建步骤。使用本地源码包的站点可按[安装说明](npm-releases.md#选择安装渠道)切换为独立 npm 依赖。

## Creator Studio

Studio 位于 `apps/studio`，与主题及个人内容分离。

1. 在仓库根目录安装依赖，运行 `npm run studio:build`。
2. `npm run setup -w @wondershine/studio` 生成本地 `.env`，或参照 `.env.example` 配置服务端环境变量。
3. 本地模式明确指定 `STUDIO_SITE_ROOT`，建议绝对路径；Git 模式指定 `STUDIO_GIT_URL`、分支和访问凭据。
4. `npm run start -w @wondershine/studio` 启动服务，默认监听配置的服务端端口。
5. 反向代理的公开地址与 `STUDIO_ORIGIN` 一致，非本机部署使用 HTTPS。

会话密钥、管理员密码哈希、OIDC、Git token 和服务端 AI 密钥只属于 Studio 服务端环境，不放入主题包、站点公共资源或 VITE_ 变量。在线 Git 模式会推送保存结果；配置持久工作区后改为显式提交与同步，见 [工作区说明](studio-workspaces.md)。静态托管平台需监听内容仓库变更并重新构建。

### Web Canary 自动发布到腾讯 EdgeOne Makers 国内版

按以下顺序完成首次上线。GitHub Actions 的 `Studio apps & release` 在 `web-build` 中构建一次 Web Studio。验证成功后，`deploy-canary` 用官方 CLI 将 `apps/studio/dist/makers/` 的前端与云函数一起直传到独立 Canary 项目的 **Production** 环境。

#### 1. 准备内容分支与账号

从已有博客仓库创建测试分支，例如 `studio-canary`，确认根目录有 `config.toml` 和 `content/`。Studio 在线保存会立即提交并推送，首次验证可选择不触发正式博客构建的分支。为内容仓库创建允许读写该分支的令牌。GitHub 可选仅授权该仓库的 fine-grained PAT，Contents 设为 Read and write。

在可信终端进入已安装依赖的 WonderShine 源码仓库根目录，分别生成会话密钥与管理员密码哈希。首次安装依赖使用 Node.js 24 和 `npm ci`。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run password -w @wondershine/studio
```

密码至少 12 个字符。保存第一条命令的输出和第二条命令输出中完整的 `scrypt$…` 值，去掉变量名和外围引号，保留所有 `$`。

#### 2. 在 EdgeOne 建项目

登录[国内版 Makers](https://console.cloud.tencent.com/edgeone/makers)，选择目标工作空间，创建**直接上传**项目，例如 `wondershine-studio-canary`。已有 Git 导入项目请另建一个直接上传项目。若控制台要求首次上传，可先上传仅含占位 `index.html` 的目录。

记录项目名称和项目 ID。配置独立的 HTTPS 域名，例如 `https://studio-canary.example.com`，按控制台提示完成 DNS 和证书配置。用无痕浏览器确认该地址可直接访问。需要临时访问令牌的预览链接不适合作为固定入口。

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

在同一 Makers 工作空间的 **API Token** 页面创建 CI 部署令牌，复制到下一步的 GitHub Environment Secret。该令牌和内容仓库令牌用途不同。

#### 4. 在 GitHub 配置发布环境

在运行 Studio 工作流的源码仓库打开 **Settings → Environments → New environment**，名称填 `studio-canary`。在 Deployment branches and tags 选择 Selected branches and tags，添加分支规则 `main`。如需无人值守自动发布，使用无需人工审批的环境。

| 位置 | 名称 | 值 |
| --- | --- | --- |
| Environment secrets | `EDGEONE_API_TOKEN` | 第 3 步的 Makers API Token |
| Environment variables | `EDGEONE_PROJECT` | 第 2 步的完整项目名 |
| Environment variables | `EDGEONE_PROJECT_ID` | 第 2 步的项目 ID，复制原值 |
| Environment variables | `EDGEONE_ORIGIN` | 与 `STUDIO_ORIGIN` 完全一致的 HTTPS 地址 |

#### 5. 自动发布与验收

上游仓库默认在 Studio Web 源码、主题共享库或资源（`packages/theme/src/lib/`、`packages/theme/assets/`）、根依赖清单、锁文件或 Studio 工作流变更合入 `main` 后自动部署，无需手动运行。fork 要启用自动部署时，在仓库 Actions 变量中设置 `STUDIO_DEPLOY_CANARY=true`。只改文档、测试、Storybook stories 或 `src-tauri/` 不触发上传。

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

同一个在线 Git 云函数实例最多保留只读快照 5 分钟。普通读取在 30 秒内复用快照，之后首次读取会先核对远端分支，分支未变时继续复用。并发请求共享检查和下载。仪表盘、站点初始配置、文章摘要和媒体列表按快照复用计算结果。手动刷新会重新下载，保存前仍从远端核对版本。不同实例之间没有共享内存，冷启动和写入仍会产生 Git 流量。

只对带内容哈希的 `/assets/*` 静态资源设置一年缓存。无查询参数的 `GET /api/auth/config` 仅含公开登录方式，允许缓存 60 秒。不要为整个 `/api/*` 配置强制 CDN 缓存。图片预览使用浏览器私有缓存，每次复用都要登录校验，Git 对象未变时返回 304。会话、草稿、配置内容和写入结果保持 `private, no-store`。

可在浏览器网络面板核对响应头与图片重复请求的状态码，在云函数日志中按 `Studio Git snapshot ready` 统计实际克隆次数。304 仍会调用云函数。评估额度时分别查看请求数、CPU 时间和加速流量。

## 桌面与移动 App

App 使用同一套 React 编辑界面。直连 Git 时，App 在设备上保存工作区和 AI 配置。连接自建 Studio 时，认证和 Git 由服务端处理，AI 密钥来源可自行选择。

构建命令、原生工具链要求与已验证范围见 [Studio apps](studio-apps.md)。目前不提供已发布的应用商店安装步骤，移动端仍需开发者准备工具链及签名环境。

## AI 密钥

在「设置 → AI 接口」选择密钥来源，点击「保存 API 配置」生效。切换来源会保留原有本地密钥。如需删除，切回设备或浏览器选项，点击「清除密钥」。

- **环境变量**是 Web、云函数和 App 远程连接的默认选项。部署时在服务端设置 `STUDIO_AI_BASE_URL`、`STUDIO_AI_MODEL` 和 `STUDIO_AI_API_KEY`，重启服务或重新部署。生图可另设 `STUDIO_AI_IMAGE_MODEL`、`STUDIO_AI_IMAGE_BASE_URL`、`STUDIO_AI_IMAGE_API_KEY` 和 `STUDIO_AI_IMAGE_SIZE`。图片接口和密钥默认复用文本配置。页面仅显示可用状态。请勿使用 `VITE_` 前缀。
- **此浏览器**适用于可信的个人设备。通过 HTTPS 或本机地址访问 Studio，在浏览器内填写兼容 OpenAI 的接口、模型与密钥。浏览器直连模型服务，需允许 Studio 来源跨域请求及 Authorization 请求头。服务端只接收生成后需要保存的内容。若提供商不支持跨域请求，请使用环境变量。
- **此设备**使用 App 的系统凭据库。直连 Git 时按工作区隔离，连接远程服务时还区分登录账号。重启后自动恢复。更换服务地址请重新输入密钥。

浏览器使用 Web Crypto 的 AES-GCM 加密配置，密文和不可导出的 CryptoKey 保存在该站点的 IndexedDB 中，按登录方式、账号和工作区隔离。清除站点数据会移除密钥。此方式可避免明文落盘，但同源恶意脚本仍能调用解密操作。共享设备建议选用环境变量。退出登录会结束会话，本地保存的密钥会保留。
