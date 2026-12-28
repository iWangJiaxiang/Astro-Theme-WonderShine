# 渠道推广与短链

博客本身提供跳转。Studio 负责生成链接、下载二维码和维护设置。两者都可以在关闭 Umami 和自定义统计时使用，无需新增短链服务或数据库。

## 在 Studio 分发链接

先将站点地址 `base_url` 设置为博客的正式域名。从桌面侧栏或手机「更多」打开「推广与短链」，切到「投放渠道」，设置渠道名称、渠道码、流量来源和媒介。首次使用提供微信公众号、小红书、知乎和 B站，可自行调整。

- **推广文章**。在「文章」列表中编辑已发布的文章，从「发布设置」打开「分享与推广」。手机上先切换到「属性」。选择渠道，按需填写活动和自定义参数，复制推广链接或下载 PNG。使用文章原有公开路径，参数只用于这次分享。还可以直接复制干净的原文链接。
- **推广外部链接**。切回「外站短链」，点击「新建短链」，填写名称并粘贴完整的 HTTPS 目标网址。Studio 会自动生成短码，首次保存前可以修改。按需要选择参数模式和投放渠道，核对跳转目标，复制短链或生成二维码。保存并发布博客后再对外投放。
- **修改已经分发的短链**。在列表里搜索名称、短码或网址，更新活动或目标，保存后随博客发布。Studio 会锁定已保存的短码。停用后对应路由不再生成，重新启用可恢复。点击列表中的记录进入详情，选择渠道、复制或生成二维码。用顶栏返回或点「返回短链列表」回到原来的筛选结果。修改或移除已使用的渠道码时，保存前会列出受影响的启用短链数量和示例入口。这个数量不代表实际投放量。取消保存后可撤销渠道修改。

短链使用保存的完整目标网址，主机名从网址中提取。访客可以使用已开放的渠道和入口参数，无法指定跳转地址。目标网址不能带用户名、密码或自定义端口，启用的短链不能跳转到本站 `/s/` 下的短链。外站短链、投放渠道、UTM 参数映射、跳转与统计共用一次保存。保存遇到错误时，Studio 会切到相应分区，定位到对应字段并提示原因。

二维码在本地生成。以短码 `mac` 和渠道码 `wx` 为例，文字链接使用 `/s/mac/wx/`，二维码使用 `/s/mac/wx/qr/`。不指定渠道时入口为 `/s/mac/` 和 `/s/mac/qr/`。复制并转发二维码里的网址仍归入二维码入口，仅凭此标记无法确认一次真实扫码。

## 设置推广参数

使用小写且稳定的来源和媒介名称，便于不同活动之间比较。相同活动跨渠道使用同一 `utm_campaign`，用 `utm_content` 区分素材和入口。

| 参数 | 用途与默认值 |
| --- | --- |
| `utm_source` | 来源平台或发布账号，默认取渠道的来源，例如 `wechat` |
| `utm_medium` | 媒介，默认取渠道的媒介，例如 `social`、`email` |
| `utm_campaign` | 活动名称，未填写时优先保留目标中已有的活动名，否则取短码或文章路径最后一段 |
| `utm_content` | 素材，默认由短码或文章路径、渠道码、`link` 或 `qr` 组成 |
| `utm_term` | 搜索关键词，可选 |
| `utm_id` | 活动 ID，可选 |
| `utm_source_platform` | 投放平台，可选 |
| `utm_creative_format` | 创意格式，可选 |
| `utm_marketing_tactic` | 推广策略，可选 |

通用链接默认使用 `shortlink` 和 `referral`。显式填写的字段优先于渠道默认值。自定义素材名可使用 `poster-{channel}-{entry}`，生成 `poster-wx-link` 和 `poster-wx-qr`。固定填写同一个素材名将合并这两种入口的素材维度。其他业务字段可在「自定义参数」添加，例如 `plan=pro`。各服务能识别的维度不同，生成字段不保证报表支持该维度。

### 映射与还原

把 `utm_source` 映射到 `src`，把 `utm_medium` 映射到 `via`。此时文章的文字链接可以是

```text
https://blog.example.com/articles/first-light/?src=wechat&via=social&utm_campaign=first-light&utm_content=first-light-wx-link
```

