# 用 CI 检查博客

已有的 CI 流水线可以在构建成功后、部署之前运行 [`npx --no-install wondershine check`](#接入现有构建)，检查生成的页面、链接和订阅源。发现失效链接时，日志会列出来源页和目标地址。

新建[静态博客](deployment.md#静态博客)时，可以用 CLI 生成 CI 配置。模板包含构建和检查步骤，部署需要另行配置。按需渲染的博客另有[内容同步工作流](on-demand.md#后续发布)。

## 第一次配置

博客需要安装 Astro、`@wondershine/theme` 和 `@wondershine/cli`。主题与 CLI 的版本号必须一致。[Starter](getting-started.md) 已声明这些依赖，已有博客可参照[安装说明](npm-releases.md#选择安装渠道)。

将 `package.json` 和 `package-lock.json` 提交到博客仓库，在根目录运行 `npm ci`。如果 `npx --no-install wondershine --help` 的输出里没有 `ci init`，先升级 CLI 和主题。

用 `--platform` 指定 CI 平台。例如，下面的命令会生成 GitHub Actions 工作流。

```sh
npx wondershine ci init --platform github
```

| 平台 | 参数值 | 生成的文件 |
| --- | --- | --- |
| GitHub Actions | `github` | `.github/workflows/wondershine.yml` |
| GitLab CI/CD | `gitlab` | `.gitlab-ci.yml` |
| CNB | `cnb` | `.cnb.yml` |
| Forgejo Actions | `forgejo` | `.forgejo/workflows/wondershine.yml` |
| Jenkins | `jenkins` | `Jenkinsfile` |

提交生成的文件后，可以在 GitHub Actions 的 **Verify WonderShine blog** 日志中看到检查过的页面、订阅源和资源数量。

## 平台设置

| 平台 | 默认触发方式 | 运行条件 |
| --- | --- | --- |
| GitHub | 推送、拉取请求、手动运行 | 启用 Actions，允许使用 `actions/checkout` 和 `actions/setup-node` |
| GitLab | 分支流水线、合并请求 | Runner 支持容器镜像。分支已有合并请求时，模板会跳过重复的推送任务 |
| CNB | 推送、拉取请求 | 启用云原生构建，使用 `cnb:arch:amd64` 运行器 |
| Forgejo | 推送、拉取请求 | 启用 Actions，Runner 能运行容器。把 `runs-on: docker` 改为实例使用的标签 |
| Jenkins | 由 Jenkins 任务配置决定 | 从 SCM 读取仓库中的 `Jenkinsfile`，配置触发器，安装 Docker Pipeline 插件并提供能运行 Docker 的节点 |

## 接入现有构建

五种模板都使用 Node.js 24。要在写入文件之前查看某个平台的配置，可以用 `--print` 输出模板。

```sh
npx wondershine ci init --platform cnb --print
```

如果流水线还没有构建步骤，在博客根目录运行以下命令。

```sh
npm ci
npx --no-install wondershine verify
```

`verify` 先用博客项目中安装的 Astro 构建站点，再检查生成的文件。任一步骤失败，命令都会返回非零退出码。

已有构建步骤时，在构建成功后运行 `check` 即可。

```sh
npx --no-install wondershine check
```

`check` 默认检查 `dist/`。如果构建目录是 `public-build/`，加上 `--out-dir public-build`。检查范围见[发布前检查](deployment.md#发布前检查)。

如果构建和部署分属两个任务，请把通过检查的文件传给部署任务。模板不会改写仓库或升级主题。需要自动升级时，参阅[用 Studio 选择主题版本](deployment.md#用-studio-选择主题版本)。

## 维护配置

`--root ./my-blog` 指定配置文件的写入目录。生成的任务默认在仓库根目录执行，如果博客在子目录里，还要调整工作目录和锁文件路径。

目标文件与模板相同时，CLI 跳过写入。两者有差异时，CLI 会报错并保留原文件。[模板](../packages/cli/templates/ci/)随 CLI 发布，升级后可以用 `--print` 比对新旧配置，按需合并。
