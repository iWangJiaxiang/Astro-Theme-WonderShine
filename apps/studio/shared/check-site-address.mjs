// Copied to scripts/ in Studio-created blogs only. Local preview stays available.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isPublicRoot } from './site-address.mjs';

const theme = createRequire(import.meta.url).resolve('@wondershine/theme/package.json');
const { parse } = createRequire(theme)('smol-toml');
const config = parse(readFileSync('config.toml', 'utf8'));
if (!isPublicRoot(process.env.ASTRO_SITE_URL || config.base_url)) {
  console.error('请在 Studio 站点信息中填写正式域名根网址。本地预览请用 npm run dev。');
  console.error('Set base_url in config.toml to the public site root before building. For local preview use npm run dev.');
  process.exitCode = 1;
}
