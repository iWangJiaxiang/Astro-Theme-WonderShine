# 从 Zola 主题迁移到 Astro WonderShine

迁移工具在新目录转换 Zola 版 WonderShine 的内容，旧站保持不变。其他 Zola 主题的模板、配置和 shortcode 需自行适配。

## 1. 先确认迁移范围

| 旧站内容 | 新站处理 |
| --- | --- |
| `content/**/*.md` | 保留目录与正文，转换 TOML frontmatter 中的布局字段 |
| `config.toml` | 保留站点设置，删除 `theme`、`compile_sass`、`build_search_index`、`minify_html` |
| `data.toml`、`data.<语言>.toml` | 复制到新站根目录。旧站缺少 `data.toml` 时生成空文件，供 Studio 打开 |
| `static/` | 复制为 `public/` |
| 手工维护的 `public/` | 合并到新站 `public/`，同名文件覆盖从 `static/` 复制的版本 |
| 文章同目录图片 | 随内容目录一起复制 |
| `template = "page/post.html"` | 转为 `layout = "post"` |
| `page_template` | 转为 `child_layout`，用于目录下的子内容 |
| `.git`、主题 submodule、隐藏状态、symlink、旧后台资源 | 不导入。`static/`、`public/` 下的 `admin/` 与 `admin-sveltia/` 会排除 |
| 自定义 Tera 模板、Sass、部署脚本、凭据 | 不转换，按新主题能力单独适配 |

工具要求站点具有 `config.toml` 和 `content/`，Markdown 使用 `+++` 包围的 TOML frontmatter。已有 `layout` 或 `child_layout` 时优先保留新字段，随后移除旧字段。

**检查旧站的 `public/`。** 如果它是 Zola 构建产物，先复制旧站，在副本中移除该目录。否则旧 HTML 和脚本会覆盖同名静态资源。

迁移前记录正式域名、默认语言、历史 URL、评论标识、搜索配置和托管规则，供切换前核对。

## 2. 准备主题包与新目录

依赖 Node.js **22.23.4+** 和 npm。以下命令在主题源码根目录执行，适用于 Bash 和 Zsh。

```sh
export WONDERSHINE_SOURCE="$PWD"
export ZOLA_SITE="$HOME/Sites/my-zola-blog"
export BLOG_SITE="$HOME/Sites/my-astro-blog"

npm ci
mkdir -p temp/theme-pack
npm pack ./packages/theme --pack-destination temp/theme-pack
export THEME_VERSION="$(node -p "require('./packages/theme/package.json').version")"
export THEME_ARCHIVE="$WONDERSHINE_SOURCE/temp/theme-pack/wondershine-theme-$THEME_VERSION.tgz"
```

`--theme` 只接受本地 tgz 路径。迁移后可[切换到 npm 版本](upgrading.md)。

`ZOLA_SITE` 指向旧站或迁移副本。`BLOG_SITE` 必须位于旧站之外，且目标目录尚不存在。

```sh
mkdir -p "$(dirname "$BLOG_SITE")"
npm run migrate:site -- \
  --source "$ZOLA_SITE" \
  --destination "$BLOG_SITE" \
  --theme "$THEME_ARCHIVE"
```

迁移不保留 Git 历史。失败时目标目录可能已部分写入，重试需换新目录。

### 保留历史标题锚点

旧文章的标题 ID 有变化时，在首次迁移命令中加 `--heading-aliases`。

```sh
npm run migrate:site -- \
  --source "$ZOLA_SITE" \
  --destination "$BLOG_SITE" \
  --theme "$THEME_ARCHIVE" \
  --heading-aliases /absolute/path/to/heading-aliases.json
```

JSON 按文章路径分组，键为新标题 ID，值为旧 ID。

```json
{
  "/articles/example/": {
    "new-heading-id": "historical-heading-id"
  }
}
```

工具将映射写入 `compatibility/heading-aliases.json`。已迁移的站点可直接补充此文件后重建。

## 3. 安装并预览新站

主题包位于新站的 `vendor/` 目录，`package.json` 通过相对路径引用。

```sh
cd "$BLOG_SITE"
npm install
npm run build
npm run preview -- --host 127.0.0.1 --port 4325
```

预览地址为 `http://127.0.0.1:4325/`。新站构建产物是 `dist/`，`public/` 存放源文件，不能按旧规则清理。

将 `vendor/`、`package.json` 和 `package-lock.json` 一起纳入版本控制。迁移工具只生成 `dev`、`build`、`preview` 三个脚本。需要[自动检查](blog-ci.md)时，另行安装与主题同版本的 CLI。

## 4. 检查需要手工适配的部分

### 模板、样式与 shortcode

Astro Integration 提供路由和组件，不运行 Tera，也不支持按旧路径覆盖模板。

