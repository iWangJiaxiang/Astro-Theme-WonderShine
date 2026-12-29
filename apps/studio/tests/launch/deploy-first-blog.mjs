import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:https';
import { dirname, join } from 'node:path';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';

// Continue from the exact folder and article saved through Studio's UI.
// The remote, private key and HTTPS endpoint all stay on the disposable runner.
export async function deployFirstBlog(root, article, evidence) {
  const base = dirname(root);
  const remote = join(base, 'first-blog.git');
  const checkout = join(base, 'publication');
  const run = (cwd, executable, ...args) => execFileSync(executable, args, { cwd, encoding: 'utf8', stdio: 'inherit' });
  const host = 'studio-launch-ci.pages.dev';
  const address = 'https://' + host;
  const config = await readFile(join(root, 'config.toml'), 'utf8');
  assert.match(config, /https:\/\/blog\.invalid/);
  await writeFile(join(root, 'config.toml'), config.replace('https://blog.invalid', address));
  await mkdir(join(root, 'public/uploads'), { recursive: true });
  await writeFile(join(root, 'public/uploads/garden.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="green"/></svg>');
  run(root, 'npm', 'run', 'theme:install');
  run(root, 'git', 'init', '--bare', '-b', 'main', remote);
  run(root, 'git', 'remote', 'add', 'origin', remote);
  run(root, 'git', 'add', 'config.toml', 'package.json', 'package-lock.json', article, 'public/uploads/garden.svg');
  run(root, 'git', '-c', 'user.name=Writer', '-c', 'user.email=writer@example.invalid', 'commit', '-m', 'Publish first post');
  run(root, 'git', 'push', '-u', 'origin', 'main');
  run(base, 'git', 'clone', '--no-local', remote, checkout);
  run(checkout, 'npm', 'ci');
  const manifest = JSON.parse(await readFile(join(checkout, 'package.json'), 'utf8'));
  const build = manifest.dependencies['@wondershine/cli'] ? 'verify' : 'build';
  run(checkout, 'npm', 'run', build);

  const certificate = join(base, 'blog.crt');
  const key = join(base, 'blog.key');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=' + host, '-addext', 'subjectAltName=DNS:' + host, '-out', certificate, '-keyout', key], { stdio: 'ignore' });
  const cert = await readFile(certificate);
  const app = new Hono();
  app.use('*', serveStatic({ root: join(checkout, 'dist') }));
  const server = serve({ fetch: app.fetch, createServer, hostname: '127.0.0.1', port: 0,
    serverOptions: { cert, key: await readFile(key) } });
  await once(server, 'listening');
  const responses = {};
  async function visit(path, expected = 200) {
    const request = get({ hostname: '127.0.0.1', port: server.address().port, path, servername: host, ca: cert, headers: { host } });
    const [response] = await once(request, 'response');
    const chunks = [];
    for await (const chunk of response) chunks.push(chunk);
    responses[path] = response.statusCode;
    assert.equal(response.statusCode, expected, 'Check reader URL ' + path);
    return Buffer.concat(chunks).toString();
  }
  try {
    const home = await visit('/');
    assert.match(home, /First blog/);
    for (const section of ['articles', 'about', 'threads', 'topics', 'collections', 'timeline']) {
      assert.ok(home.includes('/' + section + '/'), 'Missing navigation for ' + section);
      await visit('/' + section + '/');
    }
    const feed = await visit('/atom.xml');
    assert.match(feed, /Garden news/);
    const sitemap = await visit('/sitemap.xml');
    const links = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
    const post = links.find(link => /^\/articles\/.+/.test(link.pathname));
    assert.equal(post?.origin, address, 'Missing public article URL');
    assert.ok(home.includes(post.pathname), 'Article must be reachable from home');
    const page = await visit(post.pathname);
    assert.ok(page.includes(post.href), 'The canonical URL must match the deployed article');
    assert.match(page, /A first post from Studio/);
    assert.match(page, /garden\.svg/);
    assert.match(await visit('/uploads/garden.svg'), /<svg/);
    for (const privateFile of ['/config.toml', '/.git/config', '/package-lock.json', '/' + encodeURI(article)]) {
      await visit(privateFile, 404);
    }
    const report = { scope: 'Isolated HTTPS on CI loopback', build, dependencies: manifest.dependencies, article, responses };
    console.log('First blog deployment', report);
    await writeFile(join(evidence, 'first-blog-deployment.json'), JSON.stringify(report, null, 2));
  } finally {
    server.close();
  }
}
