import assert from 'node:assert/strict';
import { mkdir, stat } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Screenshot the production artifact on the disposable CI runner, without deploying it.
const origin = 'http://127.0.0.1:4178';
const out = 'temp/site-browser';
const chrome = process.env.STUDIO_TEST_BROWSER;
assert.ok(chrome, 'Provide the Chrome executable installed by CI');
const run = promisify(execFile);
const server = spawn('python3', ['-m', 'http.server', '4178', '--bind', '127.0.0.1', '--directory', 'apps/site/dist'], { stdio: 'inherit' });
const exited = once(server, 'exit');
try {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null) throw new Error('Static preview exited before capture');
    if (await fetch(origin).then(response => response.ok, () => false)) break;
    if (i >= 49) throw new Error('Static preview did not start');
    await delay(100);
  }
  await mkdir(out, { recursive: true });
  for (const width of [390, 1440]) {
    for (const [name, path] of [['home', '/'], ['docs', '/docs/'], ['start', '/docs/getting-started/']]) {
      assert.equal((await fetch(origin + path)).status, 200, path);
      const image = resolve(out, `${name}-${width}.png`);
      await run(chrome, ['--headless', '--disable-background-networking', '--hide-scrollbars',
        `--window-size=${width},${width === 390 ? 844 : 900}`, `--screenshot=${image}`, origin + path], { timeout: 30000 });
      assert.ok((await stat(image)).size > 0, image);
    }
  }
} finally {
  server.kill();
  await exited;
}
