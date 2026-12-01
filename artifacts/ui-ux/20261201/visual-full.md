# 全页与独立滚动面板目视记录

## 首轮主矩阵

[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615347652)、[原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615352327)、[首次实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239)各有 370 张 full-page 图和 3 张独立滚动面板图。共检查 1,119 张对应关系。按原 PNG 的 SHA-256 合并完全相同的文件后，逐一查看 444 张独立图的全景；对原型与实施间有像素差异的 11 张全页图，另外查看差异区域的原始像素裁图、字段文本与位置。首轮原图可从本节链接的 Actions 作业取得。

- 桌面、平板、手机和补充的触摸平板都能辨认主要操作与分区。检查范围覆盖登录、工作台及指南、内容列表、动态、编辑器、媒体、设置、页面编辑和工作区。最长整页为 5,787 像素。手机长表单依次显示编辑及属性，宽度内可见，筛选无结果有清除入口，恢复后保留当前语言/路径下的条目。
- 与基线比较，64 个全页文件不同。动态空筛选的桌面和手机版随清除操作出现而改变了整页高度。三张重新登录面板记录了额外 24 像素的内部滚动，三个阶段逐像素相同。弹层与底部导航按浏览器可见视口固定，Chrome 全页拼接把它们画在对应视口高度；覆盖关系结合该状态的首屏和独立滚动图复查。
- 原型与首次实施的 359 张全页和 3 张面板逐像素相同。11 张差异分类如下。全文路径、状态和交互断言可在审查页按名称检索。

| 全页文件（省略 -full.png） | 原图复核 |
| --- | --- |
| create-series-resumed-1440、create-topic-inline-1440、library-article-recovered-1440 | 标题、搜索项或空搜索框的插入光标，各 20 个像素。字段、值、位置相同。 |
| login-required-1440、login-required-768 | Chromium 的原生必填提示，边缘和阴影渲染不同。文本和关联账号字段相同。 |
| topic-editor-390、topic-editor-768、topic-editor-1440 | 新话题在每个临时仓库生成独立的文稿 ID。文件操作区及手机页首显示这些真实路径，字段和操作位置一致。 |
| article-editor-390、page-about-about-390、page-about-about-768 | 文章封面和关于页 Logo 位于首屏以下。两次图中的缩略图槽尺寸相同，图像在各自全页曝光时的加载时机不同。ImageField 使用浏览器原生 lazy 图片加载。截图仅能证实此项渲染差异。 |

首屏视觉判断及键盘状态见审查页与[回归记录](regression.md)。本节的次数仅覆盖上述三个 run。

## 加入逐页键盘实测后的主矩阵

[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619136803)、[原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619149113)、[最终实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736)每阶段仍有 370 张全页、3 张面板。1,119 张关系中有 443 张不同的原始 PNG，339 张与首轮目视过的原图 SHA-256 一致，其余 104 张均已查看全景。基线与最终实施有 64 张全页不同。最终原型与实施有 12 张全页不同，3 张面板相同。逐张差异区域裁图和原始 focus 元数据复核如下。[三阶段原图](index.html) · [逐图差异](results.json)

| 原型与实施的全页差异 | 核对结果 |
| --- | --- |
| 新话题编辑器 × 3 | 每个隔离站点实际创建的文稿 ID，不同路径显示在文件操作里。 |
| 手机文章、合集编辑器及图片选择器 × 3 | 文章封面初次曝光的图像加载、合集默认封面的失败回退文本、选择器预览边缘的 5 个像素。控件尺寸相同；长图的首屏外图片曝光不能替代用户滚动到图像后的检查。 |
| 友链页面的展示方式，桌面及平板 × 2 | 原型截图焦点在当前“展示方式”按钮，实施截图焦点在 main，焦点轮廓随之变化。两阶段独立 Tab 检查均到达“返回内容库”、继续前进并可 Shift+Tab 返回，无遮挡。截图这一时刻的焦点不一致，无法用这两张图比较同一焦点外观。 |
| 恢复新建系列对话框 × 1 | 标题插入光标的 20 个像素，文本不变。 |
| 原生登录必填验证 × 3 | Chromium 必填提示中的 13–42 个像素。字段与提示一致。 |

## 补充状态

补充批次的[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619131843)、[原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619142596)和[实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619247090)各有 138 张全页和 9 张面板。三个阶段的 441 张图按 SHA-256 合并为 172 张独立图，全部目视检查。相对基线共 28 张不同。相对原型有一张全页图不同，手机工作台展开 Git 指南时，动态编辑器的标签、话题、引用工具在原型曝光时仍呈载入色，实施截图已启用；原始裁图显示差异限于该行的 899 像素。

五类空库与解析失败详情均可辨认，错误详情关闭后焦点回到当前行的“更多”。长文件列表在还原确认框内独立滚动，桌面、手机和平板各补拍 160、320、332 像素位置，确认与取消按钮始终可见。持久 Git 指南在工作台与独立页面使用工作区说明。动态的外链字段分别触发 URL 原生校验和不支持协议的应用错误，修改后继续发布。取消与确认发布均用隔离 Git 工作区和本地 HTTPS 远端实测。AI、设置、删除及账号页的合成响应来源见[覆盖矩阵](../../../plan/studio-ux-20261201/coverage.md)。

## 话题关联、草稿筛选与全语言删除

[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620305122)、[原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620311401)、[实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620318138)各 24 张全页图，无内部滚动面板。72 张对应关系中有 30 张不同的 PNG，全部目视检查。话题新建后在选择器中保持选中，应用后动态编辑器显示关联标签。文章及话题筛选准确显示草稿或已发布条目，删除全部语言的确认对话框列出两种语言和文件，完成后回到更新后的列表。原型与实施的三张全页差异均位于新话题的创建和更新时间；实测两个临时站点的服务时间分别为 17:50、17:49，三个视口的字段、草稿标记和布局一致。

最终三套合计每阶段 532 张全页、12 张滚动面板图，三阶段共核对 1,632 张对应关系。各批的首屏、浏览器缩放与专门的键盘截图另见审查页。
