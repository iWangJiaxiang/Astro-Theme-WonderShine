# Studio Web 回归

首次实施版为 `a5c05de70f7a040cdbb82fe8fb046f9b1ff85925`。远程 CI 作业 `studio-ux` 成功，使用 Ubuntu 24.04、Node 24、仓库字体 action 和 Chromium 158。截图矩阵及额外专项分别上传为 [studio-ux-after](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239/artifacts/15470707531) 和 [studio-ux-regression](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239/artifacts/15470127545)。[完整作业日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239/job/142531379156)

| 检查 | 该次作业的实测结果 |
| --- | --- |
| 构建与类型 | `npm run studio:build` 执行 Studio TypeScript 无输出类型检查、Vite 生产构建、服务端打包。供 smoke 使用的 Astro demo 也构建成功。 |
| 单元、服务与性能预算 | Studio 555/555 项通过，无跳过。内容响应预算另有 2/2 项通过，覆盖读写次数、缓存命中及大列表对事件循环的让步。 |
| 页面与状态 | 119 个场景、370 条视口记录。首屏/全页/内部滚动容器分别存图。采集器记录 0 条布局异常以及 0 条浏览器/场景错误。精确截图总数与阶段差异以审查页为准。 |
| 键盘与校验 | 三种视口实测跳至正文、下一次 Tab 的落点、空文稿及动态编辑器的浅色/深色/强制色彩、颜色格式错误的关联与边框、更正后的反馈。原型旧版本曾在 CSS 过渡中读取边框导致假失败。复测等待过渡并比较 RGBA 字节，沿用原阈值。 |
| 核心流程 | 生产 Web smoke 操作登录、双语切换和回退、入门指南、响应式导航、取消离开脏文稿、富文本/源码切换、设置保存、旧 revision 冲突、媒体选择上传和草稿恢复。实际 CI 使用临时站点/仓库及固定的服务响应。 |
| 模态和组件 | React 生命周期专项、三种重新登录/嵌套对话框结局、焦点与导航恢复均通过；上传反馈专项生成 32 张图；设置保存所有权专项通过 19 个隔离环境的检查。后两者使用合成 transport。 |

独立审查对照了 `77a5781..a5c05de` 的十个生产文件。跳转控件保留现有 URL，键盘触发后聚焦主内容。输入临时错误关联唯一说明 ID，错误解除时移除关联。错误色选择器与普通/聚焦边框同等优先级、位置靠后，保留焦点阴影。两类列表共用清除操作，恢复检索词和状态，保留当前语言和合集目录。原型补丁在实施版通过反向应用预检。业务保存、权限与数据模型未发生变更。

## 验证边界

- Studio 与仓库根 package.json 均没有独立 Lint 脚本。此处确认了 TypeScript 检查和浏览器运行结果。
- 本次执行的是桌面 Chromium、触摸仿真和强制色彩仿真。Firefox、Safari、读屏软件和真机安装不在此 job 内。
- 两个性能用例检查操作预算及调度，并未测量所有页面的真实设备延迟或 Lighthouse 分数。
- 标准 smoke 使用已知流程；新增或条件性的 UI 场景须用覆盖矩阵中的具体记录核对。登录提供商、AI 及异常响应中的测试替身分别按对应场景说明解释。上述 119 场景的数据只属于本次 run，后续补验需引用自己的 run ID。

## 编辑器补验

提交 `9b800bc` 的补充基线与原型工作流均已成功，原型作业完成 138 条测量，记录 0 个布局异常和 0 个运行错误。独立编辑器夹具在这两次作业中均记录了八个操作状态。设备外观存储被拒时当前会话仍可使用深色，重置后本地偏好变为空对象且站点配置未改。真实翻译 API 收到页面点击的请求，固定模型响应经服务端生成待审核草稿。封面服务的第一次请求失败，第二次点击得到浏览器可解码的图片预览。删除确认的首次请求模拟 503，译文 revision 保持不变；再次点击通过实际文件 API 删除该测试译文，原文内容逐字节保持一致。单语能力响应下只显示一个语言标签。[补充基线日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619131843) · [补充原型日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619142596)

## 全页键盘复查

基线与复核原型使用 `9b800bc`，实施版使用 `ff4ba7d`。三个阶段各有 136 条逐页键盘记录，覆盖全部 44 种模板，手机与桌面分别 44 条，平板 48 条（含重新访问）。每次从正文、登录表单或当前模态入口用实际 Tab 前进两次，再用 Shift+Tab 返回第一个控件。逐条读取到 `passed=true`、`returned=true`、`issues=[]`，首次获得焦点的控件均命中可见交互区域。此项检查页面入口及最先到达的控件，列表清空、编辑、保存及模态内部循环等操作另由对应流程测试验证。[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619136803) · [复核原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619149113) · [实施版](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736)

实施版 `ff4ba7d` 的补充矩阵亦完成 138 条测量。逐项核对该阶段的 `extra/report.json`，每条 `issues` 为空，顶层 `errors` 为空。[实施版补充日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619247090)

实施版主作业 `46619252736` 已成功结束。Studio TypeScript 与生产构建、555/555 Studio 测试、2/2 操作预算、demo 生产构建、Web smoke、React StrictMode、三种根模态结局、上传与设置专项均通过。该作业上传 789 个矩阵证据文件及 119 个专项文件。[作业日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736)

长文回归以 180 行正文设置反向选区和 textarea 内部 2,148px 的滚动位置。基线从 [801,806] 退回 [0,0]；原型和实施均保留起止、backward、scrollTop 及正文。完整补充入口（含话题关联、全部语言删除）在相同的实施源码再次组合运行成功。[基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46621234595) · [原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46621240218) · [实施](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46621246449) · [完整入口](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46621252225)
