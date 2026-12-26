import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { studioWorkflow } from '../apps/studio/scripts/release/apple-checks.mjs';

export function readPaths(args) {
  const output = execFileSync('git', args, {
    encoding: 'utf8',
    stdio: 'pipe',
    maxBuffer: 32 * 1024 * 1024,
  });
  return output.split('\0').filter(Boolean);
}

// A missing diff requires full verification, but cannot justify automatic uploads.
export function changedPaths(eventName, event, sha) {
  try {
    const diff = ['diff', '--name-only', '--no-renames', '-z'];
    if (eventName === 'pull_request') {
      const { base, head } = event.pull_request;
      return readPaths([...diff, base.sha + '...' + head.sha, '--']);
    }
    if (eventName === 'push' && !event.deleted) {
      if (/^0+$/.test(event.before)) {
        return readPaths(['ls-tree', '-r', '--name-only', '-z', sha]);
      }
      return readPaths([...diff, event.before, sha, '--']);
    }
  } catch {
    console.warn('::warning::Cannot determine changed files. Running full verification without automatic uploads.');
  }
  return null;
}

const allChecks = ['theme', 'migration', 'studio', 'native', 'allPlatforms'];

function checksForPath(path) {
  // Markdown in examples is published site content. Only skip known documentation.
  if (/^(docs|plan|assets\/readme)\//.test(path) ||
      /^(apps\/studio\/|packages\/(theme|cli)\/)?(README|AGENTS|NOTICE)\.md$/.test(path)) {
    return [];
  }
  if (path.startsWith('apps/studio/tests/native/')) {
    const testFile = path.slice('apps/studio/tests/native/'.length);
    if (testFile.startsWith('android') || testFile === 'prepare-android-update.sh') {
      return ['studio', 'android'];
    }
    if (testFile.startsWith('ios-accessibility/')) {
      return ['studio', 'ios'];
    }
    if (testFile.startsWith('macos')) {
      return ['studio', 'macos-arm64'];
    }
    return ['studio', 'native', 'allPlatforms'];
  }
  if (path.startsWith('apps/studio/')) {
    const checks = ['studio'];
    if (/^apps\/studio\/(core|shared|server)\//.test(path)) {
      // Both migration and template fixtures exercise Studio's content service.
      checks.push('integration', 'migration');
    }
    if (/^apps\/studio\/tests\/(templates\/|astro-build\.ts$)/.test(path)) {
      checks.push('integration');
    }
    // Vite and copy-app-assets both import server/vendor.ts for offline editors.
    const relative = path.slice('apps/studio/'.length);
    const webOnly = /^(server|cloud-functions|stories|\.storybook)\//.test(relative) ||
      ['edgeone.json', '.env.example'].includes(relative);
    if (relative === 'server/vendor.ts') {
      checks.push('native', 'allPlatforms');
    } else if (!webOnly && !relative.startsWith('tests/')) {
      checks.push('native');
    }
    return checks;
  }
  if (path.startsWith('packages/cli/')) {
    return ['packages'];
  }
  if (/^packages\/theme\/(src\/lib\/|assets\/|package\.json$)/.test(path)) {
    // The Studio clients import theme helpers, fonts and icons directly.
    return allChecks;
  }
  if (path.startsWith('packages/theme/styles/') || path.startsWith('examples/demo/')) {
    return ['theme'];
  }
  if (path.startsWith('packages/theme/') || path.startsWith('examples/starter/')) {
    return ['theme', 'migration'];
  }
  if (path === 'tests/responsiveness-budgets.test.ts') {
    return ['studio'];
  }
  if (/^\.github\/actions\/(browser-fonts|studio-browser|theme-images)\//.test(path)) {
    return ['theme', 'studio'];
  }
  if (path === 'package-lock.json' || path === 'package.json' || path === 'scripts/ci-changes.mjs' ||
      path.startsWith('.github/actions/studio-node/')) {
    return allChecks;
  }
  if (studioWorkflow(path)) {
    return ['studio', 'native'];
  }
  if (path === 'scripts/migrate-site.ts' || path === 'tests/migration.test.ts') {
    return ['integration', 'migration'];
  }
  if (path.startsWith('tests/') || /^scripts\/(build-theme|npm-|test-|theme-|lighthouse-)/.test(path) ||
      /^\.github\/workflows\/(ci|npm-publish|lighthouse|source)\.yml$/.test(path)) {
    return ['theme', 'migration'];
  }
  if (path.startsWith('.github/workflows/repo-assist.') || path.startsWith('.github/aw/') ||
      path === 'scripts/check-source.mjs' || path === 'scripts/patch_ghaw_codex_secrets.sh') {
    // The Source contracts workflow checks the generated file and its secret bindings.
    return [];
  }
  // New workspaces and unknown build inputs need full verification.
  return allChecks;
}

export function verificationPlan(paths) {
  const checks = new Set(paths === null ? allChecks : paths.flatMap(checksForPath));
  let scope = 'skip';
  if (checks.has('theme') || (checks.has('packages') && checks.has('integration'))) {
    scope = 'full';
  } else if (checks.has('packages')) {
    scope = 'packages';
  } else if (checks.has('integration')) {
    scope = 'integration';
  }
  return {
    scope,
    migration: checks.has('migration'),
    studio: checks.has('studio'),
    native: checks.has('native'),
    testPlatforms: ['android', 'ios', 'macos-arm64'].filter(platform => checks.has(platform)),
    allPlatforms: checks.has('allPlatforms'),
  };
}

if (process.argv[1]?.endsWith('/ci-changes.mjs')) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const { GITHUB_EVENT_NAME: name, GITHUB_SHA: sha } = process.env;
  const paths = changedPaths(name, event, sha);
  let { scope, migration, studio } = verificationPlan(paths);
  if (name === 'workflow_dispatch') {
    scope = event.inputs?.scope || 'full';
    if (!['full', 'packages', 'integration'].includes(scope)) {
      throw new Error('Select full, packages or integration for theme verification.');
    }
    migration = scope !== 'packages';
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `scope=${scope}\nmigration=${migration}\nstudio=${studio}\n`);
  const summary = `Theme checks: ${scope} / Windows migration: ${migration} / Commit: ${sha}`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
}
