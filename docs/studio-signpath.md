# WonderShine Studio 申请 SignPath Foundation 签名

供仓库所有者使用。2026-12-27 核对了[免费方案](https://signpath.org/)、[项目条件](https://signpath.org/terms)、[申请入口](https://signpath.org/apply)和 [GitHub 可信构建要求](https://docs.signpath.io/trusted-build-systems/github)。条件页标为 Draft，提交时重新阅读并以基金会的审核意见为准。下文是申请草稿，尚未提交或获批。

**费用与身份**　获批的开源项目使用基金会证书和签名服务为 0 美元，私钥由服务保管，无需自购代码签名证书、USB 令牌或付费 Azure 订阅。GitHub Actions 的用量和存储仍按仓库计划计算。系统显示的发布者是 `SignPath Foundation`，应用名仍可显示「奇光Studio」或「WonderShine Studio」。签名不保证每台电脑都不显示 SmartScreen 提醒。

**现在先做**　核对资格和联系人，向基金会提交申请并保留回执。审批前保持 `STUDIO_WINDOWS_SIGNING` 未设置或为 `off`。本文只涉及 Windows，Mac 证书另见[桌面签名手册](./studio-desktop-signing.md#mac-操作清单)。申请和验证均无需发版，不要替换已有的 EXE。

## 1. 提交前逐项核实

| 基金会审核点 | 可出示的证据 | 本人需要确认的内容 |
| --- | --- | --- |
| 项目归属与声誉 | [公开仓库](https://github.com/iWangJiaxiang/WonderShine)、[维护历史](https://github.com/iWangJiaxiang/WonderShine/commits/main/)、[归属说明](../NOTICE.md) | 使用控制仓库的 GitHub 账号。仓库于 2026-10-31 创建，核对时有 2 个 Star。官方要求有可验证的声誉，未公布固定 Star 或年限门槛。可附真实使用文章、原项目迁移记录和用户反馈，不能把自动下载量当作独立用户数 |
| 已发布同类产品，持续维护 | [0.2.0](https://github.com/iWangJiaxiang/WonderShine/releases/tag/studio-v0.2.0)、[1.0.0](https://github.com/iWangJiaxiang/WonderShine/releases/tag/studio-v1.0.0)、[1.0.0-beta.1](https://github.com/iWangJiaxiang/WonderShine/releases/tag/studio-v1.0.0-beta.1) 均提供 x64 和 ARM64 NSIS 安装包。[下载页](https://wondershine.jiaxiang.wang/download/)介绍用途和安装方式 | 提交两种架构的现有公开发行页。明确申请范围为 Studio Windows 桌面版，排除用户博客、上游程序和其他产品 |
| 使用 OSI 许可，无商业双授权、无专有组件，允许符合定义的系统库 | [AGPL-3.0-or-later](../LICENSE)、[Studio 清单](../apps/studio/package.json)、[Rust 清单](../apps/studio/src-tauri/Cargo.toml)、[第三方说明](../NOTICE.md) | 确认未另售闭源许可，审查实际随包分发的库、字体、图标、模板、安装脚本及条款。确认 WebView2 按系统依赖处理。锁文件和许可证声明只能辅助核对，空缺、非标准许可和例外要逐项查原文 |
| 仅签自己开发和构建的程序 | [Windows 签名流程](../apps/studio/scripts/release/signpath-bundle.ps1)与[打包钩子](../apps/studio/scripts/release/signpath-files.ps1) | 确认由项目 NSIS 脚本生成的卸载程序可以签。五个上游插件可以随包分发，禁止以本项目身份送签。若基金会不接受某个文件，停止并调整配置与代码后重验 |
| 用户安全、隐私和可卸载性 | [公开政策](./studio-code-signing.md)列出更新、Git、外部服务、安装变化和卸载步骤 | 确认无恶意软件、非预期捆绑或攻击性工具。核对联网说明和实际行为。若基金会认定自动更新检查涉及向用户未指定的系统传送用户数据，须先在安装时展示隐私政策，提供安装时禁用相关传输的选项并验证生效。当前关闭自动下载仍会检查更新 |
| 角色、审核及多因素认证 | 公开政策列出拟由 [Jiaxiang Wang](https://github.com/iWangJiaxiang) 担任 Author、Reviewer、Approver | 本人核实名单和职责，确认单人兼任可被接受。所有成员在 [GitHub](https://github.com/settings/security) 和 SignPath 都开启 MFA，分别保存恢复码。所有非提交者的改动都须经成员审查，重点复核工作流、打包脚本与依赖。每个签名请求均由人批准，收到投诉时配合调查 |
| 公开披露 | [仓库首页](../README.md)、[Studio 说明](../apps/studio/README.md)、[官网页脚源码](../apps/website/src/components/Layout.astro)、[下载页源码](../apps/website/src/pages/download.astro)及[发行说明生成器](../apps/studio/scripts/release/publish.mjs) | 合并与官网部署分开。申请时先提供 GitHub 已生效的政策链接，告知官网更新进度。按要求在官网实际上线后用无痕窗口核对首页和下载页的 “Code signing policy” 链接。只对实际签过的文件使用基金会署名 |

**需要额外说明的许可**　两种 Windows 架构的常规依赖都包含 [webpki-roots 1.0.11](https://crates.io/crates/webpki-roots/1.0.11)。它使用的 CCADB 根证书数据按 [CDLA-Permissive-2.0](../apps/studio/public/licenses/webpki-roots.txt) 分发。[SPDX 清单](https://spdx.org/licenses/licenses.json)没有将该数据许可标为 OSI 批准。请让基金会明确其对数据的要求后再确认资格。另附 [libgit2 的 GPLv2 链接例外](https://github.com/libgit2/libgit2/blob/v1.9.7/COPYING)，不要仅引用 Rust 包装库的许可。

## 2. 提交申请

1. 使用维护者本人可长期收信的邮箱，打开 [SignPath Foundation 申请页](https://signpath.org/apply)。选择免费开源服务及基金会证书。若表单外部组件未加载，允许该页加载表单或换浏览器重试。页面为动态表单，下面按内容准备，实际字段以当天界面为准。
2. 姓名、联系邮箱、组织类型按本人真实情况填写。核对 GitHub 账号及仓库管理权限。个人维护可据实说明，勿虚构公司或其他审批人。用以下英文稿分别填写项目说明和备注。只能填一个网址时优先给出公开仓库。
3. 如表单要求确认尚未满足的条件，先向基金会说明并等答复。本人阅读并决定是否接受条款后再提交。保留提交日期、回执编号、补件与答复。无需发送 GitHub 密码、MFA 恢复码、API 令牌、Apple 或 Tauri 私钥。
4. 如因声誉不足未获批，记录其具体理由，用后续真实发布记录、第三方使用案例和持续维护证据补充。不要提交虚假统计或重复申请。未获批时保留现有发行方式，付费备选须另行决定。

### English application draft

- **Project** — WonderShine Studio (Windows desktop application)
- **Maintainer** — Jiaxiang Wang, https://github.com/iWangJiaxiang
- **Source** — https://github.com/iWangJiaxiang/WonderShine
- **License** — AGPL-3.0-or-later, https://github.com/iWangJiaxiang/WonderShine/blob/main/LICENSE
- **Product and downloads** — https://wondershine.jiaxiang.wang/download/
- **Released installers** — https://github.com/iWangJiaxiang/WonderShine/releases/tag/studio-v1.0.0
- **Pre-release** — https://github.com/iWangJiaxiang/WonderShine/releases/tag/studio-v1.0.0-beta.1
- **Code signing policy and privacy** — https://github.com/iWangJiaxiang/WonderShine/blob/main/docs/studio-code-signing.md
- **Build** — https://github.com/iWangJiaxiang/WonderShine/blob/main/.github/workflows/studio-desktop.yml

I maintain WonderShine Studio, an open-source Markdown blog editor. Users can open local folders, edit posts and settings, manage media, preview changes and synchronize a Git repository they select. Our desktop beta also lets a new user create a blog locally. Windows x64 and ARM64 NSIS installers have been publicly available since version 0.2.0. We are seeking Foundation sponsorship for future Windows builds. The existing Windows releases are unsigned.

The public monorepo includes the editor and a blog theme. Our request covers only the Windows editor. The repository documents the theme's history and third-party components in NOTICE.md. GitHub-hosted runners build the application from source. We propose two manually approved requests per architecture in the same workflow. The first contains wondershine-studio.exe and the project-generated NSIS uninstaller. The second contains only the assembled setup.exe. The product name is WonderShine Studio and all three files use the same numeric product version. Third-party NSIS plugins are excluded. We sign the final update package separately with our Tauri updater key.

The proposed author, reviewer and signing approver is Jiaxiang Wang. The CI identity would have submission rights only. External contributions require maintainer review. The desktop editor periodically checks public GitHub releases and can download updates. Turning off automatic downloads in the existing releases leaves the checks enabled. Our policy describes the resulting network metadata, user-selected services and uninstall procedure.

**Questions for the Foundation**

- Is a single maintainer allowed to hold the three roles if each request requires a separate human approval and MFA is enforced?
- Can the two proposed artifact configurations be used for each architecture, including the uninstaller generated from our NSIS build? Is a numeric Windows product version shared by a beta and its corresponding release acceptable?
- Is the Microsoft Edge WebView2 runtime, obtained separately when absent, acceptable as a system dependency?
- Does your license policy allow the CCADB root certificate data in webpki-roots under CDLA-Permissive-2.0? We include the agreement text. We also use libgit2 under GPLv2 with the upstream linking exception.
- Do periodic requests for public GitHub release metadata require an installer privacy screen and an installation-time opt-out under your policy? Please confirm any changes you require before activation.
- Please let us know what further evidence of maintenance, adoption, source provenance or licensing you need.


## 3. 无凭据演练

在 [Studio apps & release](https://github.com/iWangJiaxiang/WonderShine/actions/workflows/studio.yml) 选择 Run workflow → main，`target` 选 `custom`，`platforms` 填 `windows-x64,windows-arm64`，`desktop_signing` 选 `signpath-test`。不勾选 `publish` 和 `replace_initial_100`。版本、升级和性能参数留空。等价命令如下。

```bash
gh workflow run studio.yml --repo iWangJiaxiang/WonderShine --ref main \
  -f target=custom -f platforms=windows-x64,windows-arm64 \
  -f desktop_signing=signpath-test -f publish=false
```

- 检查两个 Windows 任务。每个架构应验证 `wondershine-studio.exe`、`uninstall.exe` 和 `setup.exe`，产品名均为 `WonderShine Studio`，版本均为同一原生版本。找到 `Excluded upstream plugin`，应内含 NSISdl、StartMenu、System、nsDialogs 和 nsis_tauri_utils。重打包会再次出现这些记录。
- x64 应验证实际安装后的主程序和卸载程序与验签文件的哈希相同，并检查中英文名称与快捷方式。ARM64 在托管机交叉构建，安装和卸载体验须在 ARM64 设备另验。
- 仅用临时证书模拟两批返回，生成临时更新签名。不会调用 SignPath 或上传演练安装包。下载 `studio-licenses-windows-x64` 和 `studio-licenses-windows-arm64`，按包名和版本查阅许可证。列表取自目标平台的 Cargo 常规依赖图，未涵盖所有前端资源、打包插件与系统组件。请另核对 npm 清单、NOTICE 和真实分发内容。

## 4. 收到批准后配置

1. 从基金会的正式邀请进入 SignPath。使用多人团队时逐人开通账号及 MFA，不共享凭据。确认组织、项目、基金会证书、Signing Policy 和人工审批人。获得 **Organization ID**、**Project slug**、**Signing policy slug**，以界面实际值为准。没有管理权限时把下面的配置交给基金会协助。
2. 按[官方 GitHub 集成](https://docs.signpath.io/trusted-build-systems/github)在 Organization 添加 **GitHub.com** Trusted Build System，关联到 Studio 项目。安装官方 SignPath GitHub App，只授权 `iWangJiaxiang/WonderShine`，核实审计日志访问要求。限制到该仓库、已审查的工作流和受保护来源。提交前所有任务都应使用 GitHub 托管 runner，禁止从个人机器上传任意二进制文件。
3. 配置两份 Artifact Configuration。slug 必须逐字匹配表格，将 XML 原文交由有权限的人导入，用服务端校验器检查。文件路径相对 ZIP 根目录，不加外层文件夹。`version` 由 CI 从原生版本传入，例如 `1.0.0`。参见[语法](https://docs.signpath.io/artifact-configuration/syntax)与[文件类型参考](https://docs.signpath.io/artifact-configuration/reference)。如账户被限制为单份配置，先联系基金会协调，不能改为通配签名或允许本地上传。
4. 只让专用 CI 用户担任该策略的 **Submitter**，生成只供这个项目使用的 API token。不得授予 Approver 权限。由获准成员在 SignPath 逐次人工批准。GitHub 环境审批与 SignPath 审批分别进行。
5. 在 [GitHub Environments](https://github.com/iWangJiaxiang/WonderShine/settings/environments) 新建 `studio-windows-signing`，将 Deployment branches and tags 设为 Selected branches and tags，仅添加 Branch 类型 `main`。按[环境保护说明](./studio-desktop-signing.md#一次性设置-github-权限)限制分支和审批，不放开 PR 或任意标签。保留现有 Tauri 更新密钥。若将来走 GitHub Release 的 published 事件，另核对精确受保护标签的例外。
6. 按下表设置，**最后**打开仓库变量。开启后真实演练、升级验收和之后的发布都会使用这个服务。确认无人同时发版。暂时没有审批人时不启动这些流程。

| 配置 slug | 内容与来源 |
| --- | --- |
| `studio-payload` | [第一批配置](../.github/signpath/studio-payload.xml)，只签 `wondershine-studio.exe` 与 `uninstall.exe` |
| `studio-setup` | [第二批配置](../.github/signpath/studio-setup.xml)，只签包含已批准文件的 `setup.exe` |

| GitHub 设置位置 | 名称 | 值 |
| --- | --- | --- |
| 环境 Secret | `SIGNPATH_API_TOKEN` | 专用 Submitter 令牌 |
| 环境 Variable | `SIGNPATH_ORGANIZATION_ID` | SignPath Organization ID |
| 环境 Variable | `SIGNPATH_PROJECT_SLUG` | 项目 slug，区别于显示名称 |
| 环境 Variable | `SIGNPATH_POLICY_SLUG` | 获准的签名策略 slug |
| [仓库 Actions Variable](https://github.com/iWangJiaxiang/WonderShine/settings/variables/actions) | `STUDIO_WINDOWS_SIGNING` | `signpath` |

## 5. 由维护者批准第一次真实签名

**先确认允许在公开仓库验证。** GitHub Actions 会暂存两批送审 ZIP 一天，第二批已含签过的内部文件。真实签过的完整安装包也会作为 Actions 附件保留 7 天。有权限下载公开仓库附件的人可以取得这些文件。即使 `publish=false` 也要按真实签名审核。获批前不要运行以下命令。

1. 从已审查且检查通过的 `main` 先跑 x64，其余参数与临时演练相同，只把 `desktop_signing` 改为 `trusted`。确认运行摘要中 Release 为 false，架构、来源 SHA 和服务符合预期。按需完成 GitHub 环境审批。
2. 在 SignPath 打开对应的请求，核对 GitHub 项目、触发者、分支、提交 SHA、工作流运行链接、前置任务、产品名、版本及这次变更。第一批只应有应用和卸载程序。批准后 CI 回取并验证 Authenticode、基金会名称和时间戳，再组装安装包。
3. 同一运行收到第二个请求时，重新核对来源与版本，确认只有 `setup.exe`。批准后让 CI 先校验它，再对最终字节生成 Tauri 更新签名并验证。每批等待 30 分钟，两种架构共 4 次人工审批、6 个 PE 文件。遇到额外 DLL、未知来源、元数据异常或旧的重试请求一律拒绝并调查。
4. 在 Artifacts 下载 `studio-app-windows-x64`，按[Windows 手工验收](./studio-desktop-signing.md#windows-手工验收)在干净设备检查发布者、可信时间戳、安装、启动、备份和卸载。再把命令中的 `windows-x64` 换成 `windows-arm64`，用 ARM64 设备重复。保留两次运行及各批签名请求 ID、批准人、提交、文件哈希和验收结论。真实签名与对外发版分开安排。

```bash
gh workflow run studio.yml --repo iWangJiaxiang/WonderShine --ref main \
  -f target=custom -f platforms=windows-x64 \
  -f desktop_signing=trusted -f publish=false
```

## 6. 异常处理与后续维护

| 现象 | 处理 |
| --- | --- |
| 环境一直等待或凭据缺失 | 核对 `main`、环境名和审核规则。检查三个变量及环境 Secret 的名称，不在日志打印令牌 |
| 来源检查失败、401 或 403 | 核对官方 GitHub App 权限、Trusted Build System 关联、策略提交者、托管 runner 和令牌有效期。禁止改为手工上传跳过验证 |
| 元数据或归档不符 | 将第一批和第二批分别与 XML 比对，检查 ZIP 根路径、完整文件名、产品名与版本。不要放宽匹配规则 |
| 审批超时或上次运行被取消 | 先在 SignPath 拒绝旧请求，重新核对提交后再跑。遇到未授权请求，立即停用提交者、撤销令牌并向基金会报告 |
| 证书、时间戳、安装哈希或更新验签失败 | 停止发布，保留运行链接，定位签名后是否改写了文件。切勿移除验签或改发未签名包 |
| 成员、依赖、隐私行为或发布者变化 | 同步调整授权、MFA、公开政策和申请资料并复审。按基金会要求报告变化和配合违规调查 |

首次真正对外发布签名版本时，同步复核下载页目前指向的版本、未签名提示和[公开政策](./studio-code-signing.md)。确认发行说明包含 “Free code signing provided by SignPath.io, certificate by SignPath Foundation” 和两个机构的链接。保留旧版事实，避免让用户误以为历史安装包已补签。
