# 为博客配置多平台 CI

模板构建并检查[静态博客](deployment.md#静态博客)，部署需另行配置。已有流水线可直接[接入现有构建](#接入现有构建)。按需站点的发文流程见[内容同步](on-demand.md#后续发布)。

## 第一次配置

1. 在博客仓库中提交 `package.json` 和 `package-lock.json`。依赖需包含 Astro、`@wondershine/theme` 和同版本的 `@wondershine/cli`。参见 [Starter](getting-started.md) 和[安装渠道](npm-releases.md#选择安装渠道)。
2. 在博客根目录运行 `npm ci`。若 `npx --no-install wondershine --help` 未列出 `ci init`，需同步升级 CLI 和主题。
3. 用 `--platform` 指定平台。生成 GitHub Actions 工作流的命令如下。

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

提交生成的配置。GitHub Actions 中的工作流名为 **Verify WonderShine blog**，日志列出已检查的页面、订阅源和资源数量。

## 平台设置

| 平台 | 默认触发方式 | 需要确认的设置 |
| --- | --- | --- |
| GitHub | 推送、拉取请求、手动运行 | 仓库已启用 Actions，允许使用 `actions/checkout` 和 `actions/setup-node` |
| GitLab | 分支流水线、合并请求 | Runner 支持容器镜像。分支已有合并请求时，模板会跳过重复的推送任务 |
| CNB | 推送、拉取请求 | 已启用云原生构建，可使用 `cnb:arch:amd64` 运行器 |
| Forgejo | 推送、拉取请求 | 已启用 Actions，Runner 能运行容器。将 `runs-on: docker` 调整为实例实际使用的标签 |
| Jenkins | 由 Jenkins 任务配置决定 | 选择从 SCM 读取仓库中的 `Jenkinsfile`，配置触发器，安装 Docker Pipeline 插件并提供可运行 Docker 的节点 |

## 接入现有构建

`--print` 只输出模板，不写入文件。

```sh
npx wondershine ci init --platform cnb --print
```

五种模板均使用 Node.js 24。在博客根目录执行构建和检查。

```sh
npm ci
npx --no-install wondershine verify
```

`verify` 调用博客安装的 Astro 构建并检查产物。任一步失败都返回非零退出码。失效链接会在日志中标明来源页面和目标地址。

已有构建步骤时，构建成功后只运行 `check`。

```sh
npx --no-install wondershine check
```

默认检查 `dist/`。自定义目录用 `--out-dir public-build` 指定。详见[发布前检查](deployment.md#发布前检查)。

跨任务部署需传递构建产物。模板不会改写仓库或更新主题，自动升级见[用 Studio 选择主题版本](deployment.md#用-studio-选择主题版本)。

## 维护配置

- `--root ./my-blog` 指定配置写入目录。生成的任务默认在仓库根目录执行，博客位于子目录时需调整工作目录和锁文件路径。
- 目标文件与模板一致时跳过写入，有差异时报错并保留原文件。
- [模板](../packages/cli/templates/ci/)随 CLI 发布。升级 CLI 后，用 `--print` 对照并合入需要的变更。
