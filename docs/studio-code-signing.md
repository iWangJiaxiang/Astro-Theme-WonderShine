# Code signing policy

WonderShine Studio is an [AGPL-3.0-or-later](../LICENSE) editor for Markdown blogs. Its Windows downloads are NSIS installers for x64 and ARM64. You can create or open a local blog, edit content, manage media, preview changes and synchronize a repository you choose. [Source](https://github.com/iWangJiaxiang/WonderShine) / [Studio downloads](https://wondershine.jiaxiang.wang/download/) / [Releases](https://github.com/iWangJiaxiang/WonderShine/releases?q=studio-v)

**Windows 1.0.0 and 1.0.0-beta.1 are unsigned.** This project is preparing to apply for SignPath Foundation sponsorship. No sponsorship or certificate has been granted for those releases. Preparing the integration does not establish trust in any existing download.

Windows 1.0.0 和 1.0.0-beta.1 没有系统代码签名。项目正在准备 SignPath Foundation 申请。请核对发行页的版本、架构和 SHA256SUMS。Tauri 更新签名只用于已安装的客户端校验更新。

[隐私与联网](#privacy-policy) / [安装与卸载](#installation-and-removal)

## Windows 安装前校验

本项目由 [Jiaxiang Wang](https://github.com/iWangJiaxiang) 维护，负责审核外部贡献，并在签名服务启用后逐次审批签名请求。当前公开版本没有经过基金会签名。

1. 从[同一个 Studio 发行页](https://github.com/iWangJiaxiang/WonderShine/releases?q=studio-v)下载与你的设备架构匹配的 EXE 和 `SHA256SUMS`，放入一个新文件夹。正式版和 Beta 的校验文件不能混用。
2. 在该文件夹打开 PowerShell，复制下面的命令。保留原始文件名。

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $files = @(Get-ChildItem -File -Filter '*.exe')
    if ($files.Count -ne 1) { throw '请只保留一个要校验的安装包' }
    $file = $files[0]
    $digest = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    $expected = '^' + $digest + '\s+\*?' + [regex]::Escape($file.Name) + '$'
    if (!(Select-String -LiteralPath './SHA256SUMS' -Pattern $expected -Quiet)) {
        throw '校验不一致，请停止安装，核对版本并从官方发行页重新下载'
    }
    Write-Host '文件与本版校验清单一致'
    Get-AuthenticodeSignature -LiteralPath $file.FullName | Format-List Status,SignerCertificate,TimeStamperCertificate
}
```

3. 哈希匹配只证明文件与发行清单一致，无法据此确认发布者。Windows 1.0.0 与 1.0.0-beta.1 预计显示 `NotSigned`。若发行说明明确标有 SignPath 签名，还应看到 `Valid`、发布者 `SignPath Foundation` 和有效时间戳。任一项不符请停止安装，不要关闭系统防护。

## Who can approve a signature

| Role | Project member | Responsibility |
| --- | --- | --- |
| Author and committer | [Jiaxiang Wang](https://github.com/iWangJiaxiang) | Maintain the source, build scripts and dependencies |
| Reviewer | [Jiaxiang Wang](https://github.com/iWangJiaxiang) | Review contributions from anyone outside the committer group before merging |
| Signing approver | [Jiaxiang Wang](https://github.com/iWangJiaxiang) | Check the commit, CI run, version, artifacts and changes before approving each signing request |

These are the designated roles for the planned integration. One maintainer holds the three roles. Every project member must enable MFA on both GitHub and SignPath before participating. The CI submitter must not be an approver. Each signing request requires a human decision. We will investigate reported policy violations and cooperate with the Foundation on verification and remediation.

## How to verify a release

1. Start from the official download or GitHub release page. Confirm the tag, source commit and file name. Compare the SHA-256 with the corresponding line in `SHA256SUMS` using PowerShell's `Get-FileHash -Algorithm SHA256`.
2. Check the distribution information for that release. For a Windows release explicitly marked as signed by SignPath Foundation, the attribution is **Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/)**. This statement applies only to files actually signed under that program.
3. For such files, open Properties → Digital Signatures or use `Get-AuthenticodeSignature -LiteralPath .\installer.exe` with the actual file name. Expect a valid signature, the publisher **SignPath Foundation** and a trusted timestamp. If a required signature is absent or verification fails, stop and [report it](https://github.com/iWangJiaxiang/WonderShine/issues) with the public version, file name and hash. Do not post private files, passwords or tokens.

## What the signing service may sign

The [Studio workflow](../.github/workflows/studio.yml) uses GitHub-hosted runners. Release builds must come from a verified commit on `main`. For each architecture we submit the project's application and its generated NSIS uninstaller together, then assemble and submit the installer containing those approved files. A separate updater signature is created last. The two [artifact configurations](../.github/signpath/) limit signing to the specified executable names, the product name `WonderShine Studio` and one native product version per build. Beta labels appear on the GitHub release while Windows uses the numeric version.

Third-party NSIS plugins and system components are excluded from the signing requests. See [third-party notices](../NOTICE.md). Test builds use temporary credentials and are ineligible for publication. API access and verification by a trusted build system are required for actual signing.

## Privacy policy

**Windows 隐私与联网说明**

This policy covers the Windows desktop editor. Websites you publish can have their own analytics, external embeds and privacy policies.

- **Local files.** Studio reads and writes the folders you select, stores downloaded workspaces and local drafts on your device, and uses the operating system credential store for protected credentials. Saving a local edit does not itself publish it. Studio does not include a usage analytics or advertising service for the Windows editor.
- **Updates.** The desktop app periodically contacts GitHub for public release information and can download an update before asking you to install it. Those requests reveal normal network metadata such as IP address, time, requested resource and user agent to GitHub and its delivery infrastructure. They do not include blog contents or repository login credentials. The automatic download option in the update settings controls downloads. In 1.0.0 and Beta 1, disabling downloads does not disable update checks. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
- **Connected services.** If you connect a repository, Studio communicates with your selected Git or hosting provider, including for restoring or synchronizing a workspace. If you use a remote Studio server, AI tools, image hosting or external media, those providers may receive your requests, selected content, files or authentication information needed by the operation. Check their policies before sending private material. Previewing external images may make requests to their hosts. [CNB](https://cnb.cool/) and other selected providers have their own terms.
- **System components.** The installer may obtain Microsoft Edge WebView2 from Microsoft if it is missing. Windows may check certificates or download reputation with system services. See the [Microsoft privacy statement](https://privacy.microsoft.com/privacystatement).
- **Signing.** SignPath receives only build artifacts and build provenance from the signing workflow. Installed copies do not submit users' blogs to SignPath for signing.

Windows 桌面版将工作区和草稿保存在本机。检查更新时 GitHub 可见 IP 地址等网络信息，不需要博客内容或仓库凭据。现有 1.0.0 和 Beta 1 的自动下载开关不能关闭检查本身。远程仓库、AI、图床、预览中的外部资源和自建服务器可能接收相关请求或内容，请先核对所选服务的隐私政策。

## Installation and removal

**Windows 安装与卸载**

The current-user installer creates the application directory, uninstall record, Start menu entry and optional desktop shortcut. The default folder is `%LOCALAPPDATA%\WonderShine Studio`. Close Studio and back up drafts, uncommitted files and unpushed commits first. In Windows Settings → Apps → Installed apps, find **WonderShine Studio** or **奇光Studio** and choose Uninstall. Review any option to remove application data carefully. An external blog folder and a hosted repository are separate from the application. Revoke provider authorizations separately if you no longer use them.

卸载前请先备份草稿、本地未提交文件和未推送的提交。在「设置 → 应用 → 已安装的应用」找到「奇光Studio」或「WonderShine Studio」，选择卸载。确认备份完整后再决定是否清除应用数据。卸载不会代你撤销远程服务授权。
