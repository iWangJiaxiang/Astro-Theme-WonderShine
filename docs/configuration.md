# 配置与内容格式

站名、域名和功能开关写在 `config.toml`。导航、分类和推荐内容写在 `data.toml`。站点设置覆盖主题默认值，对象按字段合并，数组整体替换，`[]` 清空默认列表。

## 基础配置与内容

```toml
base_url = "https://example.com"
title = "My blog"
author = "Alex"
default_language = "en"
[languages.zh-CN]
title = "我的博客"
```

所有语言的页面、站点地图和订阅源共用 `base_url`。本例的英文首页为 `/`，中文首页为 `/zh-CN/`。

### 文件与布局

文章的 TOML 头写在两个 `+++` 之间。

```markdown
+++
title = "Hello"
layout = "post"
date = 2026-01-01
[extra]
cover = "cover.svg"
+++
正文写在这里。
```

- `index.md` 是默认语言，`index.zh-CN.md` 是对应译文，`_index.md` 是目录设置。
- `layout` 选择 Astro 页面布局，`child_layout` 设置目录下内容的默认布局。
- 支持 `index`、`post`、`archives`、`threads`、`thread`、`timeline`、`topics`、`topic`、`collection-list`、`collection-category`、`collection-detail`、`collection-content`、`empty`、`about`、`friends`、`equipment`、`music`、`wechat`。
- 动态源码在 `content/threads/<UUID>/index.md`，公开地址为 `/threads/<UUID>/`，由 Studio 维护。
- 话题是独立内容，标签与分类仍在 `taxonomies` 下。系列是有章节的目录，音乐专辑仍可使用系列组件配置展示。
- `extra.references` 的站内文章引用按内容路径保存，渲染时优先当前语言。
- 启用 `extra.ai_translation` 时，只有 `extra.translation_reviewed = false` 显示「AI 翻译（未校对）」。其余情况显示「AI 翻译」。
- 内置 `image` 与 `subscribe_list` shortcode 是主题提供的 Markdown 扩展，不运行 Tera。其他自定义 Tera 模板不能自动移植。

### 日期与发布

