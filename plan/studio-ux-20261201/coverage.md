# Studio Web 页面与状态覆盖矩阵

基线为 `77a5781`。Studio 是 Vite + React 单页应用。浏览器入口为 `/`，工作台内的页面由 `App.view`、`document.path`、`document.mode` 以及编辑器的 tab 分派。下表的导航键是重现步骤，截图的 URL 应记录为实际测试 origin 下的 `/`。登录回调会短暂显示 `/?login=denied` 或 `/?login=failed` 后清除参数。OIDC 提供商托管的页面不属于 Studio。

发现依据是 `apps/studio/src/main.ts`、`src/App.tsx`、`src/components/{ContentLibrary,DocumentEditor,PageSettings,LoginView}.tsx`、`platform/WorkspacePanel.tsx`、`shared/{settings,page-settings}.ts`、`server/app.ts`、`core/save.ts` 和 `docs/studio-workspaces.md`。Web 登录后的权限统一为站点管理员；password 与通过 allowlist 的 OIDC 在登录页和账号信息处有差异。服务端文件、在线 Git、持久 Git 三种连接决定可用保存操作。Studio 原生壳的工作区选择、API 设置、提供商授权、更新与旧草稿恢复只有在 Tauri 运行时才有入口；共享工作区同步组件在持久 Git Web 模式也能访问，列入 14。主题站点的页面不属于 Studio。

## 页面分母与取证方法

以下 44 个模板/显著布局变体各需 Desktop（D，1440×900）及 Mobile（M，390×844），共 88 个基础格。每页要单独留首屏和全页，弹窗另留首屏。T 表示 768×1024 触摸平板，关键路径在下一表列出。D/M/T 对比应保留设备输入类型、语言、主题、字体、数据、DPR 和动效条件。细指针 768px 显示侧栏；粗指针 768px 使用移动导航。手机触摸验证必须记录 pointer/touch 模拟。D 的“更多”通过手机打开后调整窗口，并检查侧栏等价入口；D 和 T 不伪造隐藏导航按钮的点击。

“历史场景”是旧脚本/远程日志的索引，未代表本次 D/M 或最终验收。主要索引为 `apps/studio/tests/browser/form-audit.mjs`，场景名对应 `form-audit/<场景>-<宽度>.png`。所有历史图像在稳定视图中使用同一个合成示例站点；专项脚本可能使用不同 fixture。2026-12-01 核对的历史 verify job 记录了 63 个场景、2646 次几何测量、441 张图；七个截图宽度中 1440 的高度是 1000，390 和 1440 会在无弹窗时仅保存全页。历史基准的 Studio 源码相同，仓库 SHA 与主题包版本存在差异。基线、目标、最终三组的新证据需分别登记版本和逐图结果。[历史 verify 日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46603454050/job/142490231214)

