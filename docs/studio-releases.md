# WonderShine Studio App 构建、发行与更新

Studio 使用 `.github/workflows/studio.yml`。**构建、打包、单元测试和浏览器测试在 GitHub Actions 执行，不在开发电脑上运行。** 本地修改源码即可，无需安装 Android SDK、Xcode 或执行 Tauri 打包。

功能分支推送自动运行快速源码检查。打开或更新 PR 后，CI 根据变更路径运行完整验证，涉及 Studio 构建输入时运行原生平台矩阵。需要在开 PR 前验证时，可以手动启动工作流。合入 `main` 后，CI 按变更路径验证合并后的提交。

Release 标题统一为 `WonderShine Studio X.Y.Z`，例如 `WonderShine Studio 0.2.0`；版本标签使用 `studio-vX.Y.Z`。

所有新发行（包括稳定版、预发布及 TestFlight 发布）仅允许从远端 `main` 的已验证提交创建。必须先合入发行代码和版本变更、通过对应远程验证，再创建 `studio-v*` tag 和 GitHub Release（target 为 `main`），或从 `main` 启动 TestFlight 发布。禁止从 feature 或其他非 main 分支创建新发行。其他分支只能构建与验证。已完成的发行禁止移动或重发，仅允许下文指定的首发前 1.0.0 切换。

应用的 Tauri bundle ID 为 `wang.jiaxiang.wondershine-studio`。iOS 和 macOS 共用此 ID 和 App Store Connect 应用记录。Tauri 的 Android 生成器会把连字符转成下划线，因此 Android applicationId 为 `wang.jiaxiang.wondershine_studio`。

### 从旧开发包迁移

旧开发包的 ID 是 `me.wondershine.studio`。更换 ID 后，系统会将新包视为另一个应用，不能假定会覆盖安装、共享 WebView 数据或自动读取旧 AppData；商店中已有的旧 ID 也不能直接改名。本次没有删除、搬移或合并旧应用数据。

升级前，使用旧 App 提交或备份未保存内容。新 App 可以重新选择原有本地仓库文件夹；远程缓存仓库中未推送的 Git 提交和未提交文件需从旧 AppData 的 `workspaces/<id>/repo` 备份后导入，重新克隆远程仓库不会带回这些本地内容。macOS 旧目录为 `~/Library/Application Support/me.wondershine.studio`，新目录为 `~/Library/Application Support/wang.jiaxiang.wondershine-studio`；其他平台以 Tauri 的 AppData 目录为准。Git/API 凭据和设备设置需在新 App 中重新配置。确认新 App 中内容完整前，保留旧目录与旧 App。

## 平台与产物

| 平台 | 架构 | 代码变更构建 | 正式 Release |
| --- | --- | --- | --- |
| Windows | x64、ARM64 | NSIS `.exe` | 优先申请 [SignPath Foundation](./studio-signpath.md)，也支持 Azure Artifact Signing 或 SSL.com eSigner。签名默认关闭，启用后验证发布者和时间戳 |
| macOS 直装 | Intel x64、Apple Silicon arm64 | 两个独立的 `.dmg` | 分架构下载与更新，可启用 Developer ID 签名、应用与 DMG 公证 |
| macOS TestFlight | Intel 和 Apple Silicon 通用包 | 按变更路径验证沙盒打包 | 可选上传 Mac App Store 签名的 `.pkg`，不附加到 GitHub Release |
| Linux | x64、ARM64 | `.deb`、`.rpm`、`.AppImage` | 同左 |
| Android | ARM64、ARMv7、x86、x64 | debug APK | 固定密钥签名的通用 APK |
| iOS | Apple Silicon 模拟器 / 真机 ARM64 | 模拟器验收；启用自动 TestFlight 时另产签名 IPA | App Store 签名 IPA；可选上传 TestFlight |

