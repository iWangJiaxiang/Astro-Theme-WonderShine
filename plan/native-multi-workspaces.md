# Native workspace chooser

- Preserve the v1 registry key and native IDs/disk/draft scopes; extend records with a service discriminant.
- Show local repositories, clones and HTTPS Studio services together. Record rename/removal never deletes files.
- Return to the chooser via guarded logout; block mutations and invalidate stale requests on transport changes.
- Service identities include registry ID, while authentication cookies and CSRF remain unchanged and memory-only.
- Add registry/isolation tests and production-browser chooser/switch coverage. No local installs, builds or tests; CI verification remains pending.

## 2026-12-02 Studio 调用链重构

起点为 `e5816c86` 的 `work` 分支，开始时工作树干净。按以下三个可独立回退的批次推进。

1. 统一连接页、原生布局、更新器和 Git 的平台判断。用桌面与移动浏览器输入验证，单独测试没有布局标记时的 Git 路由。
2. 检查媒体列表读取与上传确认的先后顺序。用延迟的读取验证新上传的条目及工作区隔离。
3. 将原生工作区锁的文件操作移出界面线程。用临时工作区检查首次认领、未认领访问、并发认领和重启恢复。

记录当前云环境可以执行的 Studio 类型检查、测试与构建。各平台打包、模拟器和真机验收分别记账。

### 问题、批次与验证

| 问题与位置 | 基线证据 | 影响平台 | 优先级 | 实施与验证 |
| --- | --- | --- | --- | --- |
| 布局状态决定 Git 实现，见 `platform/native-runtime.ts`；平台规则重复在连接页、布局和更新器 | 在没有 DOM 布局标记的 Android 输入下，原编排层选中桌面 Git。新增断言在原版失败 | 五端共用选择器；错误路由影响移动端 | 高 | `c020641` 把平台规则收敛至 `app-platform.ts`。7 组 WebView 输入、无布局标记的移动工作区、生产包连接页和更新器均经过测试 |
| 较早的扫描或预览覆盖上传结果，见 `src/media-store.ts`；普通上传与 AI 封面分别写列表 | 延迟 GET 与延迟预览两种顺序在旧代码均失败。前一种顺序中列表只剩已有图片 1 项 | 五端及 Web | 高 | `19b168f` 共享上传及写回逻辑，按身份和连接代次接纳结果。修改后列表有新旧 2 项，仍只需 1 次扫描 GET；下次刷新可以删除旧条目。已测身份离开再返回时只发出 1 次 POST |
| 只读复核先占锁再报错，文件系统访问也在同步 command 中，见 `src-tauri/src/native_review.rs` | 合法 ID 的首次 `claimRecovery=false` 在原实现返回错误，却已占有文件锁；新增断言在原版失败 | 五端 | 高 | `83fd47e` 先验证认领状态，再由阻塞任务池处理锁。9 项所有权测试验证未认领拒绝、重复与并发认领、权限和跨进程重启恢复 |
| 服务端的并发预览快照偶发失败，见 `server/summary-store.ts` 的 `ordinary` | 本轮首次全量执行 560/561。隔离检出 `e5816c86`，定向测试 24 次失败 1 次。追加只读观测的 36 次中失败 6 次，均读到被并发替换的 `snapshot.json` 的 `nlink=0` | 自建 POSIX 服务上的可重建预览；原生文件适配器使用另一实现 | 中，已在后续批次修复 | 复现命令与独立修复批次的验证结果见下 |

### 执行记录

环境为 Debian 13 x86_64、Node 24.22.3、npm 11.19.1、Chromium 156。在远程云工作区按本次要求实际运行检查。基线类型检查通过，Studio 测试 556/556。环境最初缺少 cargo、rustc、WebKitGTK 和桌面构建依赖。Rust 1.100.1 及 Linux 系统包随后安装或解包到临时目录。锁文件和应用的数据目录均未改变。

以下命令从仓库根目录执行。浏览器检查使用临时 Chromium 启动器，矩阵测试另使用短生命周期的子进程回收器，避免当前容器残留子进程。首次直接启动系统 Chromium 遇到 SUID sandbox 和 Crashpad 错误；临时启动器仅用于隔离测试。最终 `build:app` 与 `native-ui.mjs` 使用 CI 约定的 OAuth 测试 client ID 和临时仓库。