| ID | 页面键或进入路径 | 角色 / 数据 | 标准状态的历史场景 |
| --- | --- | --- | --- |
| 01 | 登录 | 访客，密码 | login |
| 02 | home 工作台 | 管理员，最近文章及内嵌动态编辑器 | dashboard |
| 03 | more 更多 | 管理员，底部栏与账号控制 | navigation-accessibility.mjs 的 navigation-more-390 |
| 04 | help 使用指南 | 管理员，首次使用/重新打开 | guide |
| 05 | article 文章库 | 管理员，多语言、带标签 | library-article |
| 06 | page 页面库 | 管理员，多种页面模板 | library-page |
| 07 | collection 合集根目录 | 管理员，分组 | library-collection |
| 08 | collection 栏目目录 | 管理员，docs/_index.md | collection-column |
| 09 | collection 系列目录 | 管理员，docs/user/_index.md | collection-series |
| 10 | thread 动态库 | 管理员，内嵌创作器与动态列表 | threads |
| 11 | topic 话题库 | 管理员，多语言版本列表 | topics |
| 12 | media 媒体库 | 管理员，目录与缩略图 | media-library |
| 13 | appearance 设备外观 | 管理员，设备设置 | controls.mjs 的 studio-appearance-desktop/mobile |
| 14 | workspace 工作区同步 | 管理员，持久 Git 启用 workspace | 缺 Web form-audit 场景；native-ui 的同组件截图属于原生模拟上下文 |
| 15 | site 站点信息 | 管理员，站点名称/图片 | settings-site |
| 16 | navigation 菜单 | 管理员，嵌套菜单 | settings-navigation |
| 17 | taxonomies 分类和标签 | 管理员，结构化字典 | settings-taxonomies |
| 18 | activity 动态页面 | 管理员，内容语言设置 | settings-activity |
| 19 | recommendations 首页推荐 | 管理员，文章关系/图片 | settings-recommendations |
| 20 | about 关于页设置 | 管理员，复合组件 | settings-about |
| 21 | theme 博客主题维护 | 管理员，版本渠道/样式 | settings-theme |
| 22 | friends 友链 | 管理员，分组/嵌套站点 | settings-friends |
| 23 | article/{path} 文章编辑器 | 管理员，welcome/index.md | article-editor |
| 24 | page/{path}/content 页面正文 | 管理员，privacy.md | page-body |
| 25 | collection/{path}/edit 合集分组编辑器 | 管理员，_index.md 及其子布局 | collection-editor |
| 26 | collection/{path}/edit 章节编辑器 | 管理员，docs/user/01 intro.md | chapter-editor |
| 27 | thread/{id}/detail 动态详情 | 管理员，语言/关联内容 | thread-detail |
| 28 | thread/{id}/edit 独立动态编辑 | 管理员，已有动态 | thread-editor |
| 29 | topic/{id}/edit 话题编辑器 | 管理员，话题草稿 | topic-editor |
| 30 | page/{path}/settings 普通/未注册模板 | 管理员，普通页面无专属配置 | page-without-settings |
| 31 | about → 介绍与组件 | 管理员，嵌入表单 | page-about-about |
| 32 | about → 个人信息 | 同上 | page-about-page-about-profile |
| 33 | about → 技能清单 | 同上 | page-about-page-about-skills |
| 34 | about → 赞赏名单 | 同上 | page-about-page-about-reward |
| 35 | equipment → 横幅 | 同上 | page-equipment-page-equipment-header |
| 36 | equipment → 设备清单 | 同上 | page-equipment-page-equipment-items |
| 37 | friends → 展示方式 | 同上 | page-friends-page-friends-layout |
| 38 | friends → 动态友链清单 | 同上 | page-friends-friends |
| 39 | friends → 静态友链清单 | 同上 | page-friends-page-friends-static |
| 40 | music → 播放器 | 管理员，单组表单 | page-music-page-music |
| 41 | wechat → 公众号名片 | 同上 | page-wechat-page-wechat |
| 42 | archives → 侧栏 | 管理员，嵌入表单 | page-archives-page-archives |
| 43 | archives → 分类与标签 | 同上 | page-archives-taxonomies |
| 44 | 包含 subscribe_list() 的正文 → 订阅入口 | 管理员，订阅短代码 | page-subscribe-page-subscribe |

同一 ID 的动态对象取一个真实 fixture 对象和适用的边界样本。30 在未知模板时有单独提示文字，需补其状态。44 在普通页面是单组；在已有分组模板下追加订阅组会改为可切换的分组表单，也需补状态。复用 SettingsView 的独立菜单与编辑器内表单都有单独页面 ID，保留标题层级与可用空间的差异。

## 必测状态、角色、视口与验收操作

状态维度在基础格之外单独取证。各行列出应执行的不同状态，同一组件跨页面复用时选择指定入口执行，所有受影响页面仍需逐页 D、M 两次检查。数字为上表 ID。下列专项文件都位于 `apps/studio/tests/browser/`；其存在只说明有可复用的测试步骤。

