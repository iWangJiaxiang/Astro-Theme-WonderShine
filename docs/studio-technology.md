# Creator Studio 技术选型与验收

Web、桌面和移动端共用 React 编辑界面与 TypeScript 内容规则。原生 App 通过 Tauri 访问设备文件、网络和系统凭据。Rust 还负责进程锁、移动 Git 和桌面更新。

## 当前桌面与移动架构

WonderShine Studio 0.2.0 使用 npm workspaces。根目录的 `package-lock.json` 为 v3，仓库要求 Node ≥22.23.4。前端锁定 React / React DOM 19.3.1、`@preact/signals-react` 3.12.0、TypeScript 5.9.3、Vite 7.3.7 和 Vditor 4.0.1。组件用 hooks 或 `src/reactivity.ts` 的 signals 适配器。Tauri 的 JS API 和 CLI 均为 2.12.4。Rust 锁定 Tauri 2.12.5、tauri-build 2.7.4，使用 edition 2021。CI 选择 Rust stable，仓库没有固定 rustc 和 npm 的补丁版本。

### 四条主要调用链

下列代码位置相对 `apps/studio/`。原生 App 使用 `src/main.ts` 选择 NativeShell。直接打开设备工作区时，`src/api.ts` 把请求交给进程内的 `core/transport.ts`。连接自建服务时则走 `platform/remote-transport.ts` 和服务端认证。已有 `core/` 依赖仓库接口，平台适配器负责真实文件、网络及系统服务。

| 用户操作 | 界面、契约和实际执行位置 |
| --- | --- |
| 打开工作区、提交与同步 | `NativeConnection` → `connectNativeWorkspace` → `review-store` → `native_review_owner`。Rust 从 AppData 获取进程锁，验证主 WebView、工作区 ID 和会话代次。认领成功后才打开 Git、恢复文件并安装传输。桌面 Git 使用文件和 HTTP 插件；移动 Git 用 `mobile_git` command 调用 libgit2，并通过发起方的 Channel 回报进度。 |
| 打开、编辑与保存文章 | `DocumentEditor` → `api('/document')` → 内容服务 → `FileRepository` → Tauri fs。保存时在工作区锁内核对实际文件的 revision。事务记录位于工作区状态目录，供中断后恢复。保存、本地提交、推送和站点部署各有独立结果。 |
| 上传图片、应用 AI 封面 | `MediaUpload` 与 `AiAssistant` → `media-store.uploadMedia` → `POST /media/upload` → 内容传输 → 仓库校验并写入。上传函数只把已确认的返回值应用到发起上传的身份和连接。较早的扫描或预览与上传重叠时按文件路径合并；下一次扫描重新读取仓库。 |
| 检查并安装更新 | `NativeUpdates` → 发行清单筛选 → `update-install` → 桌面 updater 或 Android 安装器。iOS 使用配置的商店链接或发行页。界面在后台检查、手动下载、安装前确认和失败重试时使用各自的状态。 |

### 模块归属与数据

| 原位置 | 当前归属 | 决定依据 |
| --- | --- | --- |
| 连接页、移动布局、更新器各自读取 UA，Git 读取页面布局标记 | `platform/app-platform.ts` 给四个调用方提供同一分类 | 保留已有 WebView 判断规则，包括以桌面模式运行的 iPad。布局可消费平台信息，Git 可在没有布局标记时启动。 |
| 普通上传和 AI 封面各自发送 POST 并写入列表 | `src/media-store.ts` 拥有上传接口、当前列表读请求和请求期间的上传结果 | 列表按身份与连接隔离。上传期间账号离开再返回也会产生新代次。服务器已完成的写入不会由客户端回滚或重发。 |
| `native_review_owner` 在同步命令内访问文件并取得进程锁 | 保留 `src-tauri/src/native_review.rs` 及现有 State，在 `spawn_blocking` 内执行阻塞部分 | IPC 仍使用 `workspaceId`、`epoch`、`claimRecovery`，成功返回布尔值。首次认领返回 true，重复认领返回 false。未认领时的检查会报错，且不创建锁文件。已取得的文件锁随应用进程释放。 |

