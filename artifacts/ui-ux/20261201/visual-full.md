# 全页与独立滚动面板目视记录

## 主矩阵

[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615347652)、[原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615352327)、[首次实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239)各有 370 张 full-page 图和 3 张独立滚动面板图。共检查 1,119 张对应关系。按原 PNG 的 SHA-256 合并完全相同的文件后，逐一查看 444 张独立图的全景；对原型与实施间有像素差异的 11 张全页图，另外查看差异区域的原始像素裁图、字段文本与位置。可在[三阶段审查页](index.html)按文件名查看原图，[结果清单](results.json)给出文件摘要、尺寸和差异范围。

- 桌面、平板、手机和补充的触摸平板都能辨认主要操作与分区。检查范围覆盖登录、工作台及指南、内容列表、动态、编辑器、媒体、设置、页面编辑和工作区。最长整页为 5,787 像素。手机长表单依次显示编辑及属性，宽度内可见，筛选无结果有清除入口，恢复后保留当前语言/路径下的条目。
- 与基线比较，64 个全页文件不同。动态空筛选的桌面和手机版随清除操作出现而改变了整页高度。三张重新登录面板记录了额外 24 像素的内部滚动，三个阶段逐像素相同。弹层与底部导航按浏览器可见视口固定，Chrome 全页拼接把它们画在对应视口高度；覆盖关系结合该状态的首屏和独立滚动图复查。
- 原型与首次实施的 359 张全页和 3 张面板逐像素相同。11 张差异分类如下。全文路径、状态和交互断言可在审查页按名称检索。

| 全页文件（省略 -full.png） | 原图复核 |
| --- | --- |
| create-series-resumed-1440、create-topic-inline-1440、library-article-recovered-1440 | 标题、搜索项或空搜索框的插入光标，各 20 个像素。字段、值、位置相同。 |
| login-required-1440、login-required-768 | Chromium 的原生必填提示，边缘和阴影渲染不同。文本和关联账号字段相同。 |
| topic-editor-390、topic-editor-768、topic-editor-1440 | 新话题在每个临时仓库生成独立的文稿 ID。文件操作区及手机页首显示这些真实路径，字段和操作位置一致。 |
| article-editor-390、page-about-about-390、page-about-about-768 | 文章封面和关于页 Logo 位于首屏以下。两次图中的缩略图槽尺寸相同，图像在各自全页曝光时的加载时机不同。组件用 IntersectionObserver 在可见区外 80 像素才触发加载。截图仅能证实此项渲染差异。 |

首屏视觉判断及键盘状态见审查页与[回归记录](regression.md)。本节的次数仅覆盖上述三个 run。