| 状态所属页 | 角色、能力与关键状态 | 视口 | 交互验收/可复用步骤 |
| --- | --- | --- | --- |
| 01 | 访客：密码、仅 OIDC、两者均开；方法加载中、连接失败、密码必填/错误、OIDC 拒绝/失败、帮助展开 | D/M；密码及重试 T | 键盘提交、错误关联、重试后可用；模拟身份配置与回调，仅使用测试身份。 |
| 01/23 | 会话到期；未保存编辑、嵌套业务对话框与重新登录 | D/M/T | root-modals.mjs；Tab/Shift+Tab、Escape、同身份恢复草稿及焦点，换身份隔离。 |
| 02 | 管理员；引导展开/折叠/关闭、加载、缓存预览、真实数据、无文章、错误后重试、键盘/触摸导航 | D/M/T | loading.mjs、dashboard-preview.mjs、onboarding.mjs；检查预览和真实统计、重试与草稿保留。 |
| 03/04 | 更多与长英文，深色、移动横屏、从更多进入设置、返回、按断点迁移焦点；指南随文件/在线 Git 文案变化 | D/M/T | navigation-accessibility.mjs；验证导航区域、当前项、滚动恢复、底部遮挡。 |
| 05–09 | 搜索、零匹配、空目录、草稿/已发布、错误文档、所属栏目/系列、跨层筛选、翻译缺失 | D/M；筛选与返回 T | pages.mjs、loading.mjs；点行/面包屑后返回，确认已选语言、筛选与滚动位置。 |
| 05–09 | 创建文章、页面、分组/合集/章节；空/无效 slug、父级或模板选择、表单取消重开 | D/M/T | create-article/page/collection、select-template、root-modals.mjs；错误时焦点可见、已填内容保留。 |
| 10/11/27–29 | 列表/详情/独立与内嵌编辑；无内容、无匹配、多语言、未分类解析错误、已发布/草稿、选择/创建话题 | D/M/T | threads.mjs、select-topics、create-topic-inline、thread-detail；验证编辑返回、语言筛选与空态。 |
| 02/10/28 | 动态属性展开、仅标题、仅外部引用、内部引用/失效 URL、日期为空/设置/移除、手动/即时发布确认 | D/M/T | thread-publishing、reference-internal/external、publication-date；持久 Git 使用安全 fixture 检查确认/取消及反馈。 |
| 12/23 | 媒体列表/文件夹、无结果、详情/复制、选择器/长路径、上传队列/进度/失败/重试、折叠反馈 | D/M；选择与上传 T | media.mjs、uploads.mjs、upload-collapsed-feedback.mjs；验证焦点返回、状态播报和不丢待传项。 |
| 13 | 设备浅/深/系统模式，恢复默认、存储失败、英文、系统强制色 | D/M/T | controls.mjs、theme.mjs；验证影响仅限设备、刷新保留、不改变站点内容。 |
| 14 | 已登录持久 Git；clean、dirty、ahead、behind、diverged、检查中、错误与恢复，长文件列表 | D/M/T | 行使 Web 导航、QuickSync 和 WorkspacePanel；打开/取消本地提交、同步、保存并同步、撤销待推送与还原文件的确认；所有写入仅测试仓库。 |
| 14/23 | 文件、在线 Git、持久 Git；local、remote、local+branch 选择菜单、默认值、草稿、保存完成/分支步骤待处理 | D/M/T | controls.mjs、workspace-notice.mjs、WorkspacePanel；逐模式核对按钮和反馈、键盘选项、取消返回。 |
| 15–22 | 已保存/修改/保存中、错误/详情/重试、revision 冲突、丢失响应、本地草稿恢复、退出保护 | D/M；站点表单 T | settings-mounted-safety.mjs、settings-relations-ownership.mjs；对长输入、嵌套字段和刷新时的焦点/写入结果断言。 |
| 17–21 | 分类/推荐关系加载与失败，可选标签返回；活动语言单语/多语、主题固定/渠道切换、检查更新结果 | D/M；主题与语言切换 T | controls.mjs、languages.mjs；复查当前选择、禁用理由、更新与保存的状态。 |
| 23–29 | 新建/已有文稿、源码/富文本/预览、带短代码回退、加载失败、保存冲突、自动保存/恢复，英文长标签 | D/M/T | article-preview、article-rich-editor、article-editor-en、loading.mjs、new-article-editor；来回切换后保留内容、光标与未保存编辑。 |
| 23/27–29 | 内容语言新增、手动/AI 翻译、已有版本、待审翻译/审核，单语时的提示 | D/M；版本切换 T | add-language、languages.mjs、app-locale-editors.mjs；分开断言 UI 语言与文稿语言。 |
| 23/25–29 | AI 摘要与封面能力开/关、输入/生成中/错误/应用；删除某语言/全部语言、预览加载、失败恢复 | D/M/T | ai-summary、ai-cover、delete-content、delete-all-languages、root-modals.mjs；模拟生成与删除，取消不改文稿。 |
| 24/30–44 | 内容/设置切换、普通/未知模板、切模板未保存、单组/多组脏表单锁定切换、短代码追加订阅组、正文共享设置提示 | D/M；设备与友链设置 T | pages.mjs、form-audit.mjs；检查源文件/组范围、表头、长列表列宽和返回行为。 |
| 全部 | 布局首屏/全页、中文默认、代表性英文长标签、键盘焦点/顺序、缩放与 reduced motion、前景/背景对比、底部/顶部遮挡 | D/M；关键流程 T | 窄宽度测量与实图并行；初次进入及状态切换后分别检查。焦点、出错恢复与保存语义需实际操作。 |

