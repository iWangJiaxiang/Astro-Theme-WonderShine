# 从 Zola 迁移到 Astro

迁移工具会把 Zola 版 WonderShine 博客转换为 Astro 站点，并将结果写入新目录。迁移期间旧站可以继续运行。使用其他 Zola 主题的博客需要单独适配模板、配置和 shortcode。

**迁移前请检查旧站的 `public/` 目录。** Zola 通常把构建生成的网页写入 `public/`，而 Astro 会把这个目录中的文件当作静态资源直接复制到新站。如果里面存放的是构建产物，建议复制一份旧站，从副本中移除 `public/` 后再迁移，以免旧网页和脚本覆盖新站的同名文件。

## 1. 先确认迁移范围

| 旧站内容 | 新站处理 |
| --- | --- |
| `content/**/*.md` | 保留目录与正文，转换 TOML frontmatter 中的布局字段 |
| `config.toml` | 保留站点设置，删除 `theme`、`compile_sass`、`build_search_index`、`minify_html` |
| `data.toml`、`data.<语言>.toml` | 复制到新站根目录。旧站缺少 `data.toml` 时生成空文件，供 Studio 打开 |
| `static/` | 复制为 `public/` |
| 手工维护的 `public/` | 合并到新站 `public/`，同名文件覆盖从 `static/` 复制的版本 |
| `src/assets/equipments/` | 按原路径复制装备图片，支持 JPEG、PNG、WebP 和 AVIF。已迁移的站点可将缺失的图片从旧站补到同一目录 |
| 文章同目录图片 | 随内容目录一起复制 |
| `template = "page/post.html"` | 转为 `layout = "post"` |
| `page_template` | 转为 `child_layout`，用于目录下的子内容 |
| `.git`、主题 submodule、隐藏状态、symlink、旧后台资源 | 不导入。`static/`、`public/` 下的 `admin/` 与 `admin-sveltia/` 会排除 |
| 自定义 Tera 模板、Sass、部署脚本、凭据 | 不转换，按新主题能力单独适配 |

旧站根目录必须包含 `config.toml` 和 `content/`。Markdown 文件开头的两个 `+++` 之间应为 TOML 格式的元数据。文件中已有 `layout` 或 `child_layout` 时，迁移工具会保留这些字段并移除对应的旧字段。

迁移前记下正式域名、默认语言、历史网址、评论标识、搜索配置和托管规则，切换时逐项核对。

## 2. 准备主题包与新目录

需要 Node.js **22.23.4+** 和 npm。把 `ZOLA_SITE` 和 `BLOG_SITE` 换成实际路径，在 WonderShine 源码根目录用 Bash 或 Zsh 运行以下命令。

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

`--theme` 只接受本地 `.tgz` 文件。迁移后可以[切换到 npm 版本](upgrading.md)。

`ZOLA_SITE` 指向旧站或它的副本。迁移工具会在 `BLOG_SITE` 指定的位置创建新目录，因此要选择一个位于旧站目录之外、尚不存在的路径。

```sh
mkdir -p "$(dirname "$BLOG_SITE")"
npm run migrate:site -- \
  --source "$ZOLA_SITE" \
  --destination "$BLOG_SITE" \
  --theme "$THEME_ARCHIVE"
```

新站不会继承旧站的 Git 历史。迁移中断后，目标目录中可能已经有部分文件，重试时请换一个新目录。

### 保留历史标题锚点

如果文章迁移后标题 ID 有变化，可以在首次迁移时用 `--heading-aliases` 保留旧链接。

```sh
npm run migrate:site -- \
  --source "$ZOLA_SITE" \
  --destination "$BLOG_SITE" \
  --theme "$THEME_ARCHIVE" \
  --heading-aliases /absolute/path/to/heading-aliases.json
```

JSON 按文章路径分组。每个键是新标题 ID，值是对应的旧 ID。

```json
{
  "/articles/example/": {
    "new-heading-id": "historical-heading-id"
  }
}
```

工具将映射写入 `compatibility/heading-aliases.json`。已迁移的站点可直接补充此文件后重建。

文章改址时请保留原网址作为别名。若后来新增的小标题恰好使用了旧书签的 ID，从原网址打开书签时，浏览器会按迁移映射跳到原来的段落。从新网址分享的小标题链接则指向新增的段落。这一跳转需要启用 JavaScript。

## 3. 安装并预览新站

主题包位于新站的 `vendor/` 目录，`package.json` 通过相对路径引用。

```sh
cd "$BLOG_SITE"
npm install
npm run build
npm run preview -- --host 127.0.0.1 --port 4325
```

新站的预览地址是 `http://127.0.0.1:4325/`。Astro 将构建结果写入 `dist/`。**新站的 `public/` 存放源文件，请勿沿用 Zola 的清理脚本删除这个目录。**

