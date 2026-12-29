<p align="center">
  <img src="assets/readme/logo.svg" width="64" height="64" alt="WonderShine 标志">
</p>

<h1 align="center">WonderShine</h1>

<p align="center">
  WonderShine 是一套开源博客解决方案。<br>
  <a href="packages/theme/">Astro 博客主题</a>和 <a href="apps/studio/">WonderShine Studio 编辑器</a>均开源，可独立使用。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@wondershine/theme"><img src="https://img.shields.io/npm/v/%40wondershine%2Ftheme?color=b5daff&label=npm" alt="npm 上的主题版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-b5daff" alt="许可证：AGPL-3.0-or-later"></a>
</p>

<p align="center">
  <a href="docs/getting-started.md"><strong>从零搭建</strong></a> &nbsp;
  <a href="docs/migration.md">从 Zola 迁移</a> &nbsp;
  <a href="#wondershine-studio">Studio 编辑器</a> &nbsp;
  <a href="docs/configuration.md">配置指南</a>
</p>

![WonderShine 示例首页：推荐轮播、最新动态、文章封面和作者侧栏](assets/readme/theme-home.png)

*真实示例站截图；文章、作者与插图均为演示内容。*

## 在自己的博客上写作

- 发条动态引用旧文章，文章末尾会自动显示这条近况。
- 每种语言的文章和动态都能单独订阅。把 `/articles.xml` 发给只看长文的读者，`/rss.xml` 包含两者。
- 译文和原稿保存在同一目录。文章、动态可以按话题归档，连续写作可以编成系列。
- [GEO](docs/configuration.md#生成式引擎优化geo) 默认生成各语言的 `llms.txt`、`llms-full.txt` 和可索引正文的 Markdown 版本。全站资源清单位于 `/.well-known/ard.json`。可在 Studio [单独设置 AI 索引推荐](docs/configuration.md#单独设置-ai-索引推荐)和[作者身份](docs/configuration.md#作者身份)。主题默认请求 GPTBot、ClaudeBot 和 CCBot 停止抓取，AI 搜索爬虫沿用通用规则。
- 在 Studio 统一管理[社交媒体](docs/configuration.md#社交媒体)，侧栏、页脚 Logo 两侧和 GEO 各自排序。GEO 社交区默认关闭。部署后可从「GEO 管理」打开线上文件。
- 站点默认生成静态页面，构建时处理图片尺寸和 AVIF、WebP 格式。配置、正文和图片都留在自己的仓库。

## 创建自己的博客

第一次打开桌面 Studio，可选择「接入 Git 仓库」「打开本地博客」或「从零新建博客」。

新建时选一个空文件夹，填入站点名称、作者、主语言和初始导航。没有域名可以稍后填写。Studio 会在本机创建独立 Git 仓库。打开「使用指南」可以继续调整导航、写第一篇文章并复制 [AI 首次部署提示词](docs/ai-deployment.md)。

已有站点可以直接打开本地 Git 文件夹或下载 HTTPS 远程仓库。浏览器版和移动端的操作见[从零搭建](docs/getting-started.md)。

## 先运行示例

需要 **Node.js ≥ 22.23.4**、npm 和 Git。在新目录中执行：

```sh
git clone https://github.com/iWangJiaxiang/WonderShine.git
cd WonderShine
npm ci
npm run dev
```

打开终端显示的地址即可浏览 Demo。它适合体验和开发主题；自己的内容请放在独立站点中。

**准备建站？** 按 [从零搭建](docs/getting-started.md) 复制 Starter，用 `npm install` 安装模板指定的主题和 CLI。`main` 的示例使用预发行版，切换到稳定版前先[确认所需功能](docs/upgrading.md)。已有 Zola 站点可按 [迁移指南](docs/migration.md) 转换内容并核对旧链接。

主题通过 Astro Integration 接入，Starter 已包含这份配置：

```js
import { defineConfig } from 'astro/config';
import wondershine from '@wondershine/theme';

export default defineConfig({
  integrations: [wondershine()],
});
```

## WonderShine Studio

Studio 直接读写博客仓库里的 Markdown 文件。写文章时可以切换源码和可视化编辑，预览排版、管理图片与译文。接入兼容 OpenAI 的 API 后，还可生成摘要、封面和待审核的译文。

![WonderShine Studio 工作台：新建文章、写动态和管理站点](assets/readme/studio-dashboard.png)

| 使用方式 | 适合的场景 |
| --- | --- |
| 浏览器本地服务 | 新建或编辑电脑上的站点，配合 Astro 预览 |
| 自建服务 / 云函数 | 在线管理 Git 内容仓库 |
| 桌面 App | 新建博客、打开本地 Git 仓库或下载远程仓库后离线创作 |
| 移动 App | 下载远程仓库后编辑，或连接自建 Studio 服务 |

下载 Windows 安装包前，请查阅 [Code signing policy](docs/studio-code-signing.md)，了解发布者、联网行为与卸载方式。

在仓库根目录启动浏览器版：

```sh
npm run setup -w @wondershine/studio
npm run studio:dev
```

Setup 中选择已有站点、HTTPS Git 或「3 从零新建博客」，并设置登录账号。保存与同步的区别见[工作区说明](docs/studio-workspaces.md)。

博客默认使用[纯静态构建](docs/deployment.md#静态博客)，只需部署 `dist/`。可选的 [EdgeOne 按需渲染](docs/on-demand.md)让发文只需同步内容，CDN 未命中时由云函数渲染。Studio 仍是独立应用。App 的平台条件与限制见 [Studio apps](docs/studio-apps.md)。

## 按需阅读

| 你想做什么 | 从这里开始 |
| --- | --- |
| 新建博客，发布第一篇文章 | [从零搭建](docs/getting-started.md) |
| 用 Studio 写作 | [写第一篇文章](docs/studio-first-article.md) / [发动态](docs/studio-first-thread.md) |
| 自动构建并检查博客 | [配置多平台 CI](docs/blog-ci.md) |
| 保留 Zola 内容与历史链接 | [迁移指南](docs/migration.md) |
| 调整导航、页面与多语言内容 | [配置与内容格式](docs/configuration.md) / [导航配置](docs/configuration.md#导航配置) |
| 配置动态与引用 | [动态与订阅](docs/configuration.md#动态与订阅) |
| 在 Studio 设置订阅页、排列 RSS 和 Atom 卡片 | [订阅页](docs/configuration.md#订阅页) / [添加二维码渠道](docs/configuration.md#点击卡片查看二维码) |
| 推广文章、管理外站短链与分析渠道 | [UTM、二维码与可选统计](docs/promotion.md) |
| 分享订阅地址、设置抓取许可 | [订阅与抓取许可](docs/reader-access.md) |
| 调整 AI 搜索和训练爬虫的访问范围 | [GEO](docs/configuration.md#生成式引擎优化geo) / [抓取许可](docs/configuration.md#抓取许可) |
| 更新已有 Astro 博客的主题 | [主题升级与回退](docs/upgrading.md) |
| 部署博客或 Studio 服务 | [部署指南](docs/deployment.md) / [按需渲染](docs/on-demand.md) |
| 了解保存、分支与同步 | [工作区说明](docs/studio-workspaces.md) |

评论、搜索、音乐与 AI 的外部服务需要另外配置。样式可用 `public/css/custom.css` 覆盖；组件和布局支持显式导入，暂不提供 Tera 模板继承或同路径自动替换。

<details>
<summary><strong>参与开发</strong></summary>

| 目录 | 内容 |
| --- | --- |
| `packages/theme/` | Astro Integration、页面、组件、配置与主题资源 |
| [`packages/cli/`](packages/cli/README.md) | `wondershine build`、`check`、`verify` 和 Node.js API |
| [`apps/website/`](apps/website/README.md) | 产品官网、Studio 介绍和下载 |
| `apps/docs/` | Starlight 作者指南，复用仓库的 Markdown 文档 |
| `apps/studio/` | Studio 编辑器、服务端适配与 Tauri App |
| `examples/starter/` | 最小站点模板 |
| `examples/demo/` | 示例站点 |
| `docs/` | 使用与架构文档 |

常用验证入口：

```sh
npm run check
npm test
npm run test:integration
npm run test:package
npm run audit:distribution
```

`npm run build` 构建 Demo，`npm run build:starter` 构建 CLI 并验证 Starter。独立站点可在[部署前检查页面和链接](docs/deployment.md#发布前检查)。App 构建与平台验收由 GitHub Actions 执行。

</details>

## 许可与致谢

采用 **[AGPL-3.0-or-later](LICENSE)**。原主题与第三方代码来源见 [NOTICE.md](NOTICE.md)。