桌面安装包按架构下载，语言资源包含在同一个包中。简体中文显示「奇光Studio」，英文和回退名称为「WonderShine Studio」。App 内切换语言会更新界面和桌面窗口标题。系统启动器使用各平台的语言设置。

- macOS 和 iOS 从应用包读取本地化名称。Finder 中的实际文件名仍为 `WonderShine Studio.app`，给安装程序和更新工具使用。
- Windows 使用安装时的语言命名开始菜单、桌面快捷方式和「已安装的应用」。切换系统语言后，已有快捷方式保留上次安装的名称。安装路径、注册表键和应用标识不变。
- Android 的应用和启动 Activity 使用中文资源。Linux 的 DEB 和 RPM 启动器通过 `.desktop` 提供中文名称。AppImage 文件名仍使用英文。

通常，Release 安装包和桌面更新包使用 `WonderShine-Studio-<平台>-<版本>.<扩展名>`，例如 `WonderShine-Studio-linux-arm64-1.0.0.AppImage` 和 `WonderShine-Studio-macos-x64-1.0.0.app.tar.gz`。桌面平台名包含架构，移动端使用 `android` 或 `ios`。仅识别旧 APK 文件名的 Android 客户端首次升级时，需要从 Release 页面下载新版 APK 并安装。

桌面系统签名默认关闭，未签名安装包可能被系统拦截。参见[站外签名与公证操作手册](./studio-desktop-signing.md)了解费用、环境配置和不发布的签名演练。启用后，工作流先完成系统签名再生成 Tauri 更新签名，并将已验证的平台状态记入 `studio-release.json` 和发布说明。移动正式发行不会退化成 unsigned/debug 包。iOS 模拟器包不能装在真机，App Store IPA 也不能像 APK 一样公开侧载。

GitHub Releases 是当前桌面/Android 的部署入口；Google Play 上架需要另行构建并提交 AAB。iOS IPA 通过 App Store Connect/TestFlight 分发，商店审核和公开上架不会由本工作流自动完成。

### 单独发布 Beta

在已通过 `full-verification` 的 `main` 提交上，手动选择 `target=all`，在 `version` 填写完整版本号，例如 `1.0.0-beta.1`，开启 `publish`。保持 `replace_initial_100` 关闭，升级演练和性能测试参数留空。关闭 `publish` 可以只验证构建。每次对外发布使用新的 Beta 序号，从 1 开始。

工作流创建单独的 GitHub 预发布，标签为 `studio-v1.0.0-beta.1`，不会设为 Latest。安装包文件名、发行清单和应用内版本显示使用完整 Beta 版本号。Android 和 Apple 原生版本仍为仓库提交的数字版本，例如 `1.0.0`。已启用的 TestFlight 分发沿用原有设置。正式版更新检查跳过预发布。

Beta 与同版本正式版共用应用标识和工作区。安装前请备份未同步内容，手动安装后在更新设置中核对完整版本和源码提交号。切回同版本正式版也需要手动安装。

### 首发前仅一次的 Studio 1.0.0 切换

Studio 公开版本和标签保持 `1.0.0` 和 `studio-v1.0.0`。此规则仅适用于上游原始 Release `476489396`、源码 `8b856898` 和对应的完成清单摘要。正常发布仍拒绝覆盖已完成的版本。旧客户端不会收到同版本升级提示，覆盖安装前先备份工作区和未推送内容。用户可通过版本旁的八位源码提交号与发行说明核对安装来源。

只有从已完成 `full-verification` 的当前 `main` 手动运行 `target=all`，同时启用 `publish` 和 `replace_initial_100` 才能切换。保留其他输入默认值。工作流自动使用原始 1.0.0 在四个平台验证覆盖安装，检查程序文件确实替换、草稿和 Git 提交保留。仅做签名演练时，关闭两个开关，填写 `upgrade_from=1.0.0`。