把 `vendor/`、`package.json` 和 `package-lock.json` 一起提交到新仓库。迁移工具只生成 `dev`、`build` 和 `preview` 三个脚本。要[自动检查博客](blog-ci.md)，还需安装与主题同版本的 CLI。

## 4. 检查需要手工适配的部分

### 模板、样式与 shortcode

WonderShine 通过 Astro 集成提供路由和组件。Astro 不运行 Tera，也不支持沿用 Zola 的路径覆盖模板。

- 对照[配置与内容格式](configuration.md)，为旧页面选择内置 `layout`。需要自定义布局时，可以使用主题导出的 Astro 组件，也可以自己写 Astro 页面，但要检查路由冲突。
- 自定义 CSS 放在 `public/css/custom.css`。旧 Sass 需要先编译，再核对选择器。
- 主题只内置了 `image` 和 `subscribe_list`，其他 shortcode 需要单独移植。

### 多语言、动态与分类

迁移工具会保留 `default_language`、`languages`、文件的语言后缀和 `data.<语言>.toml`。例如，默认语言为中文时，`index.md` 和 `index.en.md` 分别对应同一篇文章的中文原文和英文译文。更换默认语言时也要调整文件名。

动态保存在 `content/threads/<ID>/index.md`。列表页 `/threads/` 使用 `threads` 布局，详情页 `/threads/<ID>/` 使用 `thread` 布局。订阅地址是 `/threads.xml`，其他语言的地址加上语言前缀。

Studio 新建动态时使用 UUID。保存或翻译时，Studio 不会为旧路径生成别名，也不会保留 `extra.comment_path`。如果旧站曾用过 `/notes/` 或 `/thread/`，需要为这些地址另设重定向。

迁移后，标签和分类仍然使用 `taxonomies.tags` 和 `taxonomies.categories`，系列和专辑也会保留原有的组织方式，不会转成话题。请核对站内引用、译文回退和章节链接。

### URL、资源与外部服务

核对 `base_url`、`slug`、`path` 和 `aliases` 后，用迁移前记录的网址检查新站。

- 默认语言和译文首页、文章、独立页面、动态、标签、分类和系列。
- 旧 `.html` 别名、带或不带尾斜杠的链接、标题锚点。
- 同目录图片、`/uploads/`、站点 Logo、字体、自定义 CSS。
- [订阅和抓取规则](reader-access.md#核对发布结果)、sitemap 和 canonical 地址。
- 评论系统的页面标识是否仍匹配，旧评论是否能加载。

检查 `config.toml` 和 `data*.toml` 中的旧服务地址，移除误写的私钥。Studio 的服务端环境变量、Git 令牌、后台密码和 AI 密钥需要重新配置。

搜索支持 Meilisearch 和 Algolia，迁移不生成 Pagefind 索引。评论、统计、音乐、搜索和远程图片需在新域名下验证。

### 托管规则

手动迁移根目录的 `_headers`、`_redirects`、CI 配置、域名绑定和部署脚本。还要检查资源目录中一同复制过来的 CSP、缓存和重写规则。

托管平台使用 `npm ci` 安装依赖，执行 `npm run build`，发布 `dist/`。

<a id="5-接入新创作中心"></a>

## 5. 连接 Studio 编辑器

按[本地连接指南](getting-started.md#连接-studio-编辑器)把 `STUDIO_SITE_ROOT` 指向新站，在新站的 `data.toml` 中[配置导航](configuration.md#导航配置)。设置向导不会覆盖已有的 `.env`，沿用旧环境时需要检查 Git 模式的配置。旧站的账号和密码不会自动导入。

保存测试草稿后，检查新站文件、图片路径、`layout`、翻译关系和 AI 校对状态。旧站目录应保持不变。

App 通过本地 Git 仓库或 HTTPS 远程仓库连接新站，详见 [Studio 客户端](studio-apps.md)和[工作区说明](studio-workspaces.md)。

## 6. 切换上线与回退

新仓库的 `.gitignore` 应排除 `.env*`、`.state/`、`.studio-history/`、`.studio-write-lock/` 和构建缓存，保留 `.env.example` 和主题包。

确认预览正常后，把部署来源切换到新仓库。保留旧站的源码、构建结果和托管配置，以便回退。

切换期间只在一个站点编辑内容。需要回退时，先把 Astro 站点新增的稿件转移到旧站，再重新发布旧站的构建结果或切回旧仓库。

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

主题仓库的迁移测试覆盖布局转换、资源复制、标题锚点、旧文件保护和 Studio 写入。

```sh
npx tsx --test tests/migration.test.ts
```
