# WonderShine Studio 站外安装包签名操作手册

适用于 [iWangJiaxiang/WonderShine](https://github.com/iWangJiaxiang/WonderShine) 的 Windows NSIS 安装包和 macOS DMG。价格及地区规则核对于 2026-12-27，均按官方公开标价计算，未计税费、汇率、促销及 CI 用量。购买前以结算页和认证机构书面答复为准。

## 先决定用谁的名字签

应用名仍然可以显示「奇光Studio」或「WonderShine Studio」。操作系统验证的发布者是证书上的个人法定姓名、企业全称或签名基金会。正式申请前确认能否接受公开该名称。换语言不会改变签名身份。

1. **先做 Mac**。[上次 Beta 构建](https://github.com/iWangJiaxiang/WonderShine/actions/runs/52104224123) 已走通 Mac 和 iOS TestFlight。请先核对原团队会员与现有 Developer ID，避免重复注册或付费。
2. **再选一个 Windows 方案**。有资格申请微软 Public Trust 的主体优先选 Azure。以中国大陆个人或公司申请，先向 SSL.com 确认当地证件和自动签名支持，再决定是否购买。预算为零、可以接受基金会作为发布者和人工审批的开源项目可先申请 SignPath。
3. **先演练，再另行决定发版**。下文操作均不要求发布版本。原有 Beta 和正式版文件不会自动获得系统签名。不要给 Release 里的旧文件补签或覆盖上传，这会破坏原有哈希和更新签名。

| 选择 | 费用和配额 | 需要什么 |
| --- | --- | --- |
| macOS Developer ID Application + Apple 公证 | 有效团队新增费用为 0。新办或续费通常为 99 美元/年，中国大陆个人在 Apple Developer App 的标价为 688 元/年 | Apple Developer Program 账户持有人、Mac、有效团队的 App Store Connect API 团队密钥 |
| Windows Azure Artifact Signing Basic | 9.99 美元/月，全年 119.88 美元，每月 5,000 次，超额每次 0.005 美元 | 符合地区要求的个人或组织、Azure 订阅、Microsoft Entra 租户、通过 Public Trust 身份审核 |
| Windows SSL.com IV 个人或 OV 组织 + eSigner Tier 1 | 一年期证书 129 美元，另加云签年付 180 美元含 240 次，合计 **309 美元/年**。云签月付 20 美元含 20 次，连续 12 个月加证书为 369 美元。两种套餐超额均为每次 1 美元 | 通过 IV 或 OV 实名审核、云签凭据和自动化授权。无需给 GitHub 托管机购买 USB 令牌 |
| Windows SignPath Foundation | 合格开源项目获批后免费 | 接受基金会名称、开源和审核要求。需要单独接入，不能在当前工作流直接点选 |

**签名与系统提醒**。Tauri 的更新签名用于已安装的 Studio 验证更新，SHA256SUMS 用于核对文件，二者都不能证明首次安装时的系统发布者。Windows 的有效 Authenticode 签名可以识别发布者，新文件仍可能出现 SmartScreen 提醒，EV 也无法保证立即消除。Mac 站外分发依靠 Developer ID 和公证，TestFlight 的商店证书不能替代。正常的首次联网下载确认提示可能保留。

## 一次性设置 GitHub 权限

操作人需要仓库管理员权限。先配置保护规则，再存凭据。等包含这套工作流的代码通过审查进入 `main` 后，才运行真实演练。两端可分开办理。

1. 打开 [仓库 Settings → Environments](https://github.com/iWangJiaxiang/WonderShine/settings/environments)，为需要启用的平台选择 New environment，分别建立 `studio-macos-signing` 和 `studio-windows-signing`，点击 Configure environment。
2. 在 Deployment branches and tags 选择 Selected branches and tags，添加 **Branch** 规则 `main`。日常演练和从 Actions 主动发版只需要这个分支，不放开同名 Tag、通配符或 PR。可配置 Required reviewers 让另一位维护者审核签名。如只有本人一位审批人，启用 Prevent self-review 会使本人发起的任务无人可批。仓库的 `main` 也应限制直接推送，重点审查工作流、依赖和发布脚本的修改。
3. 在各环境的 Environment secrets 中选择 Add secret 写入下文指定的敏感值。Environment variables 用于非敏感参数。新证书和 eSigner 凭据只放对应环境。仓库级的 [Actions variables](https://github.com/iWangJiaxiang/WonderShine/settings/variables/actions) 仅用来选择签名方案及保留现有公钥。切勿把密码、私钥、证件、二维码或一次性验证码发到聊天、Issue、PR 或构建日志。
4. 真实演练与发布沿用原有 `STUDIO_UPDATER_PUBLIC_KEY` 变量和 `TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 仓库 Secrets。不要因本次签名更换更新密钥，否则现有客户端可能无法升级。
5. **最后再开对应平台的开关**。在仓库级 Actions variables 点 New repository variable 设置下表值。没有配置时沿用原有未做系统签名的流程。已启用的方案缺少材料、签名或公证失败时会停止该构建，禁止以未签名包替代。

| 仓库变量 | 允许值 | 作用范围 |
| --- | --- | --- |
| `STUDIO_MACOS_SIGNING` | `developer-id` 或 `off` | Intel 与 Apple 芯片直装版和更新应用 |
| `STUDIO_WINDOWS_SIGNING` | `sslcom`、`azure` 或 `off` | Windows x64 与 ARM64 |

启用后，真实演练、`upgrade_from` 升级验收和完整的 Beta 或正式发布都会使用所选服务并可能计费。普通推送、PR、常规自定义构建和测试签名演练不使用这些身份。不要在未完成验收时运行发布。GitHub 环境的规则和 Secrets 可参阅[官方指南](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)。

**仅当以后采用 GitHub Release 的 published 事件构建稳定版时**，GitHub 会使用标签引用。先在 Settings → Rules → Rulesets 限制该版本标签的创建、修改和删除权限，再给两个已启用的签名环境增加 **Tag** 类型的精确版本规则（例如 `studio-v1.0.1`），并设置发布审核。不要允许任意标签。审批前确认 Release 目标为 `main`、标签对应的提交已通过同一 SHA 的完整验证。任务会再次检查提交归属、标签和版本，结束后可移除这条临时环境规则。签名演练和从 `main` 发 Beta 均不需要此例外。

## Mac 操作清单

### 1. 核对团队

- 登录 [Apple Developer Account](https://developer.apple.com/account/)，切到 Studio 已使用的团队。在 Membership details 核对 Team ID、到期日、协议和本人角色。确认和 TestFlight 的 `APPLE_DEVELOPMENT_TEAM` 相同。**账户持有人 Account Holder** 负责申请可导出的 Developer ID。
- 如果团队有效，直接进入下一步。确实没有团队才注册。个人需达到当地法定成年年龄，使用真实姓名和开启双重认证的 Apple 账户，按提示完成身份核验、签署协议并支付。中国大陆用户按[中国大陆注册流程](https://developer.apple.com/cn/help/account/membership/enrolling-in-the-app/)在同一台符合条件的设备上登录 iCloud，用 Apple Developer App 的「账户 → 立即注册」办理。组织通常还需法人实体、邓白氏编码 D-U-N-S、有效对外网站、工作邮箱及获授权签约的代表。参见[会员要求与年费](https://developer.apple.com/cn/programs/enroll/)。

### 2. 生成或复用 Developer ID Application

1. 打开 Mac「钥匙串访问 → 登录 → 我的证书」。查看 `Developer ID Application: 名称 (Team ID)`，展开确认证书下有匹配的私钥，团队正确且未过期。已有可导出身份可直接跳到第 4 步。每个团队同类证书有数量限制，不要为了清空名额撤销仍在使用的证书。
2. 在准备保管私钥的 Mac 上打开「钥匙串访问 → 证书助理 → 从证书颁发机构请求证书」。填写邮箱和常用名称，CA 邮箱留空，选择「存储到磁盘」，保存 `.certSigningRequest`。私钥留在本机。参阅 [Apple CSR 指南](https://developer.apple.com/help/account/certificates/create-a-certificate-signing-request/)。
3. 账户持有人打开 [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/certificates/list)，点加号，选择 **Developer ID Application**，如需选择中间证书，当前构建环境选 G2。上传 CSR，下载 `.cer`，回到生成 CSR 的 Mac 双击导入。用 `security find-identity -v -p codesigning` 检查对应团队身份。当前 DMG 不需要 Developer ID Installer，后者用于站外 PKG。不要覆盖 `IOS_CERTIFICATE`、`MACOS_INSTALLER_CERTIFICATE` 或商店描述文件。
4. 在「我的证书」中选择该证书连同私钥，导出为密码保护的 `.p12`。只包含这一个身份。若只有 `.cer` 可选，先找原始私钥。把 P12 加密备份，随机强密码存入密码管理器。Apple 只提供公钥证书下载，无法替你恢复丢失的私钥。
5. 在 `studio-macos-signing` 环境添加 `DEVELOPER_ID_CERTIFICATE`（P12 文件的单行 Base64）和 `DEVELOPER_ID_CERTIFICATE_PASSWORD`（导出时的密码）。已安装且授权 GitHub CLI 时，可以在本机终端将文件直接写入环境，密码按提示输入。请先把文件路径改成实际位置。

```bash
set -o pipefail
openssl base64 -A -in "$HOME/Downloads/DeveloperID.p12" |
  gh secret set DEVELOPER_ID_CERTIFICATE --repo iWangJiaxiang/WonderShine --env studio-macos-signing
gh secret set DEVELOPER_ID_CERTIFICATE_PASSWORD --repo iWangJiaxiang/WonderShine --env studio-macos-signing
```

### 3. 核对 Apple 公证权限

1. 先复用已接入 TestFlight 的仓库 Secrets。`APPLE_DEVELOPMENT_TEAM` 是团队 ID，`APPLE_API_ISSUER` 是 Issuer ID，`APPLE_API_KEY` 是 Key ID，`APPLE_API_KEY_BASE64` 是匹配的 AuthKey P8 文件单行 Base64。确认团队、有效期和权限即可，无需取回现有 Secret 的值。私钥不要粘贴进配置文件。
2. 若没有可用团队密钥，由账户持有人在 [App Store Connect](https://appstoreconnect.apple.com/) 的「用户和访问 → 集成 → App Store Connect API」申请权限，由账户持有人或管理员在 Team Keys 新建密钥，授予能提交公证的最小角色，优先 Developer。选团队密钥，记下 Issuer ID 和 Key ID，首次下载并加密保管 `AuthKey_....p8`，通常只能下载一次。将四项配置到 **仓库** Actions Secrets。已有 TestFlight 使用的凭据若需轮换，先核对应用上传和构建查询权限，安排联合验证，切勿只改其中一项。
3. 将仓库变量 `STUDIO_MACOS_SIGNING` 设置为 `developer-id`。按后文先跑 `macos-arm64`，再验 Intel。CI 分别检查应用、自动更新压缩包内的应用和最终 DMG。真实模式要求 Developer ID、正确 Team ID、安全时间戳、应用 Hardened Runtime、Apple 公证票据和 Gatekeeper 验收。应用与 DMG 分开提交，等待 Apple 返回结果可能较久。

参阅 [Developer ID 角色、证书及吊销影响](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/)、[Apple 公证流程](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)和 [Tauri macOS 签名](https://v2.tauri.app/distribute/sign/macos/)。

## Windows 操作清单

### 方案 A  在符合资格的地区使用微软公共信任签名

**先核对主体所在地**。微软[当前开通条件](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)列出个人仅限美国和加拿大。组织覆盖美国、加拿大、欧盟、英国、澳大利亚、新西兰、日本、韩国、新加坡、瑞士、挪威和以色列。中国大陆个人及中国大陆注册的企业目前均不在名单内。切换 Azure 数据中心不会改变资格。Private Trust、测试证书或让用户导入自签根证书都不能提供面向公众的默认信任。

1. 登录 [Azure Portal](https://portal.azure.com/)，选择有计费方式的订阅和正确的 Microsoft Entra 租户。个人 Public Trust 要求订阅对应的计费账户类型为 Individual，姓名、销售地址与证件一致。企业准备法定全称、地址、注册编号、企业域名个人邮箱、授权代表证件等，按审核要求补交材料。创建资源、注册提供程序和分配角色可能需要订阅或资源组管理员协助。
2. 在 Subscriptions → 对应订阅 → Resource providers 注册 `Microsoft.CodeSigning`。搜索 Artifact Signing（原 Trusted Signing），新建 signing account，选订阅、资源组、受支持区域及 Basic 套餐。记录账户名称和区域 Endpoint，比如 `https://eus.codesigning.azure.net`。开始计费前确认地区资格。Premium 为每月 99.99 美元，含 100,000 次，本项目起步通常不需要。
3. 在该签名账户的 Access control (IAM) 中，给办理人授予 **Artifact Signing Identity Verifier**。进入 Identity validations → New identity，按主体选择 Public Trust 的 Individual 或 Organization。完成证件、地址和邮箱核验，等待状态为 Completed。若无法创建申请，先检查角色、计费资料和地区。
4. 在 Certificate profiles 创建 **Public Trust** 配置，选择通过审核的身份，记录 Profile name 和证书 Subject 的 CN 值。确认显示的是期望公开的真实姓名或组织名。不要选择 Test 或 Private Trust。
5. 在 Microsoft Entra ID → App registrations 新建该仓库专用的单租户应用，记录 Application (client) ID 和 Directory (tenant) ID。在该 **证书配置** 范围给它的服务主体授予 **Artifact Signing Certificate Profile Signer**。无需给 CI 订阅 Owner 或身份审核权限。若门户只能给整个账户授权，请管理员使用 Azure CLI 完成下列操作。将尖括号及其中内容换成实际值，第一项填 Enterprise applications 里的服务主体 Object ID。

```bash
az role assignment create \
  --assignee-object-id '<服务主体 Object ID>' --assignee-principal-type ServicePrincipal \
  --role 'Artifact Signing Certificate Profile Signer' \
  --scope '/subscriptions/<订阅 ID>/resourceGroups/<资源组>/providers/Microsoft.CodeSigning/codeSigningAccounts/<签名账户名>/certificateProfiles/<证书配置名称>'
```

6. 先确认 GitHub 的 `studio-windows-signing` 环境只允许 `main`。在应用 → Certificates & secrets → Federated credentials → Add credential 里使用可手填 subject 的选项，设置下表三项。无需创建长期 client secret。GitHub 绑定环境时 subject 包含环境名称，分支限制由环境保护规则负责。

| 字段 | 值 |
| --- | --- |
| Issuer | `https://token.actions.githubusercontent.com` |
| Audience | `api://AzureADTokenExchange` |
| Subject | `repo:iWangJiaxiang@19409802/WonderShine@1440477560:environment:studio-windows-signing` |

此仓库已采用[含不可变 ID 的 GitHub OIDC subject](https://docs.github.com/en/actions/reference/security/oidc)。仓库迁移后用 `gh api repos/iWangJiaxiang/WonderShine/actions/oidc/customization/sub` 核对 `sub_claim_prefix`，不要用全仓通配符。无需打印 OIDC 令牌。

7. 在 `studio-windows-signing` 的 **Environment variables** 填写下表。最后把仓库变量 `STUDIO_WINDOWS_SIGNING` 设置为 `azure`。

| 变量 | 填写内容 |
| --- | --- |
| `STUDIO_AZURE_CLIENT_ID` | Entra 应用的 Application (client) ID |
| `STUDIO_AZURE_TENANT_ID` | Directory (tenant) ID |
| `STUDIO_AZURE_SUBSCRIPTION_ID` | 签名资源所在 Subscription ID |
| `STUDIO_AZURE_ENDPOINT` | 签名账户所在区域 HTTPS Endpoint，复制微软提供的地址 |
| `STUDIO_AZURE_ACCOUNT` | 签名账户资源名称 |
| `STUDIO_AZURE_PROFILE` | Public Trust 证书配置名称 |
| `STUDIO_WINDOWS_PUBLISHER` | 证书主题 CN 的实际值，保留大小写，不含 `CN=` |

参考[微软价格及额度](https://azure.microsoft.com/en-us/pricing/details/artifact-signing/)、[美元零售价 API](https://prices.azure.com/api/retail/prices?$filter=serviceName%20eq%20%27Trusted%20Signing%27)、[角色分配](https://learn.microsoft.com/en-us/azure/artifact-signing/tutorial-assign-roles)和 [SignTool 集成](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations)。微软签名证书为短周期证书，CI 会验证受信时间戳。

### 方案 B  使用 SSL.com 云签名

1. 个人查看 [IV Code Signing](https://www.ssl.com/products/software-integrity/code-signing/iv/)，组织查看 [OV Code Signing](https://www.ssl.com/products/software-integrity/code-signing/ov/)，对照 [eSigner 定价](https://www.ssl.com/guide/esigner-pricing/)。**先确认能签发再付款**。厂商页面提供个人和组织产品，无法据此保证具体国家、证件、自动化方式一定获批。可以在官方客服渠道提交下面的询价，先不要附证件照片。

   > I plan to sign Windows x64 and ARM64 NSIS installers, application executables, uninstallers and bundled DLLs for WonderShine Studio on GitHub-hosted Windows runners. Can you validate an individual or organization based in mainland China for public-trust IV or OV Code Signing? Which ID, address, translation, company and callback documents do you accept? Can this exact plan use eSigner CodeSignTool in unattended CI with a credential ID and TOTP secret, including timestamping? Please confirm the public certificate name, cloud storage, signing quota, overage fees, renewal price and refund policy if validation fails.

2. 选择一个合法主体注册 SSL.com 账号，启用多因素验证并安全保存恢复码。个人用有效政府签发的身份证件、真实姓名、地址及厂商要求的补充材料。组织准备登记文件、注册地址、授权联系人、公开可回拨的公司电话，按要求完成回访。若供应商要求翻译或额外公证，先核对能否接受和附加费用。证件仅通过厂商的受保护验证页面提交。
3. 选择一年期 IV 或 OV 和 **eSigner Cloud Signing**，核对是否额外收取云签费。签名私钥由服务商的硬件安全模块保管。不要只买一张证书、购买网站 TLS 证书或把实体 USB 令牌寄给自己充当 GitHub 托管机的签名设备。无需为消除 SmartScreen 提示单独升级 EV。
4. 签发后在订单中启用 eSigner，按提示为签名身份注册 OTP。若厂商允许此套餐自动签名，在二维码页面将签名用的 **TOTP secret** 存入密码管理器。这是用于产生验证码的长期机密，请勿填入当前显示的六位数字，也不要拿账号登录用的恢复码代替。优先为 CI 分配专用的最小权限用户。记录签名证书的 Credential ID，可从服务商凭据页或按[官方 CodeSignTool 指南](https://www.ssl.com/guide/esigner-codesigntool-command-guide/)使用 `get_credential_ids` 查询并通过 `credential_info` 核对证书。避免把明文密码记录在命令历史中。
5. 在 `studio-windows-signing` 中添加以下 **Environment secrets**。使用单行值，保持大小写和特殊字符。TOTP 种子和密码一同泄露可导致身份被冒用，务必先完成环境保护，限制能审批和修改发布工作流的人员。

| Secret | 填写内容 |
| --- | --- |
| `ESIGNER_USERNAME` | 获授权的 eSigner 用户名 |
| `ESIGNER_PASSWORD` | 该用户的登录密码 |
| `ESIGNER_CREDENTIAL_ID` | 本张代码签名证书的凭据 ID |
| `ESIGNER_TOTP_SECRET` | 对应该用户和凭据的签名 TOTP 种子 |

6. 在同一环境的 **Environment variables** 添加 `STUDIO_WINDOWS_PUBLISHER`，填写公开证书主题的 CN 值，不含 `CN=`。把仓库变量 `STUDIO_WINDOWS_SIGNING` 设置成 `sslcom`，先演练单个架构。参阅[自动化 OTP 说明](https://www.ssl.com/how-to/automate-esigner-ev-code-signing/)和[微软对发布者与 SmartScreen 的说明](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)。

### 方案 C  申请 SignPath Foundation 免费开源签名

- 阅读[项目条件](https://signpath.org/terms)。仓库已公开且有发布历史，仍须确认所有分发组件与许可证、是否商业双授权、第三方依赖、更新联网行为、隐私说明和卸载方式均符合要求。只为团队有权签名的构建产物申请，不把上游第三方 DLL 当成本项目原创代码签名。
- 准备项目主页、源码及 Windows 下载链接、许可证、构建流程、维护者和审批人名单。团队成员为 GitHub 及 SignPath 启用 MFA。核对来自外部贡献者的变更已由维护者审查。按[申请入口](https://signpath.org/apply)提交并等待人工审核。
- 获批后按要求在主页和下载页放置 “Code signing policy” 链接，列出签名归属、审查人、审批人、隐私政策，以及 SignPath.io 和 SignPath Foundation 的规定署名。Windows 发布者会显示基金会。
- 这条路径要求可信构建来源和逐次人工审批。仍需按照获批项目的配置单独接入 NSIS 内外层签名和更新签名顺序。当前支持自动签名的选项为 A 和 B，在该方案正式接入之前请勿填写 `signpath`。

## 不发布的演练与交付验收

### 从 GitHub Actions 启动

进入 [Actions → Studio apps & release](https://github.com/iWangJiaxiang/WonderShine/actions/workflows/studio.yml) → Run workflow。包含本改动的分支可做测试签名，真实签名必须选择合入后的 `main`。如果没有新输入框，先检查默认分支的工作流版本。

| 输入 | 只验证流程 | 已完成配置，验证真实身份 |
| --- | --- | --- |
| target | `custom` | `custom` |
| platforms | `windows-x64,windows-arm64,macos-x64,macos-arm64` | 先填 `windows-x64` 或 `macos-arm64`，通过后覆盖其余架构 |
| desktop_signing | `test` | `trusted` |
| publish 和 replace_initial_100 | 都不勾选 | 都不勾选 |
| version、upgrade_from、upgrade_run、performance_runs | 全部留空 | 全部留空 |

`upgrade_platform` 保留默认值。不要误选 `target=macos`，那个入口用于 Mac App Store / TestFlight。需要使用 GitHub CLI 时，以下两条均为**真实签名演练**，只执行已配置好的平台。每一次都会调用真实服务。

```bash
gh workflow run studio.yml --repo iWangJiaxiang/WonderShine --ref main \
  -f target=custom -f platforms=macos-arm64,macos-x64 \
  -f desktop_signing=trusted -f publish=false

gh workflow run studio.yml --repo iWangJiaxiang/WonderShine --ref main \
  -f target=custom -f platforms=windows-x64,windows-arm64 \
  -f desktop_signing=trusted -f publish=false
```

- `test` 在托管机用短期自签证书和 Mac 临时签名，检查签名顺序、安装包、更新文件和工具依赖。不会安装受信根证书、使用付费服务、调用 Apple 公证或上传这些测试安装包。它不能证明真实证书有效。
- `trusted` 先在 Summary 核对提交、架构、服务商和 `Release: false`。如环境要求审核，在 Review deployments 中核对源码及改动后批准。等待所有目标架构通过，检查签名步骤和 `collect.mjs` 的更新验签。在运行底部的 Artifacts 下载 `studio-app-<平台>`，默认保留 7 天。脱离 Release 的签名包也是真实可用的程序。仓库公开，有权下载 Actions 附件的人可能获得这些包。
- 预估 SSL.com 费用时，请以日志里的 `Verified ... Authenticode signatures` 和供应商实际账单为准。[x64](https://github.com/iWangJiaxiang/WonderShine/actions/runs/52114615621/job/161145684538) 和 [ARM64](https://github.com/iWangJiaxiang/WonderShine/actions/runs/52114615621/job/161145684582) 演练每包实测 8 次，包括主程序、卸载程序、最终安装包和 5 个 NSIS 插件。按每个文件计一次，一轮共 16 次。年付 240 次可覆盖约 15 轮。若一个月内做一次双架构演练再发一次双架构 Beta，合计 32 次，月付 20 次套餐预计需另付 12 美元。失败前已签的文件和重跑也可能消耗额度。
- 任何阶段都不应关闭 Gatekeeper、SmartScreen、时间戳或验签检查来放行。真实签名通过后仍需单独决定发布版本和时间。发布流程见[Studio 发布手册](./studio-releases.md)。

### Windows 手工验收

1. 在对应架构的干净 Windows 设备解压 Actions 附件。找到 `.exe`，右键 → 属性 → 数字签名 → 详细信息，核对签名有效、颁发给预期发布者，并有时间戳。PowerShell 可在解压目录执行以下命令。

```powershell
$installer = Get-ChildItem -File -Filter '*.exe' | Select-Object -First 1
$signature = Get-AuthenticodeSignature -LiteralPath $installer.FullName
$signature.Status
$signature.SignerCertificate.Subject
$signature.TimeStamperCertificate.Subject
Get-FileHash -Algorithm SHA256 -LiteralPath $installer.FullName
```

2. 期望 `Valid`、证书 CN 与配置一致、时间戳证书存在、SHA-256 等于同目录平台 JSON 中对应文件的 `sha256`。如没有时间戳、身份不符或哈希不同，停止安装。首次下载仍有 SmartScreen 提醒时记录原始提示、哈希和签名状态，不向用户承诺完全无弹窗。
3. 在空白系统或可恢复的测试机安装，核对开始菜单、桌面名称和程序启动。通过快捷方式打开文件所在位置，检查 `wondershine-studio.exe` 及卸载程序的数字签名。对两者重复 `Get-AuthenticodeSignature`。确认能打开或新建博客、保存后重开、正常卸载。升级测试前先备份本地未推送的仓库和草稿。

### macOS 手工验收

1. 在对应架构的 Mac 上，从浏览器下载附件并解压。Intel 选 `macos-x64`，Apple 芯片选 `macos-arm64`。在只包含一个 DMG 的解压目录运行下列命令。

```bash
image=$(find . -maxdepth 1 -name '*.dmg' -print -quit)
shasum -a 256 "$image"
codesign --verify --strict --verbose=2 "$image"
xcrun stapler validate "$image"
spctl --assess --type open --context context:primary-signature --verbose=4 "$image"
```

2. 核对平台 JSON 的哈希、`stapler` 验证成功及 `spctl` 返回 `accepted`。挂载 DMG，拖入「应用程序」，在没有同名旧版的测试环境执行下列命令。命令行使用磁盘实际文件名，Finder 在中文环境可能显示「奇光Studio」。

```bash
app="/Applications/WonderShine Studio.app"
codesign --verify --deep --strict --verbose=2 "$app"
codesign --display --verbose=4 "$app"
xcrun stapler validate "$app"
spctl --assess --type execute --verbose=4 "$app"
```

3. 期望看到 `Developer ID Application`、预期 Team ID、`runtime`、时间戳和有效公证票据。再通过 Finder 正常打开，核对名称、文件选择、建站、保存和重开。具备条件时从干净快照断网首次打开，验证票据可离线使用。保留浏览器下载的隔离属性，无需使用 `xattr` 清除。真实升级还要使用新版本验证，不依赖同版本覆盖判断自动更新。

## 失败处理与续期

| 现象 | 操作 |
| --- | --- |
| 找不到签名输入、环境未获准、Secrets 缺失 | 核对提交已进入 main、平台名、仓库变量与环境名称。检查是否选了 Branch main、审批是否通过、凭据是否放对层级。只确认字段名和状态，不打印密钥。 |
| Mac 找不到身份或密码错误 | 检查 P12 包含匹配的私钥、单行 Base64 和正确的密码，证书类型为 Developer ID Application。核对有效期与团队。保留原有商店证书。 |
| 公证返回 401、403、Invalid 或超时 | 检查团队、协议、Key ID、Issuer ID、P8 与权限。记录 Submission ID，使用已授权 Mac 上的 `xcrun notarytool history --keychain-profile PROFILE` 与 `xcrun notarytool log SUBMISSION_ID --keychain-profile PROFILE` 查询。配置文件须事先通过 `xcrun notarytool store-credentials` 保存在本机钥匙串。超时先查状态，Invalid 按日志修复嵌套代码、时间戳或 Hardened Runtime。 |
| Azure 身份交换失败或无权签名 | 检查不可变 subject、环境、Issuer 与 Audience，再检查服务主体在正确 Profile 下的 Signer 角色、区域 Endpoint、身份审核和资源状态。角色变更可能需要时间生效。 |
| SSL.com 返回 OTP 错误或无签名 | 核对对应账号、证书 Credential ID、签名种子和机器时间，检查是否开通自动化、是否欠费或超过配额。不要用控制台登录验证码代替种子。 |
| 下载工具的 SHA-256 不匹配 | 停止签名。检查厂商是否更新安装包，从独立官方来源核实版本、来源和校验值，经过代码审查更新固定版本或哈希，再做 `test` 演练。不要跳过校验。 |
| Windows 发布者不符、证书不可信或缺少时间戳 | 核对下载来源、签名证书和服务端时间戳状态。确认 CN 与申请主体完全一致后才修改变量。不要为消除警告把自签证书导入用户的受信任根。 |

建议在会员、证书或服务身份到期前 30 天复查。轮换凭据后只对相应平台跑 `trusted`，复核全部架构再发版。泄露时先暂停发布并撤销暴露的服务访问、轮换 Secrets、核对审计及签名记录，联系 Apple 或 CA 评估吊销和用户通知。吊销 Developer ID 可能使已安装应用也无法启动。日常续期不要随意吊销旧证书。将开关改为 `off` 会恢复未签名流程，如发布要求必须已签名，请保持发布暂停。