切换前，CI 对照原有文件名生成新包和更新清单，保留官网下载链接。在私有草稿中上传全部文件并核对 GitHub 返回的 SHA-256。确认原发行和 `main` 没有变化后，将旧发行和附件归档到 `studio-archive-1.0.0-8b856898`，只有原标签仍指向指定提交时才更新。最后公开已验收的草稿。切换期间旧链接可能短暂不可用。若新稿仍在草稿状态且来源可确认，脚本会尝试恢复旧发行。遇到中断时先核实实际标签、已发布的 Release 和完成清单，再决定是否恢复。替换完成后无法再次触发此例外。

## 构建与发布边界

在 **Studio apps & release** 选择构建目标。默认 `all` 构建全平台，`ios` 和 `macos` 分别独立构建 iOS 和 Mac TestFlight 版，`studio` 从 main 部署 Web Canary。日常 Web 变更合入 main 后自动部署，详情见[部署说明](deployment.md)。

- `verify` 执行完整通用验证，包括 Storybook、浏览器和原生 UI 模拟，不生成原生安装包。
- `custom` 在 `platforms` 填写逗号分隔的平台，例如 `windows-x64,android`。桌面目标为 `windows`、`macos`、`linux` 分别搭配 `-x64` 或 `-arm64`。移动目标为 `android`、`ios`。
- 两种局部构建都执行通用验证，禁止发布，不能充当完整发行的先前验证。正式发行检查同一 main 提交的 `full-verification`，仅完整平台矩阵与通用验证成功后才生成。

工作流使用同一次运行的 Web 产物做表单审计和集成检查。桌面、移动和 Mac TestFlight 分别使用带版本信息的前端包，浏览器模拟用的 OAuth 配置只用于隔离验证。iOS 模拟器包生成后，验收与签名 IPA 构建并行。

独立 TestFlight 上传只依赖 Studio 验证和所选平台的构建与检查，不创建 GitHub Release。全平台发行要求全部平台及已启用的 TestFlight 上传成功。

### macOS TestFlight

首次启用时，在 App Store Connect 的 Studio 应用中添加 macOS 平台，确认团队和 API 密钥可以访问该应用。沿用 iOS 的 `APPLE_DEVELOPMENT_TEAM`、`APPLE_API_ISSUER`、`APPLE_API_KEY`、`APPLE_API_KEY_BASE64`，应用签名直接复用 `IOS_CERTIFICATE` 和 `IOS_CERTIFICATE_PASSWORD`，其中的身份必须是带私钥的 Apple Distribution。旧版 iOS Distribution 证书仅适用于 iOS。无需重新导出已有的 Apple Distribution 证书。

已配置 `MACOS_CERTIFICATES` 和 `MACOS_CERTIFICATES_PASSWORD` 的仓库可以继续使用原来的合并 P12 和密码，无需重新导出。CI 在独立钥匙串中只选取该文件里的 Mac Installer Distribution 身份来签名安装包。应用签名始终使用 iOS 证书。

新配置可使用下表中的名称。如果两组都存在，优先使用 `MACOS_INSTALLER_CERTIFICATE` 及其对应密码。两种配置都需要 `MACOS_PROVISION_PROFILE`。

| Secret | 内容 |
| --- | --- |
| `MACOS_INSTALLER_CERTIFICATE` | 将 Mac Installer Distribution 证书及其私钥导出为有密码的 `.p12`，填入文件的 Base64 编码 |
| `MACOS_INSTALLER_CERTIFICATE_PASSWORD` | 上述 `.p12` 的导出密码 |
| `MACOS_PROVISION_PROFILE` | 为该 App ID 和 iOS 流水线使用的同一张 Apple Distribution 证书生成的 Mac App Store 分发描述文件（`.provisionprofile`）的 Base64 编码 |

Studio 代码合入 `main` 后，Mac Canary 默认跟随 iOS 的 `STUDIO_UPLOAD_TESTFLIGHT` 开关。设置 `STUDIO_UPLOAD_MACOS_TESTFLIGHT=true` 或 `false` 可单独开启或关闭 Mac 自动上传。全平台正式发行仍仅在 Mac 开关显式为 `true` 时上传 Mac TestFlight。

