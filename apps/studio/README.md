# WonderShine Creator Studio

独立创作中心。编辑 Markdown、TOML 和图片，Astro 负责构建公开网站。Studio 必须显式连接站点目录或内容 Git 仓库，不会默认写入主题源码。

[桌面安装包](https://wondershine.jiaxiang.wang/download/) / [Code signing policy](../../docs/studio-code-signing.md) / [Windows 隐私与卸载](../../docs/studio-code-signing.md#privacy-policy)

## 先准备站点

- 桌面首屏提供「接入 Git 仓库」「打开本地博客」「从零新建博客」。尚无站点可选择第三项，或在本地 Web 版完成[首次建站](../../docs/getting-started.md)。建站后从「使用指南」复制 [AI 部署提示词](../../docs/ai-deployment.md)。
- 使用 Zola 旧主题：[先迁移到新目录](../../docs/migration.md)，再连接新 Studio。

创作中心编辑内容，不负责将 Zola 模板转换成 Astro 模板。

## 本地启动

从整个仓库的根目录执行，需要 Node.js 22.23.4 或更高版本：

```sh
npm ci
npm run setup -w @wondershine/studio
npm run doctor -w @wondershine/studio
npm run studio:dev
```

Setup 创建 `apps/studio/.env`，保留已有配置。选 1 打开现有站点，选 2 连接已有 HTTPS Git 仓库，选 3 指定一个新的独立目录或可写空目录。浏览器访问开发服务输出的地址，使用 Setup 创建的管理员登录。选 3 时，提交建站表单才会创建文件和本地首次提交。

生产构建在远程 CI 或部署服务器执行，构建后的服务可按需运行：

```sh
npm run studio:build
npm run start -w @wondershine/studio
```

## 配置

「使用指南」可检查主语言配置、导航、文章、示例联系方式和锁文件。桌面本地目录支持添加或重新读取 HTTPS origin，GitHub 和 GitLab 仓库可跳转到流水线。确认首次上线需作者在未登录时实际访问站点。详见[首次上线与第二次发文](../../docs/getting-started.md#预览上线与第二次发文)。

文稿备份包含当前工作区的托管 Markdown 与本机文字草稿，不包含图片、Git 历史、配置文件或系统凭据。JSON 试读仅在设备上进行。请使用私密目录保存，先试读，再清理设备数据。

完整变量示例见 [.env.example](.env.example)，部署与认证说明见 [独立部署](../../docs/deployment.md)。

- 本地文件模式：`STUDIO_SITE_ROOT` 指向包含 `config.toml` 和 `content/` 的站点。
- Git 在线模式：设置 `STUDIO_GIT_URL`、分支、访问凭据；保存会提交并推送到该内容仓库。
- Git 本地工作区：额外设置 `STUDIO_GIT_WORKSPACE`，支持离线保存和提交，再显式同步。需要持久磁盘；云函数继续使用在线模式。参见 [工作区说明](../../docs/studio-workspaces.md)。
- 账号密码或 OIDC 均由服务端配置，密钥不能使用 `VITE_` 前缀。
- 本机 Web 建站使用 `STUDIO_SITE_ROOT` 和 `STUDIO_INIT_SITE=1`。只对本机 origin 的本地文件模式生效。建站后可移除开关。后续 Git 操作由外部工具完成。
- 桌面 App 支持在空文件夹新建博客、原地编辑本地 Git 仓库、下载远程仓库到 App 私有目录。移动端支持下载远程仓库。目录权限通过系统选择器授予，重启后保留。参见 [App 说明](../../docs/studio-apps.md)。
- 「问题反馈」默认打开项目 Issues。仅在配置公开社群链接后显示「社群与反馈」。自建版本构建前设置 `VITE_STUDIO_COMMUNITY_URL`，官方 Actions 构建读取仓库变量 `STUDIO_COMMUNITY_URL`。请填写允许公开的 HTTPS 页面，可放微信二维码、QQ 群号和备用联系方式。不要放密钥或私有邀请凭据。
- App 下载的工作区可在「站点管理 → 本地 Git 瘦身」检查 Git 对象占用。提交并推送所有修改后，联网核对分支并确认，即可只保留最近一次提交。此操作会移除本机旧历史和引用日志，保留当前文件、草稿和远端历史。后续提交和同步仍会增加占用。
- 在「设置 → AI 接口」配置摘要、封面和翻译。Web 和连接自建服务的 App 默认使用环境变量，也能切换到浏览器或本机保存。App 直连 Git 时使用系统凭据库。详见[密钥存储与部署](../../docs/deployment.md#ai-密钥)。
- 在「站点管理 → 抓取许可 → AI 搜索与训练」管理 [GEO](../../docs/configuration.md#生成式引擎优化geo) 和「禁止 AI 训练爬虫抓取」。两个开关默认开启，彼此独立，适用于所有语言。生成目录和正文无需 AI 密钥。保存后重新发布站点生效。
- 在「站点管理 → [GEO 管理](../../docs/configuration.md#单独设置-ai-索引推荐)」按语言选择文章与章节。默认沿用首页手选列表，开启独立推荐后留空只显示最新内容，最多展示 6 篇。线上链接可直接打开和复制，保存后需部署才能看到更新。
- 在「站点信息 → [作者身份](../../docs/configuration.md#作者身份)」填写别名和多语言简介。在「[社交媒体](../../docs/configuration.md#社交媒体)」统一维护侧栏、页脚 Logo 两侧与 GEO 的链接，每处单独排序。GEO 社交区默认关闭，作者本人主页单独标记。
- 服务端状态使用文件或配置的 Blob 服务；会话、历史备份和凭据不属于公开站点。

## 设置订阅页

在「页面」新建或打开[订阅页](../../docs/configuration.md#订阅页)。在「正文与属性」写介绍，在「页面设置」管理订阅渠道。顶栏的保存按钮和保存方式只作用于当前标签。

- 在「订阅渠道」单独显示、隐藏或移动每张卡片。在「RSS 和 Atom 输出设置」管理文件生成和[地址提示模板](../../docs/configuration.md#订阅提示与显示顺序)。
- 点「添加渠道」可添加普通链接或[二维码](../../docs/configuration.md#点击卡片查看二维码)。选择二维码后，从媒体库选图或上传图片，分别填写卡片说明和弹窗提示。点「应用更改」回到列表，再从顶栏保存页面设置。

## 生成封面

「图片工具 → 封面生成」提供两种机械键盘和七种渐变版式。合集、系列、专辑、章节和文章也可以从「内容属性 → 封面图片」的文稿封面或公共封面打开「模板生成封面」。编辑器会带入标题。已有的图片选择、上传和 AI 生图仍可使用。

- 在「图层」中添加文字、图标、形状和图片。可以调整层级、复制、隐藏、锁定或删除。拖动画布上的图层可吸附到中心线，拖动角标可旋转或缩放。也可以直接调整位置、字体、字距、不透明度、图片裁切和玻璃效果。
- 在「背景」中设置键盘主题色，或为渐变版式选择 18 种预设、导入背景图、调整裁切、亮度和模糊。裁切预览只改变显示，导出保留完整画面。
- 「封面项目」按工作区在当前浏览器自动保存草稿。选择「存为模板」可单独保留一个版本，随时打开或归档。清除浏览器数据会移除这些项目。下载 JSON 可备份图层和嵌入的素材，分享文件前请确认图片与字体的使用权限。
- 图片可导出 WebP、PNG、JPG，支持 0.5、1 和 2 倍。也可下载 PDF 和 1600 × 1000 的分层 PSD，PSD 中的文字和特效已栅格化。导入 Coverly v1 JSON 时，基础文字、渐变及内嵌图片会映射到 Studio 画布，外部素材和部分光学效果不会逐项还原。Studio 扩展的图层数据由 Studio 读取。

点击「应用」会上传图片并回填属性。公共封面优先使用公共上传目录，并清空主题优先读取的文稿封面。稿件仍按原有流程保存和发布。绘制封面无需配置 AI。渐变预设、玻璃效果和导出逻辑改编自 [Coverly](https://github.com/Mystic-Stars/Coverly)（[MIT 许可](src/features/cover/Coverly.LICENSE)）。

## 各版本的保存与发布

文章、动态、翻译、媒体、页面设置和主题更新使用同一套编辑界面。保存到哪里取决于当前连接。

| 连接 | 保存 | 动态发布与同步 |
| --- | --- | --- |
| 桌面 App 的 Git 目录或私有克隆，iOS / Android 的私有克隆 | 写入工作区，可另存到独立本地分支 | HTTPS 远端支持复核文件后一次确认提交并推送。没有可同步远端的桌面目录仍可本地提交 |
| Web 的持久 Git 工作区 | 写入服务端工作区，可另存到独立本地分支 | 与 App 相同，复核后确认发布。普通工作区的手动提交和同步仍可分开执行 |
| 在线 Web 的临时 Git 检出 | 保存时提交并推送本次写入 | 发布动态随该次远端保存完成，其他设备上的编辑不在此次提交中 |
| 本地 Web 的站点目录 | 直接写入 `STUDIO_SITE_ROOT` | 保存后的静态站点由站点所有者构建和部署 |

App 连接自托管 Studio 服务时沿用服务端的存储模式。独立保存分支需另行处理才会进入部署分支。成功推送后可到部署平台查看网站构建结果。

## 内容与编辑

支持文章、动态、话题、系列/专辑、独立页面和多语言版本；动态支持内联编辑与引用文章。编辑器提供 Markdown 源码、可视化编辑、正文预览、浏览器草稿恢复、自动保存和保存冲突检查。

「新建文章」直接打开编辑器。首次保存按站点时区的当前年份和标题建立目录，例如 `content/articles/2026/清晨的港口/index.md`。之后修改标题和日期不会移动文件。也可在首次保存前从「属性」选择所属系列，作为章节保存。

默认语言的「网址标识（slug）」留空时按标题转写，例如 `qing-chen-de-gang-kou`。各语言共用这个标识，网址分别为 `/articles/2026/qing-chen-de-gang-kou/` 和 `/en/articles/2026/qing-chen-de-gang-kou/`。修改标识会同步更新已有译文的路径。旧目录中的文章可以继续使用原有自定义路径。

公共图片写入 `public/`，文章附件可以保存在对应内容目录。媒体库提供目录树、预览、上传和选图。新内容使用 `layout`、`child_layout`，从旧格式切换前参照 [迁移说明](../../docs/migration.md)。配置约定见 [内容格式](../../docs/configuration.md)。

保存成功表示文件已保存，不表示公开网站已部署。开发服务会刷新；正式静态站点须重新构建发布。

## 检查

从仓库根目录运行：

```sh
npm test -w @wondershine/studio
npm run test:integration
npm run studio:build
npm run test:browser -w @wondershine/studio
```

浏览器测试使用临时站点、临时认证数据和独立端口，不修改用户站点。测试在远程 CI 执行，需要 runner 安装 Chrome/Chromium，可通过 `STUDIO_TEST_BROWSER` 指定可执行文件。

## Desktop and mobile apps

React/Tauri architecture, connection modes, build commands and verified limitations: [Studio apps](../../docs/studio-apps.md). Native local workspaces do not embed Node; existing HTTP/cloud-function deployments remain supported.

### App CI 与 Release

桌面、Android 和 iOS 构建/测试交给 GitHub Actions 的 **Studio apps & release**，本机无需打包。修改 Studio 代码自动构建；正式发行使用 `studio-vX.Y.Z` Release 或 Actions 手动入口。原生 App 启动后自动检查新版本，可选择查看、稍后或跳过。签名配置与发行步骤见 [Studio App 发行文档](../../docs/studio-releases.md)。

## 工作台与手机创作

打开工作台，在「继续创作」中选择最近的文章，或点「新建文章」。点「写动态」可以直接展开编辑器。手机右下角的加号还提供新建文章、写动态和上传图片三个入口。输入 Markdown 时，键盘上方可以设置粗体、斜体、标题和列表，插入链接或图片，也可以收起键盘。

手机底栏提供工作台、文章、动态、媒体和更多。打开「更多 → 设置」可调整语言、外观、AI 接口和高级选项。桌面可以用顶栏左侧按钮收起侧栏，Studio 会在当前设备记住这个选择。

在桌面侧栏或手机「更多」中，「页面」和「推广与短链」可直接打开。其他功能按任务归到一层子菜单。

| 入口 | 可处理的任务 |
| --- | --- |
| 内容整理 | 管理话题、合集、标签与分类 |
| 页面与布局 | 调整首页推荐、导航菜单、动态页面、关于页和友链 |
| 站点管理 | 修改站点信息和社交媒体，维护博客主题、访问统计、抓取许可和 GEO。支持的本地工作区还能清理 Git 历史 |
| 图片工具 | 生成封面、优化照片或清理未引用图片 |

点击子菜单左箭头回到全部入口。查找菜单会搜索所有可用功能，只有一个结果时按回车可直接进入。例如，搜「外观」进入本机设置，搜「压缩」进入照片优化。使用指南、设置和可用的工作区同步在 Studio 分区。

菜单搜索也能直达页内分区。搜「页脚」打开导航菜单的页脚设置，搜「作者」打开站点信息的作者身份，搜「部署」打开指南的上线与部署。指南里的「用 AI 完成首次部署」会直接显示提示词操作。

分区之间可以来回切换，圆点表示该区有修改。保存会一起提交当前表单中各区的修改。遇到错误会切回相应分区。关于页和友链的不同配置分组需要分别保存，从快捷菜单或「页面 → 页面设置」都能进入。页面正文与模板配置也分别保存。

编辑文章时，发布时间和网址在「发布」，系列、话题、标签和分类在「归类」，图片和封面工具在「封面」，翻译校对、备份、自动保存和展示选项在「更多」。手机上先点「属性」。话题和合集会根据可用字段显示相应分区。

界面语言默认「跟随系统」。iOS 和 macOS 使用系统为 Studio 选定的语言，其他平台按浏览器或 WebView 提供的语言顺序选择简体中文或英语，未匹配时使用英语。升级后会保留旧版记录的语言，选择「跟随系统」即可恢复自动切换。

手动选择只更改 Studio 界面，不影响文章和站点语言。iOS 的粘贴、拷贝等菜单使用系统为 Studio 选定的语言。要单独调整这些菜单的语言，请在 iOS 设置中打开 Studio 的语言选项。

Studio 默认使用随应用打包的思源黑体（Noto Sans SC）、海岸插画、玻璃面板和蓝色强调，深浅色跟随系统。可在「设置 → 界面设置」切换明暗模式，调整本机字体、强调色和海岸背景遮罩。遮罩有「关、低、中、高」四档，默认「中」。关闭后显示清晰的海岸图，工作台始终保留原有背景。更改这些偏好不会写入博客配置。要修改读者看到的样式，请进入「站点管理 → 主题维护 → 博客样式」。

## 共享组件与 Storybook

在仓库根目录运行 `npm run storybook -w @wondershine/studio`，打开 http://localhost:6006 。示例使用隔离数据，可切换明暗主题和屏幕宽度。运行 `npm run build-storybook -w @wondershine/studio` 生成静态组件库，产物不提交。

| 开发任务 | Storybook 入口与示例源码 | 复用入口 |
| --- | --- | --- |
| 按名称或用途搜索共享组件 | [Components / Directory](stories/Directory.stories.tsx) | [公共导出](src/components/index.ts)与真实示例逐项对应 |
| 完整工作台、登录、站点设置、推广与短链 | [Design / Application](stories/App.stories.tsx)（`studio-page`） | [StudioMenu](src/components/design/StudioMenu.tsx)、[BrandMark](src/components/design/BrandMark.tsx) |
| 标题、按钮、任务行、设置分组、表单、折叠、选择、弹窗、保存 | [Components / Library](stories/Components.stories.tsx) | [Controls](src/components/design/Controls.tsx) 提供 TaskHeader、Action、TaskRow、SettingsSection 和开关 |
| 发布状态、保存状态和缓存提示 | [Components / Status](stories/Status.stories.tsx) | [ContentStatus 和 StatusBadge](src/components/design/StatusBadge.tsx) 共用[语义色与图标样式](src/components/design/status.css) |
| 主题配置索引与分组方案 | [Design / Studio](stories/Studio.stories.tsx) | 只查配置归属，整页验收用上面的完整工作台 |
| 列表、筛选、排序、分页、异常数据 | [Lists / Studio](stories/Lists.stories.tsx) | [列表控件](src/components/design/LibraryControls.tsx)、[LibraryFilters](src/components/LibraryFilters.tsx)、[查询](src/library-query.ts)与[会话记忆](src/library-session.ts) |
| 编辑器、动态、媒体库、长标题和保存失败 | [Editors / Studio](stories/Editors.stories.tsx) | [编辑器控件](src/components/design/EditorControls.tsx)、[公共样式](src/components/design/editor.css) |

[SectionNav](src/components/SectionNav.tsx) 负责同级分区的按钮、选中状态、未保存提示与键盘操作。[usePageSection](src/page-sections.ts) 随当前导航记录保留分区选择。分区之间共享表单时，隐藏未选中的区域并保留字段，提交时先显示出错的分区，再聚焦字段。

列表复用 LibraryHeader、LibraryList、LibraryRow 和 LibraryPagination，配合 Action 和 ContentStatus。扩展示例时调整隔离数据，避免在 story 中复制列表。编辑器复用工具栏、正文与属性切换、标题摘要、文件操作、发布时间和开关。扩展交互时同步更新正常、窄屏和异常示例，新增状态时补齐对应的状态示例。

### 短链交互验收

在 **Design / Application** 的「工作台与正式导航」中，可以从空白配置自行完成推广任务。「推广与短链」提供六个可交互场景，包含空配置、首次创建、网址报错与修正、同一域名下三种参数模式、旧版配置和 390 像素英文长网址。各场景通过正式导航进入，复用同一套表单和配置读取逻辑。模拟保存后可在同一场景切换页面再回来核对。重新加载示例会重置模拟数据。

### 视觉验收截图

- 整页验收使用实际运行的 Studio 或 **Design / Application**。设置示例会通过正式菜单进入目标页。等目标表单加载、切页动效结束，再截取完整视口。对照不同页面时保持宽度、主题、滚动位置、焦点和保存状态一致。
- 手机检查顶栏和底部导航，桌面检查顶栏和侧栏开关。设置页还要检查返回与保存位置。允许底部导航随滚动收起、输入时让位。登录页单独验收。
- Components、Editors、Lists 等独立示例用于查看控件、弹窗和异常状态。报告中标注「独立组件」，从完整页面另取整页截图。

新增设置页示例时，在 `App.stories.tsx` 复用 `openSettings` 和默认的 `App`。页面示例和表单巡检共用 [requireStudioPage](scripts/review-page.ts)。单独用 Puppeteer 采集已登录页面时，先等待目标内容出现，再调用 `await page.evaluate(requireStudioPage)`。检查失败的截图只用于定位问题。

示例约定见 [Studio 开发约定](AGENTS.md#界面与示例)，组件复用见[前端约定](src/AGENTS.md#复用行为和样式)。演示保存、上传和删除均不操作真实站点。示例中的草稿可能保留在当前浏览器。

界面使用 React、[glasscn](https://github.com/TimMikeladze/glasscn) 和 Radix Themes。glasscn 按源码方式接入，位于 `src/components/glass/`，目录内保留上游 MIT 许可证。GlassEffects 和镜片计算来自上游，Glass、Button、Switch、NavigationBar、GlassGroup 和 Dock 按 Studio 的 CSS 变量适配。工作台顶栏与页面共用宽度，手机 Dock 和浮动操作共用底部安全区。在 **Components / Library / 玻璃材质与对比度** 可查看示例。

对话框由共享 `Dialog` 组合 Radix Dialog 与原生顶层，表单使用 `Modal`，确认、提醒和输入使用 `useStudioPrompt`。普通通知通过 `StudioTheme` 中的 Radix Toast 视口展示。需要保留在表单或弹窗内的反馈使用 `<Toast inline>` 和 Radix Callout，避免脱离原操作或被弹窗遮挡。

页面复用 `Glass`、`Action` 和 `SwitchField`。正文和表单优先使用高不透明度的内容面板，浮动导航使用液态玻璃。设备主题与强调色仍由 `StudioTheme` 管理，降低透明度或增强对比度时关闭背景插画和折射。

组件内的编辑状态由 React 管理。会话、媒体、语言等跨组件资源使用 `useSyncExternalStore` 订阅，切换用户和工作区时同步作废旧请求。原生日期输入和顶层对话框保留浏览器的触屏操作与焦点边界。

在 **Verify theme and Studio** 工作流中将 `studio_ux` 设为 `current` 可以采集当前界面的截图和键盘交互记录。常规手机触屏验收统一使用 390 × 844 CSS 像素。涉及旋转、键盘、安全区、回退和草稿恢复时，按影响范围补充专项复核。浏览器模拟不能覆盖所有设备输入法和系统手势。