Markdown、TOML、图片和 Git 对象保存在仓库中。工作区元数据、事务日志和历史记录放在仓库外的状态目录。最近连接、界面偏好及编辑器草稿使用 localStorage。摘要和媒体列表的磁盘快照只供预览。缩略图使用 WebView 的 IndexedDB 数据库 `wondershine-media-thumbnails`（schema 1），上限为 160 条。内容持久化没有依赖 SQL 数据库。

Git 授权交给系统凭据存储，按工作区、远端、提供方及账号分隔。原生直接模式的 AI 密钥只保存在当前连接内存中。调试日志记录阶段和状态，不写入令牌、文稿或请求体。WebView 重建后按现有规则重新检查工作区所有权。Git 任务没有跨进程续传或系统后台同步契约。前端超时不能证明写入已取消。

### 平台、插件与权限

仓库将五个平台都列为已支持。下表记录产品实现和 CI 入口。本次改动的验证结果见工作记录。Android 和 iOS 原生工程由 CI 运行 Tauri CLI 生成。桌面从 `main.rs` 调用库的 `run()`，Android 和 iOS 通过 `mobile_entry_point` 进入同一函数。库产物为 `staticlib`、`cdylib` 和 `rlib`。[Tauri 2 项目结构](https://v2.tauri.app/start/project-structure/)

| 平台 | 工作区 | 安装与更新 | 仓库验证入口 |
| --- | --- | --- | --- |
| Windows | 选取现有目录、在 AppData 克隆，或连接 Studio 服务 | x64、ARM64 的 NSIS 和签名 updater | `studio.yml` 的 Windows 构建 |
| macOS | 同 Windows | Intel、Apple Silicon 的 DMG 和签名 updater | macOS 构建及隔离工作区 WebView 验收脚本 |
| Linux | 同 Windows | x64、ARM64 的 deb、rpm、AppImage 和签名 updater | Linux 构建和 Rust 测试 |
| Android | AppData 私有克隆，或连接 Studio 服务 | 四种 ABI 的 APK。由系统安装器确认安装 | Android 构建与模拟器更新脚本 |
| iOS | AppData 私有克隆，或连接 Studio 服务 | ARM64 真机 IPA，经 TestFlight 或 App Store 分发 | Xcode 构建、ARM64 模拟器启动和签名包检查 |

以下版本来自 `apps/studio/src-tauri/Cargo.lock`。逐个核对了上游发布包的 SHA-256 与锁文件，以及包内的平台说明。桌面指 Windows、macOS、Linux。

| 插件或引擎 | Studio 使用的平台和能力 | 授权、限制或用户反馈 |
| --- | --- | --- |
| [fs 2.7.1](https://docs.rs/crate/tauri-plugin-fs/2.7.1) | 五平台读写工作区文件 | 能力列出文件及元数据操作。静态 scope 包含 AppData 目录本身、调试日志和工作区树。预览限私有仓库 `public`、`content` 及桌面选取授权 |
| [dialog 2.8.4](https://docs.rs/crate/tauri-plugin-dialog/2.8.4)、[persisted-scope 2.4.2](https://docs.rs/crate/tauri-plugin-persisted-scope/2.4.2) | dialog 注册于五平台。Studio 仅在桌面开放本地目录选择，并注册 persisted-scope 恢复文件和图片访问 | `dialog:allow-open`。取消选择可回到连接页。手机使用私有克隆或服务连接 |
| [http 2.8.3](https://docs.rs/crate/tauri-plugin-http/2.8.3)、[opener 2.7.2](https://docs.rs/crate/tauri-plugin-opener/2.7.2) | 五平台使用原生 HTTP，以及系统浏览器 | HTTP 插件允许 HTTPS 和回环 HTTP，以支持自托管服务。系统打开链接另限 HTTP(S)。CNB 账户接口在 Rust 固定目的地址，并对超时、返回大小和并发数设限 |
| [keyring-store 0.3.2](https://docs.rs/crate/tauri-plugin-keyring-store/0.3.2) | Windows Credential Manager、macOS Keychain、Linux Secret Service、Android Keystore、iOS Data Protection | 仅授权读取、写入和删除密码。Git 凭据按工作区、仓库和账号归属保存。Linux 需要活动的 Secret Service，iOS 需要应用签名。存储访问失败会提示解锁重试 |
| [single-instance 2.5.5](https://docs.rs/crate/tauri-plugin-single-instance/2.5.5)、[updater 2.14.1](https://docs.rs/crate/tauri-plugin-updater/2.14.1) | 仅桌面。再次启动显示现有主窗口。更新通过应用下载和安装命令 | updater 在进程内保存已下载的签名包，失败时界面可打开发行页。退出进程后需重新下载 |
| `studio-mobile-git` 0.1.0 | Android、iOS 使用 git2-rs 0.20.4 和 libgit2-sys 0.18.8+1.9.7。桌面使用 isomorphic-git 1.44.4 | `allow-mobile-git` 仅授本地移动主 WebView。Rust 检查工作区所有权，在阻塞任务池执行 Git。进度 Channel 属于发起调用的 WebView |
| `studio-apk` 0.1.0 | 仅 Android。Kotlin 插件将下载和验签交给单线程执行器，交由 PackageInstaller 安装 | Tauri 许可为 `unmetered`、`download`、`install`。系统另需网络状态和安装来源许可。安装前检查包名、签名和版本码，下载时核对 SHA-256。权限不足时打开系统设置，返回后可重试 |

Android 插件将 APK 文件和网络工作交给工作线程。iOS 的 Git 调用进入同一个 Rust 阻塞任务池。仓库通过 `configure-ios.mjs` 补充 Xcode 链接库，没有自定义 Swift Git 或更新命令。移动 Git 的进度通知和桌面升级下载使用 Channel；前端放弃等待不会取消已提交的 Git 工作。[移动插件线程](https://v2.tauri.app/develop/plugins/develop-mobile/) · [调用 Rust](https://v2.tauri.app/develop/calling-rust/) · [Channel](https://v2.tauri.app/develop/calling-frontend/#channels)

能力按本地窗口、WebView 和目标平台合并。`studio-local` 使用窗口标签 `main`；其余能力使用 WebView 标签 `main`。当前只有一个主窗口，能力均未配置远程来源。桌面与移动注册的六个应用命令分别列在五份 `permissions/*.toml` 中。tauri-build 2.7.4 会读取这些文件，生成非空的应用权限清单。Tauri 2.12.5 据此在调用前检查命令、窗口、WebView 与来源。只有改为自动生成命令权限时，才需要重新评估 `AppManifest::commands` 与现有手写标识的关系。[能力合并](https://v2.tauri.app/security/capabilities/) · [锁定版构建实现](https://docs.rs/crate/tauri-build/2.7.4/source/src/acl.rs) · [锁定版运行时检查](https://docs.rs/crate/tauri/2.12.5/source/src/webview/mod.rs)

**iOS 发行核对。** fs 插件要求为文件时间戳 API 声明用途。仓库的 `Info.ios.plist` 配置加密出口信息，`configure-ios.mjs` 补链接库。检查时未找到受版本控制的 `PrivacyInfo.xcprivacy` 或时间戳原因。Tauri CLI 2.12.4 的 iOS 工程模板也未包含该文件。发行前应检查构建产物中的隐私清单，核实 `NSPrivacyAccessedAPICategoryFileTimestamp` 与符合实际用途的原因。Tauri 对 App 私有目录推荐 `C617.1`。最终签名 IPA 的清单及商店验收仍需核实。[iOS 文件系统声明](https://v2.tauri.app/plugin/file-system/#ios)


### 开发和验证入口

以下是仓库根目录的检查、App 构建及桌面开发入口。Web 和 App 共用前端代码。运行桌面程序还需要目标系统的 Tauri 构建依赖。各目标 SDK、生成工程和安装包格式见 `.github/workflows/studio.yml`。本次执行的命令、环境和结果见工作记录。[工作记录](../plan/native-multi-workspaces.md)

```sh
npm run typecheck -w @wondershine/studio
npm test -w @wondershine/studio
npm run build:app -w @wondershine/studio
npm run app:dev -w @wondershine/studio
```

## 已采用的组件与职责

| 需求 | 选择 | 边界 |
| --- | --- | --- |
| 界面与状态 | React；已有 signals 适配层继续承接迁移组件，新 App 页面使用 React hooks | 修复稳定 ref 回调，不在本轮重写所有编辑器 |
| 本地文件夹 | `@tauri-apps/plugin-dialog`、`tauri-plugin-dialog` | 系统目录选择器授权；桌面原地编辑，不拷贝仓库 |
| 授权跨重启保留 | `tauri-plugin-persisted-scope`，启用 `protocol-asset` | 同时恢复文件访问和图片预览权限，不开放全盘通配权限 |
| Git | iOS/Android 使用 Tauri 2、git2-rs 和 libgit2。桌面使用注入文件与 HTTP 适配器的 `isomorphic-git` | 离线保存/提交，显式同步；不依赖 GitHub 专有 API |
| 内容编辑 | Vditor + Markdown 源码与预览 | 编辑器资源随 App 打包，离线可用；内容服务复用已有 portable core |
| 表单和弹窗 | 语义化 HTML、原生 `dialog`、现有 CSS tokens | 共用标签/控件布局；抽屉和弹窗有独立滚动容器 |
| 图标 | 已有统一 SVG Icon 组件 | 当前图标数量小且离线可用；不引入整套动态图标注册表 |
| 回归与视觉验收 | Puppeteer、真实 macOS WebView、Node/tsx 测试 | 沿用现有工具链；截图检查补充尺寸、遮挡、标签重叠断言 |

现阶段没有必要为这些问题整体替换 UI 框架。若后续加入复杂的键盘 combobox、菜单嵌套或可访问拖拽，可针对具体交互评估 React Aria/Radix 等无样式组件；引入前确认键盘、读屏、移动端和包体积收益。对于图标扩展，同样优先静态按需导入，不按字符串加载整个图标库。新依赖应解决已复现的问题，并有对应的行为或截图验收。

## Studio 会话与 API 边界（开发约定）

`apps/studio/src/api.ts` 导出的 `session.value` 可赋为 `null` 或固定结构的会话记录：`identity`、字符串 `csrf`、有限数值 `expires`；`identity` 只含字符串 `id`、字符串 `name` 和取值为 `password` / `oidc` 的 `method`。这些字段支持直接赋值，也支持整体替换会话或身份记录。输入按字段复制到边界私有数据，读取返回边界拥有的 proxy；未替换的记录保持 proxy 引用稳定，外部原始输入对象的后续修改不影响当前会话；赋回当前 owned proxy 则保留原引用。

结构输入只接受普通对象或空原型对象的完整自有数据属性；未知字段、accessor、缺失字段或非法值会被拒绝。proxy 允许读取、枚举和属性描述符查询，但拒绝定义属性、删除属性、替换原型和禁止扩展等结构改写；不能以冻结或反射改写绕过字段校验。`Object.assign` 是逐字段写入，不是原子事务。被替换下来的 proxy 已脱离当前会话，仍可作为独立记录修改；重新赋回时会复制成新的 owned proxy，不恢复旧引用的所有权。

`authenticationEpoch`、`identityEpoch` 和 `apiTransportGeneration` 是只读、可响应追踪的数值 ref，通过 `.value` 读取。对当前会话，`csrf`、`expires`、身份 `id` / `method` 的变化，以及会话或身份记录替换，推进认证代次；身份 `id` / `method` 或登录存在性变化同时推进身份代次。直接修改当前身份的 `name` 只发布更新，不推进这两个代次。标量字段的同值赋值、赋回当前 owned proxy 或在已为 `null` 时再次赋 `null` 不产生变更；字段值相同的新记录仍属于替换。`setApiTransport` 每次调用均推进传输代次，包括设置相同函数；代次耗尽时则拒绝调用。状态与代次在写入时同步生效，通知可被 signals 的 `batch` 合并；不能把通知尚未送达理解为旧会话或旧传输仍有权限。

API 的 401 仅在非登录请求、仍有当前会话且请求捕获的认证代次和传输代次仍有效时设置 `reauthentication`；这项判断不以 locale 代次作为认证依据。GET 另有会话/语言作用域与传输过期检查，因此语言切换仍可能使旧 GET 被拒绝。PUT 等写请求不会仅因会话或语言作用域改变而丢弃返回结果，但传输更换仍可使其返回过期错误（logout 有专门例外）；返回结果本身不授权旧组件继续更新当前界面。写请求不会自动重放，客户端拒收响应也不表示服务端写入已撤销。

已挂载的 `SettingsView` 将当前身份、传输、设置组与内容语言绑定到该实例。同一身份、同一传输下的认证代次变化保留已加载的表单值、baseline、revision 及已有标签页草稿，但使旧请求失去更新当前表单的权限；中断的主设置读取和可选内容读取分别等待显式重新加载或重试，不自动覆盖现有编辑。身份或传输代次改变则停用旧实例，移除其字段与子组件弹层；“返回工作台”沿用 App 既有的进行中操作阻拦与未保存确认，不自动恢复或保存设置。

若保存 PUT 已发起后跨越认证或实例归属边界，旧结果不再被采纳为当前表单的保存结果；请求结束也不会自动解除该实例的“保存结果无法确认”状态。再次保存保持禁用，直至仍具权限的实例在请求结束后经确认重新加载，或该实例实际卸载；卸载只终止此实例的状态，不证明服务端未写入，也不是建议的恢复手段。客户端不采纳响应不等于服务端回滚。跨实例同 key 的草稿归属与恢复仍未解决，不能由本轮 mounted-instance 保护推导安全恢复保证。

以上是当前进程内的固定 schema 与会话边界，不是恶意 JavaScript sandbox，也不保证任意插件兼容或持久草稿归属。该边界与 API 接入已完成源码审查，运行时验证仍待远程 CI；不据此宣称 Settings 集成验收或跨实例同 key 草稿恢复问题已解决，也不扩展下文历史验收结果。

## 核心移动交互与直接回归

本轮收敛使用共享原生 `dialog` 管理业务弹层与重新认证层，保留取消后的未保存输入、焦点回归和单次操作语义；viewport 跟踪不再禁止用户缩放。内容库使用进程内、账号/工作区分隔的列表记忆，导航恢复滚动与焦点；这不是持久草稿恢复机制。媒体库与图片选择器在短屏折叠筛选和上传区域，同时保留上传进度、结果与失败反馈。原生操作区按内容宽度换行，Workspace 标题沿用直接回归约束。

`studio.yml` 接入已有 lifecycle、mounted Settings、upload collapsed-feedback、native action layout、root modal/navigation 直接回归，保留原有平台构建与发行条件；未引入 expanded/targeted audit 工作流、独立 collectors 或 tracing 插件，初始 eager-thumbnail 优化延期。浏览器 viewport/touch/pinch、合成调度/传输及 mocked Tauri IPC 只能证明各自测试条件下的行为，不代表 iOS/Android 真机、系统键盘、原生缩放或商店验收。此次候选提交仍须通过自身的远程 CI 并复看相关截图，不能沿用旧分支的通过记录。

## 分轮修复

第一轮的三个优先问题：

1. 初始化缺少本地目录入口：增加本地文件夹、远程 URL 和已有 Studio 服务连接。仓库分支、origin、作者信息自动读取，令牌仅保留在当前会话。
2. 表单响应式布局不稳定：修复编辑器按钮挤压、扩展字段按钮换行和手机媒体库侧栏占宽；窄屏目录树置顶，中等宽度的编辑器标题与操作行分开排列。
3. React 引用生命周期导致白屏：缓存同一 ref 的回调，避免暴露对象反复挂载触发更新循环，加入 StrictMode 回归。

第二轮复看截图后的三个问题：

1. 手机首次启动默认进入不可用的本地目录模式：改为可直接粘贴远程仓库地址。
2. 上传保存位置的标签与选项重叠：切为单列时同时重置 grid row。
3. 英文界面自动保存的关闭选项仍是中文：复用已有 Off 翻译并增加切换语言断言。

第三轮检查初始化和新文章：

1. 新远程仓库不再硬编码 `main`；分支留空时跟随远端 HEAD，下载成功后保存实际分支。本地目录和已保存工作区继续严格检查分支。
2. 克隆使用现有 Git 事件显示阶段和阶段百分比，网络响应逐段交给 Git。连接阶段没有虚假百分比；失败后清除进度并允许重试。 iOS、iPadOS 和 Android App 通过 Tauri 异步命令调用 libgit2；文件遍历、包处理、提交、快进和 HTTPS 推送均在原生后台线程完成。App 复用既有工作区目录和 Git 对象。TypeScript 保留编辑、复核及工作区队列，令牌仅交给当前会话需要联网的操作。
3. 文章创建入口、编辑器默认值和共享内容服务统一使用完整 ISO 发布时间，避免本地午夜和 UTC 日期边界造成意外延迟发布。已有日期、精度和时区保持原样，显式填写的未来日期仍用于定时发布。

每轮通过后清理该轮生成截图。最终只保留最后一轮的页面、弹窗与 App 初始化截图；测试报告说明覆盖范围，不把一次截图等同于所有运行状态都已验证。

## 验证边界

- 表单审计使用临时示例站点，覆盖登录、工作台、七组全局设置、文章/动态/话题/合集编辑器、页面专属配置、引用/话题/模板/删除/AI/图片弹窗、语言创建与媒体库。
- 主审计尺寸为 1440×1000、1024×768、390×844。App 额外覆盖本地选择/取消、远程连接、提交设置、客户端 API、工作区同步及英文和移动 UA。
- macOS 实测使用 AppData 外临时 Git 仓库和真实 WebView、fs/HTTP/Git，验证原地保存、离线提交、AI 草稿和重启后的图片读取；AI 服务为回环测试桩，无真实计费请求。
- 系统目录弹窗本身没有自动点击测试；测试专用 Rust setup 模拟的是同样的目录授权。普通 App 不包含该测试行为。
- 未进行 Android/iOS 真机验收、商店签名或发布。暂不支持作为本地根目录打开 worktree/submodule、SSH 内置同步或可视化解决合并冲突。

## 第三轮验收结果

2026-11-01：188 项单元测试、类型检查、App/服务端构建、完整浏览器与 Astro 集成、React StrictMode、两种 macOS 工作区验收通过。最终保留 144 张 Web 表单截图和 33 张 App 截图，覆盖 48 个 Web 场景及初始化、失败重试、真实临时 Git 克隆进度等状态。截图脚本在切换场景前明确关闭弹窗，避免搜索框 Escape 只清空查询而留下遮罩。布局检查未发现重叠、越界或控件挤压。

本轮独立审查补充修复了 Git 鉴权响应未消费时的资源释放；错误响应和重定向在返回/拒绝前主动取消 body，正常下载保留流式读取。
