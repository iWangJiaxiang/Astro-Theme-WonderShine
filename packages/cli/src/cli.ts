import { parseArgs } from 'node:util';
import { initCi, platforms } from './ci.js';
import { build, check, verify } from './index.js';

const ciUsage = `wondershine ci init --platform <${platforms.join('|')}> [--root DIR] [--print]`;
const usage = `Usage: wondershine <build|check|verify> [--root DIR] [--out-dir DIR]
       ${ciUsage}

  build    Run the site's installed Astro build
  check    Check existing output against the site's theme and content
  verify   Build, then check the generated site
  ci init  Create a CI configuration without overwriting existing files
  --print  Show the CI template without writing it`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      'out-dir': { type: 'string' },
      platform: { type: 'string' },
      print: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const [command, subcommand] = positionals;
  if (command === 'ci') {
    if (subcommand !== 'init' || positionals.length !== 2 || values['out-dir'] !== undefined) {
      throw new Error(`Usage: ${ciUsage}`);
    }
    return initCi(values.platform, values.root, values.print);
  }
  if (values.platform !== undefined || values.print) {
    throw new Error('--platform and --print are only available for ci init');
  }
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
