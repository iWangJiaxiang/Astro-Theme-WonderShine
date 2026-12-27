# Studio 界面开发

沿用仓库根目录的协作约定。修改 Studio 界面前先查 [组件目录](README.md#共享组件与-storybook) 和 `stories/`，在仓库根目录用 `npm run storybook -w @wondershine/studio` 查看可交互示例。

- 先查 **Components / Directory**。正式入口和 Storybook 从 `src/components/index.ts` 导入同一实现。组件内部按相对路径直接引用同级模块，避免循环导入。新页面的标题、按钮、任务行和主菜单复用 `design/` 中的 TaskHeader、Action、TaskRow 和 StudioMenu。需要新状态时先扩展现有组件及对应 story。不要在页面里复制选择器、弹窗、保存栏或另写一套按钮样式。
- 表单、选项、发布时间、折叠区域、模态框、错误和保存逻辑沿用现有业务组件。使用现有主题变量、国际化消息和焦点管理。示例中的中文、模拟数据、演示保存状态不进入业务代码。
- 正文和页面设置共用顶栏的 `PageActions`。保存按钮和保存方式只属于当前标签，切换标签时保留未保存内容。验收时从完整 Studio 进入，核对桌面与 320 像素窄屏下已保存、未保存两种状态，确认顶栏只有一组可操作的保存控件，表单内没有重复入口。
- 变更配置时核对 `shared/settings.ts`、`shared/page-settings.ts`、`core/localized-settings.ts` 与主题读取路径。更新 `design/navigation.ts` 对应归属。共享字段只设一个主编辑入口，保留旧路径和语言覆盖语义。
- 评审页面时同时看桌面、触屏、窄屏、长文本、键盘焦点和错误恢复。交互区域被遮挡、挤压、页面横滚或保存范围不清均须修正。正式路由与能力过滤由 `design/navigation.ts` 管理。整页截图按 [视觉验收截图](README.md#视觉验收截图) 从实际 Studio 或 Design / Application 的完整工作台采集。独立组件截图要标明用途，不用于判断整页布局。Design / Studio 仅用于查阅配置归属。

## Storybook 与独立验收

- 为主要功能保留可操作的真实场景，按适用范围覆盖空配置、首次创建、已有内容编辑、输入错误与恢复、旧配置、长文本、英文及手机窄屏。复用正式页面和隔离数据，避免所有示例都预填好依赖项。示例之间隔离草稿，允许在当前示例里模拟保存、离开和重新进入。
- 可用性子代理从工作台出发，按普通用户掌握的信息独立完成任务。首次操作前不读实现和操作教程。记录找到入口的过程、重复输入、困惑、失败后能否自行修正、保存后结果是否满足目标。举例可给一个带查询参数和锚点的下载网址，要求为微信公众号生成可复用的短链和二维码。
- 另一位视觉子代理按上面的整页截图约定检查桌面、320 和 390 像素触屏、深浅色、英文与长文本。覆盖空白、编辑、错误、恢复和保存状态，核对顶栏、导航、滚动、对话框、焦点和触控，注意失焦时布局变化导致首次点击落空。
- 分别记录两位子代理的结果和证据位置。发现问题后修正，并由对应子代理复验。截图不能证明任务可完成，模拟保存也不能证明站点已写入。数据读写、发布和兼容性通过相应的远程 CI 核对。

## 组件与样式

使用标准 React 函数组件和 Hooks。通用控件复用 Radix Themes 和目录中的业务组件，跨组件外部数据使用 `useSyncExternalStore` 订阅。Studio 的设备外观由 `StudioTheme` 和 `src/styles/theme.css` 管理，界面层级样式见 `src/surfaces.css`，表单复用 `src/forms.css` 和现有字段组件。设置分组使用 `SettingsSection`，品牌标志使用 `BrandMark`。补充图标时在 `Icon.tsx` 具名导入 Lucide 图标。不要在页面内定义新的主色、按钮、取色器或开关。Storybook 工具栏可切换深浅色，改动后核对 Components / Library 中的相关状态。

编辑器先查 `src/components/design/EditorControls.tsx` 与 `Controls.tsx`，复用现有工具栏、正文与属性切换、标题摘要、文件操作、发布时间和开关。共用样式在 `design/editor.css`。扩展交互需同步更新 `stories/Editors.stories.tsx` 的正常、窄屏与异常示例。正式页面不导入 story 或演示数据。

内容列表、引用、编辑器和详情页统一使用 `design/StatusBadge.tsx` 中的 ContentStatus，其他状态使用 StatusBadge。复用 `design/status.css` 的语义色和图标。新增状态时更新 `stories/Status.stories.tsx`，核对浅色、深色、英文和 320 像素宽度。保留原生选择器的操作语义。发布标记、写入结果和浏览器备份分别判断，保存完成前不得提前把稿件标为已发布。

内容列表先看 **Lists / Studio**。使用 `design/LibraryControls.tsx` 的 LibraryHeader、LibraryList、LibraryRow 和 LibraryPagination，以及 LibraryFilters、Action 和 ContentStatus。搜索、排序和分页记忆复用 `library-query.ts`、`library-session.ts`。增补场景请改 `stories/Lists.stories.tsx` 和隔离数据，避免在 story 里复制列表。核对长标题、异常条目、切换语言、编辑返回与动态未保存状态，手机上操作按钮和列表内容不得相互遮挡。

新增可复用 UI 时，先在 `src/components/` 实现并从公共入口导出，补齐可操作的 story，在 `stories/Directory.stories.tsx` 标明用途和实际示例。类型检查会拒绝缺少目录条目的公共组件或不存在的示例。不要在正式代码中导入 Storybook、示例数据或评审材料。全局样式顺序在 `src/studio.css` 维护。截图、评审报告和生成的静态站点不入库。
