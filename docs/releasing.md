# 打包与发布

主题与 Studio 源码托管在 Astro-Theme-WonderShine；主题包和 App 使用各自的发行流程。

## 仓库 CI 与手动验证

功能分支推送运行 **Source contracts**，检查源码、历史、发行文件和 Repo Assist 配置。PR 还会核对提交标题。打开、重开或更新 PR 以及推送到 `main` 时，**Verify theme and Studio** 和 **Studio apps & release** 先用 [ci-changes.mjs](../scripts/ci-changes.mjs) 判断范围。工作流保留原有检查名称，无关任务在作业级跳过。

| 改动 | 主题与 CLI | Studio |
| --- | --- | --- |
| `docs/`、项目 README、协作说明、README 图片 | 跳过 | 跳过 |
| 仅 `packages/cli/` 源码或模板 | 构建主题和 CLI，验证 Starter，检查两个包的独立安装 | 跳过 |
| 主题样式、Demo 内容（含 Markdown） | 完整主题验证，含 Studio 编辑后渲染检查 | 跳过独立的 Studio 流水线任务 |
| Studio 的 `core/`、`shared/`、`server/` | 内容集成、Linux 和 Windows 迁移 | 通用验证，按客户端依赖选择原生平台 |
| Studio 界面、Tauri、原生验收脚本 | 按其他变更决定 | 通用验证及受影响平台，见 [Studio 发行](studio-releases.md) |
| 根依赖清单、锁文件、主题共用库或资源、未知输入 | 完整验证及 Windows 迁移 | 通用验证及全平台 |

PR 比较分叉点与最新提交，更新时取消该 PR 的过期验证。`main` 比较本次推送前后的提交，保留相邻推送各自的检查。重命名按删除和新增处理。多模块改动合并检查范围，比较失败时回退到完整验证，并停止依赖变更判断的自动上传。范围判断步骤失败会使对应的 `verify` 失败。

自动全量验证会复用同一提交、同一 PR 基线下已通过的 Studio 组件检查结果。组件作业仍在运行时，主题验证每 15 秒查询一次，最多等待 8 次。没有可用结果或下载失败时，主题作业自行运行 React 回归检查。两个工作流各自验证自己的生产构建。

在 GitHub Actions 选择 **Verify theme and Studio → Run workflow**，选定分支。保留 `studio_ux=off` 时，`scope` 可选以下范围。

| 参数 | 检查内容 |
| --- | --- |
| `full`（默认） | Demo、Starter、类型、单元、集成、迁移、独立安装和浏览器回归 |
| `packages` | 主题与 CLI 构建、Starter 验证、发行规则及实际压缩包的干净安装 |
| `integration` | 主题资源、Studio 内容集成及 Linux、Windows 迁移 |

两个验证工作流均默认勾选 `use_cache`。取消勾选可关闭跨运行的 npm、图片和字体缓存，Studio 同时关闭 Rust 和 Gradle 缓存。每次仍按锁文件安装依赖，同一次运行内继续复用构建产物。选择 `studio_ux=current` 时单独运行[截图与交互验收](../apps/studio/README.md)，忽略 `scope`。Studio 原生验证在 **Studio apps & release** 选择 `target`，验证时保持 `publish` 关闭。

也可以使用 GitHub CLI。将 `main` 换成要验证的分支，每条命令单独运行。

```sh
gh workflow run ci.yml --ref main -f scope=packages
gh workflow run ci.yml --ref main -f scope=full -f use_cache=false
gh workflow run studio.yml --ref main -f target=verify
gh workflow run studio.yml --ref main -f target=custom -f platforms=windows-x64,android -f use_cache=false
gh workflow run studio.yml --ref main -f target=all
```

主题和 Studio 的全量验证分别使用 `scope=full` 和 `target=all`。只有同一 `main` 提交通过 Studio 完整平台矩阵与通用验证，才会生成发行需要的 `full-verification`。推送标签只触发源码检查，发布 GitHub Release 才进入相应发行工作流。

