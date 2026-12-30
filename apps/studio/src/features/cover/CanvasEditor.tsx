import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from '../../i18n';
import { Action } from '../../components/design/Controls';
import { render, type CoverAssets } from './coverly';
import type { CoverDesign, Layer } from './design';

type Point = { x: number; y: number };
type Gesture = { origin: Point; layer: Layer; mode: 'move' | 'rotate' | 'resize'; pointer: number };

function hit(layer: Layer, point: Point) {
  if (layer.hidden || layer.locked) return false;
  const radians = (layer.rotation * Math.PI) / 180;
  const horizontal = point.x - layer.x;
  const vertical = point.y - layer.y;
  const x = horizontal * Math.cos(radians) + vertical * Math.sin(radians);
  const y = vertical * Math.cos(radians) - horizontal * Math.sin(radians);
  return (
    Math.abs(x) <= (layer.width * layer.scale) / 200 && Math.abs(y) <= (layer.height * layer.scale) / 200
  );
}

const clamp = (value: number, max: number, min = 0) => Math.max(min, Math.min(max, Math.round(value)));

interface Props {
  design: CoverDesign;
  assets: CoverAssets;
  disabled: boolean;
  selected?: Layer;
  onSelect(id: string): void;
  onEdit(layer: Layer, group: string): void;
  onDuplicate(): void;
  onDelete(): void;
  onFinish(): void;
  onError(error: string): void;
}

