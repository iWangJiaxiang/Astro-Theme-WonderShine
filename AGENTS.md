# WonderShine

WonderShine 是一个 Astro 静态博客主题，配有独立的创作工具 WonderShine Studio。站点用 Markdown 保存文章和动态，用 TOML 保存配置。

- `packages/theme/` 包含 `@wondershine/theme`，负责生成博客的静态页面、路由和样式。
- `apps/studio/` 包含 WonderShine Studio，用于编辑和保存站点内容，支持 Web、桌面和移动端。
- `examples/demo/` 是主题演示站。`examples/starter/` 是新建博客的最小模板。

在远程 CI 运行项目构建、测试、打包与原生验收。
