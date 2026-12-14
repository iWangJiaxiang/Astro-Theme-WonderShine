import { useEffect, useState } from 'react';
import Icon from './Icon';
import { useTranslation } from '../i18n';
import type { MediaDirectory } from '../media-tree';

type Props = { node: MediaDirectory; selected: string; depth: number; onSelect(path: string): void };

export default function MediaDirectoryNode({ node, selected, depth, onSelect }: Props) {
  const t = useTranslation();
  const [expanded, setExpanded] = useState(() => depth < 1 || selected.startsWith(node.path + '/'));
  useEffect(() => {
    if (selected.startsWith(node.path + '/')) setExpanded(true);
  }, [node.path, selected]);
  const active = selected === node.path;
  return <li>
    <div className={active ? 'media-directory-row active' : 'media-directory-row'}
      style={{ paddingInlineStart: `min(${depth * 12}px, 25%)` }}>
      {node.children.length ? <button type="button" aria-expanded={expanded}
        aria-label={t('展开或收起 {name}', { name: node.path })} className="directory-disclosure"
        onClick={() => setExpanded(value => !value)}>
        <Icon name={expanded ? 'minus' : 'plus'} size={16} />
      </button> : <span className="directory-spacer" />}
      <button type="button" aria-current={active ? 'location' : undefined} title={node.path}
        className="directory-choice" onClick={() => onSelect(node.path)}>
        <span>{node.path === 'public' ? t('公共图片') : node.path === 'content' ? t('内容配图') : node.name}</span>
        <small>{node.count}</small>
      </button>
    </div>
    {expanded && !!node.children.length && <ul>
      {node.children.map(child => <MediaDirectoryNode key={child.path} node={child}
        selected={selected} depth={depth + 1} onSelect={onSelect} />)}
    </ul>}
  </li>;
}
