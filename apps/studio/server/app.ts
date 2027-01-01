import { managePhoto, optimizePhoto, previewOptimization, reviewOptimization } from '../core/photo-actions.js';
import { importMedia } from '../core/media-import.js';
import { downloadImage } from './media-download.js';
import { publishThread } from '../core/publication.js';
import { reviewPhoto, deletePhoto, unusedMedia } from '../core/media-delete.js';
import { workspaceCapabilities, type MergeChoices } from '../shared/workspace.js';
import { revisionOf as scopeHash } from '../core/portable.js';
import { requireWorkspaceConfirmation } from '../shared/workspace-confirmation.js';
import { saveCapabilities } from '../core/save.js';
import { TranslationService } from '../core/translation.js';
import { AiService } from '../core/ai.js';
import { dependencyRequest, type TranslationJob, type TranslationRequest } from '../shared/translation.js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Configuration } from 'openid-client';
import type { StudioConfig } from './config.js';
import { basename } from 'node:path';
import { LocalRepository, type Repository } from './repository.js';
import { initializeLocalSite, siteNeedsSetup } from './site-setup.js';
import { reviewLaunch } from '../core/launch-review.js';
import { listRepositoryText } from '../core/repository-text.js';
import type { StateStore } from './state.js';
import { Authentication, type Session } from './auth.js';
import { OidcAuthentication } from './oidc.js';
import { verifyPassword } from './password.js';
import { ContentService } from '../core/content-service.js';
import { createSummaryRuntime, requireSummaryRuntime, type SummaryRuntime } from '../core/summary-runtime.js';
import type { SummaryIndexStore } from '../core/summary-index.js';
import { GitRepository } from './git-repository.js';
import { StudioError } from '../core/errors.js';
import { settingsSchemas } from '../shared/settings.js';
import { MAX_UPLOAD_SIZE } from '../shared/media.js';
import { checkArticleMediaTarget, readUploadBody } from '../core/media-validation.js';
import { applyThemeUpdate, checkThemeUpdate } from '../core/theme-update.js';
export interface AppOptions { config: StudioConfig; repository: Repository; state: StateStore; mediaLimit?: number; translationFetch?: typeof fetch; aiFetch?: typeof fetch; themeFetch?: typeof fetch; oidcDiscover?: () => Promise<Configuration>; summaryRuntime?: SummaryRuntime; summaryStore?: SummaryIndexStore; summaryScope?: string }
export function createApp(options: AppOptions) {
  const app = new Hono<{ Variables: { session: Session } }>();
  const setupRoot = options.config.allowSiteSetup && options.repository instanceof LocalRepository
    ? options.repository.root : undefined;
  const onlineGit = options.repository instanceof GitRepository ? options.repository : undefined;
  const auth = new Authentication(options.config, options.state);
  const oidc = new OidcAuthentication(auth, options.oidcDiscover);
  const runtime = options.summaryRuntime ? requireSummaryRuntime(options.repository, options.summaryRuntime) : createSummaryRuntime(options.repository, {
    scope: options.summaryScope ?? options.repository.saveScope ?? options.config.origin,
    store: options.summaryStore,
    // Online Git already enforces a bounded checkout lifetime shared by bootstrap.
    preserveReadCacheOnScan: !!onlineGit,
  });
  // All services and workspace sync share exactly one observed repository.
  options = { ...options, repository: runtime.repository };
  const translation = new TranslationService(options.repository, options.config.translation, options.translationFetch);
  const themeFetch = options.themeFetch ?? fetch;
  const content = new ContentService(options.repository, undefined, themeFetch);
  const mediaLimit = Math.min(options.mediaLimit ?? MAX_UPLOAD_SIZE, MAX_UPLOAD_SIZE);
  const ai = new AiService(options.config.translation, options.config.imageGeneration, options.aiFetch, mediaLimit);
  // Per-instance protection supplements the mandatory edge login rate-limit rule.
  let attempts: number[] = [];
  let activePasswordCheck = false;
  app.use('/api/*', async (c, next) => c.req.path === '/api/media/upload' && c.req.method === 'POST' ? next()
    : bodyLimit({
        maxSize: c.req.path === '/api/thread/publish' ? mediaLimit : 1024 * 1024,
        onError: c => c.json({ error: c.req.path === '/api/thread/publish'
          ? '照片过大，请压缩或减少照片' : '请求超过 1 MB 限制' }, 413),
      })(c, next));
  app.use('/api/*', async (c, next) => {
    if (onlineGit && (c.req.path === '/api/auth/session' || c.req.path === '/api/auth/login')) {
      c.header('X-Studio-Dashboard', '1');
    }
    c.header('Cache-Control', 'private, no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    await next();
  });
  app.onError((error, c) => {
    if (error instanceof StudioError) return c.json({ error: error.message, messageKey: error.message, params: error.params }, error.status as 400);
    if (error instanceof SyntaxError) return c.json({ error: '内容格式不正确，请检查输入' }, 400);
    console.error('Studio request failed:', error.name);
    return c.json({ error: '操作失败，请检查服务端连接和配置；未确认的更改请保留草稿' }, 500);
  });
  app.get('/api/auth/config', c => {
    // Only the public login methods are independent of cookies and identity.
    if (onlineGit && !new URL(c.req.url).search) {
      c.header('Cache-Control', 'public, max-age=60, s-maxage=60');
    }
    return c.json({
      password: !!options.config.passwordHash,
      oidc: options.config.oidc ? { label: options.config.oidc.label } : null,
    });
  });
  app.post('/api/auth/login', async c => {
    auth.checkOrigin(c);
    if (!options.config.passwordHash) throw new StudioError(404, '未启用账号密码登录');
    attempts = attempts.filter(time => Date.now() - time < 60_000);
    if (attempts.length >= 5) throw new StudioError(429, '登录尝试过于频繁，请一分钟后重试');
    attempts.push(Date.now());
    const input = await c.req.json<{ username: string; password: string }>();
    if (typeof input?.password !== 'string' || typeof input.username !== 'string') throw new StudioError(400, '请输入账号和密码');
    if (activePasswordCheck) throw new StudioError(429, '登录尝试过于频繁，请一分钟后重试');
    activePasswordCheck = true;
    try {
      const valid = await verifyPassword(input.password, options.config.passwordHash);
      if (!valid || input.username !== options.config.username) throw new StudioError(401, '账号或密码错误');
    } finally { activePasswordCheck = false; }
    const session = await auth.create(c, { id: options.config.username!, name: options.config.username!, method: 'password' });
    return c.json(session);
  });
  app.get('/api/auth/oidc/start', async c => c.redirect(await oidc.start(c)));
  app.get('/api/auth/oidc/callback', async c => {
    try { await auth.create(c, await oidc.finish(c)); return c.redirect('/'); }
    catch (error) {
      // Only an error code crosses the redirect; no tokens or provider details enter URLs.
      const code = error instanceof StudioError && error.status === 403 ? 'denied' : 'failed';
      return c.redirect(`/?login=${code}`);
    }
  });
  app.get('/api/auth/session', async c => {
    const session = await auth.read(c);
    if (!session) throw new StudioError(401, '请先登录');
    return c.json(session);
  });
  app.use('/api/*', async (c, next) => {
    const started = performance.now();
    const session = await auth.read(c);
    if (!session) throw new StudioError(401, '请先登录');
    if (onlineGit) c.header('Server-Timing', 'session;dur=' + Math.round(performance.now() - started));
    c.set('session', session);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      auth.checkCsrf(c, session);
      // Preflight revision checks must see fresh data even on a previously warm instance.
      if (!['/api/ai/text', '/api/ai/image', '/api/auth/logout'].includes(c.req.path)) {
        options.repository.clearReadCache?.();
      }
    }
    await next();
  });
  app.post('/api/auth/logout', async c => { await auth.revoke(c); return c.json({ ok: true }); });
  if (setupRoot) {
    app.post('/api/site/initialize', async c => {
      await initializeLocalSite(setupRoot, await c.req.json());
      runtime.invalidate();
      return c.json({ ok: true }, 201);
    });
    app.use('/api/*', async (c, next) => {
      if (!await siteNeedsSetup(setupRoot)) return next();
      // Bootstrap and both content reads start in parallel after login.
      if (c.req.method === 'GET') {
        if (c.req.path === '/api/bootstrap') return c.json({ newSiteDirectory: basename(setupRoot) });
        if (c.req.path === '/api/content') return c.json([]);
        if (c.req.path === '/api/content-preview') return c.json(null);
      }
      throw new StudioError(409, '请先完成站点初始化。');
    });
  }
  // Only cache repository data after authentication. Responses, sessions and
  // write preflights never enter this cache. Local folders may change at any time.
  function snapshotRead<T>(load: (snapshot?: object) => Promise<T>) {
    const results = new WeakMap<object, Promise<T>>();
    return async (forced?: Promise<T>) => {
      if (!onlineGit) return forced ?? load();
      if (forced) {
        const [value, key] = await Promise.all([forced, onlineGit.readKey()]);
        results.set(key, forced);
        return value;
      }
      const key = await onlineGit.readKey();
      const cached = results.get(key);
      if (cached) return cached;
      const result = load(key);
      results.set(key, result);
      try {
        return await result;
      } catch (error) {
        results.delete(key);
        throw error;
      }
    };
  }

  const articles = snapshotRead(snapshot => runtime.list({ fresh: true, snapshot }));
  app.get('/api/launch-review', async c => c.json(await reviewLaunch(options.repository, await content.list('navigation'))));
  app.get('/api/content-backup', async c => c.json(await listRepositoryText(options.repository)));
  const bootstrap = snapshotRead(async () => {
    if (onlineGit && !await options.repository.read('config.toml')) {
      throw new StudioError(400, '此分支根目录缺少 config.toml。请选择博客源码分支，首次建站请使用桌面版或本地 Web 版。');
    }
    const [site, appearance] = await Promise.all([content.settings('site'), content.settings('appearance')]);
    return {
      site: site.values,
      contentLanguages: site.contentLanguages,
      appearance: appearance.values,
      saveScope: await scopeHash(options.repository.saveScope ?? options.config.origin),
      saveCapabilities: saveCapabilities(options.repository),
      mode: options.repository.mode,
      ...workspaceCapabilities(options.repository.workspace),
      groups: settingsSchemas.map(({ id, title, description }) => ({ id, title, description })),
    };
  });
  app.get('/api/bootstrap', async c => {
    if (c.req.query('refresh') === '1') runtime.invalidate();
    return c.json(await bootstrap());
  });
  if (onlineGit) {
    app.get('/api/dashboard', async c => {
      const started = performance.now();
      const refresh = c.req.query('refresh') === '1';
      // A browser reload starts here. Check for another author's push before
      // seeding the lists, but keep the checkout and summaries if HEAD matches.
      if (!refresh) await onlineGit.readKey(true);
      // Start the forced read first. It invalidates the checkout synchronously,
      // so the configuration and summaries join the same new clone.
      const summaries = articles(refresh ? runtime.refresh() : undefined);
      const [listing, settings] = await Promise.allSettled([summaries, bootstrap()]);
      c.header('Server-Timing', 'dashboard;dur=' + Math.round(performance.now() - started), { append: true });
      if (settings.status === 'rejected') throw settings.reason;
      if (listing.status === 'rejected') {
        // A broken Markdown file must not prevent opening the site settings.
        const error = listing.reason;
        return c.json({
          bootstrap: settings.value,
          contentError: error instanceof StudioError
            ? { message: error.message, status: error.status, params: error.params }
            : { message: '请求失败，请稍后再试', status: 500 },
        });
      }
      return c.json({ bootstrap: settings.value, articles: listing.value });
    });
  }
  const workspace = () => {
    if (!options.repository.workspace) throw new StudioError(404, '当前连接未启用本地 Git 工作区');
    return options.repository.workspace;
  };
  app.get('/api/workspace', async c => c.json(await workspace().status()));
  app.post('/api/workspace/check', async c => {
    const control = workspace();
    if (!control.checkRemote) throw new StudioError(404, '当前连接未启用本地 Git 工作区');
    return c.json(await control.checkRemote());
  });
  app.post('/api/workspace/review', async c => c.json(await workspace().createReview()));
  app.post('/api/workspace/merge/review', async c => {
    const control = workspace();
    if (!control.reviewMerge) throw new StudioError(404, '未找到此接口');
    return c.json(await control.reviewMerge());
  });
  app.post('/api/workspace/merge', async c => {
    const control = workspace();
    if (!control.resolveMerge) throw new StudioError(404, '未找到此接口');
    const input = await c.req.json<{ confirmation?: string; choices: MergeChoices }>();
    return c.json(await control.resolveMerge(requireWorkspaceConfirmation(input?.confirmation), input?.choices));
  });
  app.post('/api/workspace/discard/review', async c => {
    const control = workspace();
    if (!control.reviewDiscard) throw new StudioError(404, '未找到此接口');
    return c.json(await control.reviewDiscard());
  });
  app.post('/api/workspace/discard', async c => {
    const control = workspace();
    if (!control.discard) throw new StudioError(404, '未找到此接口');
    const input = await c.req.json<{ confirmation?: string }>();
    return c.json(await control.discard(requireWorkspaceConfirmation(input?.confirmation)));
  });
  app.post('/api/workspace/uncommit/review', async c => {
    const control = workspace();
    if (!control.reviewUncommit) throw new StudioError(404, '未找到此接口');
    return c.json(await control.reviewUncommit());
  });
  app.post('/api/workspace/uncommit', async c => {
    const control = workspace();
    if (!control.uncommit) throw new StudioError(404, '未找到此接口');
    const input = await c.req.json<{ confirmation?: string }>();
    return c.json(await control.uncommit(requireWorkspaceConfirmation(input?.confirmation)));
  });
  app.post('/api/workspace/publish', async c => {
    const control = workspace();
    if (!control.publish) throw new StudioError(404, '未找到此接口');
    const input = await c.req.json<{ message: string; confirmation?: string }>();
    await control.publish(input?.message, requireWorkspaceConfirmation(input?.confirmation));
    return c.json({ published: true });
  });
  app.post('/api/workspace/commit', async c => {
    const control = workspace();
    const input = await c.req.json<{ message: string; confirmation?: string; followUpReview?: boolean }>();
    const confirmation = requireWorkspaceConfirmation(input?.confirmation);
    if (input.followUpReview === true && control.commitForReview) {
      await control.commitForReview(input.message, confirmation);
      return c.json({ committed: true });
    }
    return c.json(await control.commit(input?.message, confirmation));
  });
  app.post('/api/workspace/sync', async c => {
    const control = workspace();
    const body = await c.req.text();
    const input = body ? JSON.parse(body) as { confirmation?: string } : undefined;
    return c.json(await control.sync(requireWorkspaceConfirmation(input?.confirmation)));
  });
  app.get('/api/theme-update', async c => {
    options.repository.clearReadCache?.();
    return c.json(await checkThemeUpdate(options.repository, themeFetch));
  });
  app.post('/api/theme-update', async c => c.json(await applyThemeUpdate(options.repository, themeFetch, new Date(), await c.req.json())));
  app.get('/api/settings/:id', async c => {
    const legacyShortcode = c.req.query('legacyShortcode') === '1';
    return c.json(await content.settings(c.req.param('id'), c.req.query('language'), legacyShortcode));
  });
  app.put('/api/settings/:id', async c => {
    const input = await c.req.json<{ revision: string | null; changes: unknown; saveMode?: unknown; retryPackage?: unknown; resetFields?: unknown }>();
    return c.json(await content.saveSettings(c.req.param('id'), input.changes, input.revision, c.req.query('language'), input.saveMode, input.retryPackage, input.resetFields));
  });
  app.post('/api/thread/publish', async c => {
    return c.json(await publishThread(options.repository, await c.req.json()));
  });
  app.get('/api/media/unused', async c => c.json(await unusedMedia(options.repository, mediaLimit)));
  app.post('/api/media/references', async c => {
    const { path, manage } = await c.req.json<{ path: string; manage?: boolean }>();
    const review = await reviewPhoto(options.repository, path, c.get('session').csrf);
    return c.json(manage ? { ...review, localOnly: !!options.repository.changeLocalPhoto } : review);
  });
  app.post('/api/media/manage', async c =>
    c.json(await managePhoto(options.repository, await c.req.json(), c.get('session').csrf, mediaLimit)));
  app.post('/api/media/optimize/review', async c => {
    const review = await c.req.json();
    return c.json(review.preview
      ? await previewOptimization(options.repository, review, mediaLimit)
      : await reviewOptimization(options.repository, review.path, mediaLimit));
  });
  app.post('/api/media/optimize', async c =>
    c.json(await optimizePhoto(options.repository, await c.req.json(), mediaLimit)));
  app.post('/api/media/delete', async c => {
    return c.json(await deletePhoto(options.repository, await c.req.json(), c.get('session').csrf));
  });
  app.get('/api/media', async c => {
    const listing = await options.repository.listMedia(c.req.query('refresh') === '1');
    return c.json({ ...listing, localChanges: !!options.repository.changeLocalPhoto, maxFileSize: mediaLimit, items: listing.items.map(item => ({ ...item,
      ...(item.size > mediaLimit ? { unavailable: '图片超过当前部署的预览限制，请压缩后使用' } : {}) })) });
  });
  app.post('/api/media/import', async c => {
    const result = await importMedia(options.repository, await c.req.json(), downloadImage, mediaLimit);
    return c.json(result, 201);
  });
  app.post('/api/media/upload', bodyLimit({ maxSize: mediaLimit, onError: c => c.json({ error: '每张图片不能超过 {limit} MB', messageKey: '每张图片不能超过 {limit} MB', params: { limit: mediaLimit / 1024 / 1024 } }, 413) }), async c => {
    const bytes = await readUploadBody(c.req.raw, mediaLimit);
    const directory = c.req.query('directory') || '';
    await checkArticleMediaTarget(options.repository, directory, c.req.query('newArticlePath'));
    const result = await options.repository.uploadMedia(directory, c.req.query('filename') || '', bytes);
    return c.json(result, 201);
  });
  app.get('/api/media/file', async c => {
    const path = c.req.query('path') || '';
    const image = onlineGit
      ? await onlineGit.mediaPreview(path, c.req.header('If-None-Match'))
      : await options.repository.readMedia(path);
    if (!image) throw new StudioError(404, '仓库中未找到这张图片，请刷新媒体库');
    if (image.data && image.data.byteLength > mediaLimit) throw new StudioError(413, '图片超过当前部署的预览限制，请压缩后使用');
    if ('etag' in image) {
      // The browser must authenticate and validate the blob on every reuse.
      c.header('Cache-Control', 'private, no-cache, must-revalidate');
      c.header('Vary', 'Cookie');
      c.header('ETag', image.etag);
      if (!image.data) return c.body(null, 304);
    }
    c.header('Content-Type', image.mime);
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
    c.header('Cross-Origin-Resource-Policy', 'same-origin');
    c.header('Content-Disposition', 'inline');
    return c.body(new Uint8Array(image.data).buffer);
  });
  app.get('/api/translation/config', c => c.json({ enabled: !!options.config.translation, ...(options.config.translation ? { model: options.config.translation.model } : {}) }));
  app.get('/api/ai/config', c => c.json({ text: !!options.config.translation, image: !!options.config.imageGeneration }));
  app.post('/api/ai/text', async c => c.json(await ai.text(await c.req.json())));
  app.post('/api/ai/image', async c => c.json(await ai.image(await c.req.json())));
  app.get('/api/translation/dependencies', async c => {
    const input = dependencyRequest(new URL(c.req.url).searchParams);
    return c.json(await translation.dependencies(input));
  });
  app.post('/api/translation', async c => c.json(await translation.create(await c.req.json<TranslationJob>(), c.req.raw.signal), 201));
  app.post('/api/translation/client', async c => {
    const { source, fields } = await c.req.json();
    return c.json(await translation.createFromClient(source, fields, c.req.raw.signal), 201);
  });
  app.post('/api/translation/manual', async c => c.json(await translation.createManual(await c.req.json<TranslationRequest>()), 201));
  app.get('/api/content-languages', async c => c.json(await content.languages()));
  app.get('/api/content-preview', async c => c.json(await runtime.preview()));
  app.get('/api/content', async c => {
    if (c.req.query('scope') === 'navigation') return c.json(await content.list('navigation'));
    return c.json(await articles(c.req.query('refresh') === '1' ? runtime.refresh() : undefined));
  });
  app.get('/api/document/publication-topics', async c =>
    c.json(await content.reviewTopics(c.req.query('path') || '', c.req.queries('topic') ?? [])));
  app.get('/api/document/versions', async c => c.json(await content.documentVersions(c.req.query('path') || '')));
  app.delete('/api/document/versions', async c => {
    const input = await c.req.json<{ path: string; revisions: unknown }>();
    return c.json(await content.removeDocumentVersions(input.path, input.revisions));
  });
  app.get('/api/document', async c => {
    await onlineGit?.readKey(true);
    return c.json(await content.document(c.req.query('path') || ''));
  });
  app.put('/api/document', async c => {
    const input = await c.req.json<{ path: string; changes: unknown; body: string; revision: string | null; saveMode?: unknown; newTerms?: unknown; approvedTopics?: unknown; retryTopics?: Record<string, string> }>();
    return c.json(await content.saveDocument(input.path, input.changes, input.body, input.revision, input.saveMode, input.newTerms, input.approvedTopics, input.retryTopics));
  });
  app.delete('/api/document', async c => {
    const input = await c.req.json<{ path: string; revision: string }>();
    return c.json(await content.removeDocument(input.path, input.revision));
  });
  app.notFound(c => c.json({ error: '未找到此接口' }, 404));
  return app;
}
