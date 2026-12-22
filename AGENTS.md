# WonderShine

WonderShine 是一个 Astro 静态博客主题，配有独立的创作工具 WonderShine Studio。站点用 Markdown 保存文章和动态，用 TOML 保存配置。

- `packages/theme/` 包含 `@wondershine/theme`，负责生成博客的静态页面、路由和样式。
- `apps/studio/` 包含 WonderShine Studio，用于编辑和保存站点内容，支持 Web、桌面和移动端。
- `examples/demo/` 是主题演示站。`examples/starter/` 是新建博客的最小模板。

从用户要完成的操作出发，沿调用链确认影响范围。涉及站点内容或配置时，同时核对 Studio 写出的格式和主题读取的方式，兼顾已有站点。优先复用现有实现，保留可读的命名和控制流。

项目构建、测试、打包与原生验收交给远程 CI。按改动范围查看 `.github/workflows/` 中的触发条件和对应提交的检查结果，明确哪些行为仍待验证。

仓库中的界面文案、示例、文档和生成文本禁止使用中点字符（U+00B7）。信息分组优先用布局和间距，必要时使用符合语境的标点。不要改写用户创作的正文。
