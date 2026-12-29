import { SectionNav } from './SectionNav';
import { usePageSection } from '../page-sections';
import { Action } from './design/Controls';
import { ContentGroupSummary, ContentGroupToggle } from './ContentGroup';
import Icon from './Icon';
import { locale, useTranslation } from '../i18n';
import { useRef, useState } from 'react';
import StudioResources from './StudioResources';
import LaunchChecklist from './LaunchChecklist';
import BlogTools, { type BlogToolsProps } from './BlogTools';
import WritingBackup from './WritingBackup';
import { isPublicRoot } from '../../shared/site-address.mjs';
import { pendingSiteAddress } from '../../shared/site-setup';
import deploymentGuide from '../../../../docs/ai-deployment.md?raw';

// Keep the offline copy and the published guide on the same prompts.
const prompts = [...deploymentGuide.matchAll(/```text\r?\n([\s\S]*?)```/g)].map(match => match[1].trim());

function scrollInGuide(target: HTMLElement, block: 'start' | 'nearest') {
  // The page already reserves the header. The guide tabs can wrap to two rows.
  const navigation = target.closest('.guide-page')?.querySelector<HTMLElement>('.section-nav');
  if (navigation && getComputedStyle(navigation).position === 'sticky') {
    const previousMargin = target.style.scrollMarginTop;
    target.style.scrollMarginTop = navigation.offsetHeight + 'px';
    target.scrollIntoView({ block });
    target.style.scrollMarginTop = previousMargin;
  } else {
    target.scrollIntoView({ block });
  }
}

