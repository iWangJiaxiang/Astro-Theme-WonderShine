// Run from a standalone npm site after installing the committed dependencies.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';

const theme = '@wondershine/theme';
const requireSite = createRequire(join(process.cwd(), 'package.json'));
const themeManifest = requireSite.resolve(theme + '/package.json');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const manifest = readJson('package.json');
const dependencies = manifest.dependencies ?? {};
const cli = '@wondershine/cli';
const usesCli = Boolean(dependencies[cli]) || manifest.scripts?.verify === 'wondershine verify';
const dependency = dependencies[theme];
if (dependency?.startsWith('file:') || !themeManifest.includes(sep + 'node_modules' + sep)) {
  console.log('Using the local WonderShine theme dependency.');
} else {
  const { parse } = createRequire(themeManifest)('smol-toml');
  const config = existsSync('config.toml') ? parse(readFileSync('config.toml', 'utf8')) : {};
  const settings = config.extra?.theme ?? {};
  const channel = settings.channel ?? 'latest';
  const patterns = {
    latest: /^\d+\.\d+\.\d+$/,
    next: /^\d+\.\d+\.\d+-(?:beta|rc)\.\d+$/,
    canary: /^\d+\.\d+\.\d+-canary\.\d+$/,
  };
  if (!Object.hasOwn(patterns, channel) || typeof channel !== 'string') throw new Error('Unknown WonderShine theme channel');
  if (settings.pinned !== undefined && typeof settings.pinned !== 'boolean') throw new Error('Expected a boolean for extra.theme.pinned');
  const npm = (args, stdio) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: 'utf8', stdio });
  const version = settings.pinned ? settings.version
    : JSON.parse(npm(['view', theme, 'dist-tags', '--json', '--prefer-online'], ['ignore', 'pipe', 'inherit']))[channel];
  if (typeof version !== 'string' || !(settings.pinned ? /^\d+\.\d+\.\d+(?:-(?:beta|rc|canary)\.\d+)?$/ : patterns[channel]).test(version)) throw new Error('Missing or invalid theme version for ' + channel);
  if (process.argv.includes('--write-lock')) {
    const lockPath = 'package-lock.json';
    const lockedVersion = (name = theme) => readJson(lockPath).packages?.['node_modules/' + name]?.version;
    const installedTheme = readJson(themeManifest);
    const supportsCli = installedTheme.version !== version || installedTheme.exports?.['./site'];
    const updateCli = usesCli && supportsCli && (dependencies[cli] !== version || lockedVersion(cli) !== version);
    if (dependency !== version || lockedVersion() !== version || updateCli) {
      const targets = [theme + '@' + version];
      // Read metadata once for the selected version, including when Studio updated the theme pin.
      const pinAstro = patterns.latest.test(dependencies.astro ?? '');
      if (updateCli || pinAstro) {
        const release = installedTheme.version === version ? installedTheme : JSON.parse(npm(
          ['view', theme + '@' + version, '--json', '--prefer-online'], ['ignore', 'pipe', 'inherit']
        ));
        if (updateCli && release.exports?.['./site']) targets.push(cli + '@' + version);
        const astro = release.peerDependencies?.astro;
        if (pinAstro && patterns.latest.test(astro ?? '') && astro !== dependencies.astro) targets.push('astro@' + astro);
      }
      npm(['install', '--package-lock-only', '--save-exact', '--ignore-scripts', '--no-audit', '--no-fund', '--workspaces=false', ...targets], 'inherit');
      if (readJson('package.json').dependencies[theme] !== version || lockedVersion() !== version) throw new Error('Theme lock does not match ' + version);
    }
  } else {
    if (readJson(themeManifest).version !== version) {
      npm(['install', '--no-save', '--ignore-scripts', '--no-audit', '--no-fund', '--workspaces=false', theme + '@' + version], 'inherit');
    }
    if (readJson(themeManifest).version !== version) throw new Error('Installed theme does not match ' + version);
  }
  console.log(`WonderShine theme ${version} (${channel}, ${settings.pinned ? 'pinned' : 'following channel'})`);
}
