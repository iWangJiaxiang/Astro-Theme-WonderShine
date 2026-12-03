# 依赖更新

基于 main 的 ae5514b。更新安全补丁和兼容的 npm 包，保持现有 Node、TypeScript、Vite 和 Markdown 的主版本。分别验证服务端、主题、迁移工具与消费者安装。移动 Git 升级 git2 后继续校验 URL、分支和路径，使用现有移动 Git 回归。Tauri 的 JS 与 Rust 插件配套更新，Android 更新器使用新的 AppCompat。远程执行 ci.yml 与 studio.yml，通过后合并。

首次远程构建确认 Linux x64 与 ARM64 的三个安装包和签名均已生成。新版打包器会把工具放在 bundle/appimage/tools；原收集器递归进入该目录，把工具误计为应用安装包。Linux 改为只从三个格式目录的顶层收集对应文件；保留数量与签名校验，在发行脚本测试中加入打包工具样本。

Studio 浏览器测试发现 HTTP 插件 2.10 把请求体改为二进制，把请求选项移到 client-config IPC 头。浏览器模拟器仍读取旧参数，导致它在记录离线请求前抛错。模拟器改为按插件源码解码，继续检查只读 Git 请求、OAuth 目标、重定向与请求头。产品使用插件的公开 fetch 接口。