博客在页面初始化时为内置 Umami 还原标准参数，默认保留访客地址栏中的别名。标准名和别名同时出现时，优先使用第一个非空的标准值，再取非空别名值。重复的别名、与其他标准字段冲突的别名会在输入框下提示。其他统计脚本可以读取 `window.wondershineCampaign.url` 和 `window.wondershineCampaign.utm`，也可监听首屏和站内导航的 `wondershine:campaign` 事件。只读取地址栏的服务可以开启「在地址栏还原标准参数」，用浏览器的 `history.replaceState` 更新网址，无需再次请求页面。

每条短链独立选择参数模式。同一个域名下的活动页可以使用映射，签名下载地址可以保留原网址。

| 参数模式 | `mode` | 跳转行为 |
| --- | --- | --- |
| 标准 UTM（默认） | `standard` | 使用标准字段名，支持自定义参数和允许转发的入口参数 |
| 使用参数映射 | `mapped` | 采用「UTM 参数映射」中的别名，未映射的字段保留标准名。落地页需要识别别名 |
| 保留原网址 | `none` | 保留已有查询参数和锚点，不附加 UTM、自定义参数或入口参数。切回其他模式仍可编辑原来的参数 |

切换投放渠道只改变当前预览、复制的链接和二维码。当前标签页会按工作区和短码记住最近选择的渠道，关闭标签页后失效。每条启用的短链都会生成通用入口和各渠道入口。别名只能改变参数名，平台删除整个查询串或访客屏蔽统计脚本时仍可能丢失归因。修改映射也会影响旧文章链接的识别。

### 合并与转发

目标为 `https://app.example.com/download?id=123&utm_campaign=v1#install` 时，选择微信渠道和 `v2` 活动，标准模式下的文字链接会跳转至

```text
https://app.example.com/download?id=123&utm_campaign=v2&utm_source=wechat&utm_medium=social&utm_content=mac-wx-link#install
```

路由通过 URL API 编码和合并参数。推广字段与明确填写的自定义参数会替换目标中的同名值，其他查询项和锚点保留。使用映射的目标中，映射名不得覆盖同名业务参数。标准模式的外站可以继续使用这些业务参数，例如博客把 `utm_id` 映射为 `id` 时，标准模式仍可正常传入产品的 `id`。短链入口临时附带的参数默认不由主题转发。在「跳转与统计」填入 `id,ref` 可允许转发这些字段，目标已有值优先。不要将令牌、个人资料或密钥放入网址。静态托管商有自己的查询参数处理规则，投放前请核对实际响应。

## 统计与跳转

开启「启用短链打开事件」后，如果当前配置没有可用的统计方式，可从提示进入「访问统计」。请核对 Umami 开关、脚本地址和网站 ID（短链网站 ID 优先），或启用覆盖短链的自定义统计脚本。配置齐全后仍需部署并在统计服务中确认收到了事件。

| 场景 | 博客行为 | 可分析的数据 |
| --- | --- | --- |
| 没有统计服务 | 照常生成链接、二维码和跳转 | 博客不保存访问记录，目标站仍会收到配置的参数 |
| 文章接入 Umami | 正常发送一次带标准参数的浏览 | 在博客站点按页面、来源、媒介、活动、素材和关键词查看 |
| 默认外站跳转 | 优先返回 HTTP 302，浏览器不执行跳转页脚本 | 在目标站的统计服务查看落地访问和转化 |
| 启用打开事件且配置了统计服务 | 返回轻量跳转页，尝试上报后跳转 | 记录入口打开，无法据此判断外站已加载或完成转化 |

**按需渲染**默认返回 `302` 和 `Cache-Control: no-store`。服务器会合并允许转发的入口参数。即使启用了统计跳转页，禁用 JavaScript 的访客也能通过页面刷新指令或备用链接带上这些参数，打开事件不会上报。

**静态构建**为兼容平台生成 `_redirects` 临时跳转规则和 `_headers` 缓存规则。托管平台不支持规则、优先返回静态文件或需要选择性转发入口参数时，使用 HTML 页面和 `location.replace`。静态页面需要 JavaScript 才能读取入口参数。禁用 JavaScript 时，页面刷新指令仍会跳转到构建时生成的目标，保留已配置的推广参数。已有托管规则、缓存和重定向配额也可能影响结果。