- 先用内置 `layout` 对应旧页面。支持的布局见 [配置与内容格式](configuration.md)。
- 自定义 CSS 放在 `public/css/custom.css`。旧 Sass 需自行编译并核对选择器。
- 内置 shortcode 仅支持 `image` 和 `subscribe_list`，其他 shortcode 需单独移植。
- 自定义布局需要使用主题导出的 Astro 组件或自行编写 Astro 页面，再检查路由是否冲突。

### 多语言、动态与分类

迁移时保留旧 `default_language`、`languages`、文件语言后缀和 `data.<语言>.toml`。默认语言的 `index.md` 与译文 `index.en.md` 属于同一组内容，不能仅改站点默认语言而不调整文件。

动态使用 `content/threads/<ID>/index.md`，列表和详情分别为 `/threads/` 和 `/threads/<ID>/`，对应布局 `threads` 和 `thread`。订阅地址为 `/threads.xml`，译文加语言前缀。Studio 新建动态使用 UUID，保存和翻译时不生成旧路径别名，也不保留 `extra.comment_path`。已上线的 `/notes/` 或 `/thread/` 链接需自行处理。

标签和分类沿用 `taxonomies.tags` 和 `taxonomies.categories`。系列和专辑不会转成话题。核对站内引用、译文回退和章节链接。

### URL、资源与外部服务

核对 `base_url`、`slug`、`path` 和 `aliases`，重点检查以下项目。

- 默认语言和译文首页、文章、独立页面、动态、标签、分类和系列。
- 旧 `.html` 别名、带或不带尾斜杠的链接、标题锚点。
- 同目录图片、`/uploads/`、站点 Logo、字体、自定义 CSS。
- [订阅和抓取规则](reader-access.md#核对发布结果)、sitemap 和 canonical 地址。
- 评论系统的页面标识是否仍匹配，旧评论是否能加载。

检查 `config.toml` 和 `data*.toml` 中的旧服务地址，移除误写的私钥。Studio 需重新配置服务端环境变量、Git 令牌、后台密码和 AI 密钥。

搜索支持 Meilisearch 和 Algolia，迁移不生成 Pagefind 索引。评论、统计、音乐、搜索和远程图片需在新域名下验证。

### 托管规则

根目录的 `_headers`、`_redirects`、CI、域名绑定和部署脚本需手动迁移。检查资源目录里随文件复制过来的 CSP、缓存和重写规则。

托管平台使用 `npm ci` 安装依赖，执行 `npm run build`，发布 `dist/`。

<a id="5-接入新创作中心"></a>

## 5. 连接 Studio 编辑器

按[本地连接指南](getting-started.md#5-连接-studio-编辑器)设置 `STUDIO_SITE_ROOT`，指向新站。Setup 不覆盖已有 `.env`，复用环境时核对 Git 模式配置。旧站账号密码不会导入。

在新站的 `data.toml` 中[配置导航](configuration.md#导航配置)。

保存测试草稿后，检查新站文件、图片路径、`layout`、翻译关系和 AI 校对状态。旧站目录应保持不变。

App 通过本地 Git 仓库或 HTTPS 远程仓库连接新站，详见 [Studio 客户端](studio-apps.md)和[工作区说明](studio-workspaces.md)。

## 6. 切换上线与回退

新仓库的 `.gitignore` 应排除 `.env*`、`.state/`、`.studio-history/`、`.studio-write-lock/` 和构建缓存，保留 `.env.example` 和主题包。

生产预览通过后切换部署来源。保留旧站源码、产物和托管配置，回退时重新发布旧产物或切回旧仓库。

切换期间只在一个站点编辑。回退前单独转移 Astro 站点新增的稿件。

## 常见问题

| 现象 | 检查方向 |
| --- | --- |
| 目标目录已存在 | 选择新的目标目录，迁移工具不会覆盖已有目录 |
| TOML/frontmatter 解析失败 | 检查 `+++`、TOML 语法和旧文件编码，在副本中修正后重试 |
| 安装时找不到主题包 | 确认 `vendor/*.tgz` 存在，`package.json` 使用相对 `file:vendor/...` |
| 首页出现旧版 HTML 或脚本 | 检查是否把旧 Zola 生成的 `public/` 当作资源导入 |
| 译文或语言首页缺失 | 检查语言配置、内容后缀和对应 `_index.<语言>.md` |
| Studio 提示路径错误或显示旧内容 | 核对实际加载的 `.env`、`STUDIO_SITE_ROOT` 和遗留 Git 模式变量 |
| 保存后线上没有变化 | 检查是否已同步内容、重新构建并发布 `dist/` |

主题仓库的迁移回归覆盖布局转换、资源复制、标题锚点、旧文件保护和 Studio 写入。

```sh
npx tsx --test tests/migration.test.ts
```
