import { Action, SwitchField } from '../../components/design/Controls';
import FormField from '../../components/FormField';
import { useTranslation } from '../../i18n';
import { gradients } from './coverly';
import { keyColors, type CoverDesign, type Layer } from './design';

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  unit = '%',
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  disabled?: boolean;
  onChange(value: number): void;
}) {
  const t = useTranslation();
  return (
    <label className="cover-slider">
      <span>{t(label)}</span>
      <input
        type="range"
        disabled={disabled}
        min={min}
        max={max}
        value={value}
        aria-label={t(label)}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}

export function Background({
  design,
  change,
  upload,
}: {
  design: CoverDesign;
  change(patch: Partial<CoverDesign>, group?: string): void;
  upload(): void;
}) {
  const t = useTranslation();
  const keys = design.layout === 'keyboard' || design.layout === 'floating';
  const preset = gradients.find(
    (item) =>
      item.color === design.color && item.gradientEnd === design.gradientEnd && item.angle === design.angle,
  );
  function setColor(color: string) {
    if (!keys || !/^#[\da-f]{6}$/i.test(color)) return change({ color }, 'color');
    const ink = keyColors(design.layout, color);
    const layers = design.layers.map((layer) => {
      if (layer.locked) return layer;
      if (layer.id === 'mark') return { ...layer, color: ink.mark };
      if (layer.id === 'left' || layer.id === 'right') return { ...layer, color: ink.label };
      return layer;
    });
    change({ color, layers }, 'color');
  }
  return (
    <>
      <SwitchField
        label={t('透明背景')}
        checked={design.transparent}
        onChange={(transparent) => change({ transparent })}
      />
      {!design.transparent && (
        <>
          <FormField
            name="cover_skin"
            label="主题色"
            value={design.color}
            onChange={(color) => setColor(String(color))}
          />
          {!keys && (
            <>
              <label className="field">
                {t('渐变预设')}
                <select
                  value={preset?.name ?? ''}
                  onChange={(event) => {
                    const choice = gradients.find((item) => item.name === event.currentTarget.value);
                    if (choice)
                      change({ color: choice.color, gradientEnd: choice.gradientEnd, angle: choice.angle });
                  }}
                >
                  <option value="" disabled>
                    {t('自定义')}
                  </option>
                  {gradients.map((item) => (
                    <option key={item.name} value={item.name}>
                      {t(item.name)}
                    </option>
                  ))}
                </select>
              </label>
              <FormField
                name="end_skin"
                label="渐变结束色"
                value={design.gradientEnd}
                onChange={(value) => change({ gradientEnd: String(value) }, 'end')}
              />
              <Slider
                label="渐变角度"
                value={design.angle}
                max={360}
                unit="°"
                onChange={(angle) => change({ angle }, 'angle')}
              />
              <SwitchField
                label={t('颗粒纹理')}
                checked={design.noise}
                onChange={(noise) => change({ noise })}
              />
              <SwitchField label={t('柔光')} checked={design.glow} onChange={(glow) => change({ glow })} />
              <Action
                icon={design.background ? 'close' : 'upload'}
                onClick={() => (design.background ? change({ background: undefined }) : upload())}
              >
                {t(design.background ? '移除背景图' : '导入背景图')}
              </Action>
              {design.background && (
                <>
                  <Slider
                    label="背景缩放"
                    min={100}
                    max={400}
                    value={design.zoom}
                    onChange={(zoom) => change({ zoom }, 'zoom')}
                  />
                  <Slider
                    label="水平偏移"
                    min={-100}
                    value={design.offsetX}
                    onChange={(offsetX) => change({ offsetX }, 'offsetX')}
                  />
                  <Slider
                    label="垂直偏移"
                    min={-100}
                    value={design.offsetY}
                    onChange={(offsetY) => change({ offsetY }, 'offsetY')}
                  />
                  <Slider
                    label="渐变覆盖"
                    value={design.overlay}
                    onChange={(overlay) => change({ overlay }, 'overlay')}
                  />
                  <Slider
                    label="亮度"
                    max={200}
                    value={design.brightness}
                    onChange={(brightness) => change({ brightness }, 'brightness')}
                  />
                  <Slider
                    label="饱和度"
                    max={200}
                    value={design.saturation}
                    onChange={(saturation) => change({ saturation }, 'saturation')}
                  />
                  <Slider
                    label="模糊"
                    max={60}
                    unit="px"
                    value={design.blur}
                    onChange={(blur) => change({ blur }, 'blur')}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

export function Inspector({
  layer,
  edit,
  upload,
  glyph,
}: {
  layer: Layer;
  edit(patch: Partial<Layer>, group?: string): void;
  upload(target: 'font' | 'icon' | 'replace'): void;
  glyph(value: string): void;
}) {
  const t = useTranslation();
  const text = layer.kind === 'text';
  const icon = layer.kind === 'icon';
  const image = layer.kind === 'image';
  return (
    <>
      {text && (
        <>
          <label className="field">
            {t('文字内容')}
            <textarea
              rows={2}
              maxLength={512}
              value={layer.text}
              onChange={(event) => edit({ text: event.currentTarget.value }, 'text')}
            />
          </label>
          <div className="cover-pair">
            <label className="field">
              {t('字体')}
              <select
                value={layer.fontData ? 'custom' : layer.font}
                onChange={(event) =>
                  edit({ font: event.currentTarget.value as Layer['font'], fontData: undefined })
                }
              >
                <option value="system">{t('系统字体')}</option>
                <option value="serif">{t('衬线体')}</option>
                <option value="mono">{t('等宽体')}</option>
                {layer.fontData && <option value="custom">{t('自定义')}</option>}
              </select>
            </label>
            <Action icon="upload" onClick={() => upload('font')}>
              {t('导入字体')}
            </Action>
          </div>
          <SwitchField
            label={t('分两行显示')}
            checked={layer.stacked}
            onChange={(stacked) => edit({ stacked })}
          />
          <Slider
            label="字号"
            min={10}
            max={700}
            unit="px"
            value={layer.fontSize}
            onChange={(fontSize) =>
              edit(
                { fontSize, height: Math.min(2000, Math.round(fontSize * (layer.stacked ? 2.2 : 1.25))) },
                'fontSize',
              )
            }
          />
          <Slider
            label="字重"
            min={100}
            max={1000}
            unit=""
            value={layer.weight}
            onChange={(weight) => edit({ weight }, 'weight')}
          />
          <Slider
            label="字距"
            min={-10}
            max={80}
            unit="px"
            value={layer.spacing}
            onChange={(spacing) => edit({ spacing }, 'spacing')}
          />
        </>
      )}
      {icon && (
        <>
          {!layer.image && (
            <>
              <label className="field">
                {t('中心短字')}
                <input
                  value={layer.glyph ? '' : layer.text}
                  maxLength={12}
                  onChange={(event) => edit({ text: event.currentTarget.value, glyph: '' }, 'text')}
                />
              </label>
              <FormField
                name="cover.icon"
                label="中心图标"
                value={layer.glyph}
                onChange={(value) => glyph(String(value))}
              />
            </>
          )}
          <Action
            icon={layer.image ? 'close' : 'upload'}
            onClick={() => (layer.image ? edit({ image: undefined }) : upload('icon'))}
          >
            {t(layer.image ? '移除图标' : '导入图标')}
          </Action>
        </>
      )}
      {image && (
        <>
          <Action icon="upload" onClick={() => upload('replace')}>
            {t('替换图片')}
          </Action>
          <Slider
            label="裁切缩放"
            min={100}
            max={400}
            value={layer.cropZoom}
            onChange={(cropZoom) => edit({ cropZoom }, 'cropZoom')}
          />
          <Slider
            label="水平偏移"
            min={-100}
            value={layer.cropX}
            onChange={(cropX) => edit({ cropX }, 'cropX')}
          />
          <Slider
            label="垂直偏移"
            min={-100}
            value={layer.cropY}
            onChange={(cropY) => edit({ cropY }, 'cropY')}
          />
          <Slider
            label="亮度"
            max={200}
            value={layer.brightness}
            onChange={(brightness) => edit({ brightness }, 'brightness')}
          />
          <Slider
            label="饱和度"
            max={200}
            value={layer.saturation}
            onChange={(saturation) => edit({ saturation }, 'saturation')}
          />
        </>
      )}
      {!image && !layer.image && !(layer.kind === 'shape' && layer.glass) && (
        <FormField
          name="layer_skin"
          label="图层颜色"
          value={layer.color}
          onChange={(color) => edit({ color: String(color) }, 'color')}
        />
      )}
      <Slider label="不透明度" value={layer.opacity} onChange={(opacity) => edit({ opacity }, 'opacity')} />
      <Slider
        label="缩放图层"
        min={5}
        max={400}
        value={layer.scale}
        onChange={(scale) => edit({ scale }, 'scale')}
      />
      <Slider
        label="旋转图层"
        min={-180}
        max={180}
        unit="°"
        value={layer.rotation}
        onChange={(rotation) => edit({ rotation }, 'rotation')}
      />
      <Slider label="水平位置" max={1600} unit="px" value={layer.x} onChange={(x) => edit({ x }, 'x')} />
      <Slider label="垂直位置" max={1000} unit="px" value={layer.y} onChange={(y) => edit({ y }, 'y')} />
      <Slider
        label="宽度"
        min={1}
        max={3200}
        unit="px"
        value={Math.round(layer.width)}
        onChange={(width) => edit({ width }, 'width')}
      />
      <Slider
        label="高度"
        min={1}
        max={2000}
        unit="px"
        value={Math.round(layer.height)}
        onChange={(height) => edit({ height }, 'height')}
      />
      {!text && (
        <Slider label="圆角" value={layer.radius} onChange={(radius) => edit({ radius }, 'radius')} />
      )}
      {!image && (
        <SwitchField label={t('玻璃效果')} checked={layer.glass} onChange={(glass) => edit({ glass })} />
      )}
      {layer.glass && (
        <>
          {!text && (
            <FormField
              name="glass_skin"
              label="玻璃颜色"
              value={layer.tint}
              onChange={(value) => edit({ tint: String(value) }, 'tint')}
            />
          )}
          <Slider
            label="玻璃强度"
            value={layer.strength}
            onChange={(strength) => edit({ strength }, 'strength')}
          />
        </>
      )}
      {(image || (layer.glass && !text)) && (
        <Slider
          label="模糊"
          max={60}
          unit="px"
          value={layer.blur}
          onChange={(blur) => edit({ blur }, 'blur')}
        />
      )}
      <label className="field">
        {t('图层名称')}
        <input
          value={layer.name}
          maxLength={100}
          onChange={(event) => edit({ name: event.currentTarget.value }, 'name')}
        />
      </label>
    </>
  );
}