历史索引中 form-audit 命中 41/44 个基础模板，03 和 13 有其他脚本入口，14 仍需 Web 专项。历史 63 个场景含弹窗与状态，不能按 63 个独立页面计算。上述计数用于计划分母；只有绑定本次运行 SHA、视口、实际交互记录和逐图复核后的格子才能记为通过。缺少认证、Git 或 AI 环境时保留对应状态为待验，可在远程测试 runner 内构造合成服务与本地临时仓库。

## 状态证据索引

以下编号按上表顺序。复核了历史 verify 的实际通过日志、下载的 artifact 文件名、PNG 尺寸以及 form-audit 的逐场景 report.json。历史浏览器操作的结果仅适用于对应提交和夹具。复用的历史原图位于本次工作树的 `temp/studio-ux/previous/`，可从 [run 46603454050 的 artifact 15464144916](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46603454050/artifacts/15464144916) 重新取得。`form-audit/` 的图名后接宽度。PNG 的宽高是文件像素，长图高度通常大于当时的 viewport。

| 状态组 | 已有运行中的具体证据 | 新增验收需补的证据 |
| --- | --- | --- |
| S01 登录 | `login-desktop.png`、`language-login-en.png` 均为 1440×1000。smoke 使用测试账号实际登录与退出。 | OIDC only/combined、回调失败、配置连接失败恢复、输入校验、帮助、登录中，按视口留图；provider 交互如仅模拟需注明。 |
| S02 重新登录 | `root-modals/resume/root-modal-reauth-{ai,delete,delayed-open}.png`；日志中三个 outcome 均通过焦点循环、取消/恢复断言。 | 补 D/M/T 同条件与身份切换记录。历史 390×844 图是创建弹窗。 |
| S03 工作台 | `loading-desktop.png`、`loading-mobile.png`；日志通过慢请求、重试、深浅模型切换；`dashboard-stale-preview-fixture-{desktop,mobile}.png` 与新手引导图可定位投影视图。 | 确认本次预览转真实、无文章、读失败/恢复、引导状态及视口。 |
| S04 导航/指南 | `navigation-more-390.png`、`phone-navigation-{dark,landscape}.png`、`onboarding-{mobile-en,guide-zh}.png`；历史实际通过新手引导关闭重开、断点焦点迁移、手机滚动返回。 | 粗指针 T、Desktop 等价入口及不同仓库类型的指南。 |
| S05 内容库 | `form-audit/library-{article,page,collection}-390.png`、`form-audit/collection-{column,series}-390.png`；层级返回及取消脏文稿后保留状态均有通过日志。 | 筛选无匹配、错误文稿、空目录、缺译文、状态筛选，需对相应 fixture 留图和断言。 |
| S06 新建内容 | `root-modals/resume/root-modal-creation-mobile.png`、`form-picker-mobile.png`；创建/嵌套模态真实键盘、恢复和取消行为通过。 | 新增 `create-series-resumed`（保留语言/草稿）、`create-chapter-needs-parent`（禁用原因与选择后启用）；与原有 `create-article`、`create-page`、`create-collection` 区分。 |
| S07 动态与话题 | `form-audit/{threads,topics,thread-detail,thread-editor,topic-editor,select-topics,create-topic-inline}-390.png`；form-audit 实际点击新话题、独立详情、编辑和选择器。 | 多语言列表/无匹配/错误项、草稿与发布状态，按角色和返回操作复验。 |
| S08 动态发布 | `form-audit/{reference-internal,reference-external,thread-publishing,publication-date}-390.png`；脚本实际输入外链、删除引用、设/移时间，断言保存启用状态。原生模拟的 `native-ui/phone-publish-review.png` 为另一上下文。 | 本次 Web 持久 Git 的确认/取消，真实无副作用流程及视口证据，错误外链。 |
| S09 媒体 | `media-picker-{mobile,selected-mobile,forced-colors}.png`、`upload-library.png`；历史日志通过文件上传、重复重命名、混合失败与确认取消等；`upload-collapsed-feedback/summary.json` 记录独立合成反馈套件。 | 将当前 D/M/T 中的失败、重试和折叠进度逐一关联，强制颜色图仅属媒体选择器。 |
| S10 设备外观 | `studio-appearance-desktop.png`（1440×1000）与 `studio-appearance-mobile.png`（390×844）；controls 的真实操作验证设备深色时站点 config 未变。 | 设备存储失败、恢复默认反馈、浅/深/系统与实际字体情况。 |
| S11 工作区 | `native-ui/workspace-{desktop,mobile,loading-mobile,merge-conflict-mobile,uncommit-review}.png`；真实的 Web 假设需单独核实。根目录 `workspace-1440x900-en.png` 是工作台统计/导航场景。 | Web 持久 Git 模式的清洁/脏/分歧、状态刷新、确认与恢复；不同 fixture 类别明确记录。 |
| S12 保存能力 | 旧 smoke 的 production save / stale-save rejection 已通过，旧 settings-mounted-safety job 检查所有者变化下的菜单与存储，合成 suite 输出 0 张图。 | 新增 `save-options-file` 的本地/分支门控、Escape 焦点返回；仍需在线 Git、持久 Git 与分支部分完成的 Web 情形。 |
| S13 设置保存 | `settings-mounted-safety` 的 CI job 142490231291 通过 19 个隔离 realm、82 次合成 transport、12 个 settings PUT，检查中断与重新对账；`loading-*.png` 仅能定位加载。 | 用当前结果关联实际保存、脏表单、冲突、响应中断、恢复，标明合成 transport 和截图范围。[历史合成用例](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46603454050/job/142490231291) |
| S14 关系与版本 | `theme-version-{desktop,mobile}.png`、`theme-update-result-{desktop,mobile}.png`、`language-tags-en-390.png`；controls 和 language smoke 通过字段操作与英文回退。 | 关系读取失败/恢复、单语/多语活动切换、主题检查失败，逐状态证明。 |
| S15 编辑与恢复 | `form-audit/{article-rich-editor,article-preview,article-editor-en}-390.png`、`editor-loading-mobile.png`、`phone-draft-recovery.png`；日志通过草稿恢复、富文本切换保存、过期回调与重新认证后保留编辑。 | 补关键页 T、带短代码回退、冲突与恢复、光标/内容保留的同条件实图。 |
| S16 内容翻译 | `form-audit/add-language-390.png` 与 `article-editor-en-390.png` 分别对应增加内容语言与切换 UI 语言。 | 需真实操作或注明受控响应的手动/AI 译文、待审/审核状态以及单语回退；切换 UI 语言图单独记录。 |
| S17 AI 与删除 | `form-audit/{ai-summary,ai-cover,delete-content,delete-all-languages}-390.png`；smoke 通过将测试摘要应用至编辑器，root-modal 独立用例保留脏编辑和禁止自动重发。 | 本次能力开关、生成中/失败恢复，选定某语言/全部删除、确认/取消与可操作性。 |
| S18 页面专属配置 | `page-equipment-settings.png`、form-audit 的 14 个分组图；历史 pages.mjs 实际操作设备字段、脏分组、选择改变模板前须保存，并验证主题配置文件状态。 | 新增 `page-custom-template` 验证未知布局的说明与空表单，`page-subscribe-appended-dirty` 验证追加订阅组的导航和撤销修改后恢复切组。 |

