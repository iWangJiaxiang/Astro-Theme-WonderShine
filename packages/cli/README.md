# @wondershine/cli

Run in a WonderShine blog with Astro and a theme exposing `@wondershine/theme/site`. Install the CLI matching the theme version. Node.js 22.23.4 or newer is required.

```sh
npx wondershine build
npx wondershine check
npx wondershine verify
```

`build` runs the site's local Astro executable. `check` reads the installed theme's content, route and feed definitions and compares them with the existing static output. `verify` runs both in order. Use `--root DIR` to select a site and `--out-dir DIR` to override `ASTRO_OUT_DIR` (default `dist`, relative to the site root). Build output directories are managed by Astro.

Checks cover generated pages, canonical links, navigation, main content, local links, fragments, media, content assets, feed envelopes and sitemap URLs. External sites are never fetched by the checker. There are no required posts, thread IDs, languages or tag names. Historical URL lists and link exceptions belong to individual sites.

When the theme reports GEO indexes, `check` also verifies that each language's `llms.txt` and `llms-full.txt` exist and are nonempty. The local link check covers Markdown alternates declared in the HTML.

When the theme reports crawl rules, `check` compares the generated `robots.txt` and `robot.txt` with the current site configuration. For custom files, it checks only that the files exist.

## Blog CI

```sh
npx wondershine ci init --platform github
npx wondershine ci init --platform cnb --print
```

Choose `github`, `gitlab`, `cnb`, `forgejo` or `jenkins`. Run in the blog repository root or select it with `--root DIR`. The command creates one platform configuration and preserves existing files. Use `--print` to preview the template or adapt steps for an existing pipeline.

Commit the generated file with your blog's `package.json` and `package-lock.json`. Each template uses Node.js 24 and runs `npm ci` followed by `npx --no-install wondershine verify` without publishing or updating dependencies. For Forgejo, match the Docker runner label to your instance. For Jenkins, configure a Pipeline from SCM with Docker Pipeline support.

## Node.js API

```js
import { verify } from '@wondershine/cli';

const result = await verify({ root: './my-blog' });
if (result.errors.length) {
  console.error(result.errors.join('\n'));
  process.exitCode = 1;
}
```

The Node API exports `build`, `check` and `verify`. Build and loading errors reject the promise. Validation returns page, feed and asset counts plus an array of errors. The command line exits nonzero for either kind of failure.
