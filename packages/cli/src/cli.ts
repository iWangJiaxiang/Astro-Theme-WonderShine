import { parseArgs } from 'node:util';
import { build, check, verify } from './index.js';

const usage = `Usage: wondershine <build|check|verify> [--root DIR] [--out-dir DIR]

  build    Run the site's installed Astro build
  check    Check existing output against the site's theme and content
  verify   Build, then check the generated site`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      'out-dir': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const [command] = positionals;
  if (positionals.length !== 1 || !['build', 'check', 'verify'].includes(command)) {
    throw new Error(usage);
  }

  const options = { root: values.root, outDir: values['out-dir'] };
  if (command === 'build') return build(options);

  const result = await (command === 'verify' ? verify(options) : check(options));
  console.log(`Checked ${result.pages} pages, ${result.feeds} feeds and ${result.assets} content assets.`);
  if (result.errors.length) {
    for (const error of result.errors) console.error(error);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
