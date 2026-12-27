# Attribution and third-party assets

WonderShine's Astro implementation and WonderShine Studio are maintained by Jiaxiang Wang. They were extracted from the WonderShine theme migration workspace; the independent repository retains the existing GNU AGPL v3-or-later license.

The visual theme originates from WonderShine (previously distributed for Zola), with upstream design/code lineage from chengzhongxue/halo-theme-hao and the projects credited there. Changing the renderer does not erase their attribution. The previous package metadata referring to Abridge/MIT is not used as the license of this derivative work.

Browser libraries are installed from npm. The theme copies their runtime files and upstream licensing information into the generated site's `libs/` directory. The Astro-aware Meting player, theme styles, canvas animation and IcoMoon font retain their original notices and local adaptations.

The neutral SVG examples under `packages/theme/assets/img` were created for this extraction. No personal photographs, QR codes, music collections, friend lists, analytics keys, or authored blog posts were copied into the demo.

Studio includes [QRCode.js](https://github.com/davidshimjs/qrcodejs) ([MIT](apps/studio/public/licenses/QRCode.js.txt), copyright 2012 davidshimjs) and [Noto Sans SC](apps/studio/public/licenses/NotoSansSC.txt) (SIL Open Font License 1.1). The dependency versions are recorded in [package-lock.json](package-lock.json) and [Cargo.lock](apps/studio/src-tauri/Cargo.lock).

Studio's Windows dependencies include [webpki-roots](https://crates.io/crates/webpki-roots/1.0.11). Its root certificate data derives from [CCADB](https://www.ccadb.org/rootstores/usage#ccadb-data-usage-terms) and is covered by the [Community Data License Agreement, Permissive 2.0](apps/studio/public/licenses/webpki-roots.txt).

The Windows installer uses [NSIS](https://nsis.sourceforge.io/License) and [Tauri's NSIS integration](https://github.com/tauri-apps/tauri/tree/tauri-cli-v2.13.0/crates/tauri-bundler/src/bundle/windows/nsis). The upstream NSISdl, StartMenu, System, nsDialogs and nsis_tauri_utils plugins are excluded from Studio's SignPath requests. The Windows webview uses the Microsoft Edge WebView2 Runtime, a separately distributed [Microsoft system component](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

Studio desktop and mobile Git use git2-rs (MIT or Apache-2.0) and libgit2 (GPL-2.0 with linking exception). Mobile builds also include OpenSSL (Apache-2.0). License texts and bundled component notices are available from the respective upstream projects. [git2-rs](https://github.com/rust-lang/git2-rs) / [libgit2](https://github.com/libgit2/libgit2/blob/v1.9.7/COPYING) / [OpenSSL](https://github.com/openssl/openssl/blob/master/LICENSE.txt)
