# WonderShine Studio Web 审查与复跑

在本目录打开 [index.html](index.html)，输入页面名、像素宽度或问题编号即可同时查看基线、React 原型和实施截图。每张图都可打开原图。结果与操作证据分别见[覆盖矩阵](../../../plan/studio-ux-20261201/coverage.md)、[问题台账](issues.md)、[构建与回归](regression.md)、[逐图像素差](results.json)和[模板分母核对](coverage.json)。首屏和长图分别列出变化区域及原因。[首屏复核](visual-first.md) · [全页与滚动面板](visual-full.md)

## 范围与版本

工作分支为 `feat/studio-ux-dec01`，基线产品代码为 `77a5781`。Studio 是 Vite、React 和 TypeScript 单页应用；当前入口是 `/`。登录方式、内容类型、语言、保存能力、编辑 tab 与设置 schema 会改变页面。分母取 44 个页面模板或显著布局变体，桌面和手机各 44 格。另有平板、粗指针、明暗色、强制色和账号状态等专项。主题网站和 Tauri 专用系统页不在 Studio Web 范围内。

初轮三个阶段使用同一版本的页面夹具、浏览器、Noto 字体、DPR、合成站点与显示时间。服务口令、远端 Git、内容写入和所有用户资料都在 runner 的临时站点内。OIDC 登录方式与身份边界在测试浏览器模拟；没有连接外部身份服务。AI 摘要和版本、封面有关的网络响应使用测试样本。浏览器原生必填气泡沿用 runner 自身语言。

| 批次 | 提交 | 验收 |
| --- | --- | --- |
| 基线取证、原型生成 | `fd34d94` | [基线](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615347652) · [原型](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615352327) |
| 共享焦点 token | `a83f6ae` | 键盘专项的颜色、线宽及强制色读数 |
| 主内容跳转与共享颜色输入 | `c48702c` | 首次 Tab、Enter、下一次 Tab；格式错误和修正 |
| 写作区、列表空态与焦点恢复 | `a5c05de` | [全量截图、Studio 构建与浏览器回归](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46615491239) |
| 持久 Git 指南 | `a75d623` | 两种 Git 模式，工作台与独立指南分别验证 |
| 源码选区与内部滚动 | ff4ba7d | 从预览切回时恢复长文位置，工具栏保持焦点 |

最终各阶段覆盖 44/44 个页面模板、88/88 个桌面与手机格及全部模板的平板。三个批次合计每阶段 173 个场景、532 条视口记录、1,112 张图，三阶段共 3,336 张。136 次逐模板键盘探测和 18 组必测状态的实际操作结果见覆盖矩阵。

| 最终验收批次 | 基线 | 原型 | 实施 |
| --- | --- | --- | --- |
| 44 模板、逐页键盘、构建与回归 | [46619136803](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619136803) | [46619149113](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619149113) | [46619252736](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619252736) |
| 46 个补充场景、缩放与源码选区 | [46619131843](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619131843) | [46619142596](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619142596) | [46619247090](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46619247090) |
| 话题关联、筛选和多语言删除 | [46620305122](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620305122) | [46620311401](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620311401) | [46620318138](https://github.com/iWangJiaxiang/Astro-Theme-WonderShine/actions/runs/46620318138) |

## 运行原型与验证

在本分支，以 GitHub Actions 的 `Verify theme and Studio` 手动入口选择三个阶段。工作流会在临时 checkout 中按阶段正向或反向应用 [React/CSS 补丁](prototype.patch)、[Git 指南补丁](guide.patch) 和 [选区补丁](selection.patch)，然后构建同一生产入口。正常 Studio 入口、Vite 打包、现有组件和真实内容密度用于所有阶段。分支已包含实施后源码；产品代码可独立 cherry-pick。

```sh
for stage in before prototype after; do
  gh workflow run ci.yml --ref feat/studio-ux-dec01 -f studio_ux="$stage"
  gh workflow run ci.yml --ref feat/studio-ux-dec01 -f studio_ux="$stage" -f studio_ux_extra=true
done
```

检查现有界面时使用 `studio_ux=current`。该入口运行当前源码及与 after 相同的截图布局断言，跳过历史补丁。

当前分支的 `studio_ux_extra=true` 默认运行全部附加场景，含话题和删除。只重跑话题、筛选和删除可另指定 `-f studio_ux_group=actions`。本次历史验收分两次收集附加场景，以下下载命令保留原来的目录分组。完整重跑时仅下载合并的 extra 产物即可。

在 GitHub Actions 结果页下载对应 artifact。常规三阶段放在本目录的 `before/`、`prototype/`、`after/`；附加场景放在相应阶段的 `extra/`，话题关联、筛选和全部语言删除放在 `actions/`；回归截图与 JSON 放在 `regression/`。专用 workflow 的 artifact 保留 30 天。以下命令在本目录中执行，RUN、STAGE 对应上表的运行和阶段。

```sh
gh run download "$RUN" -n "studio-ux-$STAGE" -D "$STAGE"
gh run download "$EXTRA_RUN" -n "studio-ux-$STAGE-extra" -D "$STAGE/extra"
gh run download "$ACTIONS_RUN" -n "studio-ux-$STAGE-actions" -D "$STAGE/actions"
gh run download 46619252736 -n studio-ux-regression -D regression
python3 coverage.py
python3 review.py
```

最后两条命令只读取下载的结果，使用 Python 3 标准库和系统 libcairo，不安装依赖或运行 Studio。原始报告记录输入方式、浏览器、语言、角色、URL、视口、页面高度和实际活动元素。每张图记录 SHA-256；比较时完整解码 PNG，按像素比较三个阶段，并检查尺寸、空图与异常。机器比较与独立视觉复核分别留存。

## 回退与交接

按从新到旧的顺序回退产品提交，隔离工作树和主分支互不影响。若只需采用某项修复，先保留它所依赖的共享 token 与文案。审计脚本和报告在独立提交中，可单独保留。回退操作不涉及站点数据、工作区提交或远端同步。


```sh
git revert --no-edit ff4ba7d a75d623 a5c05de c48702c a83f6ae
```

用临时源码副本按顺序应用三个原型补丁，12 个生产文件与 ff4ba7d 逐字节相同。按逆序撤销，12 个文件与 77a5781 逐字节相同。

同一目录下的 PNG 随验收分支保存。本地打开审查页或克隆该分支均可查看，不依赖远程 artifact 的保留期。
