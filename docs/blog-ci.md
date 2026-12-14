# 为 WonderShine 博客配置多平台 CI

在**独立博客的仓库根目录**运行 `npx wondershine ci init --platform github`，即可生成 GitHub Actions 工作流。使用其他平台时，把 `github` 换成下表中的参数。已有流水线的博客可以直接[接入现有构建](#接入现有构建)。

## 第一次配置

1. 确认博客的 `package.json` 已声明 Astro、`@wondershine/theme` 和同版本的 `@wondershine/cli`，并且有对应的 `package-lock.json`。新站可参考[从零搭建](getting-started.md)，旧站可参考[选择安装渠道](npm-releases.md#选择安装渠道)。
2. 在博客目录执行 `npm ci`，再运行 `npx --no-install wondershine --help`。帮助中应包含 `ci init`。如果没有，先升级到提供该命令的 CLI 和匹配的主题。
3. 选择下表中的一个平台，生成配置并查看文件内容。每次只生成一个文件。

| 平台 | 初始化命令 | 写入博客仓库的文件 |
| --- | --- | --- |
| GitHub Actions | `npx wondershine ci init --platform github` | `.github/workflows/wondershine.yml` |
| GitLab CI/CD | `npx wondershine ci init --platform gitlab` | `.gitlab-ci.yml` |
| CNB | `npx wondershine ci init --platform cnb` | `.cnb.yml` |
| Forgejo Actions | `npx wondershine ci init --platform forgejo` | `.forgejo/workflows/wondershine.yml` |
| Jenkins | `npx wondershine ci init --platform jenkins` | `Jenkinsfile` |

将生成的文件和博客的 `package.json`、`package-lock.json` 一起提交并推送。以 GitHub 为例，推送后打开仓库的 **Actions** 页面，查看 **Verify WonderShine blog** 的运行结果。校验成功时，日志会列出检查过的页面、订阅源和内容资源数量。

## 平台设置

| 平台 | 默认触发方式 | 需要确认的设置 |
| --- | --- | --- |
| GitHub | 推送、拉取请求、手动运行 | 仓库已启用 Actions，允许使用 `actions/checkout` 和 `actions/setup-node` |
| GitLab | 分支流水线、合并请求 | Runner 支持容器镜像。分支已有合并请求时，模板会跳过重复的推送任务 |
| CNB | 推送、拉取请求 | 已启用云原生构建，可使用 `cnb:arch:amd64` 运行器 |
| Forgejo | 推送、拉取请求 | 已启用 Actions，Runner 能运行容器。将 `runs-on: docker` 调整为实例实际使用的标签 |
| Jenkins | 由 Jenkins 任务配置决定 | 选择从 SCM 读取仓库中的 `Jenkinsfile`，配置触发器，安装 Docker Pipeline 插件并提供可运行 Docker 的节点 |

## 接入现有构建

先用 `--print` 查看模板。此命令只输出文件内容，不写入博客目录。

```sh
npx wondershine ci init --platform cnb --print
```

五种模板都使用 Node.js 24，在博客根目录依次执行以下命令。可以把这两步加入现有流水线，保留原来的分支规则、缓存和发布步骤。

```sh
npm ci
npx --no-install wondershine verify
```

`npm ci` 根据锁文件安装依赖。`verify` 使用博客安装的 Astro 构建，再根据站点配置和实际内容检查产物。任一步失败都会返回非零退出码。删除最后一条动态后，检查不会要求示例动态仍然存在。如果其他页面仍链接已删除的动态，日志会列出来源页面和失效链接。

**如果已有构建步骤**，保留原来的构建命令，在它成功后只运行检查，避免构建两次。

```sh
npx --no-install wondershine check
```

默认检查 `dist/`。如果构建产物放在其他目录，例如 `public-build/`，使用 `npx --no-install wondershine check --out-dir public-build`。具体检查项见[发布前检查](deployment.md#发布前检查)。

**如果需要上线**，将部署步骤放在检查成功之后。模板不上传产物、不发布网站，也不更新主题或写回仓库。跨任务部署时，需要自行保存并传递构建产物。需要跟随主题渠道时，参阅[用 Studio 选择主题版本](deployment.md#用-studio-选择主题版本)。

## 维护配置

- 从能调用已安装 CLI 的目录执行 `npx wondershine ci init --platform github --root ./my-blog`，配置会写入 `./my-blog`。生成的任务默认从仓库根目录运行。如果博客位于仓库子目录，还需调整流水线的工作目录和锁文件路径。
- 目标文件与模板相同时，重复执行会跳过写入。内容不同时，命令会报错并保留原文件。用 `--print` 对照现有配置，手动合入需要的步骤。
- [模板源码](../packages/cli/templates/ci/) 随 CLI 一起发布。升级 CLI 不会自动修改已提交的流水线，可以再次使用 `--print` 查看新版模板。