全局键盘/响应式检查作为上述各组的共同条件单独记录。历史根目录 `scrolled-settings-390.png`、`scrolled-settings-768.png`，`root-modals/resume/navigation-context-*.png` 与 `selection-field/selection-field-390x844.png` 有对应导航/选择器操作断言；需与本次 production 页面逐图匹配。仅捕获某一页面的截图不能给其他页面记为键盘通过。

## 本次远程实测

完整主批次使用 [基线 46619136803](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619136803)、[原型 46619149113](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619149113) 和 [实施 46619252736](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736)。基线与原型在 `9b800bc` 分别还原原始界面或应用原型，实施在 `ff4ba7d` 直接构建。每个状态通过实际点击或输入建立后，在三种视口取证，部分场景另加粗指针平板。每页的顺序键盘探测在各视口单独执行。

主批次每阶段覆盖 44/44 个模板、88/88 个桌面/手机格，另有全部模板的细指针平板。每阶段 119 个场景、370 条视口记录、743 张常规场景 PNG（首屏 370、全页 370、内部滚动 3）及 33 张键盘专项图。逐页执行 136 次顺序键盘检查，涵盖 44 模板 × 三种视口以及四个额外粗指针平板，全数记录为通过。探测从主区、登录区或当前模态出发，实际检查首次 Tab、下一次 Tab、Shift+Tab 返回、遮挡及可见焦点。它验证的是各模板的导航入口，长表单和模态深处的导航由相应交互专项检验。

