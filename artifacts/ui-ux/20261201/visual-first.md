# 首屏目视复查

本次逐图核对主矩阵与补充矩阵。三个阶段各有 370 张普通首屏、33 张键盘专项首屏、138 张补充首屏，合计 1,623 张。按整个 PNG 文件的 SHA-256 去重后有 663 张独立图。207 张与已目视核对的全页图完全相同，另有 262 张与上一轮已查看的首屏文件完全相同。其余 194 张全部按页面和视口逐图复查。比较原型与实施时，同时放大检查了 10 张有像素差异的首屏。原图、滚动面板及对应 URL、语言、指针、视口见[审查页](index.html)与[全页复查](visual-full.md)。

- 桌面与平板的设置表单、页面配置、文章/合集/章节编辑器和库页使用分栏或侧栏，正文与导航能区分。键盘进入当前页面时的标题、正文或标签页焦点可见。触摸平板及手机上的页面使用底部导航。图中首屏只显示长表单的前段，余下内容由全页截图覆盖。
- 手机可清楚区分空库、无搜索结果、解析错误和错误详情。删除未成功的确认框同时显示错误原因、取消和删除按钮。封面错误与恢复后预览、译文创建后的语言栏和单语状态均与各自数据一致。
- 文件变更较多的工作区显示长路径列表，还原确认框保留操作按钮。动态发布前的确认与完成后提示区分当前步骤。登录必填使用 Chromium 自带校验气泡，应用语言为中文、浏览器气泡为英文的状态在三个阶段均可复现。

## 原型至实施的像素差异

| 同名首屏 | 实际观察 |
| --- | --- |
| topic-editor（三种尺寸） | 临时话题的真实文件名包含不同随机 ID。路径栏、标题和命令位置一致。 |
| login-required（三种尺寸） | Chromium 原生气泡的边缘与阴影有差别，必填文字及其对应的账号输入相同。 |
| image-picker-390 | 差异落在弹框标题、刷新图标、取消文字及展开上传的文本/图标笔画。两个画面的控件位置、刷新焦点框及上传区一致。 |
| page-friends-page-friends-layout（768、1440） | 浏览器记录显示原型聚焦“展示方式”按钮，实施截图聚焦正文 main。对应轮廓可见，表单字段及其布局一致。两阶段该模板的 Tab、Tab、Shift+Tab 实测均正确返回首个控件。 |
| guide-persistent-git-onboarding-390 | 动态编辑器在曝光时“标签、话题、引用”呈不同的启用色。差异位于工具行，下面的 Git 指南及控件尺寸一致。 |

## UX-06 源码与操作证据

独立复核了文稿编辑器、独立编辑入口与动态内嵌入口。由源码切往预览前保存 textarea 的起点、终点、方向及内部滚动位置，重新挂载源码框时在 ref 回调中恢复并清除这份快照。恢复操作没有主动移动键盘焦点。进入富文本时清除快照，两个入口的编辑器实例均按文稿路径设 key，切换文稿会创建新实例。[代码补丁](selection.patch)

三个阶段截图中的订阅短代码与实际选区记录一致。基线从第 52–54 字符退回到 0–0，原型与实施均保留 52–54。滚动后的手机截图能看到保留选区的两个字符。浏览器同时断言返回源码后的正文逐字相同、焦点位于切换按钮、移除短代码后可进入富文本。另用 180 行文稿实测反向选区与编辑框内部滚动。基线的第 801–806 个字符及 2,148px 滚动位置均回到零；原型与实施保留选区、方向及原滚动位置。[基线读数](before/extra/shortcode-selection.json) · [原型读数](prototype/extra/shortcode-selection.json) · [实施读数](after/extra/shortcode-selection.json)

[主矩阵基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619136803) · [主矩阵原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619149113) · [主矩阵实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736) · [补充基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619131843) · [补充原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619142596) · [补充实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619247090)

## 操作专项与 200% 缩放

另逐行复核话题创建与关联、文章/话题草稿与发布筛选、双语删除预览和完成页的 24 组首屏（三阶段共 72 张）。每个视口均保留适用的按钮、状态标识和内容密度。新话题创建时间相差一分钟的差异保留在逐图结果内。三阶段共 9 张浏览器原生缩放截图也已复核，放大后写作区随 720 CSS px 视口重排、底部操作可见，恢复 100% 后回到桌面布局。[实施版操作](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620318138) · [反向选区与滚动实测](after/extra/long-selection.json)
