import { parseDate, parseTime } from '@internationalized/date';
import { useContext, useLayoutEffect, useRef } from 'react';
import { DateField, DateInput, DateSegment } from 'react-aria-components/DateField';
import { TimeField, TimeFieldStateContext } from 'react-aria-components/TimeField';
import { I18nProvider } from 'react-aria-components/I18nProvider';
import { timeToSeconds } from '../../shared/form-fields';
import { locale, useTranslation } from '../i18n';
import Icon from './Icon';

type Props = {
  type: 'date' | 'time';
  name?: string;
  'aria-label': string;
  required?: boolean;
  disabled?: boolean;
  value: string;
  onChange(value: string): void;
};

// A second-granularity field only commits complete times. Fill just the
// optional seconds so 09:30 is saved and the next keystroke can still edit them.
function DefaultSeconds() {
  const field = useContext(TimeFieldStateContext);
  useLayoutEffect(() => {
    if (!field || field.isDisabled) return;
    const missing = field.segments.filter(segment => segment.isPlaceholder);
    if (missing.length === 1 && missing[0].type === 'second') {
      field.setSegment('second', 0);
    }
  }, [field]);
  return null;
}

export default function DateTimeInput({ type, value, onChange, ...attributes }: Props) {
  const t = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const isTime = type === 'time';
  const displayed = isTime ? timeToSeconds(value) : value;
  const fieldProps = {
    'aria-label': attributes['aria-label'],
    isDisabled: attributes.disabled,
    isRequired: attributes.required,
    shouldForceLeadingZeros: true,
  };
  const timePlaceholders: Record<string, string> = {
    hour: t('时'),
    minute: t('分'),
    second: t('秒'),
  };
  const segments = (
    <DateInput className="date-segments">
      {(segment) => (
        <DateSegment segment={segment}>
          {segment.isPlaceholder ? timePlaceholders[segment.type] ?? segment.text : segment.text}
        </DateSegment>
      )}
    </DateInput>
  );

  return (
    <I18nProvider locale={locale.value}>
      <div className="date-time-input" data-disabled={attributes.disabled || undefined}>
        {isTime ? (
          <TimeField
            {...fieldProps}
            granularity="second"
            hourCycle={24}
            value={displayed ? parseTime(displayed) : null}
            onChange={(time) => onChange(time?.toString() ?? '')}
          >
            {!displayed && <DefaultSeconds />}
            {segments}
          </TimeField>
        ) : (
          <DateField
            {...fieldProps}
            value={displayed ? parseDate(displayed) : null}
            onChange={(date) => onChange(date?.toString() ?? '')}
          >
            {segments}
          </DateField>
        )}
        <button
          className="date-picker-button"
          type="button"
          disabled={attributes.disabled}
          aria-label={isTime ? t('选择时间') : t('选择日期')}
          onClick={() => {
            const input = picker.current;
            if (input?.showPicker) input.showPicker();
            else input?.focus();
          }}
        >
          <Icon name={isTime ? 'clock' : 'calendar'} size={17} />
        </button>
        <input
          ref={picker}
          type={type}
          name={attributes.name}
          disabled={attributes.disabled}
          aria-hidden="true"
          tabIndex={-1}
          step={isTime ? 1 : undefined}
          value={displayed}
          onInput={(event) => onChange(event.currentTarget.value)}
        />
      </div>
    </I18nProvider>
  );
}