export function CanvasEditor({
  design,
  assets,
  selected,
  disabled,
  onSelect,
  onEdit,
  onDuplicate,
  onDelete,
  onFinish,
  onError,
}: Props) {
  const t = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [crop, setCrop] = useState('1600 / 1000');
  const [moving, setMoving] = useState(false);
  const editable = crop === '1600 / 1000' && !disabled;
  const canMove = editable && selected && !selected.hidden && !selected.locked;
  useLayoutEffect(() => {
    try {
      render(canvas.current!, design, assets);
      onError('');
    } catch {
      onError('无法绘制封面，请检查浏览器支持');
    }
  }, [design, assets, onError]);

  function position(event: PointerEvent) {
    const bounds = canvas.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * 1600) / bounds.width,
      y: ((event.clientY - bounds.top) * 1000) / bounds.height,
    };
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (!editable || !event.isPrimary || event.button !== 0) return;
    const origin = position(event);
    const handle = (event.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle');
    const mode = handle === 'rotate' || handle === 'resize' ? handle : 'move';
    const layer = handle
      ? selected
      : [...design.layers].reverse().find((candidate) => hit(candidate, origin));
    if (!layer) {
      onSelect('');
      return;
    }
    onSelect(layer.id);
    if (layer.locked) return;
    // Keep the panel's undo shortcuts in scope after a direct canvas edit.
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { origin, layer, mode, pointer: event.pointerId };
  }
  function move(event: PointerEvent) {
    const current = gesture.current;
    if (!editable || !current || current.pointer !== event.pointerId) return;
    const { layer, origin, mode } = current;
    const point = position(event);
    if (mode === 'move') {
      setMoving(true);
      const x = clamp(layer.x + point.x - origin.x, 1600);
      const y = clamp(layer.y + point.y - origin.y, 1000);
      onEdit({ ...layer, x: Math.abs(x - 800) < 14 ? 800 : x, y: Math.abs(y - 500) < 14 ? 500 : y }, 'drag');
    } else if (mode === 'resize') {
      const distance = (point: Point) => Math.hypot(point.x - layer.x, point.y - layer.y);
      onEdit(
        { ...layer, scale: clamp((layer.scale * distance(point)) / Math.max(distance(origin), 1), 400, 5) },
        'drag',
      );
    } else {
      const angle = (point: Point) => (Math.atan2(point.y - layer.y, point.x - layer.x) * 180) / Math.PI;
      const rotation = Math.round(((layer.rotation + angle(point) - angle(origin) + 540) % 360) - 180);
      onEdit({ ...layer, rotation: Math.abs(rotation) < 3 ? 0 : rotation }, 'drag');
    }
  }
  function handleCanvasKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!canMove || !selected || gesture.current || event.target !== event.currentTarget || event.altKey) return;
    if (event.ctrlKey || event.metaKey) {
      if (!event.shiftKey && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        if (!event.repeat) onDuplicate();
      }
      return;
    }
    if (event.key === 'Delete' && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) onDelete();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    let { x, y } = selected;
    switch (event.key) {
      case 'ArrowLeft': x = clamp(x - step, 1600); break;
      case 'ArrowRight': x = clamp(x + step, 1600); break;
      case 'ArrowUp': y = clamp(y - step, 1000); break;
      case 'ArrowDown': y = clamp(y + step, 1000); break;
      default: return;
    }
    event.preventDefault();
    if (x !== selected.x || y !== selected.y) onEdit({ ...selected, x, y }, 'nudge');
  }

  return (
    <>
      <div
        className="cover-stage"
        tabIndex={canMove ? 0 : -1}
        role="group"
        aria-label={t('封面预览')}
        onKeyDown={handleCanvasKey}
        onKeyUp={event => {
          if (event.key.startsWith('Arrow')) onFinish();
        }}
        onBlur={onFinish}
        data-editable={editable}
        onPointerDown={start}
        onPointerMove={move}
        onLostPointerCapture={() => {
          gesture.current = null;
          setMoving(false);
          onFinish();
        }}
      >
        <canvas
          ref={canvas}
          width={1600}
          height={1000}
          role="img"
          aria-label={t('封面预览')}
          style={{ aspectRatio: crop }}
        />
        {canMove && selected && (
          <div
            className="cover-outline"
            style={{
              left: selected.x / 16 + '%',
              top: selected.y / 10 + '%',
              width: (selected.width * selected.scale) / 1600 + '%',
              height: (selected.height * selected.scale) / 1000 + '%',
              transform: 'translate(-50%, -50%) rotate(' + selected.rotation + 'deg)',
            }}
          >
            <Action
              icon="redo"
              data-handle="rotate"
              aria-label={t('旋转图层')}
              title={t('旋转图层')}
              onClick={(event) => {
                if (!event.detail)
                  onEdit({ ...selected, rotation: ((selected.rotation + 555) % 360) - 180 }, 'rotate');
              }}
            />
            <Action
              icon="maximize"
              data-handle="resize"
              aria-label={t('缩放图层')}
              title={t('缩放图层')}
              onClick={(event) => {
                if (!event.detail)
                  onEdit({ ...selected, scale: Math.min(400, selected.scale + 10) }, 'scale');
              }}
            />
          </div>
        )}
        {moving && selected?.x === 800 && <span className="cover-guide vertical" />}
        {moving && selected?.y === 500 && <span className="cover-guide horizontal" />}
      </div>
      <div className="cover-caption">
        <span>1600 × 1000</span>
        <label className="field">
          <select
            aria-label={t('预览裁切')}
            value={crop}
            onChange={(event) => setCrop(event.currentTarget.value)}
          >
            <option value="1600 / 1000">{t('完整封面')}</option>
            <option value="508 / 225">{t('文章卡片')}</option>
            <option value="938 / 350">{t('首页轮播')}</option>
            <option value="1 / 1">{t('方形缩略图')}</option>
          </select>
        </label>
      </div>
      <small className="muted">
        {t(
          crop === '1600 / 1000'
            ? '点选图层后可拖动，使用角标缩放或旋转。'
            : '裁切仅供预览，切回完整封面可编辑图层。',
        )}
      </small>
      {canMove && (
        <small className="muted">
          {t('画布聚焦时，方向键移动 1 像素，按住 Shift 移动 10 像素。Ctrl/⌘ + D 复制，Delete 删除。')}
        </small>
      )}
    </>
  );
}
