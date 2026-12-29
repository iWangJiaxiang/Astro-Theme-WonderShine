# @wondershine/theme

Astro theme Integration for articles, threads, topics and multilingual publishing.

Use `wondershine()` in `astro.config.mjs`. The consumer owns `config.toml`, `data*.toml`, `content/`, `public/`, and optional `compatibility/heading-aliases.json`. Theme defaults, locales and assets are loaded from this package.

[Generative engine optimization (GEO)](https://github.com/iWangJiaxiang/WonderShine/blob/main/docs/configuration.md#生成式引擎优化geo) is on by default. The ARD manifest at `/.well-known/ard.json` lists each language's `llms.txt` and `llms-full.txt` and the sitemap. Indexable content pages link to a Markdown version at their canonical path followed by `index.md`. Set `enable = false` under `[extra.geo]` to disable these files.

By default, `robots.txt` asks GPTBot, ClaudeBot and CCBot to avoid the entire site. AI search crawlers follow the general rules. This policy is independent of GEO. Set `block_ai_training = false` under `[extra.robots]` to apply the general rules to these three crawlers as well.

In `data.toml` or a language override, set `geo.recommend_posts` to an ordered list of post or chapter paths relative to `content/`. The AI index fills up to six slots by date. Use `[]` for recent items only or `"home"` to follow the homepage picks, the existing default. The theme automatically adds the WonderShine technology note to both indexes.

Set an optional `extra.site.author.bio` and translate it under `extra.locale.<lang>.site.author`. Define social profiles once in `extra.social.links` and order their IDs independently in `sidebar`, `footer_left`, `footer_right` and `geo`. Only `author_profile = true` identifies the author in structured data. Set `extra.geo.show_social_links = true` to include the selected public links in both indexes. Legacy sidebar, footer and `same_as` settings remain readable until migration.

Static generation is the default. Deploy `dist/` without a server adapter or cloud credentials.

For optional on-demand rendering on EdgeOne Pages, keep the [adapter configuration](https://github.com/iWangJiaxiang/WonderShine/blob/main/examples/edgeone/astro.config.mjs), [content publisher](https://github.com/iWangJiaxiang/WonderShine/blob/main/examples/edgeone/publish-edgeone.mjs) and [workflow](https://github.com/iWangJiaxiang/WonderShine/blob/main/examples/edgeone/publish-content.yml) together. After the first deployment and each template or static asset update, manually run **Publish blog content** on the deployed branch. Automatic syncs check that the template still matches this deployment.

The publisher passes `isCacheable: isEdgeOneCacheablePath` to `publishSite`. Paths containing `*`, `:`, `[` or `]` bypass caching and purge retries. Requests with query strings also bypass caching. If a purge fails, retry the workflow to resume from the first unconfirmed batch.

Other Astro adapters can use `platform: 'astro'` with their own content source and cache provider. See the [setup guide](https://github.com/iWangJiaxiang/WonderShine/blob/main/docs/on-demand.md) for the storage contract, CDN settings and rollback.

Each equipment card with a photo uses one site-owned source image. Place it in `src/assets/equipments/` under the site root and set `img = "src/assets/equipments/keyboard.webp"` in a `[[equipment.groups.items]]` entry in `data.toml`. Astro serves an AVIF source with a WebP fallback.

Options: `siteRoot` selects the content directory (default: Astro project root). `ASTRO_SITE_ROOT`, `ASTRO_SITE_URL`, and `ASTRO_OUT_DIR` support isolated builds. A build process handles one site at a time.

Custom CSS: `public/css/custom.css`. Exported components: `@wondershine/theme/components/*`; layouts: `@wondershine/theme/layouts/*`. No Tera renderer, submodule or personal site checkout is required.

License: AGPL-3.0-or-later. Source: https://github.com/iWangJiaxiang/WonderShine

For a fresh copy of the Starter, run `npm install` to use the versions in its manifest. Use `npm run theme:install` only to switch to the stable release and its matching Astro peer. This may downgrade the theme and remove the CLI. Check the [upgrade guide](https://github.com/iWangJiaxiang/WonderShine/blob/main/docs/upgrading.md) before switching channels, especially if you use on-demand rendering.

| Channel | Audience | Check compatibility |
| --- | --- | --- |
| latest | Stable sites (default) | `npm view @wondershine/theme@latest version peerDependencies exports` |
| next | Public beta and release candidate testers | `npm view @wondershine/theme@next version peerDependencies exports` |
| canary | Sites following verified main changes | `npm view @wondershine/theme@canary version peerDependencies exports` |

Install the selected theme version and its required Astro version together. Replace the placeholders with the versions returned above. If your blog uses the CLI, include `"@wondershine/cli@<theme-version>"` in the same command. Commit the manifest and lockfile.

```sh
npm install --save-exact "@wondershine/theme@<theme-version>" "astro@<astro-version>"
```

Verified main changes publish directly to npm canary. Beta and RC use GitHub prereleases, and stable versions use full GitHub Releases. Manual runs validate the packed package without publishing. See `docs/npm-releases.md` in the source repository for trusted publisher setup and prerelease rules.
