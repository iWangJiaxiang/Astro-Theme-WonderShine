# 让 AI 帮你部署 WonderShine 博客

适用于 [Studio 新建的博客](getting-started.md) 和独立 Starter。Studio 可离线建站。首次提交保存在本机，只有完成远端推送和托管平台的构建发布，读者才能访问。

## 把博客交给 AI

第一次建站后，先打开 Studio 的「使用指南 → 首次上线检查」。网址和锁文件可以在 AI 协助配置托管时补齐。Studio 新建的项目会在生产构建前检查网址。本地预览使用 `npm run dev`。

1. 在「站点信息」确认站名、简介、作者和时区，在「导航菜单」调整顶部、左侧和页脚链接。准备一篇可公开的文章，检查发布时间并保存。没有正式网址时可以先留空，部署前要替换 `https://blog.invalid`。
2. 让能读写文件、运行终端的 AI 助手打开**博客目录**。根目录应包含 `config.toml`、`data.toml`、`content/`、`astro.config.mjs` 和 `package.json`。桌面端使用建站时选的目录，本地 Web 版使用 `STUDIO_SITE_ROOT`。请勿让助手在主题源码或 Studio 目录内发布。只使用对话式 AI 时，请它给出每一步命令和检查方法。
3. 复制下面整段提示词，或在 Studio 的「使用指南」复制。即使文档暂时打不开，应用内的「查看提示词」也可离线使用。无需给 Studio 配置 AI 密钥。AI 看不到你的电脑时，只提供脱敏后的必要信息。

### 没有域名，也没有仓库

先让 AI 在电脑里预览首篇文章，再决定公开范围。想让读者看到文章、同时保留草稿隐私时，可选私有源码仓库和支持私有仓库的静态托管服务。先核对套餐、访问权限和费用。连接仓库时只授权这个博客。

托管平台可能要先连接仓库才会分配网址。可以先推送已检查的源码，拿到类似 `https://你的站名.pages.dev` 的根地址后，在 Studio「站点信息」填入并保存，再让 AI 提交、推送并重新部署。占位网址会阻止第一次生产构建。若日志提示网址未设置，先核对 `base_url` 和平台上的 `ASTRO_SITE_URL`，无需重建仓库。

首篇文章上线后，用未登录的浏览器打开首页，从导航点进文章并刷新，检查正文和图片。再回到 Studio「使用指南」确认。只有首页可访问时，检查「保留为草稿」、发布时间、源码分支和最近一次构建用的提交号。

## 中文提示词

```text
请作为我的部署助手，在当前独立 WonderShine 博客目录完成首次静态部署。优先复用已有配置。能直接完成的本地工作请直接做，需要我登录、授权或操作网页时，给出分步 SOP。每步写明网址、菜单位置、要填的值、成功标志、失败处理和我应回报的非敏感结果，等我操作后接着做。不要索要或输出密码、令牌、私钥、验证码、Cookie 或 .env 内容。

1. 先核对当前目录、package.json、astro.config.mjs、config.toml、data.toml、content/、Git 状态、分支、脱敏后的远端和现有 CI。若打开了主题源码、Studio 自身或纯内容仓库，停止发布并说明如何找到完整博客。保留本地改动，不覆盖历史，不强推。先确认托管平台、源码可见性、域名和预算。默认建议免费、域名根路径的静态托管。没有域名也可用平台提供的域名。
2. 检查 Git、npm 和 Node.js（建议 24，最低 22.23.4）。审阅依赖和脚本后，已有 package-lock.json 就用 npm ci。若没有锁文件，先核对 @wondershine/theme。Studio 新建且依赖为 latest 时用 npm run theme:install。官网下载的 Starter 已指定主题和 Astro 版本，用 npm install 保留该渠道。theme:install 会切换到稳定版。保留新生成的锁文件，其他情况先确认，不擅自切换版本。核对站名、作者、时区、主语言、导航、关于页、首篇文章和正式 base_url。把 blog.invalid 或 example.com 换成确认过的正式域名，核对 ASTRO_SITE_URL 覆盖。不要把 Studio 的登录地址填成博客域名。
3. 如果已安装匹配的 @wondershine/cli 且有 verify 脚本，运行 npm run verify，否则运行 npm run build 并检查 dist/。用 npm run preview 验证首页、第一篇公开文章、导航、图片、订阅、站点地图和规范网址，修复后重跑。草稿和未来内容不应意外上线。
4. 已有本地仓库就沿用。需要新建远端时，指导我注册或登录 Git 平台、完成验证、选择所有者和可见性、创建空仓库、通过凭据管理器或官方 CLI 授权。检查 origin 和源码分支，新增远端用无凭据 HTTPS 地址。逐项展示准备提交的文件和已有历史中的隐私风险。公开源码会暴露草稿、图片和历史，私密内容另行存放。排除 .env、密钥、Studio 状态、历史备份、node_modules 和 dist。先确认目标和公开范围，再提交并推送，保留已有远端和分支。
5. 配置持续部署，监听实际源码分支，锁定 Node 版本，运行 npm ci 和已验证的构建命令，仅发布 dist/。GitHub Pages 优先使用 用户名.github.io 根站点或独立域名，Settings → Pages 选择 GitHub Actions，补齐上传产物和部署步骤。项目子路径可能导致根相对链接失效，先验证或改用根域名。仅当平台采用分支发布时才建立独立的静态产物分支（例如 gh-pages），确认来源、目录和权限，保护源码分支。需要我注册托管账号、连接仓库、开通 Pages、设置 DNS 或授权时按上述 SOP 引导。公开访问、付费、改 DNS 或替换现有配置前先得到我的确认。
6. 查阅构建与部署日志，实际访问线上首页、文章、静态资源和订阅地址，核实 HTTPS、导航与 canonical。报告访问地址、源码仓库、分支、部署记录和已验证的结果。不能访问时明确列出待验证项，不把推送成功当成上线。最后告诉我如何从 Studio 再发一篇、如何同步、如何查部署失败和回退至上一个成功版本。
```

