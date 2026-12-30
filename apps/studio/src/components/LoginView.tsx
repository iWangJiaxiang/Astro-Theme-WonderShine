import { Action } from './design/Controls';
import { BrandMark } from './design/BrandMark';
import DebugSettings from './DebugSettings';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import { api, ApiError, errorMessage, reauthentication, session } from '../api';
import { useTranslation, type Message } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Glass } from './glass/glass';
import { TextField } from '@radix-ui/themes';
import Icon from './Icon';
import LanguageSwitcher from './LanguageSwitcher';
import StudioResources from './StudioResources';
import LoadingState from './LoadingState';
type Methods = { password: boolean; oidc: { label: string } | null };

export default function LoginView({ expired = false }: { expired?: boolean }) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message>('');
  const [methods, setMethods] = useState<Methods>();
  const [attempt, setAttempt] = useState(0);
  const active = useRef(false);
  const account = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // The prompt opens before the server reports which login methods are available.
    const field = account.current;
    if (expired && field && field.closest('dialog') === document.activeElement) {
      field.focus({ preventScroll: true });
    }
  }, [expired, methods]);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    setError('');
    void api<Methods>('/auth/config').then(
      (result) => {
        if (cancelled) return;
        setMethods(result);
        const outcome = new URLSearchParams(location.search).get('login');
        if (outcome !== null) {
          setError(
            outcome === 'denied'
              ? '此身份没有管理权限，请联系站点管理员。'
              : '统一身份登录未完成，请重新尝试。',
          );
          history.replaceState(null, '', '/');
        }
      },
      (cause) => {
        if (!cancelled) setError(errorMessage(cause));
      },
    );
    return () => {
      active.current = false;
      cancelled = true;
    };
  }, [attempt]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = event.currentTarget.elements.namedItem('password');
    setBusy(true);
    setError('');
    try {
      const result = await api<NonNullable<typeof session.value>>('/auth/login', 'POST', {
        username: form.get('username'),
        password: form.get('password'),
      });
      if (!active.current) return;
      session.value = result;
      reauthentication.value = false;
    } catch (cause) {
      if (!active.current) return;
      if (cause instanceof ApiError && cause.status === 401 && password instanceof HTMLInputElement) {
        // The user may have corrected either field while the request was in flight.
        if (account.current?.value !== form.get('username') || password.value !== form.get('password')) return;
        if (document.activeElement === password || document.activeElement === document.body) {
          password.focus();
          password.select();
        }
      }
      setError(errorMessage(cause));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-language">
        <LanguageSwitcher />
      </div>
      <Glass asChild>
        <section className="login-panel card">
          <div className="brand">
            <BrandMark />
            {t('奇光Studio')}
          </div>
          <h1>{t('管理员登录')}</h1>
          {expired && (
            <p className="muted">{t('登录已过期，请重新登录。当前编辑内容已保留。')}</p>
          )}
          {error ? (
            <ErrorNotice source="LoginView" message={error}>
              {' '}
              {!methods ? (
                <Action tone="quiet"
                  className="text-button"
                  onClick={() => {
                    setAttempt((value) => value + 1);
                  }}
                >
                  {t('重试连接')}
                </Action>
              ) : null}
            </ErrorNotice>
          ) : null}
          {methods?.password ? (
            <form onSubmit={login} onInput={() => setError('')}>
              <label className="field field-stacked">
                <span>{t('账号')}</span>
                <TextField.Root
                  ref={account}
                  size="3"
                  name="username"
                  autoComplete="username"
                  required
                  placeholder={t('管理员账号')}
                />
              </label>
              <label className="field field-stacked">
                <span>{t('密码')}</span>
                <TextField.Root
                  size="3"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder={t('输入密码')}
                />
              </label>
              <Action type="submit" tone="primary" disabled={busy} className="primary wide">
                {busy ? t('正在登录…') : t('进入创作中心')}
                <Icon name="arrow" />
              </Action>
            </form>
          ) : null}
          {methods?.oidc ? (
            <>
              {methods.password ? <div className="divider">{t('或使用统一身份')}</div> : null}
              <a
                href="/api/auth/oidc/start"
                className={methods.password ? 'button wide secondary' : 'button wide primary'}
              >
                <Icon name="lock" />
                <span>{methods.oidc.label === '统一身份登录' ? t('统一身份登录') : methods.oidc.label}</span>
              </a>
            </>
          ) : null}
          {!methods && !error ? <LoadingState label="正在连接管理中心…" layout="login" /> : null}
          <details className="login-help">
            <ContentGroupSummary>{t('首次使用或无法登录？')}</ContentGroupSummary>
            <DebugSettings />
            <p>
              {t(
                '使用 npm run setup 时设置的管理员账号和密码。这里没有公开注册入口，Git 账号不能直接用于登录。',
              )}
            </p>
            <p>
              {t(
                '忘记密码时，管理员可运行 npm run password 生成新哈希，更新服务端配置并重启。OIDC 用户请使用统一身份入口。',
              )}
            </p>
            <p>{t('连接失败时运行 npm run doctor；完整步骤见 docs/deployment.md。')}</p>
            <StudioResources />
          </details>
        </section>
      </Glass>
    </main>
  );
}
