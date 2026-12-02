# Studio Web 问题台账

证据命名中的 390、768、1440 为 CSS px 宽度。普通页面的同名 PNG 是首屏，带 `-full.png` 的是全页。键盘截图在真正聚焦后按可见视口保存。浏览器读数和焦点轨迹位于每个阶段的 `keyboard-*.json`。运行时基线及补充操作揭示了 6 个可复现的交互问题。

| ID / 优先级 | 页面及证据 | 用户影响与根因 | 实施范围 | 验收 |
| --- | --- | --- | --- | --- |
| UX-01 · P2 | 登录后全站；[桌面首个 Tab](before/keyboard-dashboard-1440-skip.png) | 桌面用户从页首开始时先进入侧栏，需要逐项经过导航才能操作正文。移动页面同样有位于正文前的控件。App 在导航前没有跳到主内容的入口。 | 在 App 的已有主区域提供中英双语跳转链接，聚焦时出现。 | Tab → Enter 将焦点移入 main，URL 相同，下一次 Tab 进入正文。目标画面见[原型](prototype/keyboard-dashboard-1440-skip.png)与[实施](after/keyboard-dashboard-1440-skip.png)。 |
| UX-02 · P1 | 动态与文稿的 Markdown 写作区；[手机工作台](before/keyboard-dashboard-390-light.png) | 基线浅色动态占位文字 3.82:1，深色独立文稿 3.61:1。编辑器取消默认轮廓，动态输入仅用低对比度阴影指示焦点；强制颜色模式下阴影消失。 | 复用品牌前景色，加入共享焦点 token，正文使用内描边；独立与内嵌输入框共享占位文字颜色。 | 两种编辑器和新文稿的占位文字 ≥4.5:1，键盘焦点线 ≥2px、对比 ≥3:1；在 light/dark/forced 下验证。对照[原型](prototype/keyboard-dashboard-390-light.png)与[实施](after/keyboard-dashboard-390-light.png)。 |
| UX-03 · P2 | 主题维护与设备外观的颜色输入；[错误态](before/keyboard-settings-theme-390-invalid.png) | 输入 blue 能作为 CSS 色值预览，却不符合主题六位十六进制格式。屏幕已显示错误原因，输入没有 invalid 状态或错误描述关联。 | 共享 FormField 沿用原有校验逻辑，通过唯一 ID 关联错误文案，并在聚焦和失焦时保留错误边框。 | 输入后 aria-invalid 为 true，aria-describedby 指向实际提示；修正后两者清除。通过聚焦与失焦测量检查边框。对照[原型](prototype/keyboard-settings-theme-390-invalid.png)与[实施](after/keyboard-settings-theme-390-invalid.png)。 |
| UX-04 · P2 | 文章、页面、合集、动态与话题列表；[筛选零结果](before/library-article-empty-390.png) | 页面建议调整筛选，但用户必须返回搜索框删字，若同时按状态筛选还需重新打开筛选区。 | 两个库组件共用清除筛选操作，保留内容语言与合集目录，并将焦点放回搜索框。 | 搜索或状态筛选无结果时可清除；操作后恢复列表，焦点回到搜索框。真正空库保留新建指引。对照[原型](prototype/library-article-empty-390.png)与[实施](after/library-article-empty-390.png)。 |
| UX-05 · P1 | 工作台入门指引及独立使用指南；[基线](before/extra/guide-persistent-git-390.png) | 持久 Git 工作区选择本地保存时，指南仍告知用户会更新分支，可能让尚未同步的修改被当作已送达远端。两种 Git 模式共用 `mode: git`，原文案未使用工作区能力信息。 | 两个指南入口向共享组件传递已有的 workspace 标志；中英文说明文件写入、保存版本、同步与查看部署结果的顺序。 | 使用临时持久仓库与在线 Git 仓库，核对两个入口的连接及发布文案，并验证保存、分支提交与远端状态。[原型](prototype/extra/guide-persistent-git-390.png) · [实施](after/extra/guide-persistent-git-390.png) · [代码](guide.patch) |
| UX-06 · P2 | 文稿编辑器；[切回源码](before/extra/page-shortcode-returned-390.png) | 从源码切预览再返回时，选区从第 52–54 个字符回到 0–0，长文编辑者需要重新定位。React 重新挂载 textarea 时丢失原生选区。 | 在同一文稿的源码与预览间保存并恢复选区、方向和控件内部滚动。切换内容路径时编辑器重建。 | 原型及实施验证正文逐字一致、选区相同，切换按钮保留键盘焦点；移除短代码后富文本可用。[原型](prototype/extra/page-shortcode-returned-390.png) · [实施](after/extra/page-shortcode-returned-390.png) · [差异](selection.patch) |


## 方案复核

独立代理检查了源代码、基线及第一版原型。它发现文章编辑器深色占位文字也低于阈值，以及颜色输入错误边框被同一表单的选择器覆盖。两项均进入原型修订和直接浏览器断言。基线采集遇到未知模板的翻译别名、嵌入表单放弃更改和原生 dialog 挂载时序，均按实际可操作的界面调整了夹具。筛选操作也覆盖了使用另一列表组件的动态和话题。

各页复用当前字体、卡片、栅格、图标、间距、断点与蓝色品牌主题。本轮新增的视觉角色只有写作与正文跳转的焦点线。复核未要求更换品牌或重新排列已通过验收的字段。原型在远程 runner 将 [React/CSS 补丁](prototype.patch) 应用于原有生产入口再构建，沿用相同数据和服务。