## English prompt

```text
Help me deploy this standalone WonderShine blog as a static site. Do the local work you can perform. When I need to sign in, grant permission or use a website, give me a step-by-step SOP with the URL, menu, values, expected result, troubleshooting and the non-sensitive result to report back. Resume after each handoff. Never ask for or print passwords, tokens, private keys, one-time codes, cookies or .env contents.

1. Inspect the directory, package.json, astro.config.mjs, config.toml, data.toml, content/, Git status, branch, redacted remotes and existing CI. Stop if this is the theme monorepo, Studio or a content-only checkout and help me locate the standalone site. Preserve edits and history. Never force push. Confirm the host, source visibility, domain and budget. Prefer a free host serving the site at a domain root.
2. Check Git, npm and Node.js (24 recommended, minimum 22.23.4). Review scripts and dependencies. Use npm ci if package-lock.json exists. Otherwise check @wondershine/theme. For a new Studio blog targeting latest, run npm run theme:install. For a downloaded Starter with pinned theme and Astro versions, run npm install to keep its channel. The theme:install script switches to stable. Keep the generated lockfile. Confirm any other setup before changing versions. Check the site title, author, language, time zone, navigation, About page and first public post. Replace blog.invalid or example.com with the confirmed public base_url and check any ASTRO_SITE_URL override. Keep Studio private.
3. Run npm run verify if the matching @wondershine/cli and verify script are installed. Otherwise run npm run build and inspect dist/. Use npm run preview to check the homepage, public post, links, images, feeds, sitemap, canonical URLs and draft visibility. Fix errors and repeat.
4. Reuse the local repository. Guide me through account creation, verification, creating an empty remote repository with the right owner and visibility, and authorizing with a credential manager or official CLI. Check origin and the source branch. Use credential-free HTTPS URLs. Review changes and history for secrets and private drafts, including images. A public repository exposes source history. Exclude secrets, .env, Studio state, backups, node_modules and dist. Confirm the destination and visibility before committing or pushing.
5. Set up continuous deployment from the actual source branch. Pin Node, run npm ci and the verified build command and publish only dist/. For GitHub Pages, prefer username.github.io or a custom root domain. Select GitHub Actions in Settings → Pages and include artifact upload and deployment. Check root-relative URLs before using a project subpath. Only create a separate output branch such as gh-pages for branch-based publishing. Guide me through host signup, repository access, Pages source, permissions, DNS and manual branch setup as needed. Get approval before publishing, incurring charges, changing DNS or replacing configuration.
6. Check deployment logs and live HTTPS URLs for the site, article, navigation, assets, feeds and canonical tags. Report the URL, repository, branch, deployment record, verified results and open issues. Explain how to publish the next Studio edit, diagnose failures and roll back to the last successful deployment. A successful push alone does not verify deployment.
```

## 人工操作时核对什么

| 环节 | 你在平台上做什么 | 交还给 AI 的结果 |
| --- | --- | --- |
| 创建账号 | 在 [GitHub](https://github.com/signup) 或选定平台完成注册、邮箱验证和登录。凭据只填在平台或本机的授权窗口 | 用户名、平台名称 |
| 创建仓库 | 在 [新建仓库](https://github.com/new) 核对所有者、名称、可见性。已有本地提交时，远端保留为空，跳过 README、许可证和忽略文件 | 不含凭据的 HTTPS 克隆地址 |
| GitHub Pages | 个人根站点的仓库名为 `用户名.github.io`。在仓库 Settings → Pages → Build and deployment 选择 GitHub Actions。确认当前套餐支持所选可见性 | Pages 来源、正式网址、部署运行结果 |
| 指定产物分支 | 只有选择 Deploy from a branch 时才需要。让 AI 将构建结果单独推到发布分支，再在 Pages 选该分支和 `/(root)`。从 main 新建分支会把源码也复制过去 | 发布分支名、目录、Pages 显示的 URL |
| 首次验收 | 用未登录的浏览器检查首页、文章和图片，核对 URL 与分享卡片。检查仓库是否暴露私人草稿及图片元数据 | 公开地址、脱敏错误、上次成功的部署编号 |

## 下一次发布

桌面 App 在 AI 配置远端后重新打开本地工作区，核对 HTTPS 地址和分支，按需在「连接与提交设置」填写 Git 身份与认证。编辑、保存、提交、同步，再查看托管平台。手机使用同一个 HTTPS 地址和源码分支。**本地 Web 版只写文件**，后续仍需在博客目录让 AI 或 Git 工具提交并推送。部署失败时保留源码，先查看失败步骤并恢复平台上一次成功的产物。

- [构建与部署](deployment.md) 和 [博客 CI](blog-ci.md) 说明锁文件、检查命令与平台差异。CLI 创建的检查流程还需要接上部署步骤。
- [工作区与同步](studio-workspaces.md) 说明本地、在线 Git 和独立分支的保存范围。
- [项目问题反馈](https://github.com/iWangJiaxiang/WonderShine/issues) 可提交脱敏后的错误信息。请勿粘贴完整配置、私人文章或任何凭据。