| 类别 | 命令 | 结果 |
| --- | --- | --- |
| 类型、完整 Studio 测试、前端 App 构建 | `npm run typecheck -w @wondershine/studio`、`npm test -w @wondershine/studio`、`npm run build:app -w @wondershine/studio` | 类型及构建通过。首次完整复测有上表的一项既有间歇失败；相同代码与命令重跑 561/561 通过。Vite 提示有产物超过默认 500 kB 分块阈值 |
| 媒体时序、索引和保存 | `node --import tsx --test apps/studio/tests/media-store.test.ts apps/studio/tests/media-index.test.ts apps/studio/tests/media.test.ts` | 11/11 |
| 工作区编排、原生 IPC mock | `node_modules/.bin/tsx --test apps/studio/tests/native-review-store.test.ts apps/studio/tests/native-runtime-review.test.ts` | 13/13 |
| 浏览器和 mock | `node apps/studio/tests/browser/app-updates.mjs`、`npm run test:native-browser -w @wondershine/studio`、`node apps/studio/tests/browser/native-actions-layout.mjs`、`node apps/studio/tests/browser/upload-collapsed-feedback.mjs` | 4 个脚本通过。布局覆盖 20 个场景；上传覆盖 38 个场景、105 次模拟上传 |
| 浏览器及宿主 Git | `cargo build --locked --manifest-path apps/studio/src-tauri/mobile-git/Cargo.toml --example browser_fixture`，再用 `STUDIO_TEST_OAUTH=fixture node apps/studio/tests/browser/native-ui.mjs` | 通过。打包后的 React 界面完成选择工作区、离线编辑、保存、重开和重试。IPC 宿主是模拟层，libgit2 和回环 HTTPS Git 仓库是真实实现 |
| Rust 行为 | `cargo test --locked --manifest-path apps/studio/src-tauri/mobile-git/Cargo.toml`；`cargo test --locked --manifest-path apps/studio/src-tauri/Cargo.toml --features custom-protocol -- --test-threads=1` | 宿主移动 Git crate 1/1。应用主库 15/15、集成目标 8/8，其中含权限和 HTTP 用例。单独运行主库的 `native_review::tests` 9/9，已计入主库 |
| Linux 目标编译 | `cargo build --locked --manifest-path apps/studio/src-tauri/Cargo.toml --features custom-protocol` | 在 x86_64 Linux 上完成 debug 构建，嵌入最终前端。未制作安装包 |
| Linux Tauri 运行时 | `xvfb-run -a -s '-screen 0 1280x800x24' dbus-run-session -- python3 /tmp/smoke.py`（该次会话的临时 W3C WebDriver 脚本） | rootless Docker 的 Debian 13 容器以普通用户运行最终 debug 程序。WebKitGTK 2.54.3 两次显示连接页；真实 IPC 认领、拒绝、重复调用和进程重启断言通过。宿主临时库前缀无法正常启动 WebKit 子进程，容器使用系统标准路径后通过 |
| 变更审查 | `git diff --check`、逐批核对调用方与测试 | 通过。没有引入存储迁移、依赖升级或权限扩张 |

服务端快照的独立复现命令为 `node --import tsx --test --test-name-pattern='^file concurrent writers' apps/studio/tests/summary-store.test.ts`。应使用多个独立临时目录重复运行；单次成功不能排除触发该顺序。

### 服务端快照并发修复

两个写入者可以各自原子替换 `snapshot.json`。读取方查路径时可能拿到刚被替换的旧文件信息，其链接数为 0。新增测试用实际写入和旧文件描述符复现了该顺序，旧实现会报权限错误。现在仅在已发布快照出现该状态时从根目录重新检查路径，最多检查三次。硬链接、符号链接、所有者或权限异常会立即报错。临时文件仍须恰好有一个链接。

在 Debian 13 上用四个并行进程共运行 64 轮 `node --import tsx --test --test-name-pattern='^file (concurrent writers|reader rechecks)' apps/studio/tests/summary-store.test.ts`，每轮使用独立临时目录，两项测试共通过 128/128。快照测试文件通过 18/18，Studio 类型检查通过。随后运行 `npm test -w @wondershine/studio`，通过 562/562，无跳过。

### 复核 Linux 运行时

Linux CI 宿主需要 GTK、WebKitGTK 4.1、匹配的 WebKitWebDriver、Xvfb 和 D-Bus。先运行上表的前端与 Linux 构建。令 WebKitWebDriver 的 `webkitgtk:browserOptions.binary` 指向生成的 `target/debug/wondershine-studio`，并设置 `TAURI_WEBVIEW_AUTOMATION=true`。为测试分配独立的 XDG data、config、cache、state 和 runtime 目录，两次启动复用它们。

1. 等 `.native-connect h1` 出现。对主 WebView 调用 `native_review_owner`，传入小写 UUID 字符串 `workspaceId`、`epoch` 和布尔值 `claimRecovery=false`。检查命令返回 `Invalid native review ownership request`，并确认测试数据目录中没有 `owner.lock`。
2. 在临时 XDG data 下创建 `wang.jiaxiang.wondershine-studio` 应用目录，与正常连接流程的准备步骤一致。使用相同参数将 `claimRecovery` 设为 true。第一次应返回 true，第二次应返回 false。再设为 false 应返回 false。
3. 替换 `epoch` 后再次检查，应得到要求重启的错误。关闭 WebDriver 会话并重新启动同一二进制。等待连接页，用新 epoch 先做只读检查，应被拒绝；申请认领应返回 true，再次认领应返回 false。此检查使用真实 IPC，未登录或操作实际站点。

### 后续验证与回退

Windows 与 macOS 需要对应宿主。Android 缺 SDK、NDK、模拟器及连接设备；iOS 缺 Xcode、模拟器及真机。后续使用 `.github/workflows/studio.yml` 对本次提交执行相应非发布构建，检查 Windows/macOS 桌面目录授权与重启、Android 及 iOS 克隆与恢复、Android 安装拒绝与重试、iOS 最终包中的隐私清单。Linux ARM64 也需单独构建。同一设备上尚未测量修改前后的启动时间、UI 延迟、内存或包体。

三个代码批次可分别执行 `git revert c020641`、`git revert 19b168f` 或 `git revert 83fd47e`。要一起撤回，可按与提交相反的顺序回退。回退只需处理代码。保留仓库、AppData、历史记录、未推送提交及系统凭据。
