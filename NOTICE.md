# Attribution and third-party assets

WonderShine's Astro implementation and WonderShine Studio are maintained by Jiaxiang Wang. They were extracted from the WonderShine theme migration workspace; the independent repository retains the existing GNU AGPL v3-or-later license.

The visual theme originates from WonderShine (previously distributed for Zola), with upstream design/code lineage from chengzhongxue/halo-theme-hao and the projects credited there. Changing the renderer does not erase their attribution. The previous package metadata referring to Abridge/MIT is not used as the license of this derivative work.

Browser libraries are installed from npm. The theme copies their runtime files and upstream licensing information into the generated site's `libs/` directory. The Waline bundle includes the comment form and recent comments. The Astro-aware Meting player, theme styles, canvas animation and IcoMoon font retain their original notices and local adaptations.

The neutral SVG examples under `packages/theme/assets/img` were created for this extraction. No personal photographs, QR codes, music collections, friend lists, analytics keys, or authored blog posts were copied into the demo.

Studio mobile Git uses git2-rs (MIT or Apache-2.0) and libgit2 (GPL-2.0 with linking exception). Mobile builds also include OpenSSL (Apache-2.0). License texts and bundled component notices are available from the respective upstream projects. [git2-rs](https://github.com/rust-lang/git2-rs) / [libgit2](https://github.com/libgit2/libgit2/blob/v1.9.7/COPYING) / [OpenSSL](https://github.com/openssl/openssl/blob/master/LICENSE.txt)
