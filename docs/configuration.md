# 配置与内容格式

站名、域名和默认语言在 `config.toml` 中设置，[导航](#导航配置)、分类和[首页推荐](#首页推荐)在 `data.toml` 中设置。单篇文章的标题、日期和布局写在 Markdown 文件开头。

站点配置优先于主题默认值。对象按字段合并，数组则整体替换。因此，即使只想调整一个菜单项，也要在配置中保留其他需要的菜单项。要清空列表，可以把值设为 `[]`。

## 基础配置与内容

```toml
base_url = "https://example.com"
title = "My blog"
author = "Alex"
default_language = "en"
[languages.zh-CN]
title = "我的博客"
```

这份配置把英文首页放在 `/`，中文首页放在 `/zh-CN/`。各语言的页面、站点地图和订阅源共用 `base_url`。在 Studio 中新设或修改地址时，请填写包含 `https://` 或 `http://` 的域名根地址。子路径部署暂不支持。示例域名只用于预览，分发短链或二维码前请换成正式域名。

### 文件与布局

Markdown 文件开头的两个 `+++` 之间是 TOML 文件头，后面是正文。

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

按上面的语言设置，英文原文放在 `index.md`，中文译文放在同一目录的 `index.zh-CN.md`。`_index.md` 保存目录设置。页面用 `layout` 选择布局，目录用 `child_layout` 指定子页面的默认布局。

| 页面 | 可用的 `layout` |
| --- | --- |
| 首页、文章和归档 | `index`、`post`、`archives` |
| 动态和时间线 | `threads`、`thread`、`timeline` |
| 话题 | `topics`、`topic` |
| 合集和章节 | `collection-list`、`collection-category`、`collection-detail`、`collection-content` |
| 独立页面 | `empty`、`about`、`friends`、`equipment`、`music`、`wechat`、[`subscribe`](#订阅页) |

Studio 把动态保存在 `content/threads/<UUID>/index.md`，公开地址为 `/threads/<UUID>/`。动态在 `extra.references` 中按源文件路径引用站内文章，显示时优先选用同语言的版本。

话题有独立的内容文件，标签和分类写在 `taxonomies` 里。系列文章按目录组织，每篇对应一个章节。音乐专辑也可以用系列组件展示。

启用 `extra.ai_translation` 后，页面显示「AI 翻译」。只有明确设置了 `extra.translation_reviewed = false`，才会显示「AI 翻译（未校对）」。

主题内置的 `image` 和 `subscribe_list` 两个 Markdown shortcode 都不依赖 Tera。其他自定义 Tera 模板需要单独移植。

### 日期与发布

`content/articles/` 下的文章都要填写 `date`，包括草稿和译文。`date` 和 `updated` 可以只写日期，也可以写日期和时间。无效日期（如 `2026-02-30`）即使加上引号也会导致构建失败，日志会列出源文件和原值。

所有语言共用 `timezone` 指定的站点时区。这个顶层字段使用 IANA 时区名，默认为 `Asia/Shanghai`，可以在 Studio 的「站点信息」中修改。主题会将带时区偏移的时间换算为站点时间。如果只填写日期，文章从站点所在时区当天零点起可以公开。

保存文章时，Studio 会保留已有的有效 `date`，包括原来的日期精度和时区。缺失或明确清空时填入当前 UTC 时间。新译文使用创建时间。

旧文章未填写 `path` 时，修改正文或摘要会沿用原地址。主动修改文章的公开路径或年份目录文章的网址标识时，请手动保存。Studio 会检查内容地址和别名冲突，将可解析的旧地址加入 `aliases`。修改年份目录文章的共享标识也会更新对应译文。请在构建后核对旧链接的跳转。

普通页面和合集内容改址也会保留旧地址。系列改址时，Studio 同时检查下级章节及译文，只在实际变更地址的文件中加入跳转。遇到地址冲突或其他人同时修改相关文件时，请核对最新版本后再保存。上线前请检查旧书签、目录链接和手动填写的导航地址。

草稿、设为 `render = false` 的内容、未到发布时间的内容和草稿目录下的文件都不会公开。定时发布还需要在到期后[重新构建并部署](deployment.md#静态博客)，或在按需站点[重新同步内容](on-demand.md#后续发布)。

### 分页

首页默认每页显示 8 篇文章，动态列表、时间线、话题索引和单个话题页默认每页显示 12 条内容。归档页和分类词条页默认不分页。要调整每页条数，可以在页面的文件头或分类配置中设置 `paginate_by`。它的值必须是非负整数，`0` 表示不分页。

列表首页沿用原地址，从第二页起使用 `page/2/` 等路径。`paginate_path` 可以替换路径中的 `page`。时间线和单个话题可以按文章或动态筛选，例如 `/timeline/filter/article/page/2/`。每组有内容的筛选结果单独分页，关闭 JavaScript 也能浏览。

合集始终显示完整的目录树。搜索结果由搜索服务分页。

### 文章摘要

在 `config.toml` 的 `[extra.post.abstract]` 中选择文章页的摘要方式。设 `enable = false` 可关闭摘要。

- **本地摘要**（默认）使用 `mode = "local"`。先读文章的 `extra.abstract`，留空时读 `description`。两项都留空时隐藏摘要区域，也不加载摘要脚本。
- **Tianli** 使用 `mode = "tianli"`，需填写有效的浏览器标识 `key`。进入文章时仍先显示本地摘要。
- **自定义脚本**从站点加载 `/js/abstract/<mode>.js`，请求行为由脚本控制。模式名仅支持英文字母、数字和连字符，其他值回退到本地模式。

**使用第三方摘要或自定义脚本时，文章页的公开 HTML 会包含 `key`。** 这里只能填写服务商允许公开的浏览器标识。如果误填了 Studio 的 AI 密钥或服务端凭据，请立即更换凭据并重新部署。关闭摘要、使用内置本地模式或页面没有摘要控件时，主题不会输出 `key`。

读者每次点击 Tianli 的「生成本文简介」或刷新按钮，浏览器都会先询问是否向 `summary.tianli0.top` 发送文章标题、正文节选、页面地址和本站的公开标识。取消后不会发送请求。服务出错或 15 秒内未响应时，页面恢复本地摘要。

发送的页面地址不含查询参数或片段。`basic_word_count` 和 `random_num` 控制节选长度，标题和节选合计最多 2000 个字符。

设置 `switch_btn = true` 后，读者可以在 Tianli 和本地摘要之间切换。切换模式不会触发新的第三方请求。读者切换模式、隐藏摘要或离开文章页时，主题会取消正在进行的请求。

自定义脚本需定义全局函数 `runPostAbstract`。站内切页时每个脚本只加载一次，主题在每次进入对应文章时调用该函数。请在函数中读取当前页面的配置和正文。

### 标签与分类

文章的 `taxonomies.tags` 和 `taxonomies.categories` 填写词条 ID。例如文章使用 `tags = ["design"]` 时，在站点的 `data.toml` 中登记对应标签。

```toml
[[post.tags]]
id = "design"
name = "设计"
index = 1
```

分类登记在 `[[post.categories]]`。`data.<语言>.toml` 中的标签和分类列表分别覆盖默认列表。构建时会检查所有引用，包括草稿和译文，并列出引用了未知 ID 的文件。

Studio 新建词条时，输入值同时用作 ID 和显示名称，保存文章后写入索引。在「标签与分类」中可修改显示名称和排序。删除词条或修改 ID 前需清理整个 `content/` 下的引用，包括自定义目录、草稿和译文。

目标语言缺少关联词条或话题时，选择「翻译并继续」。Studio 先翻译标签和分类名称，沿用原 ID 写入目标语言索引，再翻译话题和正文。重试时跳过已保存的词条和话题。

AI 译文默认存为草稿，校对不会自动发布。发布文章或动态时，可一并公开同语言的关联话题草稿。

### 站内链接与资源

用 `@/articles/welcome/index.md` 可以链接到 `content/` 下的 Markdown 文件。如果目标文件存在但尚未公开，主题默认保留链接，同一来源页和目标文件只警告一次。要让这类引用导致构建失败，可以在 `config.toml` 中开启严格检查。

```toml
[markdown]
strict_content_links = true
```

如果目标文件不存在，无论是否开启严格检查，Markdown 都会渲染失败。

公共资源放在 `public/`，文章目录里的图片可以用相对路径引用。同名文件优先使用 `public/` 中的版本，其次是旧站的 `static/`，最后是主题内置资源。

站内搜索默认关闭，支持 Meilisearch 和 Algolia。主题不生成 Pagefind 索引。评论、音乐和统计需单独配置。文章分享、短链、UTM 映射及第三方统计脚本见[渠道推广与短链](promotion.md)。

准备搜索索引时，每种语言只为每篇已公开内容保留一条记录，使用正式地址 `url`、标题 `title` 和去掉 Markdown 标记及模板字段的纯文本 `content`。跳过别名、分页、筛选页、草稿和未到发布时间的内容。更新或撤下文章后也要同步更新索引。可用同一篇文章的标题和正文分别查询，核对命中数量、摘要与落地页。

### 多语言界面

`extra.locale.<语言>` 用于覆盖当前语言的主题设置，`data.<语言>.toml` 用于覆盖站点数据。主题自带的译文在包内的 `locales/` 目录中。

修改个别文案时，用 `translations.theme_<key>` 或 `languages.<语言>.translations.theme_<key>` 覆盖原文。要使用自己的词典，把 `extra.i18n.catalog_path` 指向词典文件。动态页面单独使用 `activity_<key>` 和 `extra.i18n.activity_catalog_path`。

### 添加到主屏幕

主题根据默认语言的 `title`、`extra.site.logo` 和 `extra.style.theme_light_skin` 生成 `/manifest.json`，其中 `description` 取自 `author`。要使用自己的清单，把文件放在 `public/manifest.json`。

`/_images/manifest.json` 仅记录响应式图片及尺寸。

## SEO 与生成式搜索

主题会把规范网址、摘要、分享卡片和 Schema.org JSON-LD 写入页面 HTML。上线前先把 `base_url` 设为正式域名。在 Studio 的站点设置里，可以按语言填写「SEO 描述」。默认语言的描述保存在 `extra.site.seo`，译文保存在 `extra.locale.<语言>.site.seo`。

**摘要和标题**　主题优先使用文章、系列章节、动态或话题的 `description` 作为摘要。留空时，主题会提取 `<!-- more -->` 分隔符前的可见文字。如果没有分隔符，就从正文开头提取。摘要最多保留 160 个字符，超出时加省略号。对于没有标题的动态，主题会根据摘要、引用或日期生成搜索标题。

**署名和引用**　文章可以用顶层字段 `authors = ["Alex", "Sam"]` 指定署名。未指定时，原创文章使用站点作者。当前语言有允许收录的关于页时，主题会给作者加上链接。动态的结构化数据包含页面上显示的外部引用和允许收录的站内引用。

**分页和多语言**　分页和筛选页各有自己的规范网址和标题。语言链接只指向已生成且允许收录的对应页。有多个语言版本且包含默认语言时，`x-default` 指向默认语言的页面。

这些信息帮助搜索引擎和生成式搜索识别正文、作者、日期与来源。是否收录或引用由各服务决定。

### 作者身份

在 Studio 的「站点管理 → 站点信息 → 作者身份」中维护姓名、别名和个人简介。其他语言默认继承这些资料，也可以单独填写。手写配置时，全站姓名使用 `config.toml` 顶层的 `author`，译文署名使用 `languages.<语言>.author`。未填写姓名时，作者卡和关于页显示站名，结构化数据不会为站名创建个人身份。

「站点视觉」中的图片也可按语言设置。清空站点标志后使用主题标志，清空头像或浏览器图标后使用站点标志。未设置默认封面时，缺少封面的文章使用主题封面。要重新使用全站的图片，请选择「恢复继承」。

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

在「页面 → 关于页 → 页面设置 → 介绍与组件」中，打开相应的显示开关并填写内容，保存后即可展示。关闭开关会从「页面布局」的组件顺序中移除该项，已填写的内容会保留。在同一浏览器里重新开启时，Studio 会尽量放回原位。首次开启、换设备或清除浏览器存储后，组件可能排在末尾，可在「页面布局」调整。切换译文的显示开关会单独保存该语言的组件顺序。

职业与技能、性格与照片、两张文字卡片都可以只填一边。选好 MBTI 后，在「生活与偏好」开启「显示性格与照片」。没有对应插画时只显示性格信息。个人照片与头像分开设置，留空时会使用照片列表中第一张有地址的照片。

首页作者卡只轮换你填写的个人标签。没有公开的关于页时，作者名保留为文字。页脚没填建站年份时只显示当前年份，按站点时区计算。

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

在 Studio 的「站点管理 → GEO 管理」中选择语言，开启「单独选择 AI 索引推荐」。选定文章或合集章节再确认加入，之后可以调整顺序。同一作品只选一次，列表优先显示当前语言的标题。关闭并保存会用首页来源替换该语言的独立名单和顺序，保存前可点「恢复原名单」。首页轮播和今日推荐不受影响。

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

单独排除某一页时，在 Studio 的「页面 → 内容属性」里关闭「允许抓取本页」，或在对应语言的文件头里设置 `extra.allow_crawling = false`。单页开关不能放宽全站或某类页面的限制。主题会为实际生成的网址写入规则，包括自定义路径和别名。

主题会把禁止抓取的页面从 `/sitemap.xml` 中移除，并在页面上声明 `noindex,nofollow`。爬虫可能读不到这条声明，已经收录的网址也可能继续出现在搜索结果中。

**禁止抓取的页面仍可通过网址访问。** 内容也可能出现在首页、列表或订阅源里。[订阅范围](reader-access.md#控制公开范围)需要单独设置。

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

旧配置 `system = "twikoo"` 仍然有效。原来指定了 Artalk 或 Waline 的站点默认关闭评论。要切换到 Twikoo，先迁移需要保留的评论，再填写 `env_id` 并移除旧的 `system` 设置。主题不会改动评论服务里的数据。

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

各语言的 `menu.nav_menu` 会整体替换默认菜单。例如，默认语言是英语时，`data.zh-CN.toml` 需要包含完整的中文菜单，链接使用 `/zh-CN/articles/` 等路径。动态列表和时间线依赖各自的目录文件，请保留 `content/threads/_index.md`、`content/timeline/_index.md` 和对应译文。

在中等宽度的屏幕上，部分菜单项会移到「更多」里。可以在 `config.toml` 中指定这些菜单项。

```toml
[extra.nav]
compact_paths = ["/about", "/zh-CN/about"]
```

`compact_paths` 按 `href` 匹配菜单项，忽略末尾的斜杠，保留语言前缀。默认值为 `["/friends", "/about"]`。设为 `[]` 后，菜单项不会移到「更多」里。首页宽度不足时，整个菜单会收进右侧抽屉。

桌面与移动端共用 `menu.nav_menu`。开启动态后，主题在首个菜单项之后补入缺失的 `/threads/` 和 `/timeline/`。去重时检查所有子菜单，忽略语言前缀和尾斜杠。移动端和「更多」中的分组若配置了 `href`，展开后会显示主链接。

## 首页推荐

要显示首页推荐区，在 `config.toml` 的 `[extra.top]` 下设置 `recent_top = true`。推荐文章来自 `data.toml` 的 `post.recommend_posts`，今日推荐来自 `post.today_recommend`。不同语言可以在各自的语言配置和 `data.<语言>.toml` 中覆盖这些设置。

启用动态后，首页左侧轮播推荐文章，右侧显示最近的公开动态。默认收起时最多显示 3 条，展开后最多 8 条。关闭动态后，首页恢复横幅和 `extra.top.banner_left.category_groups` 中的分类入口。

静态构建时，主题提取本地封面的主色，首屏使用第一张封面的配色。时间轴、日期、话题和桌面作者卡随封面换色。外站封面可在文章的 `[extra]` 或自定义链接的 `[post.today_recommend]` 中指定 `cover_color = "#8c5734"`，无法取色时回退到主题色。手机端隐藏作者卡。

`extra.top.banner_right.recommend_post.max_posts` 控制推荐文章数，最多显示 6 篇。设为 `0` 可关闭文章推荐列表，今日推荐仍由 `extra.top.banner_right.today_recommend.enable` 单独控制。

展开动态时暂停轮播，保持当前封面和配色。桌面端在封面下方额外显示最多 4 篇推荐文章。动态列表或页面回到顶部时恢复轮播。

### 首页公众号订阅

只设置公众号名称时，公众号页会提示读者在微信中搜索。填入二维码后才显示扫码提示和帮助链接。没有公众号也可以直接提供 RSS 和 Atom。

在 `config.toml` 的 `[extra.sidebar.widgets]` 下，把 `{ widget = "wechat" }` 加到 `indexWidget` 数组中。放在 `profile` 后面时，订阅入口显示在作者卡下方。屏幕宽度不超过 1200 像素时，入口移到首页文章列表下方。隐藏侧栏后，入口也会隐藏。

整条卡片都可点击，无需准备封面或翻转图片。链接依次使用 `extra.sidebar.wechat.url`、`extra.subscribe.wechat_url` 和当前语言的 `layout = "wechat"` 页面。没有公众号链接或页面时，卡片显示「订阅」，指向订阅页或订阅源。两者都没有时不显示卡片。

首页卡片打开目标页面。要让读者在订阅页上[点击卡片直接查看二维码](#点击卡片查看二维码)，在该页添加二维码渠道即可，无需单独创建公众号页。

## 动态与订阅

`/threads/` 只显示动态，`/timeline/` 同时显示文章和动态。首页按有效更新时间显示最近的公开动态。`config.toml` 中 `[extra.activity]` 下的 `enable` 默认为 `true`。设为 `false` 后，公开页面不再列出动态和话题，自动添加的导航入口也会移除。手写的菜单链接需要单独修改。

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

`home_expanded_count` 限制首页构建时读取的公开动态总数。它必须是正整数，未设置或无效时取 8。`home_thread_count` 控制收起时的显示条数。设为 `0` 后，显示多少条只取决于已读取的条数和可用高度。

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

文章和动态可以放在同一条时间线上，也能按话题浏览。
```

每条动态使用独立的 UUID，目录名、`extra.id` 和详情页 `path` 中的 UUID 必须一致。列表页使用 `layout = "threads"`，详情页使用 `layout = "thread"`。

如果默认语言是英语，中文译文放在同目录的 `index.zh-CN.md`，沿用原文的 `extra.id`。显式指定 `path` 时，中文路径写成 `zh-CN/threads/<UUID>`。

`extra.references[].path` 填写相对于 `content/` 的 Markdown 文件路径。站内引用支持 `articles/` 下的文章和 `collections/` 下的系列章节，不支持专辑（`collections/album/`）或 `_index.md`。主题优先显示同语言的文章，找不到时依次查找默认语言和其他语言的公开版本。引用不会公开草稿或未到发布时间的内容。

启用动态后，只需在动态的 `extra.references` 中指定引用的文章或合集章节。主题会在原文末尾列出引用它的公开动态，回链指向实际引用的语言版本。同一条动态的多个译本引用同一篇文章时，文末只显示一次，并优先显示与文章语言一致的版本。外链和正文里的普通链接不会产生回链。

文末默认显示最新的三条动态。每条动态下方省略当前文章，按原顺序列出最多两篇其他文章。其余引用和动态可以分别展开。没有公开引用时，文末不显示这个区块。

在桌面端，将鼠标移到引用上或用键盘聚焦引用，可以预览完整标题和最多三行简介。在手机上，点按引用可以查看简介，再点「阅读全文」打开文章。外链只显示标题和网址。即使禁用 JavaScript，读者仍可直接打开引用。

### 订阅页

在 Studio 的「页面」中新建页面，类型选「订阅页」。网址标识默认填入 `subscribe`。也可以把已有页面的「页面模板」改为「订阅页」，保留原网址。

1. 在「正文与属性」写标题和正文，在顶栏保存。
2. 需要展示订阅地址时，在「页面设置 → RSS 和 Atom 输出设置」开启「生成 RSS 和 Atom 订阅源」。可用文件由 `feed_filenames` 决定。新站默认展示综合 RSS 和 Atom 中可用的地址。如果只生成了分类订阅源，默认选择其中一个。只放链接或二维码时可以跳过这一步。
3. 在「订阅渠道」逐条打开或隐藏卡片。用上下箭头调整顺序，订阅源、自定义链接和二维码可以交错排列。点卡片名称可改名称、提示文字和图标。点「添加渠道」可以选择「自定义链接」或「二维码」。
4. 点「应用更改」回到列表，最后在顶栏保存页面设置。设置和正文分别保存。

手动建页时，将以下内容保存为 `content/pages/subscribe.md`。默认语言的网址是 `/subscribe/`。中文为第二语言时，译文文件名为 `subscribe.zh-CN.md`，公开路径写成 `path = "zh-CN/subscribe"`。

```markdown
+++
title = "订阅"
layout = "subscribe"
path = "subscribe"
+++

## 如何订阅

复制上方的订阅地址，粘贴到你的阅读器中。
```

标题下方先显示渠道卡片，再显示 Markdown 正文。正文可以留空，也可以写介绍、插入二维码。想先写一段导语，可在正文中单独一行写 `{{ subscribe_list() }}`，让卡片移到该位置。原有普通页面中的短代码仍可使用。

#### 点击卡片查看二维码

在「页面设置 → 订阅渠道 → 添加渠道」选择「二维码」。填写渠道名称，点击「选择或上传」，从媒体库选取公共图片或上传新图片，点「使用这张图片」确认。

「卡片说明」显示在渠道名称下方。「弹窗提示文字」显示在读者点击后打开的二维码下方，可以分行写明使用哪个应用、如何扫码。留空时显示通用扫码提示。点「应用更改」再在顶栏保存设置。上传图片和保存渠道是两个操作，删除渠道会保留媒体库中的图片。

例如，给读者群设置卡片说明「加入读者交流」，弹窗提示填「请使用聊天应用扫码加入读者群」。公众号、社群和阅读器可以各用一张卡片，分别选图、改名、换图标和调整顺序。二维码使用上传的原图，换码时只需重新选图并保存。

读者点击卡片会看到二维码和提示，点「查看原图」可以打开完整图片。加载失败时可点「重新加载」。禁用 JavaScript 时，卡片会直接打开原图。请只上传适合公开分享的图片，隐藏卡片不会撤下已发布的图片。

#### 订阅提示与显示顺序

在「RSS 和 Atom 输出设置 → 默认订阅提示模板」填写所有订阅源共用的提示。点某个订阅源，在「提示文字模板」里可以单独改写并预览，留空时沿用默认提示。提示为纯文本，支持换行。

| 占位符 | 显示内容 |
| --- | --- |
| `{name}` | 卡片名称，例如「全部更新」 |
| `{format}` | `RSS` 或 `Atom` |
| `{url}` | 当前语言的完整订阅地址。省略时，地址自动显示在提示下方 |

例如，`复制 {format} 地址，添加到阅读器` 会在 RSS 卡片上先显示「复制 RSS 地址，添加到阅读器」，再另起一行显示地址。点击复制图标只会复制网址。

同一语言的订阅页和短代码共用 `config.toml` 里的 `channels` 列表。下面的示例依次显示综合 RSS、每周通讯和读者群二维码，并隐藏 Atom。使用时请将 `image` 换成实际图片路径。

```toml
[extra.subscribe]
feed_prompt = "复制 {format} 地址，添加到阅读器"
channels = [
  { type = "rss", name = "全部更新", description = "在阅读器中订阅「{name}」" },
  { type = "atom", enabled = false },
  { type = "link", name = "每周通讯", url = "https://example.com/newsletter/", icon = "icon-envelope", description = "每周五发送" },
  { type = "qrcode", name = "读者群", image = "/uploads/readers.png", description = "加入读者交流", tips = "请使用聊天应用扫码加入读者群。" },
]
```

| `type` | 需要填写的字段或对应的订阅文件 |
| --- | --- |
| `link`（默认） | 填写 `name` 和 `url`，地址可用以 `/` 开头的站内路径或完整的 HTTP(S) 链接 |
| `qrcode` | 填写 `name` 和 `image`，例如 `public/uploads/readers.png` 对应 `/uploads/readers.png`。可用 `tips` 设置弹窗提示 |
| `rss` | 综合订阅的 `rss.xml` |
| `articles` | 文章和合集章节的 `articles.xml` |
| `threads` | 动态的 `threads.xml` |
| `atom` | 综合订阅的 `atom.xml` |
| `timeline` | 始终输出全文的 `timeline.xml` |

订阅源的名称留空时，主题按当前语言生成名称。`description` 在订阅源上是提示模板，在自定义链接和二维码上是卡片说明。图标 `icon` 可在 Studio 图标库选择，写成空字符串可以隐藏。同一个地址只显示一次。

- 已设置 `channels` 时，只显示列表中已开启且可用的渠道，按列表顺序排列。没有列出的订阅源不会自动补回。`channels = []` 或关闭全部卡片后，页面只显示正文。
- 关闭某张卡片的开关会保留配置、排序和订阅文件。关闭「生成 RSS 和 Atom 订阅源」会停止生成当前语言的站点级订阅文件，相关卡片会暂时隐藏，二维码、自定义链接和正文仍可用。
- 译文默认继承列表，订阅地址按当前语言生成。要为译文单独设置渠道，在对应语言的页面设置里编辑列表，或在 `[extra.locale.zh-CN.subscribe]` 等语言表中写入完整的 `channels`。提示模板 `feed_prompt` 也支持按语言设置。
- 不写 `channels` 时，仍会读取旧站设置的 `wechat_url`、`follow_url` 和 `rss_url`。旧短代码未指定公众号地址时，按当前语言查找已公开的公众号页。没有对应页面就跳过该渠道，明确写入 `wechat_url = ""` 也可关闭这个自动入口。[首页公众号卡片](#首页公众号订阅)可以单独配置。

### RSS 和 Atom

在 `config.toml` 的第一个表头之前写入 `generate_feeds = true` 即可开启订阅。Demo 和 Starter 默认启用这项功能。分享订阅地址前，可以先[核对订阅条目](reader-access.md#核对发布结果)。

| 默认语言地址 | 收录内容 |
| --- | --- |
| `/rss.xml`、`/atom.xml` | 文章、动态和有日期的合集章节，按发布时间倒序排列 |
| `/timeline.xml` | 与 `/rss.xml` 收录相同的条目，始终提供全文 |
| `/articles.xml` | 文章和有日期的合集章节 |
| `/threads.xml` | 只收录动态，提供全文 |
| `<合集网址>/rss.xml` | 当前合集及子目录中有日期的公开条目，从合集详情页订阅 |

页脚的「订阅」优先打开当前语言的 `/subscribe/`、对应译文或别名，其次查找使用 [`subscribe` 模板](#订阅页)的公开页面。没有订阅页时直接打开该语言已生成的订阅源。

订阅源中的动态会附上所引用文章的标题和链接。如果某篇站内文章不在订阅范围内，订阅源也会省略它的引用卡片。

每种语言单独生成订阅源，例如 `/zh-CN/articles.xml`。可以在语言表中覆盖 `generate_feeds` 和 `feed_filenames`。网页头部用完整网址列出 RSS 和 Atom，按 `type` 区分格式，`hreflang` 只用于页面译本。订阅文件内部仍用 `hreflang` 关联其他语言的订阅源。合集使用译本的网址，标签和分类使用当前语言的显示名称。

- 合集详情（`collection-detail`）默认跟随当前语言的 `rss.xml`。显式启用后，详情页列出可发现的格式。仅启用 Atom 时，订阅按钮直接打开合集 Atom。在合集 `_index.md` 顶层设 `generate_feeds = false` 可单独关闭。
- 标签和分类订阅只收录匹配该词条的内容。词条页及其分页均提供订阅发现链接。

Studio 的「生成合集订阅」提供跟随主题默认设置、启用、停用三种选项。普通独立页面只参与所在目录显式启用的订阅，即使有日期也不会进入全站综合订阅。

[从订阅中移除单条内容](reader-access.md#控制公开范围)时，在对应语言文件的 frontmatter 中关闭 `in_feed`。

```toml
[extra]
in_feed = false
```

关闭后，当前语言的版本会从所有 RSS 和 Atom 订阅源中移除，页面的发布状态保持不变。读者的阅读器可能仍然保留已下载的副本。

草稿、隐藏条目、未到发布时间的内容和没有日期的内容都不会进入订阅源。`feed_limit` 分别限制每个订阅源保留的最新条目数。Atom 频道的更新时间取本次生成时间，每条内容保留自己的更新时间。

文章可以用 `<!-- more -->` 标记摘要的结束位置。没设分隔符时，主题优先使用文章简介。综合 RSS 和 Atom 共用 `extra.feed.full_content_in_feed` 开关，开启后会在摘要之外附上全文。没有标题的条目会从分隔符前提取标题。行内代码和代码块里的示例会原样保留。

在同一订阅范围内，页面优先向阅读器推荐已启用的 `rss.xml`，其次是 `timeline.xml` 和 `atom.xml`。其余格式按配置顺序排列。

### 动态标题与作者

「动态页面 → 动态订阅标题」和订阅页的「订阅入口」共用配置。按语言选择预设后可修改前缀和总长度。

| 预设 | 中文前缀 | 标题总长度 |
| --- | --- | --- |
| 正文开头（默认） | 无 | 30 |
| 作者说 | `作者说：` | 30 |
| 动态标签 | `【动态】` | 40 |
| 较长摘要 | 无 | 70 |

如果动态中填写了 `title`，主题就使用这个标题。自动生成的标题会把前缀计入总长度。自动标题和摘要超出长度上限时，主题会在末尾追加 `…`，省略号不计入长度。

- 英文（含 `en-US`、`en-GB` 等）按单词计数，空格和标点不占词数。默认标题最多 30 个词，前缀 `Author says: ` 占 2 个词，正文还可显示 28 个词。摘要最多 70 个词。
- 中文和其他语言沿用字符计数，空格和标点计入总长度，组合表情按一个字符计算。默认标题最多 30 个字符，前缀「作者说：」占 4 个字符，正文还可显示 26 个字符。摘要最多 70 个字符。

在 `config.toml` 的 `[extra.feed]` 中设置默认值，在 `[extra.locale.zh-CN.feed]` 等语言表中覆盖。

```toml
[extra.feed]
thread_title_prefix = "作者说："
thread_title_length = 30
```

英文订阅中，前缀末尾和正文开头都是字母或数字时，系统会在两者之间补一个空格。要用其他分隔符，请把分隔符和需要的空格写在前缀末尾。

`/rss.xml`、`/atom.xml`、`/threads.xml` 和 `/timeline.xml` 共用一套动态标题规则。只有图片的动态优先用图片的替代文本作标题。没有替代文本时，主题会采用第一篇允许订阅的引用文章的标题。如果两者都没有，就用「动态」加上按站点时区显示的发布时间。

动态的纯文本摘要写入 RSS 的 `atom:summary` 和 Atom 的 `summary`，不含前缀或引用链接。RSS 动态条目会省略 `description`，只读取这一字段的阅读器可能不显示摘要。带格式的内容和引用链接写入 RSS 的 `content:encoded` 和 Atom 的 `content`。动态里有 `<!-- more -->` 且未开启全文时，综合订阅只使用分隔符前的内容生成正文和摘要。

RSS 频道用 `dc:creator` 标注站点的 `author`，动态频道优先用 `extra.site.author.avatar` 作为图标。每条内容优先使用 frontmatter 顶层的 `authors` 数组，未填写时使用站点作者。Atom 用 `author` 元素提供署名。