在「站点管理」的「访问统计」配置 Umami 或第三方脚本。要统计外站短链打开次数，在「推广与短链」打开「启用短链打开事件」。只有启用 Umami 并填写有效的脚本地址和网站 ID，或给短链单独启用已填写的自定义脚本，才会使用统计跳转页。仅打开事件开关、关闭统计或留空配置时，仍优先使用 302。

HTTP 302 直接跳转，无法在入口执行网页统计脚本。使用统计跳转页时，浏览器收到 HTTP 200，脚本有约 200 毫秒的上报窗口。慢网络、拦截器和机器人预览会影响打开数据。无论上报是否成功，页面都会继续跳转。

### 在 Umami 分析

- 在博客的 UTM 报表查看 `utm_source`、`utm_medium`、`utm_campaign`、`utm_content`、`utm_term`。页面浏览上报的 URL 还包含扩展字段和业务参数。不要假设这些字段会自动成为 Umami 的原生 UTM 维度。
- 开启短链打开事件后，在事件中选择 `shortlink_open`，按 `code`、`channel`、`entry`、`target_host` 和已生成的标准 UTM 字段分析。内置脚本关闭跳转页自动浏览统计。默认沿用博客的网站 ID，另填「短链网站 ID」可把事件单独保存到另一个已配置的 Umami 站点。
- 在产品站按同一活动和素材查看落地浏览、下载或注册事件。需要产品站自行安装统计并记录对应转化。跨域报表可按活动比较，不会自动串联同一访客。不要把短链打开和落地浏览相加当作访问人数。

参阅 [Umami 的 UTM 报表](https://docs.umami.is/docs/utm)、[事件属性](https://docs.umami.is/docs/event-data) 和 [Google Analytics 网址参数](https://support.google.com/analytics/answer/10917952)。

### 接入其他统计脚本

在「网页追踪脚本」粘贴可信服务提供的完整 `<script>` 标签，支持多段脚本、HTTPS 地址和本站根路径。只有启用后才会插入公开页面。支持 Astro 客户端导航的统计服务可沿用其原有配置，其他服务可通过 `astro:page-load` 处理站内切换，注意避免重复记录首屏。

需要在跳转页执行时，还要勾选「也在短链统计页加载脚本」。可通过 `window.wondershineShortLink` 读取打开事件数据，或监听 `wondershine:shortlink`。选其中一种方式上报，避免重复。脚本以站点权限运行，请仅授权可信管理者修改，遵守访客同意和隐私要求。Studio 只编辑文本，不在编辑界面运行这段代码。

## 手动配置示例

推广配置存放在站点的 `data.toml`，所有语言共用。下例用同一个渠道推广三条短链。

```toml
[shortlinks]
channels = [
  { name = "微信公众号", code = "wx", source = "wechat", medium = "social" },
]
links = [
  { name = "下载桌面版", code = "mac", url = "https://app.example.com/download?id=123#install", mode = "standard", enabled = true, utm = { utm_campaign = "spring_launch" }, parameters = [{ key = "plan", value = "pro" }] },
  { name = "免费试用", code = "try", url = "https://app.example.com/trial", mode = "mapped", enabled = true },
  { name = "签名下载", code = "file", url = "https://app.example.com/file?signature=demo", mode = "none", enabled = true },
]
aliases = { utm_source = "src", utm_medium = "via" }
restore_url = false
track_opens = false
forward = ""
```

**已有配置升级**。先更新博客主题，再用新版 Studio 保存短链。新版主题和 Studio 优先读取每条短链的 `mode`。未填写时，按完整主机名匹配旧版 `shortlinks.sites` 中的模式，找不到时使用标准 UTM。打开旧配置不会改写文件。保存短链时，Studio 会将模式写到每条链接上，旧记录保留在原文件里。旧版主题只识别按域名配置的模式，不能区分同一域名下的多种模式。

统计配置存放在 `config.toml`，已有 Umami 时保留原配置。下面两个开关默认关闭，可单独启用。

```toml
[extra.site.analytics.umami]
enable = false
js = "https://analytics.example.com/script.js"
id = ""
shortlink_id = ""

[extra.site.analytics.custom]
enable = false
script = '''<script defer src="https://stats.example.com/tracker.js"></script>'''
shortlinks = false
```