在 Studio 工作流选择 `target=macos`。不勾选 `publish` 时使用临时签名验证通用应用、沙盒和打包，不读取发布密钥。涉及发布脚本、原生工程、NativeShell 或工作流的 PR 也运行这项检查。从已验证的 `main` 勾选 `publish` 后，CI 使用分发证书签名并上传。

Mac 和 iOS 共用 `src-tauri/Info.apple.plist` 中的加密声明。CI 检查实际应用包中的声明，上传后如 Apple 返回 `MISSING_EXPORT_COMPLIANCE`，内测任务会报错。应用的加密用途如有变化，需重新核对声明。

Mac 构建号跨版本递增。CI 只查询 macOS 构建及待处理的上传记录，检查签名应用的标识、版本、构建号和两种架构，并等待 Apple 将对应的 macOS 构建标为 `VALID`。测试组沿用 App Store Connect 配置。首次分发时检查出口合规问题和测试组是否已获得该构建，外部测试可能需要 Beta 审核。

TestFlight 版由 Apple 管理更新，禁用 GitHub 更新检查和安装命令。Mac 沙盒的数据目录可能与 DMG 版不同。切换前先提交或备份本地改动，安装后如有需要重新选择工作区目录并授权。

### iOS TestFlight

iOS 构建与 TestFlight 上传使用 GitHub Actions 的 `xcode-27` runner 和 Xcode 27.2。为满足 Apple 自 2027 年 4 月起的提交要求，CI 在构建前检查设备 SDK，并在上传前从签名 IPA 的 `Info.plist` 读取 `DTSDKName`；两处均要求 iPhoneOS SDK 27 或更高版本。启动验收在独立的 `macos-15` runner 上，将同一提交用 Xcode 27.2 编译的模拟器 App 安装到 iOS 26 模拟器，检查浅色和深色界面。

仓库变量 `STUDIO_UPLOAD_TESTFLIGHT=true` 启用自动内测。每次推送到 `main`，CI 比较本次推送前后的提交；`apps/studio/` 中除 Markdown 文档和 `tests/` 目录以外的文件发生变更时，构建签名 IPA。Studio 验证、模拟器启动和 IPA 检查都通过后，CI 上传同一提交的 IPA，并查询 Apple 处理状态。PR 和功能分支仅验证，测试组沿用 App Store Connect 配置。

自动内测的版本号取自 Studio 包。每次 TestFlight 分发在签名前查询 App Store Connect 当前 iOS 版本的构建和上传记录。新版本从 build `1` 开始，同版本使用历史最高构建号的下一个整数，例如旧编号 `299.1` 接续为 `300`。查询失败时中止签名。若上传失败且需要重新分配构建号，在 `main` 手动启动新的 Studio workflow，选择 `target=ios` 和 `publish=true`。不上传 TestFlight 的 CI 构建继续使用工作流运行序号和重试次数。

签名和上传凭据仅通过 GitHub Secrets 注入。签名产物自身仍可能包含 Apple Team ID，Secret 配置不意味着产物匿名化。

完整 GitHub Release 使用 `studio-release.json` 标记完成。独立 TestFlight 构建没有此标记，不触发基于 GitHub Release 的 App 更新提醒。模拟器验证也不代表真实证书签名或 TestFlight 上传已验证。

## App 更新体验

除 macOS TestFlight 版外，原生 App 启动 3 秒后检查，保持打开时每 6 小时检查一次，恢复到前台也按该间隔判断。检查使用 GitHub 的公开 Release API，与用户连接的内容仓库无关，不发送内容仓库凭据。

