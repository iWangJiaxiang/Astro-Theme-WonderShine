import { useTranslation } from '../i18n';
import { TaskRow } from './design/Controls';

export type WorkspaceChoice = 'clone' | 'local' | 'create';

type Props = {
  onChoose(choice: WorkspaceChoice): void;
  canCreate?: boolean;
  disabled?: boolean;
};

export default function WorkspaceChoices({ onChoose, canCreate = true, disabled }: Props) {
  const t = useTranslation();
  return (
    <div className="workspace-choices" role="group" aria-label={t('连接方式')}>
      <TaskRow
        icon="git"
        title={t('接入 Git 仓库')}
        detail={t('从远程仓库下载已有博客，之后可以离线编辑。')}
        disabled={disabled}
        onClick={() => onChoose('clone')}
      />
      <TaskRow
        icon="folder"
        title={t('打开本地博客')}
        detail={t('选择电脑上的博客仓库，直接编辑原文件。')}
        disabled={disabled}
        onClick={() => onChoose('local')}
      />
      <TaskRow
        icon="plus"
        title={t('从零新建博客')}
        detail={t('在空文件夹里创建站点，稍后再连接远程仓库。')}
        disabled={disabled || !canCreate}
        onClick={() => onChoose('create')}
      />
    </div>
  );
}
