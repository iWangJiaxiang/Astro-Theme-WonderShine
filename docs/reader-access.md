# 订阅与公开范围

以下路径和开关适用于 [Starter 指定的主题版本](getting-started.md#3-安装并预览)。使用 0.3.1 时，`/rss.xml` 不含动态，也不支持 `/articles.xml` 和单页抓取控制。请先[核对主题版本](upgrading.md)。

## 分享订阅地址

Starter 默认开启订阅。把下列路径接在博客域名后，例如 `https://blog.example.com/articles.xml`。

| 想读的内容 | 默认语言的订阅路径 |
| --- | --- |
| 文章和合集章节 | `/articles.xml` |
| 仅动态 | `/threads.xml` |
| 文章、动态和合集章节 | `/rss.xml` 或 `/atom.xml` |
| 以上三类内容的全文 | `/timeline.xml` |

每种语言有独立的订阅源。Starter 使用英语作为默认语言，中文文章订阅地址为 `/zh-CN/articles.xml`。若站点只生成了部分格式，按实际的 [`feed_filenames` 配置](configuration.md#rss-和-atom)分享。

## 控制公开范围

公开文章可以单独退出订阅。在 Studio 的「内容属性」中关闭「加入 RSS 和 Atom 订阅」。动态的同一选项在「更多选项」里。

手写 Markdown 时，修改对应语言文件的 TOML 头。已有 `[extra]` 表时，把需要的字段加进去即可。

```toml
[extra]
in_feed = false
allow_crawling = false
```

- `in_feed = false` 将当前语言版本移出订阅源。阅读器可能仍保留已下载的内容。
- `allow_crawling = false` 请求爬虫跳过该页面。全站或某类页面已[禁止抓取](configuration.md#抓取许可)时，单页设置不能放宽限制。

**两项都关闭，页面仍然公开。** 首页、时间线或其他列表仍可能显示标题或正文。未准备公开的内容请保留为草稿，另行检查仓库权限和公开附件。

## AI 搜索与训练

支持 [GEO](configuration.md#生成式引擎优化geo) 的主题默认把允许收录的正文汇集到各语言的 `llms-full.txt`。关闭订阅仍会保留这份正文。要移除某篇文章，请关闭该页的「允许抓取本页」。要停止生成全站 AI 索引和 Markdown 正文，在 Studio 的「站点管理 → 抓取许可」中关闭「启用生成式引擎优化（GEO）」。

「禁止 AI 训练爬虫抓取」也默认开启。关闭 GEO 不会解除对 GPTBot、ClaudeBot 和 CCBot 的限制。AI 搜索爬虫仍遵循通用规则。

在「站点管理 → GEO 管理」中[调整精选顺序](configuration.md#单独设置-ai-索引推荐)只会改变目录的推荐列表。将文章移出推荐不会将它移出全文。作者简介会出现在关于页和两份索引中。[社交媒体](configuration.md#社交媒体)的 GEO 显示默认关闭。网页图标、结构化数据中的本人主页和正文里的链接需分别检查。

爬虫未必遵守抓取规则。允许抓取不等于授权转载或用于模型训练。

## 核对发布结果

[静态博客](deployment.md#静态博客)重新构建部署后，或[按需站点](on-demand.md)同步内容后，按目标语言核对线上结果。

1. 检查网页源码中 RSS 和 Atom 的订阅地址，再打开订阅，确认订阅地址和条目链接都使用正式域名。若域名不对，检查 `base_url` 和构建环境的 `ASTRO_SITE_URL`。若新文章没有出现，检查日期、草稿状态、`in_feed` 和 `feed_limit`。
2. 若禁止抓取，检查 `/robots.txt` 中覆盖该路径的规则，确认 `/sitemap.xml` 已移除该页。已被索引的页面可能仍在搜索结果中。
3. 对希望被检索的文章，核对页面源码里的规范网址、作者和[摘要](configuration.md#seo-与生成式搜索)。更换域名时保留旧订阅地址的重定向。
4. 开启 GEO 时，从页脚的「AI 索引」进入 `llms.txt`，核对语言、原文网址和全文范围。打开 `/.well-known/ard.json`，确认托管平台能返回 [ARD 资源清单](configuration.md#生成式引擎优化geo)的 JSON。如果自备了 `robots.txt` 或索引文件，需自行更新这些文件。
