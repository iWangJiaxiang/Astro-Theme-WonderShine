# 配置与内容格式

站点根目录保留 `config.toml`、`data.toml`、`data.<语言>.toml`、`content/`、`public/`。主题包默认值先加载，再由站点配置覆盖。对象按字段合并，数组整体替换而非追加；空数组可明确关闭默认列表。

本文入口：[基础配置与内容](#基础配置与内容) / [SEO 与生成式搜索](#seo-与生成式搜索) / [抓取许可](#抓取许可) / [导航配置](#导航配置) / [动态与订阅](#动态与订阅)。首次建站见 [从零搭建](getting-started.md)，已有 Astro 站点更新依赖见 [主题升级](upgrading.md)。

## 基础配置与内容

```toml
base_url = "https://example.com"
title = "My blog"
author = "Alex"
default_language = "en"
[languages.zh-CN]
title = "我的博客"
```

所有语言共用全站的 `base_url`。以上配置中，英文首页为 `https://example.com/`，中文首页为 `https://example.com/zh-CN/`。页面、站点地图和订阅源都使用这个域名。

文章采用 TOML frontmatter：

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

- `index.md` 是默认语言，`index.zh-CN.md` 是对应译文；`_index.md` 是目录设置。
- `layout` 选择 Astro 页面布局，`child_layout` 设置目录下内容的默认布局。
- 支持 `index`、`post`、`archives`、`threads`、`thread`、`timeline`、`topics`、`topic`、`collection-list`、`collection-category`、`collection-detail`、`collection-content`、`empty`、`about`、`friends`、`equipment`、`music`、`wechat`。
- 动态源码在 `content/threads/<UUID>/index.md`；公开地址为 `/threads/<UUID>/`，由 Studio 维护。
- 话题是独立内容，标签与分类仍在 `taxonomies` 下。系列是有章节的目录，音乐专辑仍可使用系列组件配置展示。
- `content/articles/` 中的文章（含草稿和译文）必须在 TOML 元数据中填写 `date`，例如 `date = 2026-10-24`。文章缺少日期时构建会停止。所有内容的 `date` 和 `updated` 使用与 Studio 相同的日历规则，支持纯日期和带时间的日期。无论是否加引号，像 `2026-02-30` 这样的无效日期都会让构建报告源文件及原值，以便作者修正。
- 在 `config.toml` 顶层设置 `timezone = "Asia/Shanghai"`。默认使用北京时间，也可填写其他 IANA 时区，例如 `America/New_York`。所有语言共用同一时区，带偏移的时间按该时区显示，纯日期保留作者填写的年月日，并从该时区当天零点起具备公开条件。Studio 的「站点信息」可修改此项。
- Studio 创建文章或保存修改时，若本次未指定日期或将日期清空，会把 `date` 写成保存当刻的 UTC 时间。手动填写的日期优先。新建文章译文也使用创建时间。
- 草稿、`render = false`、未来发布时间及草稿目录下的内容不公开；当前实现没有发布未来内容的配置开关。静态网站到期后仍须重新构建。
- 公开内容列表在构建时分页。首页默认每页 8 篇，动态列表、时间线、话题索引和单个话题默认每页 12 条。归档和分类词条默认在一页显示全部内容。在对应页面的 front matter 或分类配置中设置 `paginate_by` 可指定每页条数；显式设为 `0` 会显示全部结果。负数或小数会使构建失败，并报告配置位置。
- 列表首页使用原地址，第二页起使用 `page/2/` 等路径，`paginate_path` 可自定义路径段。时间线和单个话题支持按文章或动态筛选，例如 `/timeline/filter/article/page/2/`。每种有内容的筛选结果独立分页，关闭 JavaScript 也可以浏览。
- 合集始终展示完整目录树。搜索结果由当前搜索服务分页。
- `extra.references` 的站内文章引用按内容路径保存，渲染时优先当前语言。
- Studio 维护 AI 翻译标识、翻译来源和校对状态。启用 `extra.ai_translation` 时，只有明确设置 `extra.translation_reviewed = false` 的内容才显示「AI 翻译（未校对）」。已校对的译文和未记录校对状态的旧内容沿用「AI 翻译」标识。
- 内置 `image` 与 `subscribe_list` shortcode 是主题提供的 Markdown 扩展，不运行 Tera。其他自定义 Tera 模板不能自动移植。

### 文章摘要

主题默认使用 `[extra.post.abstract]` 下的 `mode = "local"`，在文章页依次读取文章的 `extra.abstract` 和 `description`。设置 `enable = false` 可关闭摘要。关闭时、使用内置本地模式时以及没有摘要控件的页面都不会输出 `extra.post.abstract.key`。

设置 `mode = "tianli"` 并填入有效的浏览器标识后，文章仍先显示本地摘要。每次点击「生成本文简介」或刷新按钮，浏览器都会询问是否将文章标题、正文节选、页面地址和本站的公开标识发送给 `summary.tianli0.top`。地址不含查询参数和片段。节选长度由 `basic_word_count` 和 `random_num` 控制，连同标题最多 2000 个字符。取消确认不会发送请求。服务异常或 15 秒未响应时恢复本地内容。

`switch_btn = true` 可在 Tianli 和本地摘要之间切换。切换模式不会向第三方发送请求，已发出的请求会在切换模式、隐藏摘要或离开文章时取消。

自定义模式从站点加载 `/js/abstract/<mode>.js`，请求行为由该脚本控制。模式名只允许英文字母、数字和连字符，其他值回退到本地模式。脚本加载时需定义全局函数 `runPostAbstract`。站内切页时每个脚本只执行一次，主题会在每次进入对应文章时调用该函数。请在函数中读取当前页面的配置和正文。

启用非本地摘要脚本时，文章页会把 `key` 写入公开 HTML。只能填写服务商允许公开的浏览器端标识。请勿填写 Studio 的 AI 密钥或服务端凭据。若过去曾把私密凭据填在这里，请向服务商轮换凭据并重新部署静态站点。

### 标签与分类

文章的 `taxonomies.tags` 和 `taxonomies.categories` 填写词条 ID。例如文章使用 `tags = ["design"]` 时，在站点的 `data.toml` 中登记对应标签：

```toml
[[post.tags]]
id = "design"
name = "设计"
index = 1
```

分类同样登记在 `[[post.categories]]`。每种语言分别继承这两份列表；在 `data.<语言>.toml` 中写入其中一份列表，就会整体替换该语言的对应列表。构建会检查所有内容，包括草稿和译文，并报告引用未知 ID 的文件。升级旧站时，请先为已有引用补齐词条。

在 Studio 写文章时，可搜索并选用已有词条，也可输入名称新建。新词条初始使用输入的名称作为 ID 和显示名称，确认选择并保存文章后写入索引。在「标签与分类」中可维护显示名称和顺序；要删除词条或更改 ID，先在引用它的内容中移除或替换旧 ID。Studio 会只读检查整个 `content/`，包括自定义目录、草稿和译文。

在 Studio 中选择「AI 翻译」时，如果目标语言缺少关联的标签、分类或话题，Studio 会先列出缺失项。选择「翻译并继续」后，AI 先翻译词条名称并写入目标语言的索引，保留原 ID，再依次翻译话题和正文。中途失败时，已保存的词条和话题会保留，再次翻译会跳过这些项目。

AI 译文先保存为草稿，校对与发布分开处理。发布文章或动态时，Studio 会检查同一语言的关联话题。你可以在编辑器里确认一并发布符合条件的话题草稿。

公开页面中的 Markdown 链接可用 `@/articles/welcome.md` 引用 `content/` 下的文件。目标文件存在但本次未公开时，构建默认保留链接，并在日志中列出来源和目标文件。同一页面多次引用同一文件只报告一次。需要让此类引用阻止构建时，在站点的 `config.toml` 中启用严格检查：

```toml
[markdown]
strict_content_links = true
```

两种模式下，引用不存在的源文件都会使 Markdown 渲染失败。

`extra.locale.<语言>` 覆盖主题设置；`data.<语言>.toml` 覆盖数据。主题界面翻译位于包内 `locales/`，站点可通过 `translations.theme_<key>`、`languages.<语言>.translations.theme_<key>` 覆盖文案，也可设置 `extra.i18n.catalog_path` 指向自有词典。动态页面使用 `activity_<key>` 文案和 `extra.i18n.activity_catalog_path` 词典。

资源优先级为主题内置资源 → 旧格式兼容 `static/` → `public/`，同名资源以站点版本为准。公共资源写入 `public/`。同目录文章媒体可直接写相对路径。

搜索默认关闭。现有界面支持配置 Meilisearch 或 Algolia；本次没有新增本地搜索服务或自动 Pagefind 索引。评论、音乐和统计同样需配置自己的服务，不继承维护者的生产配置。

### 添加到主屏幕

浏览器通过 `/manifest.json` 读取站点添加到主屏幕时的名称、图标、主题色和启动方式。主题按默认语言生成这份 Web 应用清单，使用 `title`、`extra.site.logo` 和 `extra.style.theme_light_skin`。清单没有标准的作者字段，主题会把 `author` 署名放在 `description` 中。要完全自定义清单，可提供 `public/manifest.json`。

阅读器从 RSS 或 Atom 获取作者信息。另一个文件 `/_images/manifest.json` 只记录响应式图片及其尺寸。

## SEO 与生成式搜索

主题在静态 HTML 中生成规范网址、摘要、分享卡片和 Schema.org JSON-LD。发布前请将 `base_url` 设为实际域名。可在 Studio 的站点设置中按语言填写「SEO 描述」，默认语言写入 `extra.site.seo`，译文写入 `extra.locale.<语言>.site.seo`。

- 文章、系列章节、动态和话题优先使用自己的 `description`。未填写时，主题提取 `<!-- more -->` 前的可见文字，未设分隔符时从正文提取，最多取 160 个字符并按需附加省略号。无标题动态还会从摘要、引用或日期生成搜索标题。
- 文章可用顶层 `authors = ["Alex", "Sam"]` 指定署名。未指定时，原创文章使用站点作者。只有当前语言存在允许收录的关于页时，主题才为站点作者附上该链接。动态的结构化数据包含已展示的外部引用和允许收录的站内引用。
- 分页和筛选页使用各自的规范网址和标题。语言链接只指向实际生成且允许收录的对应页。存在多个版本且包含默认语言时，`x-default` 指向默认语言版本。

这些信息帮助搜索引擎和生成式搜索识别正文、作者、日期与来源。是否收录或引用由各服务决定。

## 抓取许可

在 Studio 的「站点设置 → 抓取许可」中设置爬虫可以访问的页面。保存并重新构建、发布后，爬虫会从站点根目录的 `/robots.txt` 读取规则。`/robot.txt` 也提供相同内容。规则适用于所有语言和所有遵守该协议的爬虫。

全站默认允许抓取。关闭「允许爬虫抓取本站」后，主题输出 `Disallow: /`，保留各分类的选择。重新开启后，各分类的设置恢复生效。

例如，保留文章抓取，关闭动态和友链页抓取，可以在 `config.toml` 中这样配置。

```toml
[extra.robots]
allow = true
articles = true
threads = false
friends = false
```

| 配置项 | 适用范围 |
| --- | --- |
| `articles`、`threads` | 分别控制文章与归档、动态与列表，包括分页和时间线、话题中的对应筛选页 |
| `timeline`、`topics` | 分别控制时间线、话题列表与详情，关闭时也会禁止抓取各自的筛选页 |
| `taxonomies`、`collections` | 分别控制标签与分类、合集与章节 |
| `friends`、`about`、`equipment`、`music`、`wechat` | 分别控制友链、关于、装备、音乐和公众号页面 |
| `index_friends` | 默认关闭，保留友链页允许抓取但要求不收录、不跟踪链接的行为。允许抓取后可单独开启收录 |

在 Studio 的「页面 → 内容属性」中关闭「允许抓取本页」，可单独排除当前语言的某一页，对应 frontmatter 的 `extra.allow_crawling = false`。单页开关不能覆盖全站或页面类型的禁令。主题根据实际生成的网址写入规则，包括自定义路径和别名。

禁止抓取的页面会从 `/sitemap.xml` 移除，页面同时声明 `noindex,nofollow`。已被禁止抓取的爬虫可能无法读取该声明，因此不能保证已收录的网址立即消失。页面仍可公开访问，首页、混合列表和订阅仍可展示相关内容。请勿用抓取许可保护私密内容。

## 装备卡片图片

在博客自己的 `src/assets/equipments/` 中，每件装备放一张 JPEG、PNG、WebP 或 AVIF 源图。使用 `siteRoot` 时，此目录与 `data.toml` 位于同一个站点根目录下。在 `layout = "equipment"` 页面的设备清单中，沿用 `img` 字段，填写相对站点根目录的路径，开头省略 `/`。

```toml
# data.toml
[[equipment.groups]]
name = "随身设备"

[[equipment.groups.items]]
name = "iPhone 16 Pro Max"
img = "src/assets/equipments/iphone16pm.webp"
```

运行 `npm run dev` 或 `npm run build` 时，Astro 为卡片生成 AVIF 和 WebP。浏览器优先加载 AVIF，并可回退到 WebP。多语言站点若在 `data.<语言>.toml` 中覆盖了设备分组，也需更新对应条目。

在 Studio 的「页面 → 装备页 → 页面设置 → 设备清单」选择或上传图片，再保存设置。上传的源图进入博客的 `src/assets/equipments/`，设备清单保存相对于站点根目录的源图路径。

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

导航内容写在站点的 `data.toml`，不是 `config.toml`。以下示例将时间线放入动态的子菜单；请修改已有 `menu.nav_menu` 列表，不要直接追加一份重复菜单：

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

`data.zh-CN.toml` 可用相同结构填写中文名称与 `/zh-CN/articles/` 等地址（以 English 为默认语言的 Starter 为例）。语言文件中的 `menu.nav_menu` 会替换整个列表，应保留该语言所需的全部菜单。导航链接不会创建页面：独立关于页仍需对应内容，目录列表仍需 `_index.md`。保留 Starter 的 `content/threads/_index.md` 和 `content/timeline/_index.md` 及所需译文，主题根据其中的布局生成聚合页面。

主题保留 ClientRouter、首次加载与导航 loading、中等/移动宽度布局、深浅色与语言持久化。中等宽度收纳到“更多”的菜单在 **`config.toml`** 配置：

```toml
[extra.nav]
compact_paths = ["/about", "/zh-CN/about"]
```

这里填写菜单原始 `href` 去掉尾斜杠后的值；若菜单显式带语言前缀，此列表也要包含该前缀。默认值是 `["/friends", "/about"]`，设为 `[]` 可取消收纳。首页沿用原版导航，宽度不足时将菜单整体收进右侧抽屉。

桌面与移动导航共用 `menu.nav_menu`。启用动态功能后，未配置的 `/threads/`、`/timeline/` 入口默认插入第一个菜单之后；如果任意层级的菜单已显式配置对应地址（含语言前缀及有无尾斜杠），则不再重复插入该入口。可将时间线放在动态菜单的子项中。移动导航的无子项菜单直接跳转，有子项菜单使用原生折叠控件；设置了 `href` 的分组在展开后提供主链接，紧凑导航的“更多”分组同样保留主链接。

## 首页推荐

`config.toml` 的 `[extra.top]` 中 `recent_top = true` 显示首页横幅与推荐区。启用动态时，推荐文章在左侧轮播，右侧默认收起时显示最近 3 条公开动态，展开后最多显示 8 条。时间轴、日期和话题的颜色随当前轮播封面变化。桌面作者卡沿用原组件，只同步封面配色；首页手机视图隐藏名片。主题在构建时读取本地封面的主色，首屏直接使用第一张封面的配色。外站封面可在文章的 `[extra]` 或自定义链接的 `[post.today_recommend]` 中填写 `cover_color = "#8c5734"`。无法读取封面且未指定颜色时沿用主题色。关闭动态时保留原横幅及 `extra.top.banner_left.category_groups` 分类入口。文章推荐读取 `data.toml` 的 `post.recommend_posts`，今日推荐读取 `post.today_recommend`。可以在语言配置和 `data.<语言>.toml` 中覆盖相应设置。

`extra.top.banner_right.recommend_post.max_posts` 控制推荐文章数，最多显示 6 篇。设为 `0` 可关闭文章推荐列表，今日推荐仍由 `extra.top.banner_right.today_recommend.enable` 单独控制。

在动态区向下滚动或点击「下滑展开」后，当前封面和配色保持不变，轮播控件隐藏。桌面端在封面下方排列最多 4 篇其他推荐文章，手机端仅展开动态。动态列表或页面回到顶部时自动收起，轮播恢复。列表底部的「查看更多」打开完整动态列表。

## 动态与订阅

`config.toml` 的 `[extra.activity]` 下 `enable = true` 启用动态与话题；主题默认启用。首页第一页按有效更新时间展示最近的公开动态。点击日期时间或正文会在新标签页打开详情。「更多」打开完整列表；开启评论的条目链接到各自的评论区，内容溢出时底部淡出。关闭动态功能后，动态与话题内容不会进入公开查询，自动动态导航入口也不再添加。手写导航不会因此自动删除，请同步检查菜单。

在 Studio 的「页面与布局 → 动态页面 → 首页动态」中可以按语言设置是否禁止展开、显示数量和正文行数。以下是默认值，已有站点无需修改。若已有 `[extra.activity]`，把需要调整的字段添加到原表即可。

```toml
[extra.activity]
home_disable_expansion = false
home_thread_count = 3
home_expanded_count = 8
home_first_lines = 6
home_other_lines = 3
```

开启「禁止展开首页动态」即设置 `home_disable_expansion = true`。即使动态溢出或有其他推荐文章，桌面端和手机端也始终保持收起，滚动手势直接滚动页面。轮播和「更多」链接照常可用。关闭开关后恢复按内容自动判断是否可展开。

`home_expanded_count` 是首页构建时取出的公开动态总数上限，须为正整数，缺省或无效时取 8。`home_thread_count` 控制收起时的显示数量，设为 `0` 时仅受展开条数和可用高度限制。

正文行数设为 `0` 时不限行数。默认首条显示六行完整正文，第七行渐隐。其余条目显示三行，第四行渐隐。话题显示在正文下方，评论图标位于日期行最右侧。

在 Studio 的「页面与布局 → 动态页面 → 页面说明」可按内容语言编辑三个页面的说明。配置对应 `extra.activity.threads_intro`、`extra.activity.topics_intro` 和 `extra.activity.timeline_intro`。其他语言可在 `[extra.locale.<语言>.activity]` 覆盖，留空使用该语言的主题默认文案。

推荐由 Studio 创建 UUID 和译文；手工维护时可参考 Starter 的 `content/threads/`。例如 `content/threads/11111111-2222-4333-8444-555555555555/index.md`：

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

每条新动态使用不同 UUID；目录、`extra.id` 与详情 `path` 保持一致。译文放在同目录 `index.zh-CN.md`，保留相同 `extra.id`，显式 `path` 改为 `zh-CN/threads/<UUID>`（默认语言不是中文时）。列表目录使用 `layout = "threads"`，详情使用 `layout = "thread"`，不要混用。

`extra.references[].path` 是相对 `content/` 的 Markdown 源路径，不是 `/articles/welcome/` 这样的网址。内部引用支持 `articles/` 和非 `collections/album/` 的系列内容，不支持 `_index.md`；解析时优先当前语言，再回退到默认语言与其他公开译文。草稿和未来内容不会通过引用公开。

开启动态后，文章和合集章节的文末会自动列出引用它的公开动态。只需在动态中维护 `extra.references`。主题在构建时按实际引用的语言版本建立双向索引，同一条动态的译文指向同一篇文章时只计一次，优先显示与文章同语言的版本。外链和正文中的普通链接不会产生反向引用。

文末按发布时间从新到旧显示前三条动态。每条动态省略当前文章，按原顺序列出另外两篇引用，其余引用和动态可分别展开。没有公开引用时隐藏整个区块。

首页最近动态、动态列表、时间线和文章末尾的引用卡片等宽排列，长标题在一行末尾显示省略号。桌面端将鼠标悬停在引用上或用键盘聚焦时，完整标题、文章信息和简介会在引用旁浮出。简介最多显示三行，超出部分以省略号表示。点击引用直接打开文章。手机端点击引用打开弹窗，可查看完整简介，选择「阅读全文」进入文章。外链仅显示已有的标题和目标网址。按 Esc 可关闭预览。禁用 JavaScript 时，引用仍可作为普通链接打开。

`/threads/` 展示动态，`/timeline/` 汇合文章与动态。在 `config.toml` 第一个表头之前写入 `generate_feeds = true` 即可开启站点订阅。Demo 和 Starter 已开启。

| 默认语言地址 | 收录内容 |
| --- | --- |
| `/rss.xml`、`/atom.xml` | 两种格式的综合订阅，按发布时间倒序收录相同的文章、动态和有日期的合集章节。任选其一即可 |
| `/timeline.xml` | 与 `/rss.xml` 收录相同的条目，始终提供全文 |
| `/articles.xml` | 文章和有日期的合集章节 |
| `/threads.xml` | 只收录动态，提供全文 |
| `<合集网址>/rss.xml` | 当前合集及子目录中有日期的公开条目；可从合集详情页订阅 |

页脚的「订阅」优先打开当前语言的订阅页，缺少订阅页时直接打开该语言已生成的订阅。Demo 的订阅页使用 `{{ subscribe_list() }}`，列出当前语言已启用的综合、文章和动态订阅。动态中的文章引用会附上标题和链接，退出收录的站内文章也会从订阅中的引用卡片省略。

各语言有独立地址，例如 `/zh-CN/articles.xml`。RSS 和 Atom 在 XML 中用 `hreflang` 链接同一订阅已生成的其他语言版本。合集使用对应译本的网址，标签和分类使用当前语言的显示名称。显式设置的 `feed_filenames` 决定生成哪些文件；语言表可以覆盖 `generate_feeds` 和 `feed_filenames`。合集详情（`collection-detail`）默认随当前语言的 `rss.xml` 启用。显式启用合集订阅时，详情页会列出可供阅读器发现的格式；仅配置 Atom 时，页面订阅按钮直接打开合集 Atom。单个合集可在其 `_index.md` 顶层设置 `generate_feeds = false` 关闭。启用订阅的标签和分类只收录属于该词条的内容；阅读器可从词条页及其分页发现对应订阅。

Studio 的合集属性提供「生成合集订阅」，可选择跟随主题默认设置、启用或停用。文章、普通页面和合集章节在「内容属性」、动态在「更多选项」中提供「加入 RSS 和 Atom 订阅」，默认开启。普通独立页面即使填写了日期也不会进入全站综合订阅，仍可参与所在目录显式启用的订阅。手工编辑时，在对应语言文件的 frontmatter 中设置：

```toml
[extra]
in_feed = false
```

关闭后，该版本会从所有 RSS 和 Atom 订阅移除，页面仍按原有发布设置展示。草稿、隐藏条目、未来发布和无日期内容不会进入订阅。`feed_limit` 按每个订阅单独截取最新条目。Atom 的频道更新时间使用本次生成时间，条目仍保留自身的更新时间。已被阅读器缓存的副本由阅读器管理。

文章可以用 `<!-- more -->` 指定摘要结束位置，未设置时优先使用文章简介。综合 RSS 和 Atom 共用 `extra.feed.full_content_in_feed` 开关，启用后会在摘要外附上全文。无标题条目从分隔符前提取标题。行内代码和代码块中的示例会原样保留。页面向阅读器推荐订阅时，在同一范围内依次优先选择已启用的 `rss.xml`、`timeline.xml`、`atom.xml`，其余格式按配置顺序排列。

### 动态标题与作者

在 Studio 的「动态页面 → 动态订阅标题」中选择语言和预设，也可以在订阅页的「订阅入口」修改同一组配置。预设会填入前缀和总长度，两个值都可以继续编辑。标题预览和可展开的摘要预览都按当前内容语言计数。

| 预设 | 中文前缀 | 标题总长度 |
| --- | --- | --- |
| 正文开头（默认） | 无 | 30 |
| 作者说 | `作者说：` | 30 |
| 动态标签 | `【动态】` | 40 |
| 较长摘要 | 无 | 70 |

标题总长度包含前缀。手写的 `title` 优先使用，只有自动生成的标题和摘要在超出上限时才会追加 `…`，省略号不占用额度。

- 英文（含 `en-US`、`en-GB` 等）按单词计数，空格和标点不占词数。默认标题最多 30 个词，前缀 `Author says: ` 占 2 个词，正文还可显示 28 个词。摘要最多 70 个词。
- 中文和其他语言沿用字符计数，空格和标点计入总长度，组合表情按一个字符计算。默认标题最多 30 个字符，前缀「作者说：」占 4 个字符，正文还可显示 26 个字符。摘要最多 70 个字符。

手工编辑 `config.toml` 时，在 `[extra.feed]` 下填写这两个字段。其他语言可以在对应的 `[extra.locale.zh-CN.feed]` 等表中覆盖。

```toml
[extra.feed]
thread_title_prefix = "作者说："
thread_title_length = 30
```

`/rss.xml`、`/atom.xml`、`/threads.xml` 和 `/timeline.xml` 共用动态标题规则。动态条目的纯文本摘要写入 RSS 的 `atom:summary` 和 Atom 的 `summary`，不含前缀或引用链接。RSS 动态条目省略 `description`，只读取该字段的阅读器可能不显示摘要。带格式的内容和引用链接仍放在 RSS 的 `content:encoded` 和 Atom 的 `content` 中。动态含有 `<!-- more -->` 且未开启全文时，综合订阅只从分隔符前取内容和摘要。

纯图片动态可用图片的替代文本作为标题。没有可读文字时，先取第一条允许订阅的文章引用标题。没有可用引用时，就用「动态」和站点时区的发布时间，例如「动态 2026-01-01 16:00:00」。

RSS 频道用 `dc:creator` 标注站点的 `author`，动态频道优先用 `extra.site.author.avatar` 作为图标。每条内容优先使用 frontmatter 顶层的 `authors` 数组，未填写时使用站点作者。Atom 用 `author` 元素提供署名。
