# @wondershine/cli

Run in a WonderShine blog with Astro and a theme exposing `@wondershine/theme/site`. Install the CLI matching the theme version. Node.js 22.23.4 or newer is required.

```sh
npx wondershine build
npx wondershine check
npx wondershine verify
```

`build` runs the site's local Astro executable. `check` reads the installed theme's content, route and feed definitions and compares them with the existing static output. `verify` runs both in order. Use `--root DIR` to select a site and `--out-dir DIR` to override `ASTRO_OUT_DIR` (default `dist`, relative to the site root). Build output directories are managed by Astro.

Checks cover generated pages, canonical links, navigation, main content, local links, fragments, media, content assets, feed envelopes and sitemap URLs. External sites are never fetched by the checker. There are no required posts, thread IDs, languages or tag names. Historical URL lists and link exceptions belong to individual sites.

```js
import { verify } from '@wondershine/cli';

const result = await verify({ root: './my-blog' });
if (result.errors.length) {
  console.error(result.errors.join('\n'));
  process.exitCode = 1;
}
```

The Node API exports `build`, `check` and `verify`. Build and loading errors reject the promise. Validation returns page, feed and asset counts plus an array of errors. The command line exits nonzero for either kind of failure.
