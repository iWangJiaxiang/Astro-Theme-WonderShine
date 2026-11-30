# WonderShine 官网与文档

这是主题仓库的私有 Astro workspace，不是博客模板。仓库根目录的 Demo、Starter 和 npm 发行包不依赖它。

## 构建与配置

远程 CI 使用现有 lock 安装依赖，再执行 `npm run build:site`，静态产物在 `apps/site/dist/`。网站不需要 SSR 或 Studio 服务。

| 构建环境变量 | 含义 |
| --- | --- |
| `SITE_ORIGIN` | 部署的实际 origin，如 `https://docs.example.org`；未指定时不生成指向猜测域名的 canonical 和 hreflang。 |
| `SITE_BASE` | 部署路径，默认 `/`；可用 `/preview/` 验证子目录部署。 |
| `SITE_DEMO_URL` | 可选的线上示例 HTTPS 地址。未配置时展示仓库已有的示例截图并链接至 Demo 源码，不将示例配置里的占位域名当作在线 Demo。 |
| `SITE_I18N_FIXTURE` | 仅 CI 的第二语言构建设为 `1`，验证 `/en/` 和部分文档译文。公开部署不得启用。 |

## 内容约定

- `src/lib/i18n.ts` 管理站点语言与链接；界面文案在对应词典中，简体中文使用根路径而不加语言前缀。
- 官网截图、标志和示例封面来自仓库内的虚构 Demo。更新这些素材不需要复制二进制文件到本站。
- 作者文档复用仓库 `docs/` 下的 Markdown。只有已登记、已发布的语言版本才生成路由、语言切换与搜索结果。
- 新增公开语言时，在 `src/lib/i18n.ts` 注册界面词典与语言，在 `src/docs/messages.ts` 提供文档标签，在 `src/docs/catalog.ts` 的 `publishedEntries` 中将译文关联到原指南 ID。官网按实际译文生成指南链接；缺译时标注原文语言。不要通过开启测试 fixture 发布语言。
- 更换 host/base 后应在远程预览中检查深链、素材、文档锚点与窄屏布局。站点构建和公开部署是不同步骤。