- 仅检查当前发行仓库的 `studio-v` 稳定版本，有完成标记才提示。
- 自动检查网络失败不打断写作；连接页展开应用名称后可查看版本、手动检查更新。
- 支持「稍后」「跳过此版本」；手动检查可以重新显示跳过的版本。
- 在连接页展开「WonderShine Studio」，或在工作区的「设置 → 高级设置」中切换本机的「自动下载更新，安装前确认」。默认开启。关闭后点击「下载并安装」才下载。安装前需要保存编辑并等待上传、保存和 Git 操作完成。
- Windows NSIS、macOS App 和 Linux AppImage、deb、rpm 按当前架构及安装格式下载。Tauri updater 校验签名和签名中记录的版本。确认安装后桌面会重启，系统包管理器可要求授权。
- Android 使用 GitHub Release 的通用 APK。自动下载要求非计费网络；计费网络可以手动下载。应用展示大小和下载进度，按完成清单核对 SHA-256，再核对 APK 包名、签名证书以及递增的版本代码。首次安装可能要在系统设置允许 Studio 安装未知应用；返回 Studio 后再次点击安装。取消后可以重试。正式包和 debug 包的签名不同。
- iOS 继续通过 TestFlight 或 App Store 更新。旧客户端首次升级使用既有的发行页入口。若新版客户端遇到较早的发行清单，也可打开发行页。

### 桌面签名与清单

在受信任的机器上运行 `npm exec -w @wondershine/studio -- tauri signer generate -w <密钥保存路径>`，设置密码并安全备份私钥和密码。将公钥文件中的完整编码值设为 GitHub Actions 仓库变量 `STUDIO_UPDATER_PUBLIC_KEY`，将私钥文件内容和密码分别设为 Secrets `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。同一发行渠道需持续使用同一密钥；fork 正式发行使用自己的密钥。PR 和普通 push 构建使用 runner 的临时密钥。

发行工作流收集各平台更新包和 `.sig`，核对签名的 key ID 与构建内置公钥，将签名写入每个 Studio tag 专属的 `studio-updater.json`。常规发行只在 CI 使用 `.sig`，最后上传含 APK 大小及 SHA-256 的 `studio-release.json`。首发前的 1.0.0 切换会同时保留原有的独立签名下载地址，在草稿中核对全部附件后一起公开。更新检查仅使用带完成标记的稳定版本。桌面更新签名与 Windows 代码签名、macOS 公证分别配置。

fork 的 CI 默认通过 `github.repository` 指向自己的 Release；直接源码运行默认指向上游。自定义构建可以设置 `VITE_STUDIO_RELEASE_REPOSITORY=owner/repo`。目前只支持公开 GitHub Release；私有仓库 API 需要认证，不会自动取得用户内容仓库 token。

## 验证范围

构建、测试与打包仅在远程 CI 执行。实际平台结果以对应源码提交的 CI 记录为准；模拟器构建、真实签名、TestFlight 上传和真机安装分别验收。操作步骤与运行记录不纳入此文档。

### 从公开旧版验收候选安装包

将候选版本及锁文件合入并验证后，从 main 手动运行 Studio 全平台工作流，publish 关闭、version 留空，upgrade_from 填已公开的 Studio 版本（如 0.2.0）。GitHub 托管 runner 校验旧安装包的公开摘要，再在 Windows x64、macOS ARM64、Linux x64 和 Android 模拟器上安装旧版、写入测试草稿与本地提交、覆盖安装候选包并重新启动。Android 候选 APK 使用发行证书，桌面候选使用正式 updater 密钥并核对签名与内置公钥。该入口产生 CI 验收产物，不创建 Release。

正式发行的 tag、手动输入版本必须与 main 已提交的 Studio 版本相同。TestFlight 验收需要 App Store Connect 返回该版本和 build 的 VALID 状态。测试人员在受邀设备上记录安装的版本与 build，并确认能够打开工作区。

复验某个平台时可在同一工作流填写 `upgrade_run`（上次 main 构建的 run ID）、`upgrade_platform` 与 `upgrade_from`。此入口验证清单、提交及安装包摘要，直接使用已有产物，不重新签名。