**Lighthouse preview audit** 按配置构建 Demo，移动端和桌面端并行读取同一份预览产物。勾选 `compare_umami` 分别构建开、关两份。填写 `deployed_url` 直接审计线上 HTTPS 页面，填写 `report_run_id` 仅读取已有报告。预览产物保留 1 天，报告保留 14 天。预览过期后重跑整个审计以重新生成产物。

## npm 打包与发布

推荐在 GitHub Actions 的 **Theme npm package** 中手动运行远程 dry-run，完成打包、独立安装与浏览器验证。正式主题发行使用 `theme-vX.Y.Z` Release，经验证后通过 OIDC 发布 npm；beta / RC 进入 `next`，main 的主题变更自动发布到 `canary`。首次 npm 权限配置、触发规则与失败恢复见 [npm 自动发布](npm-releases.md)。普通手动运行不会发布公共包。

下列命令供需要手动打包的主题开发者使用；本项目验收在远程 CI 执行：

1. `npm ci`
2. `npm run build`
3. `npm run check && npm test && npm run test:integration`
4. `npm run audit:distribution && npm run test:package`
5. 分别查看 `npm pack ./packages/theme --dry-run` 和 `npm pack ./packages/cli --dry-run`，核对主题资源、站点检查入口、CLI 可执行文件与类型声明。

主题的 `prepack` 会从源码重建资源，不依赖已存在的 ignored 输出。打包白名单不包含个人内容、examples、Studio、测试、缓存或服务端状态。测试从实际 `.tgz` 安装到新目录，避免工作区链接掩盖缺文件问题。

正式发布前确认 npm scope 和包权限、版本号、变更日志及 Trusted Publisher 配置。主题包公开源代码受 AGPL-3.0-or-later 约束，保持 LICENSE 和第三方来源声明。

升级主题：在个人站点修改依赖版本并更新 lockfile。文章和图片不属于主题包，不随升级被覆盖。复制 Starter 后使用 `npm run theme:install` 安装公开稳定版及其匹配的 Astro。

## 主题与个人站点的回归

主题 CI 构建 Demo 后运行 `npm run test:browser`，覆盖内容页面、ClientRouter、语言切换、1165px 和 390px 布局，并保留截图。可通过 `STUDIO_TEST_BROWSER` 指定 Chrome。

个人站点可以复用 `scripts/test-browser.mjs`：传入 JSON 文件，包含相对于配置文件的 `siteRoot`、`pages`（截图名称与路径的数组）和 `navigation`（`path`、`language`、`translatedPath`）。先构建站点；脚本会自动启动与关闭独立 preview，不接触已有服务。

建议站点以 submodule 固定主题提交，并安装从该提交打出的实际 tgz。主题仓库只使用中性 Demo；站点自己的 CI 使用真实内容回归。升级时提交 submodule 指针、包文件、依赖和 lockfile，通过预览验证后再部署。主题的三个 npm 渠道由上述发行工作流管理。个人站点独立验证和部署。


## 更新独立站点中的本地包

在主题源码目录切换到要验证的版本，安装依赖并重新打包：

```sh
npm ci
mkdir -p temp/theme-pack
npm pack ./packages/theme --pack-destination temp/theme-pack
```

将生成的包复制到博客 `vendor/`。开发阶段即使包内版本未变，也应使用不同的归档文件名，例如 `wondershine-theme-0.1.0-<源码提交短号>.tgz`，避免新旧包混用。随后在博客根目录执行（将示例文件名替换为实际值）：

```sh
npm install "./vendor/wondershine-theme-0.1.0-<源码提交短号>.tgz"
npm run build
npm run preview
```

命令中的 `<源码提交短号>` 是占位符，必须替换后再执行。若源码有未提交改动，不要把归档标成某个干净提交的产物。检查内容页面和布局后，保存主题包、依赖清单、lockfile，以及使用 submodule 时的源码指针。其他设备只需取得站点仓库并运行 `npm ci`，无需访问打包机器的绝对路径。

## Studio App 发行

Studio 独立使用 `studio-vX.Y.Z` 标签。桌面和移动 App 的构建及测试只在远程 CI 执行。平台产物、分发边界和应用更新提醒见 [Studio App 发行](studio-releases.md)。上面的主题 npm 包流程不用于 Studio App 打包。