- `content/articles/` 下的文章、草稿和译文必须填写 `date`。`date` 和 `updated` 支持日期或日期时间。无效日期（如 `2026-02-30`）即使加引号也会导致构建失败，日志列出源文件和原值。
- 顶层 `timezone` 使用 IANA 时区，默认 `Asia/Shanghai`，所有语言共用。带偏移的时间按站点时区显示，纯日期从该时区当天零点起可公开。Studio 中可在「站点信息」修改。
- Studio 保存文章时，`date` 缺失或被清空会自动填入当前 UTC 时间。新译文使用创建时间。
- 草稿、`render = false`、未来发布和草稿目录下的内容不进入公开页面。定时发布需在到期后[重新构建部署](deployment.md#静态博客)，或在按需站点[重新同步内容](on-demand.md#后续发布)。

### 分页

- 首页默认每页 8 篇，动态列表、时间线、话题索引和单个话题默认每页 12 条，归档和分类词条默认显示全部。页面 frontmatter 或分类配置中的 `paginate_by` 接受非负整数，`0` 表示不分页。
- 列表首页使用原地址，第二页起使用 `page/2/` 等路径，`paginate_path` 可自定义路径段。时间线和单个话题支持按文章或动态筛选，例如 `/timeline/filter/article/page/2/`。每种有内容的筛选结果独立分页，关闭 JavaScript 也可以浏览。
- 合集始终展示完整目录树。搜索结果由当前搜索服务分页。

### 文章摘要

在 `config.toml` 的 `[extra.post.abstract]` 中选择文章页的摘要方式。设 `enable = false` 可关闭摘要。

- **本地摘要**（默认）使用 `mode = "local"`。先读文章的 `extra.abstract`，留空时读 `description`。
- **Tianli** 使用 `mode = "tianli"`，需填写有效的浏览器标识 `key`。进入文章时仍先显示本地摘要。
- **自定义脚本**从站点加载 `/js/abstract/<mode>.js`，请求行为由脚本控制。模式名仅支持英文字母、数字和连字符，其他值回退到本地模式。

**非本地模式会把 `key` 写入文章页的公开 HTML。** 仅填服务商允许公开的浏览器标识。曾填入 Studio 的 AI 密钥或服务端凭据时，请立即轮换凭据并重新部署。关闭摘要、使用内置本地模式或页面没有摘要控件时，主题不输出 `key`。

每次点击 Tianli 的「生成本文简介」或刷新按钮，浏览器都会询问读者是否向 `summary.tianli0.top` 发送文章标题、正文节选、页面地址和本站的公开标识。地址不含查询参数和片段。节选长度由 `basic_word_count` 和 `random_num` 控制，连同标题最多 2000 个字符。取消确认不会发送请求。服务异常或 15 秒未响应时恢复本地内容。

`switch_btn = true` 允许读者切换 Tianli 和本地摘要。切换不触发第三方请求。切换模式、隐藏摘要或离开文章时，主题会取消进行中的请求。

自定义脚本需定义全局函数 `runPostAbstract`。站内切页时每个脚本只加载一次，主题在每次进入对应文章时调用该函数。请在函数中读取当前页面的配置和正文。

### 标签与分类

文章的 `taxonomies.tags` 和 `taxonomies.categories` 填写词条 ID。例如文章使用 `tags = ["design"]` 时，在站点的 `data.toml` 中登记对应标签。

```toml
[[post.tags]]
id = "design"
name = "设计"
index = 1
```

分类登记在 `[[post.categories]]`。`data.<语言>.toml` 中的标签和分类列表分别覆盖默认列表。构建会检查草稿和译文在内的全部引用，报告使用未知 ID 的文件。

Studio 新建词条时，输入值同时用作 ID 和显示名称，保存文章后写入索引。在「标签与分类」中可修改显示名称和排序。删除词条或修改 ID 前需清理整个 `content/` 下的引用，包括自定义目录、草稿和译文。

目标语言缺少关联词条或话题时，选择「翻译并继续」。Studio 先翻译标签和分类名称，沿用原 ID 写入目标语言索引，再翻译话题和正文。重试时跳过已保存的词条和话题。

AI 译文默认存为草稿，校对不会自动发布。发布文章或动态时，可一并公开同语言的关联话题草稿。

### 站内链接与资源

Markdown 链接可用 `@/articles/welcome/index.md` 引用 `content/` 下的文件。目标存在但未公开时，默认保留链接，按来源页和目标文件记录一次警告。要让这类引用阻止构建，在 `config.toml` 中启用严格检查。

```toml
[markdown]
strict_content_links = true
```

两种模式下，引用不存在的源文件都会使 Markdown 渲染失败。

资源优先级为主题内置资源 → 旧格式兼容 `static/` → `public/`，同名资源以站点版本为准。公共资源写入 `public/`。同目录文章媒体可直接写相对路径。

站内搜索默认关闭，支持 Meilisearch 和 Algolia。主题不生成 Pagefind 索引。评论、音乐和统计需单独配置。

### 多语言界面

`extra.locale.<语言>` 覆盖主题设置，`data.<语言>.toml` 覆盖数据。主题界面翻译位于包内 `locales/`，站点可通过 `translations.theme_<key>`、`languages.<语言>.translations.theme_<key>` 覆盖文案，也可设置 `extra.i18n.catalog_path` 指向自有词典。动态页面使用 `activity_<key>` 文案和 `extra.i18n.activity_catalog_path` 词典。

### 添加到主屏幕

主题按默认语言的 `title`、`extra.site.logo` 和 `extra.style.theme_light_skin` 生成 `/manifest.json`，`author` 写入 `description`。自定义清单放在 `public/manifest.json`。

`/_images/manifest.json` 仅记录响应式图片及尺寸。

## SEO 与生成式搜索

主题在页面 HTML 中生成规范网址、摘要、分享卡片和 Schema.org JSON-LD。发布前请将 `base_url` 设为实际域名。可在 Studio 的站点设置中按语言填写「SEO 描述」，默认语言写入 `extra.site.seo`，译文写入 `extra.locale.<语言>.site.seo`。

- 文章、系列章节、动态和话题优先使用自己的 `description`。未填写时，主题提取 `<!-- more -->` 前的可见文字，未设分隔符时从正文提取，最多取 160 个字符并按需附加省略号。无标题动态还会从摘要、引用或日期生成搜索标题。
- 文章可用顶层 `authors = ["Alex", "Sam"]` 指定署名。未指定时，原创文章使用站点作者。只有当前语言存在允许收录的关于页时，主题才为站点作者附上该链接。动态的结构化数据包含已展示的外部引用和允许收录的站内引用。
- 分页和筛选页使用各自的规范网址和标题。语言链接只指向实际生成且允许收录的对应页。存在多个版本且包含默认语言时，`x-default` 指向默认语言版本。

这些信息帮助搜索引擎和生成式搜索识别正文、作者、日期与来源。是否收录或引用由各服务决定。

### 作者身份

在 Studio 的「站点管理 → 站点信息 → 作者身份」中维护姓名、别名和个人简介。姓名和别名全站共用，个人简介可按语言填写。手写配置时，把 `author` 放在 `config.toml` 顶层，其他值合并到对应表中。

```toml
author = "Alex"

[extra.site.author]
alternate_name = "阿历克斯"
bio = "I write about photography and independent publishing."

[extra.locale.zh-CN.site.author]
bio = "分享摄影和独立写作的经验。"
```

主题在关于页、本人署名的原创文章、动态和合集里复用同一个 `Person.@id`，例如 `https://blog.example.com/#person`。别名用于 `alternateName`，本人公开资料链接用于 `sameAs`。其他署名和转载不自动关联站点作者。关于页的链接只在对应语言允许收录该页时出现。

个人简介用于关于页、`ProfilePage.mainEntity.description` 和两份 LLMS 开头。站点 SEO 描述继续介绍网站。旧站未配置 `bio` 时保留关于页原有的描述回退。其他语言默认继承，明确写入 `bio = ""` 可隐藏，恢复继承会删除覆盖值。主题不改写文章或关于页正文。

### 社交媒体

在 Studio 的「站点管理 → 社交媒体」添加链接，或点击已有名称修改网址、图标和翻译。可选择侧栏资料卡、页脚 Logo 左侧、页脚 Logo 右侧及 GEO。按展示位置筛选后，用上下箭头调整该处的顺序。要从一处隐藏链接，取消对应位置即可。删除链接会同时移除各处引用和名称翻译。

例如同一个 GitHub 主页出现在侧栏和页脚右侧，邮箱放在 Logo 左侧。在 `config.toml` 中每个地址只需写一次。

```toml
[extra.social]
sidebar = ["github"]
footer_left = ["mail"]
footer_right = ["github"]
geo = ["github"]

[[extra.social.links]]
id = "github"
name = "GitHub"
icon = "icon-github"
url = "https://github.com/your-account"
author_profile = true

[[extra.social.links]]
id = "mail"
name = "Email"
icon = "icon-envelope"
url = "mailto:hello@example.org"

[extra.locale.zh-CN.social.labels]
mail = "邮箱"
```

- `id` 是各位置和翻译共用的标识。改名或换网址时保留它。清空某个列表会隐藏该处所有链接。`extra.footer.social_media.img_enable` 继续控制中央 Logo，下方的页脚菜单单独维护。
- **在 GEO 中显示社交媒体**默认关闭。先选择要加入 GEO 的链接，再打开开关。主题只在 `llms.txt` 和 `llms-full.txt` 的简介后各列一次。无有效链接时整段省略。关闭保留选择，单篇 Markdown 不自动添加社交区。
- **作者本人主页**只控制网页结构化数据中的 `Person.sameAs`。请确认账号归属，不要把订阅源、项目地址或分享短链当成本人主页。两个开关相互独立。关闭社交区不会移除网页图标、身份关联、手写文件和正文中已有的链接。
- 邮箱和站内相对路径仅用于网页。社交区和作者主页需要公开的 HTTP(S) 网址。主题过滤带凭据的链接和禁止收录的站内页面。请勿填写私密地址或含访问令牌的链接。旧版配置的迁移见[升级说明](upgrading.md)。

## 生成式引擎优化（GEO）

GEO **默认开启**，旧站无需补配置。主题从已发布的页面生成可直接读取的目录和正文，不调用 AI 接口，也不需要密钥。实现参考 [Tw93 的 GEO 实践](https://tw93.fun/2026-05-01/ai-visibility) 和 [llms.txt 提案](https://llmstxt.org/)。

在 Studio 的「站点管理 → 抓取许可 → AI 搜索与训练」中切换「启用生成式引擎优化（GEO）」。也可以在站点的 `config.toml` 中修改以下全站设置。

```toml
[extra.geo]
enable = true
show_social_links = false
```

| 入口 | 内容 |
| --- | --- |
| `/.well-known/ard.json` | 全站共用的 [ARD 资源清单](https://agenticresourcediscovery.org/spec/)，按语言列出 AI 索引、全文合集和站点地图的网址。允许收录的页面通过 `<link rel="ard">` 指向这份清单。 |
| `/llms.txt` | 站名、作者、当前语言的 SEO 描述或站点简介、实际存在的导航页、站点地图、全文和其他语言的目录链接。页脚的「AI 索引」指向这份目录。 |
| `/llms-full.txt` | 按发布日期汇集当前语言的 Markdown 正文，每篇都标明原文网址，便于核对和引用。 |
| `/articles/welcome/index.md` | 对应 `/articles/welcome/` 的正文。文章使用自定义路径时，在实际网址后追加 `index.md`。HTML 的 `<head>` 通过 `<link rel="alternate" type="text/markdown">` 指向该文件。 |

默认语言使用根目录，其他语言沿用站点的语言前缀，例如 `/zh-CN/llms.txt` 和 `/zh-CN/llms-full.txt`。自动生成的两份文件末尾都有 WonderShine 项目链接和技术栈说明，介绍 Astro、TypeScript、Markdown 与 TOML。单篇 Markdown 不追加该说明。

### 单独设置 AI 索引推荐

在 Studio 的「站点管理 → GEO 管理」中选择语言，开启「单独选择 AI 索引推荐」。添加文章或合集章节后可调整顺序。关闭此项会重新使用该语言的首页手选列表。首页轮播和今日推荐不受影响。

从同一页可进入作者身份、社交媒体和抓取许可。「检查配置」核对工作区的抓取许可、训练限制、作者简介和社交选择。**线上链接**按正式站点地址和当前语言提供目录、全文、关于页、单篇 Markdown、站点地图和抓取规则的打开与复制操作。单篇使用工作区已知的公开路径。Studio 不在本地拼装文件或后台探测线上内容。保存后请先部署再核对。当前工作区和线上版本可能不同，手写的同名文件也可能优先于自动输出。

也可以编辑 `data.toml` 中的 `[geo]`。每个路径都相对于 `content/`，例如将章节排在欢迎文章之前。

```toml
[geo]
recommend_posts = ["collections/field-notes/first.md", "articles/welcome/index.md"]
```

| `geo.recommend_posts` | 目录中的推荐顺序 |
| --- | --- |
| 未配置或设为 `"home"` | 沿用 `post.recommend_posts`，兼容已有站点 |
| `[]` | 只按发布日期从新到旧列出 |
| 路径数组 | 优先按手选顺序列出，再按发布日期补足 |

每种语言最多列出 6 篇。只手选 4 篇即可为近期内容留出 2 个位置。生成时按当前语言匹配原文或译文，跳过重复、未发布、禁止收录及没有对应译文的内容。未入选的公开正文仍可进入全文文件。

其他语言默认继承 `data.toml` 的设置。在 `data.<语言>.toml` 覆盖 `geo.recommend_posts` 可替换整份列表。例如默认语言使用手选列表时，可在 `data.zh-CN.toml` 设为 `[]` 只展示近期中文内容，或设为 `"home"` 使用中文首页手选列表。恢复继承会移除该语言的覆盖值。

### 目录与正文格式

- 合集导航使用当前语言的页面标题，缺少标题时回退到「合集」。没有可收录子栏目的空列表不会列入导航。
- 推荐摘要优先使用文章的 `description`，否则从可见摘要或正文提取。超过 160 个字符时优先保留完整句子。首句过长时再截短并加省略号，尽量保留完整的英文单词。
- 单篇 Markdown 以篇名为一级标题，正文从二级开始。全文文件以站名为一级标题、篇名为二级标题，正文从三级开始，最深到六级。层级调整仅作用于导出的标题节点，保留代码块、原文和网页锚点。

正文来自页面实际展示的 Markdown 内容，包括文章、动态、话题介绍、合集与章节、关于页及普通页面。主题保留署名、日期、转载来源、AI 翻译及未校对标记、正文链接、代码块和动态引用，不导出 TOML 文件头、隐藏元素或带有 `data-nosnippet` 的片段。纯列表、筛选页、分页和跳转别名不会另存一份正文。

### 公开范围与验证

**公开范围跟随[抓取许可](#抓取许可)。** 草稿、未到发布时间、未渲染和禁止收录的页面均不进入 GEO。只想排除某一页时，在该页的 `[extra]` 下设置 `allow_crawling = false`，这也会把它从站点地图移除。RSS 和 Atom 的 `extra.in_feed` 不控制 GEO。禁止抓取全站时，主题停止生成全部 GEO 文件。

同一路径已有 `public/`、`static/` 或内容目录随附的文件时，主题保留手写文件。比如放置 `public/llms.txt` 可替换默认目录，全文和各页 Markdown 仍从页面生成。手写文件由站点自行维护，主题不会根据抓取规则修改或删除它们。

设置 `enable = false` 后重新构建、发布，即可移除主题生成的文件、页脚入口、ARD 和 Markdown 声明。原有 HTML、SEO 元数据、站点地图及订阅仍按原设置生成。使用[按需渲染](on-demand.md)时，更新部署后还要同步内容。若托管平台保留旧文件或缓存，请一并核对删除结果。

静态站可用 [`npm run check:site`](deployment.md#发布前检查) 检查构建产物。发布后打开 `/llms.txt`，检查链接域名与 `base_url` 一致，再对照同一篇文章的原文、`index.md` 和 `llms-full.txt`。可向 Google Search Console 和 Bing Webmaster Tools 提交 `/sitemap.xml`。主题不会自动向第三方提交站点或保证收录。

### Lighthouse 的 Agentic Browsing 检查

在 Chrome 开发者工具的 Lighthouse 中选择 Agentic Browsing。报告按「通过项数 / 适用项数」显示结果。开启 GEO 后，请确认托管平台保留 `.well-known` 目录，访问 `/.well-known/ard.json` 时能直接收到 JSON。需要自定义清单时，可放置 `public/.well-known/ard.json`。

支持 [WebMCP](https://developer.chrome.com/docs/ai/webmcp) 的浏览器可以使用已有表单。多页列表提供 `go_to_page`，跳页时保留当前筛选条件。启用并配置站内搜索后，`search_site` 将关键词发送给站点配置的搜索服务，并返回当前页的站内搜索结果。表单随对应功能启用，独立于 GEO。没有这些表单时，相关检查可能显示为不适用。

## 抓取许可

在 Studio 的「站点管理 → 抓取许可」中设置爬虫可以访问的页面。设置适用于所有语言，随站点部署生效，[按需站点](on-demand.md#后续发布)部署后还需同步内容。爬虫从站点根目录的 `/robots.txt` 读取规则。主题同时生成兼容路径 `/robot.txt`。

**手写文件优先。** 如果 `public/`、`static/` 或内容附件已提供同名文件，主题会保留该路径的手写规则，预览和构建时会提示覆盖。每个路径单独判断。请检查线上 `/robots.txt`，只查看 `/robot.txt` 可能漏掉覆盖。要让 Studio 的设置接管该路径，可先备份手写规则并将对应文件移出发布目录。

「允许爬虫抓取本站」默认开启。关闭后，主题用 `User-agent: *` 和 `Disallow: /` 禁止所有爬虫抓取，保留 GEO、训练爬虫和各分类的设置。重新开启后，这些设置恢复生效。

**「禁止 AI 训练爬虫抓取」默认开启**，旧站没有配置这一项时也会生效。主题为 GPTBot、ClaudeBot 和 CCBot 单独写入 `Disallow: /`。OAI-SearchBot、Claude-SearchBot 和 PerplexityBot 等搜索爬虫继续遵守通用分组的路径限制。关闭 GEO 不会解除训练爬虫限制。若将 `block_ai_training` 设为 `false`，这三种爬虫也适用通用规则。

`robots.txt` 只对遵守声明的爬虫有效。开启训练爬虫限制后，公开的网页、订阅和 GEO 文件仍可直接访问。

下面的配置保留训练爬虫限制，允许其他爬虫抓取文章，禁止抓取动态和友链页。若 `config.toml` 中已有 `[extra.robots]`，请在原有配置段内修改。Studio 也可能在文件顶部写入 `extra.robots.block_ai_training = true`，两种写法等效，同一项只需保留一份。

```toml
[extra.robots]
allow = true
block_ai_training = true
articles = true
threads = false
friends = false
```

| 配置项 | 适用范围 |
| --- | --- |
| `block_ai_training` | 默认 `true`。禁止 GPTBot、ClaudeBot 和 CCBot 抓取全站 |
| `articles`、`threads` | 分别控制文章与归档、动态与列表，包括分页和时间线、话题中的对应筛选页 |
| `timeline`、`topics` | 分别控制时间线、话题列表与详情，关闭时也会禁止抓取各自的筛选页 |
| `taxonomies`、`collections` | 分别控制标签与分类、合集与章节 |
| `friends`、`about`、`equipment`、`music`、`wechat` | 分别控制友链、关于、装备、音乐和公众号页面 |
| `index_friends` | 默认关闭，保留友链页允许抓取但要求不收录、不跟踪链接的行为。允许抓取后可单独开启收录 |

在 Studio 的「页面 → 内容属性」中关闭「允许抓取本页」，可单独排除当前语言的某一页，对应 frontmatter 的 `extra.allow_crawling = false`。单页开关不能覆盖全站或页面类型的禁令。主题根据实际生成的网址写入规则，包括自定义路径和别名。

禁止抓取的页面会从 `/sitemap.xml` 移除并声明 `noindex,nofollow`。爬虫可能读不到声明，已收录的网址不一定立即消失。**禁止抓取不限制访问**，内容仍可能出现在首页、列表和订阅中。[订阅范围](reader-access.md#控制公开范围)单独设置。

## 装备卡片图片

装备源图放在站点根目录的 `src/assets/equipments/`，支持 JPEG、PNG、WebP 和 AVIF。`layout = "equipment"` 的设备清单中，`img` 填相对站点根目录的路径，省略开头的 `/`。使用 `siteRoot` 时以该目录为准。

```toml
# data.toml
[[equipment.groups]]
name = "随身设备"

[[equipment.groups.items]]
name = "iPhone 16 Pro Max"
img = "src/assets/equipments/iphone16pm.webp"
```

运行 `npm run dev` 或 `npm run build` 时，Astro 为卡片生成 AVIF 和 WebP。浏览器优先加载 AVIF，并可回退到 WebP。多语言站点若在 `data.<语言>.toml` 中覆盖了设备分组，也需更新对应条目。

Studio 的「页面 → 装备页 → 页面设置 → 设备清单」会按上述规则保存上传的图片和路径。

## Twikoo 评论

在站点的 `config.toml` 中启用评论，并填写 Twikoo 的环境 ID 或部署地址。

```toml
[extra.comments]
enable = true
lazy_load = true

[extra.comments.twikoo]
env_id = "https://comments.example.com"
```

主题通过 npm 提供 Twikoo 客户端。文章沿用原评论路径，动态的不同语言版本共用 `/threads/<ID>/`。在内容的 `[extra]` 下设置 `disable_comment = true` 可关闭单页评论。

旧配置中的 `system = "twikoo"` 仍然有效。曾显式选择 Artalk 或 Waline 的站点会关闭评论。切换时请先把需要保留的评论迁入 Twikoo，再填写 `env_id` 并移除旧的 `system` 设置。主题不会改写评论服务里的数据。

## 导航配置

编辑 `data.toml` 中已有的 `menu.nav_menu` 列表。以下示例将时间线放入动态子菜单。

```toml
[[menu.nav_menu]]
name = "Articles"
href = "/articles/"

[[menu.nav_menu]]
name = "Threads"
href = "/threads/"

[[menu.nav_menu.menus]]
name = "Timeline"
href = "/timeline/"

[[menu.nav_menu]]
name = "About"
href = "/about/"
```

语言文件中的 `menu.nav_menu` 整体覆盖默认菜单。例如英语为默认语言时，在 `data.zh-CN.toml` 中填写完整的中文菜单，链接使用 `/zh-CN/articles/` 等路径。目录列表依赖 `_index.md`，需保留 `content/threads/_index.md`、`content/timeline/_index.md` 及对应译文。

中等宽度下收进「更多」的菜单项在 `config.toml` 中设置。

```toml
[extra.nav]
compact_paths = ["/about", "/zh-CN/about"]
```

`compact_paths` 匹配去掉尾斜杠的 `href`，保留语言前缀。默认值为 `["/friends", "/about"]`，设为 `[]` 可取消收纳。首页宽度不足时，整个菜单收进右侧抽屉。

桌面与移动端共用 `menu.nav_menu`。开启动态后，主题在首个菜单项之后补入缺失的 `/threads/` 和 `/timeline/`。去重时检查所有子菜单，忽略语言前缀和尾斜杠。移动端和「更多」中的分组若配置了 `href`，展开后会显示主链接。

## 首页推荐

在 `config.toml` 的 `[extra.top]` 中设置 `recent_top = true` 开启推荐区。文章列表读取 `data.toml` 的 `post.recommend_posts`，今日推荐读取 `post.today_recommend`。各语言可在语言配置和 `data.<语言>.toml` 中覆盖。

启用动态时，左侧轮播推荐文章，右侧显示最近的公开动态，默认收起时最多 3 条，展开后最多 8 条。关闭动态时显示原横幅和 `extra.top.banner_left.category_groups` 分类入口。

静态构建时，主题提取本地封面的主色，首屏使用第一张封面的配色。时间轴、日期、话题和桌面作者卡随封面换色。外站封面可在文章的 `[extra]` 或自定义链接的 `[post.today_recommend]` 中指定 `cover_color = "#8c5734"`，无法取色时回退到主题色。手机端隐藏作者卡。

`extra.top.banner_right.recommend_post.max_posts` 控制推荐文章数，最多显示 6 篇。设为 `0` 可关闭文章推荐列表，今日推荐仍由 `extra.top.banner_right.today_recommend.enable` 单独控制。

展开动态时暂停轮播，保持当前封面和配色。桌面端在封面下方额外显示最多 4 篇推荐文章。动态列表或页面回到顶部时恢复轮播。

### 首页公众号订阅

在 `config.toml` 的 `[extra.sidebar.widgets]` 下，把 `{ widget = "wechat" }` 加到 `indexWidget` 数组中。放在 `profile` 后面时，订阅入口显示在作者卡下方。屏幕宽度不超过 1200 像素时，入口移到首页文章列表下方。隐藏侧栏后，入口也会隐藏。

整条卡片都可点击，无需准备封面或翻转图片。链接依次使用 `extra.sidebar.wechat.url`、`extra.subscribe.wechat_url` 和当前语言的 `layout = "wechat"` 页面。二维码仍在公众号页面中配置。没有公众号链接或页面时，卡片显示“订阅”，指向原有的订阅页或订阅源。两者都没有时不显示卡片。

## 动态与订阅

`/threads/` 展示动态，`/timeline/` 汇合文章与动态。`config.toml` 的 `[extra.activity]` 中 `enable` 默认为 `true`，首页按有效更新时间展示最近的公开动态。关闭后，动态和话题退出公开查询，自动导航入口一并移除，手写菜单需单独调整。

### 首页动态

在「页面与布局 → 动态页面 → 首页动态」按语言配置显示数量、正文行数和展开行为。默认值如下。

```toml
[extra.activity]
home_disable_expansion = false
home_thread_count = 3
home_expanded_count = 8
home_first_lines = 6
home_other_lines = 3
```

`home_disable_expansion = true` 禁止桌面和移动端展开首页动态。滚动手势直接作用于页面，轮播和「更多」链接仍可用。

`home_expanded_count` 是首页取出的公开动态总数上限，须为正整数，缺省或无效时取 8。`home_thread_count` 控制收起时的显示数量上限，设为 `0` 时仅受展开条数和可用高度限制。

收起时，底部可点击高度不足 24 像素的链接会隐藏，键盘焦点也会跳过这些链接。展开后可访问完整列表。禁用展开时，可从「更多」进入动态页。

正文行数设为 `0` 时不截断。默认首条显示 6 行，其余显示 3 行，下一行渐隐。

「页面与布局 → 动态页面 → 页面说明」对应 `extra.activity` 下的 `threads_intro`、`topics_intro` 和 `timeline_intro`。其他语言在 `[extra.locale.<语言>.activity]` 中覆盖，留空沿用该语言的默认文案。

### 动态引用文章

Studio [发布动态](studio-first-thread.md)时自动生成 UUID。以下示例对应 `content/threads/11111111-2222-4333-8444-555555555555/index.md`。

```markdown
+++
title = ""
layout = "thread"
date = "2026-01-02T10:00:00Z"
path = "threads/11111111-2222-4333-8444-555555555555"

[extra]
kind = "thread"
id = "11111111-2222-4333-8444-555555555555"

[[extra.references]]
kind = "internal"
path = "articles/welcome/index.md"
+++

一条日常记录，也可以引用本站文章。
```

每条新动态使用不同 UUID，目录、`extra.id` 与详情 `path` 保持一致。译文放在同目录 `index.zh-CN.md`，保留相同 `extra.id`，显式 `path` 改为 `zh-CN/threads/<UUID>`（默认语言不是中文时）。列表目录使用 `layout = "threads"`，详情使用 `layout = "thread"`，不要混用。

`extra.references[].path` 填相对 `content/` 的 Markdown 源路径。内部引用支持 `articles/` 和非 `collections/album/` 的系列内容，不支持 `_index.md`。解析时优先当前语言，再回退到默认语言与其他公开译文。草稿和未来内容不会通过引用公开。

开启动态后，文章和合集章节的文末会自动列出引用它的公开动态。只需在动态中维护 `extra.references`。主题按实际引用的语言版本建立双向索引，同一条动态的译文指向同一篇文章时只计一次，优先显示与文章同语言的版本。外链和正文中的普通链接不会产生反向引用。

文末按发布时间从新到旧显示前三条动态。每条动态省略当前文章，按原顺序列出另外两篇引用，其余引用和动态可分别展开。没有公开引用时隐藏整个区块。

桌面端悬停或聚焦引用可预览完整标题和最多三行简介。手机端点引用显示简介，点「阅读全文」打开文章。外链仅显示标题和网址。禁用 JavaScript 时，引用仍可直接打开。

### RSS 和 Atom

在 `config.toml` 第一个表头之前写入 `generate_feeds = true` 即可开启站点订阅。Demo 和 Starter 已开启。将地址发给读者前，先[核对订阅条目](reader-access.md#核对发布结果)。

| 默认语言地址 | 收录内容 |
| --- | --- |
| `/rss.xml`、`/atom.xml` | 文章、动态和有日期的合集章节，按发布时间倒序排列 |
| `/timeline.xml` | 与 `/rss.xml` 收录相同的条目，始终提供全文 |
| `/articles.xml` | 文章和有日期的合集章节 |
| `/threads.xml` | 只收录动态，提供全文 |
| `<合集网址>/rss.xml` | 当前合集及子目录中有日期的公开条目，从合集详情页订阅 |

页脚的「订阅」优先打开当前语言的订阅页，缺少订阅页时直接打开该语言已生成的订阅。Demo 的订阅页使用 `{{ subscribe_list() }}`，列出当前语言已启用的综合、文章和动态订阅。动态中的文章引用会附上标题和链接，退出收录的站内文章也会从订阅中的引用卡片省略。

各语言独立生成订阅，例如 `/zh-CN/articles.xml`。语言表可覆盖 `generate_feeds` 和 `feed_filenames`。合集使用译本网址，标签和分类使用当前语言的显示名称。

网页 `<head>` 中的 RSS 和 Atom 订阅链接使用完整网址，按 `type` 区分格式。`hreflang` 在网页头部只用于页面译本。订阅文件内部仍用 `hreflang` 关联其他语言的订阅。

- 合集详情（`collection-detail`）默认跟随当前语言的 `rss.xml`。显式启用后，详情页列出可发现的格式。仅启用 Atom 时，订阅按钮直接打开合集 Atom。在合集 `_index.md` 顶层设 `generate_feeds = false` 可单独关闭。
- 标签和分类订阅只收录匹配该词条的内容。词条页及其分页均提供订阅发现链接。

Studio 的「生成合集订阅」提供跟随主题默认设置、启用、停用三种选项。普通独立页面只参与所在目录显式启用的订阅，即使有日期也不会进入全站综合订阅。

[从订阅中移除单条内容](reader-access.md#控制公开范围)时，在对应语言文件的 frontmatter 中关闭 `in_feed`。

```toml
[extra]
in_feed = false
```

关闭后，该版本会从所有 RSS 和 Atom 订阅移除，页面仍按原有发布设置展示。草稿、隐藏条目、未来发布和无日期内容不会进入订阅。`feed_limit` 按每个订阅单独截取最新条目。Atom 的频道更新时间使用本次生成时间，条目仍保留自身的更新时间。已被阅读器缓存的副本由阅读器管理。

文章可以用 `<!-- more -->` 指定摘要结束位置，未设置时优先使用文章简介。综合 RSS 和 Atom 共用 `extra.feed.full_content_in_feed` 开关，启用后会在摘要外附上全文。无标题条目从分隔符前提取标题。行内代码和代码块中的示例会原样保留。页面向阅读器推荐订阅时，在同一范围内依次优先选择已启用的 `rss.xml`、`timeline.xml`、`atom.xml`，其余格式按配置顺序排列。

### 动态标题与作者

「动态页面 → 动态订阅标题」和订阅页的「订阅入口」共用配置。按语言选择预设后可修改前缀和总长度。

| 预设 | 中文前缀 | 标题总长度 |
| --- | --- | --- |
| 正文开头（默认） | 无 | 30 |
| 作者说 | `作者说：` | 30 |
| 动态标签 | `【动态】` | 40 |
| 较长摘要 | 无 | 70 |

标题总长度包含前缀。手写的 `title` 优先使用，只有自动生成的标题和摘要在超出上限时才会追加 `…`，省略号不占用额度。

- 英文（含 `en-US`、`en-GB` 等）按单词计数，空格和标点不占词数。默认标题最多 30 个词，前缀 `Author says: ` 占 2 个词，正文还可显示 28 个词。摘要最多 70 个词。
- 中文和其他语言沿用字符计数，空格和标点计入总长度，组合表情按一个字符计算。默认标题最多 30 个字符，前缀「作者说：」占 4 个字符，正文还可显示 26 个字符。摘要最多 70 个字符。

在 `config.toml` 的 `[extra.feed]` 中设置默认值，在 `[extra.locale.zh-CN.feed]` 等语言表中覆盖。

```toml
[extra.feed]
thread_title_prefix = "作者说："
thread_title_length = 30
```

`/rss.xml`、`/atom.xml`、`/threads.xml` 和 `/timeline.xml` 共用动态标题规则。动态条目的纯文本摘要写入 RSS 的 `atom:summary` 和 Atom 的 `summary`，不含前缀或引用链接。RSS 动态条目省略 `description`，只读取该字段的阅读器可能不显示摘要。带格式的内容和引用链接仍放在 RSS 的 `content:encoded` 和 Atom 的 `content` 中。动态含有 `<!-- more -->` 且未开启全文时，综合订阅只从分隔符前取内容和摘要。

纯图片动态优先用图片替代文本作标题，其次取第一条允许订阅的文章引用标题，最后回退到「动态」和站点时区的发布时间。

RSS 频道用 `dc:creator` 标注站点的 `author`，动态频道优先用 `extra.site.author.avatar` 作为图标。每条内容优先使用 frontmatter 顶层的 `authors` 数组，未填写时使用站点作者。Atom 用 `author` 元素提供署名。