function DeploymentPrompt() {
  const t = useTranslation();
  const prompt = prompts[locale.value === 'zh-CN' ? 0 : 1];
  const field = useRef<HTMLTextAreaElement>(null);
  const [visible, setVisible] = useState(false);
  const [feedback, setFeedback] = useState('');
  function showPrompt(selectText: boolean) {
    setVisible(true);
    requestAnimationFrame(() => {
      if (selectText) {
        field.current?.focus({ preventScroll: true });
        field.current?.select();
      }
      field.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback('提示词已复制');
    } catch {
      setFeedback('请手动复制下面的提示词。');
      showPrompt(true);
    }
  }

  return (
    <div className="guide-deploy" tabIndex={-1}>
      <strong>{t('用 AI 完成首次部署')}</strong>
      <p>{t('在 AI 编程助手中打开博客目录，粘贴提示词。没有域名也可以用托管平台分配的网址。文档暂时打不开时，可离线查看提示词。')}</p>
      <p>{t('复制的只有提示词。不要把密码、令牌或私密草稿交给 AI。公开仓库会公开源码和历史记录。')}</p>
      {prompt && (
        <>
          <div className="row">
            <Action tone="primary" icon="copy" onClick={copy}>{t('复制部署提示词')}</Action>
            <Action tone="quiet" aria-expanded={visible} onClick={() => {
              if (visible) setVisible(false);
              else showPrompt(false);
            }}>
              {visible ? t('收起提示词') : t('查看提示词')}
            </Action>
          </div>
          <span role="status">{t(feedback)}</span>
          {visible && (
            <label className="field">
              <span>{t('部署提示词')}</span>
              <textarea ref={field} readOnly rows={9} value={prompt} spellCheck={false} />
            </label>
          )}
        </>
      )}
      <StudioResources deployment />
    </div>
  );
}

type Props = BlogToolsProps & {
  identityKey: string;
  saveScope?: string;
  mode?: string;
  workspace?: boolean;
  canSync?: boolean;
  createdSite?: boolean;
  siteAddress?: string;
  onNewArticle?(): void;
  expanded?: boolean;
  onNavigate?(view: string): void;
};

export default function GettingStarted(props: Props) {
  const owner = JSON.stringify([props.identityKey, props.saveScope]);
  return <Guide key={owner} {...props} owner={owner} />;
}

function Guide(props: Props & { owner: string }) {
  const t = useTranslation();
  const storageKey = 'studio-guide:v2:' + props.owner;
  const [showingSteps, setShowingSteps] = useState(false);
  const [showingMore, setShowingMore] = useState(false);
  const deployment = useRef<HTMLDivElement>(null);
  const [section, select] = usePageSection('help', props.createdSite ? 'deploy' : 'start');
  const showSteps = !props.expanded || section === 'start';
  const showDeploy = !props.expanded || section === 'deploy';
  const localPreview = !!props.blogFolder ||
    (props.mode === 'local' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === 'dismissed' ||
        localStorage.getItem('studio-guide:v1:' + props.identityKey) === 'dismissed';
    } catch {
      return false;
    }
  });
  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, 'dismissed');
    } catch {
      /* Session only. */
    }
  }
  const needsAddress = !isPublicRoot(props.siteAddress);
  let publishHelp = '新站先在博客目录运行 npm run theme:install。用 npm run dev 预览。本地 Web 版只保存文件，还需要提交并推送。';
  if (props.workspace) {
    publishHelp = props.canSync === false
      ? '当前工作区不能直接同步。首次部署后，重新打开已配置 HTTPS 远端的仓库，或使用外部 Git 工具推送。'
      : '在工作区保存版本并同步到远程仓库后，可到部署平台查看构建结果。';
  } else if (props.mode === 'git') {
    publishHelp = 'Git 保存成功后，到主站部署平台查看构建结果。后台不会自动为你创建发布流程。';
  }
  const steps = [
    {
      view: 'site',
      title: '确认站点信息',
      description: '设置站点名称、简介和正式网址；界面语言不会改变主站语言。',
    },
    {
      view: 'navigation',
      title: '调整导航菜单',
      description: '编辑顶部、左侧和页脚链接。自动插入的动态与时间线在「动态页面」设置。',
    },
    {
      view: 'article',
      title: '写下第一篇草稿',
      description: '先保存草稿。准备公开时，在「发布设置」确认时间，关闭「保留为草稿」并再次保存。',
    },
    {
      view: 'about',
      title: '介绍自己',
      description: '在关于页设置问候语、个人介绍和组件顺序。页面正文单独保存。',
    },
    {
      view: 'taxonomies',
      title: '设置标签与分类',
      description: '添加标签和分类，写文章时就能选用。已有文章保留原标签。',
    },
    {
      view: 'media',
      title: '管理图片',
      description: '上传会立即保存图片。选用仓库里的图片后，还要保存表单。',
    },
    {
      view: 'activity',
      title: '设置动态和时间线',
      description: '使用精简导航时，先在主语言下启用动态和时间线，再发布第一条动态。',
    },
    {
      view: 'thread',
      title: '记录一条动态',
      description: '直接写正文，标题可选；每条动态独立发布，也可以添加语言版本。',
    },
    {
      view: 'topic',
      title: '用话题串联内容',
      description: '写好话题介绍后，就能在文章或动态中选用这个话题。标签和分类仍可单独设置。',
    },
  ];
  return props.expanded || !dismissed ? (
    <section
      aria-labelledby="guide-title"
      className={props.expanded ? 'card getting-started guide-page' : 'card getting-started'}
      onFocus={event => {
        const target = event.target;
        if (!props.expanded || target.tabIndex < 0 || target.closest('.section-nav')) return;
        if (target.matches(':focus-visible')) scrollInGuide(target, 'nearest');
      }}
    >
      <div className="guide-heading">
        {props.expanded ? (
          <h1 id="guide-title">{t('使用指南')}</h1>
        ) : (
          <h2 id="guide-title">
            <ContentGroupToggle
              className="guide-toggle"
              expanded={showingSteps}
              onClick={() => {
                setShowingSteps((value) => !value);
              }}
            >
              {t('从这里开始')}
            </ContentGroupToggle>
          </h2>
        )}
        {!props.expanded ? (
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              dismiss();
            }}
          >
            {t('隐藏入门指引')}
          </Action>
        ) : null}
      </div>
      {props.expanded && (
        <SectionNav
          label="使用指南"
          items={[
            { id: 'start', label: '建站步骤' },
            { id: 'deploy', label: '上线与部署' },
            { id: 'tools', label: localPreview ? '预览与备份' : '备份与恢复' },
            { id: 'faq', label: '常见问题' },
          ]}
          current={section}
          onSelect={select}
        />
      )}
      {props.createdSite && (
        <p role="status" className="notice success">
          {t('博客已创建，首次提交保存在本地 main 分支。请先检查站点信息和导航，再按下方指引部署。')}
        </p>
      )}
      {props.mode && (showSteps || showDeploy) ? (
        <p className="guide-connection">
          {props.workspace
            ? t('正在使用本地 Git 工作区。保存会写入工作区文件。')
            : props.mode === 'git'
              ? t('正在使用 Git 内容仓库。保存会提交到配置的分支。')
              : t('正在使用本地站点。保存会直接修改站点文件。')}
        </p>
      ) : null}
      {showSteps && props.mode && needsAddress && (props.expanded || showingSteps || props.siteAddress === pendingSiteAddress) && (
        <p className="notice">{t('正式网址待设置。确定托管地址后，打开「站点信息」替换占位网址，再构建发布。')}</p>
      )}
      {(props.expanded ? showSteps : showingSteps) ? (
        <div className="guide-steps">
          {(props.expanded || showingMore ? steps : steps.slice(0, 3)).map((step) => (
            <button
              key={step.view}
              type="button"
              className="guide-step"
              onClick={() => {
                if (step.view === 'article' && props.onNewArticle) props.onNewArticle();
                else props.onNavigate?.(step.view);
              }}
            >
              <strong>
                {t(step.title)}
                <Icon name="chevron-right" size={16} />
              </strong>
              <small>{t(step.description)}</small>
            </button>
          ))}
        </div>
      ) : null}
      {(props.expanded ? showSteps : showingSteps) && (
        <div className="row">
          <Action onClick={() => {
            if (props.expanded) select('deploy');
            requestAnimationFrame(() => {
              const target = deployment.current?.querySelector<HTMLElement>('.guide-deploy');
              if (!target) return;
              target.focus({ preventScroll: true });
              scrollInGuide(target, 'start');
            });
          }}>{t('用 AI 完成首次部署')}</Action>
          {!props.expanded && (
            <Action onClick={() => props.onNavigate?.('help')}>{t('首次上线检查')}</Action>
          )}
          {!props.expanded && (
            <ContentGroupToggle expanded={showingMore} onClick={() => setShowingMore(!showingMore)}>
              {t('更多建站操作')}
            </ContentGroupToggle>
          )}
        </div>
      )}
      {props.expanded && props.mode && (
        <div data-section-panel="deploy" hidden={!showDeploy}>
          <LaunchChecklist key={props.siteAddress} owner={props.owner} workspace={props.workspace} onNavigate={props.onNavigate} />
        </div>
      )}
      {(props.expanded ? showDeploy : showingSteps) ? (
        <div className="guide-publish" ref={deployment} tabIndex={-1}>
          <strong>{t('保存之后，如何上线？')}</strong>
          <p>{t(publishHelp)}</p>
          <p>
            {t(
              '「可发布」和「已发布」表示稿件状态。网站部署后读者才能看到更新。定时内容需在发布时间到达后重新构建。',
            )}
          </p>
          <DeploymentPrompt key={locale.value} />
        </div>
      ) : null}
      {props.expanded ? (
        <div className="guide-publish" data-section-panel="tools" hidden={section !== 'tools'}>
          <BlogTools {...props} localPreview={localPreview} />
          <WritingBackup />
        </div>
      ) : null}
      {!props.expanded && showingSteps ? (
        <p className="muted small">{t('隐藏后，可从导航中的「使用指南」重新打开。')}</p>
      ) : null}
      {props.expanded && section === 'faq' ? (
        <>
          <details>
            <ContentGroupSummary>{t('话题、标签和系列有什么区别？')}</ContentGroupSummary>
            <p>
              {t(
                '标签和分类用于稳定归类；话题连接持续更新的文章与动态；文章系列和音乐专辑仍在「合集管理」中维护，原有链接保留。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('修改话题介绍会让话题排到前面吗？')}</ContentGroupSummary>
            <p>
              {t(
                '不会。最近内容更新时间取自当前语言中已公开的关联文章和动态。话题资料修改和读者评论不会改变它；没有关联内容时不显示内容活动时间。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('关联了话题，为什么前台没有显示？')}</ContentGroupSummary>
            <p>
              {t(
                '请确认话题已发布、发布时间已到，并且有当前内容语言的版本，再重新构建网站。草稿话题和缺少当前语言版本的话题不会显示公开链接。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('后台账号、Git token 和 OIDC 有什么区别？')}</ContentGroupSummary>
            <p>
              {t(
                '后台账号或 OIDC 用来登录；Git token 用来读取和提交内容仓库。它们分别配置，不能互相代替。密钥只放在服务端环境变量。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('图片上传后为什么主站还看不到？')}</ContentGroupSummary>
            <p>
              {t(
                '上传只把文件保存到内容仓库。还需要在文章或表单中选用、保存，并完成主站部署。取消选图不会删除已经上传的文件。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('友链图标为什么有两个地址？')}</ContentGroupSummary>
            <p>{t('本地图标支持预览，备用图标可填写图片链接。开启「优先使用本地图标」时，站点先用本地图标，关闭时先用备用图标。首选地址为空时才使用另一个地址。')}</p>
          </details>
          <details>
            <ContentGroupSummary>{t('保存冲突或登录过期怎么办？')}</ContentGroupSummary>
            <p>
              {t(
                '遇到保存冲突，先下载备份，再重新加载并合并修改。登录过期请重新登录；未保存的草稿不是已经提交到仓库的内容。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('如何修改账号、仓库或启用 OIDC？')}</ContentGroupSummary>
            <p>
              {t(
                '修改服务端 .env 或部署平台环境变量，然后重启或重新部署。npm run setup 仅用于首次创建配置；npm run doctor 可以检查现有配置。详细说明在主题 docs/deployment.md。',
              )}
            </p>
          </details>
          <details>
            <ContentGroupSummary>{t('页面正文和页面设置有什么区别？')}</ContentGroupSummary>
            <p>
              {t(
                '正文与属性管理当前页面；页面设置管理模板使用的配置。两者分别保存，同模板页面可能共用设置。',
              )}
            </p>
          </details>
        </>
      ) : null}
    </section>
  ) : null;
}