边界状态补充使用 [基线 46619131843](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619131843)、[原型 46619142596](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619142596) 和 [实施 46619247090](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619247090)。每阶段另有 46 场景、138 条视口、285 张首屏/全页/滚动图，以及 3 张反映 Chrome 原生缩放设置及恢复的原图。结果含角色、语言、主题、viewport、DPR、Chromium 版本、字体声明及时区。同名场景一对一比较未发现这些渲染条件不一致。独立复核按三阶段总览逐场景检查首屏和变化；页面长图、内部滚动与逐像素对照见审查页。[分母核对程序](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/blob/c6a791a9d88ebf6e8ce8e754c17660566b0480a8/artifacts/ui-ux/20261201/coverage.py) · [逐模板输出](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/blob/c6a791a9d88ebf6e8ce8e754c17660566b0480a8/artifacts/ui-ux/20261201/coverage.json) · [截图索引](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/blob/c6a791a9d88ebf6e8ce8e754c17660566b0480a8/artifacts/ui-ux/20261201/index.html)

话题与删除操作批次使用 [基线 46620305122](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620305122)、[原型 46620311401](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620311401) 和 [实施 46620318138](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620318138)，取证脚本版本为 `3075a05`，相对 `ff4ba7d` 只改测试。每个阶段新增 8 个场景和 24 条视口。三批合计每阶段 **173 个场景、532 条视口、1,076 张常规图、33 张键盘图和 3 张原生缩放图**，贯穿三阶段的逐图数为 1,112 组，三阶段合计 3,336 张。全量脚本核对 0 个缺图、0 个视口或角色错误、0 个键盘异常、0 个跨阶段渲染条件差异。`coverage.json` 的 totals 和各批明细可分别复算。

### 状态操作与证据

