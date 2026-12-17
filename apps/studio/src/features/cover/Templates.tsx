import { memo, useLayoutEffect, useRef } from 'react';
import { Action } from '../../components/design/Controls';
import { useTranslation } from '../../i18n';
import { render, type CoverAssets } from './coverly';
import { layouts, template, type Layout } from './design';

const Thumbnail = memo(function Thumbnail({
  layout,
  assets,
  title,
}: {
  layout: Layout;
  assets: CoverAssets;
  title: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (canvas.current?.getContext('2d')) render(canvas.current, template(layout, title), assets);
  }, [layout, assets, title]);
  return <canvas width={240} height={150} ref={canvas} aria-hidden="true" />;
});

export function Templates({
  layout,
  assets,
  title,
  onChoose,
}: {
  layout: Layout;
  assets: CoverAssets;
  title: string;
  onChoose(layout: Layout): void;
}) {
  const t = useTranslation();
  return (
    <div className="cover-layouts" role="group" aria-label={t('封面模板')}>
      {(Object.keys(layouts) as Layout[]).map((value) => (
        <Action key={value} aria-pressed={value === layout} onClick={() => onChoose(value)}>
          <Thumbnail layout={value} assets={assets} title={title} />
          <span>{t(layouts[value])}</span>
        </Action>
      ))}
    </div>
  );
}
