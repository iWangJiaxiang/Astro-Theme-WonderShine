import { Action } from './design/Controls';
import { ContentGroupSummary, ContentGroupToggle } from './ContentGroup';
import Icon from './Icon';
import { useTranslation } from '../i18n';
import { useState } from 'react';
type Props = {
  identityKey: string;
  mode?: string;
  workspace?: boolean;
  expanded?: boolean;
  onNavigate?(view: string): void;
};

export default function GettingStarted(props: Props) {
  return <Guide key={props.identityKey} {...props} />;
}

function Guide(props: Props) {
  const t = useTranslation();
  const storageKey = 'studio-guide:v1:' + props.identityKey;
  const [showingSteps, setShowingSteps] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === 'dismissed';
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
  const steps = [
    {
      view: 'site',
      title: '确认站点信息',
      description: '设置站点名称、简介和正式网址；界面语言不会改变主站语言。',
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
      view: 'article',
      title: '写下第一篇草稿',
      description: '创建文章，选择标签和分类，保存草稿；准备好后再设为已发布。',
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
      {props.mode ? (
        <p className="guide-connection">
          {props.workspace
            ? t('正在使用本地 Git 工作区。保存会写入工作区文件。')
            : props.mode === 'git'
              ? t('正在使用 Git 内容仓库。保存会提交到配置的分支。')
              : t('正在使用本地站点。保存会直接修改站点文件。')}
        </p>
      ) : null}
      {props.expanded || showingSteps ? (
        <div className="guide-steps">
          {steps.map((step) => (
            <button
              key={step.view}
              type="button"
              className="guide-step"
              onClick={() => props.onNavigate?.(step.view)}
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
      {props.expanded || showingSteps ? (
        <div className="guide-publish">
          <strong>{t('保存之后，如何上线？')}</strong>
          <p>
            {props.workspace
              ? t('在工作区保存版本并同步到远程仓库后，可到部署平台查看构建结果。')
              : props.mode === 'git'
                ? t('Git 保存成功后，到主站部署平台查看构建结果。后台不会自动为你创建发布流程。')
                : t('本地保存后，在站点根目录运行 npm run dev 预览，或运行 npm run build 构建发布。')}
          </p>
          <p>
            {t(
              '「已发布」是内容状态，网站需要完成部署才能显示最新内容；未来日期的动态或话题还需到期后重新构建。',
            )}
          </p>
        </div>
      ) : null}
      {!props.expanded && showingSteps ? (
        <p className="muted small">{t('隐藏后，可从导航中的「使用指南」重新打开。')}</p>
      ) : null}
      {props.expanded ? (
        <>
          <h2>{t('常见问题')}</h2>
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