下表 S01–S18 均有通过的浏览器操作证据。各行注明真实写入、受控返回及专项断言的边界。表中“专项”包括实施 job 的生产 Web smoke、组件浏览器及单独调度的模态/设置/上传测试。合成 transport 仿真指定的错误和时序；在线 Git 使用仅在 runner 中提供 HTTP 服务的临时 bare 仓库。场景名称可以在离线截图索引内搜索。[实施 job 日志](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239/job/142531379156) · [专项测试结果](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/blob/c6a791a9d88ebf6e8ce8e754c17660566b0480a8/artifacts/ui-ux/20261201/regression.md)

| 状态 | 主批次实证与专项 | 补充验收 |
| --- | --- | --- |
| S01 登录 | `login-{loading,error,error-details,required,password-error,oidc-denied,combined-failed,help-expanded}`。密码回车提交真实 401/200，配置 503 后点重试，OIDC 方法及回调用同源响应。 | `login-password-pending` 挂起真实提交，记录禁用态，随后释放同一请求。 |
| S02 会话 | `session-expired-over-review`、`session-review-focus-restored`。实际退出临时账号后重新登录，编辑保留、底层 inert、焦点回嵌套弹窗且未写文件。root-modals 三种终局均通过 Tab/Shift+Tab 与取消。 | `more-oidc-account` 模拟第二名 OIDC 编辑并断言新工作台空白、无上一身份的恢复提示。 |
| S03 工作台 | `dashboard-guide-{expanded,dismissed}`、`dashboard-local-draft-{found,restored}`。loading 专项断言慢请求、失败、重试；dashboard-preview 用组件夹具断言过时缓存替换、脏文稿保留和新身份隔离。 | `dashboard-no-articles` 返回成功的空清单并断言工作台没有文稿行。 |
| S04 更多/指南 | `more`、`guide`、粗指针平板；英文、小屏横屏、深色、滚动与断点焦点迁移由 navigation-accessibility 实际操作。 | `guide-{online,persistent}-git` 及其 `-onboarding` 均实测；UX-05 修正持久工作区的保存/同步说明。`more-oidc-account` 为登录后账号卡。 |
| S05 列表 | 三种库、两层合集、`library-article-{empty,recovered}`；controls 验证可用语言改变和刷新，root-modals navigation-context 断言带筛选条件的返回及滚动。 | `library-{article,page,collection}-{no-content,parse-error,parse-details}`，关闭读错详情后焦点回原按钮。`article-filter-{draft,published}` 验证草稿和已发布文稿互不混入。 |
| S06 新建 | `create-article-invalid`、`select-template`、`create-series-resumed`、`create-chapter-needs-parent`、`new-article-editor`。真实操作 slug、父级选择、取消重新打开恢复草稿及进入编辑器。 | 主批次与创建对话框专项覆盖。 |
| S07 动态/话题 | `thread-detail`、`thread-editor`、`topic-editor`、`select-topics`、`create-topic-inline`，列表无匹配时实际清除并检查焦点及数据恢复。列表、语言与文稿关联的持久化另有 Studio 测试。 | `library-{thread,topic}-{no-content,parse-error,parse-details}`。操作批次实际创建草稿话题，同时选中已有话题，确认后保存动态并回读两个关联 ID；`topic-filter-{draft,published}` 核对两种筛选互斥。 |
| S08 发布 | `reference-{internal,external}`、`thread-publishing`、`publication-date`。输入有效外链、移除引用、仅标题启用、设/移时间与空值。 | `thread-reference-invalid`、`thread-reference-invalid-format` 验证地址和协议；`thread-publish-review`、`thread-publish-confirmed` 实测取消与确认，并读取临时裸仓库。 |
| S09 媒体 | `media-{library,details,empty-list,read-failed,read-recovered}` 和 `image-picker`。专项操作复制、文件夹、长路径、拖放/批传、进度、错误、折叠反馈及恢复后的队列。upload-collapsed-feedback 涵盖 38 组 UI、32 张 PNG。 | 专项上传合成 105 次请求，真实上传及文件变化另由 uploads 在临时站点断言。 |
| S10 外观 | `appearance`、`appearance-device-dark`。选择深色后刷新仍生效；controls 点恢复站点默认并核对配置；键盘专项另测强制色彩。 | `appearance-storage-failed`、`appearance-defaults-restored` 验证当前会话继续可用、设备默认值恢复，站点配置文件字节保持一致。 |
| S11 工作区 | `workspace`、`workspace-{dirty,review,ahead,behind,diverged,merged,offline,sync-recovered,uncommit-review}`。实际提交、断网重试、双方 HEAD 与合并祖先核对；取消不改提交。 | `workspace-check-pending`、`workspace-many-changes`、`workspace-{discard,publish}-{review,complete}`。打开、取消和确认均核对临时 Git 工作区与远端状态。 |
| S12 保存能力 | `save-options-{file,workspace,online}`、`editor-save-options-file`、`save-{branch-pending,branch-recovered,online-complete}`。三种存储核对选项门控、本地/远端默认值、未完成分支的重试，读取临时仓库确认保存结果。 | 主批次覆盖。 |
| S13 设置保存 | 八种表单标准状态与分支保存中断/重试；smoke 验证文件保存及刷新，app-locale-editors 验证脏草稿、冲突、离页保护。settings-mounted-safety 在 19 个隔离环境、82 次模拟 transport 中验证延迟与失联后的重新对账。 | 专项结果为浏览器断言，settings-mounted-safety 无截图。 |
| S14 关系/更新 | controls 切渠道和固定偏好、主题更新，smoke 切两种内容语言并分别读取保存内容。settings-relations-ownership 用组件夹具测加载、409/502、超时及重试成功时保留既有选择。 | `settings-activity-one-language`、`theme-check-{failed,recovered}` 验证单语隐藏语言切换、版本检查失败后点击重试成功。 |
| S15 编辑/恢复 | `article-{editor,editor-en,rich-editor,preview}`、`new-article-editor`、`editor-save-{error-retains-draft,recovered}`。smoke 让 Vditor 加载失败后重试、模拟过期 revision，断言旧内容完整。草稿恢复、切换语言和富文本保存的专项均通过。 | `page-shortcode-{source,preview,returned}` 验证短代码禁止富文本、移除后可用，往返预览原文逐字一致。基线的 [52,54] 选区丢为 [0,0]，修复后原型与实施均恢复 [52,54]。原生 Chrome 200% 缩放实际 reflow 至 720×450、DPR 2，Tab 可回正文，无横向溢出；恢复至 1440×900、DPR 1。 |
| S16 内容语言 | `add-language`、`article-manual-translation`、`translation-{awaiting-review,reviewed-draft}`。真实复制缺失译文，手动标记为 AI 辅助后审核，首次写入 503，重试并回读审核字段。localized-content-ownership 点击 AI/手动入口，模拟 POST 成功与冲突。 | `translation-ai-draft-created` 使用受控生成服务创建真实待审草稿；`translation-single-language` 断言一条语言 tab 和单语提示。 |
| S17 AI/删除 | `ai-summary-{generating,generation-error,generated}` 用合成回复实际重试、应用摘要；smoke 组合测试文本和图片能力门控。`delete-content`、`delete-all-languages` 实际切范围，401 被 root-modal 阻止且重新登录不重放。 | `cover-generation-{error,recovered}`、`delete-error-retains-document`、`delete-retry-complete` 核验图片失败后重试以及译文实际删除、原文保留。`delete-all-versions-{review,complete}` 验证两种语言完整列出后实际确认删除，回读临时站点检查两个版本消失、同目录附件和无关文稿完整。 |
| S18 页面配置 | 正文、普通模板及 14 个分组逐一进出。`page-custom-template` 核对暂无专属配置；`page-subscribe-appended-dirty` 在音乐模板内切入订阅组后编辑，断言禁止跨组，放弃后回读原值。pages 专项检查切模板、嵌套配置与分别存盘。 | 主批次与 pages 专项覆盖。 |
