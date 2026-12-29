import { parseDate, parseTime } from '@internationalized/date';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DateField, DateFieldStateContext, DateInput, DateSegment } from 'react-aria-components/DateField';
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
  onValidityChange?(): void;
};

function SegmentValidity({ onIncomplete }: { onIncomplete(incomplete: boolean): void }) {
  const date = useContext(DateFieldStateContext);
  const time = useContext(TimeFieldStateContext);
  const field = date ?? time;
  useLayoutEffect(() => {
    if (!field || field.isDisabled) {
      onIncomplete(false);
      return;
    }
    const segments = field.segments.filter(segment => segment.isEditable);
    const missing = segments.filter(segment => segment.isPlaceholder);
    // Complete only an optional seconds segment. Preserve explicit timestamps.
    if (time && !time.value && missing.length === 1 && missing[0].type === 'second') {
      field.setSegment('second', 0);
      return;
    }
    // React Aria otherwise silently clamps e.g. February 30 on blur. Keep
    // the month and year, and require the author to choose a valid day.
    const day = date?.segments.find(segment => segment.type === 'day')?.value;
    if (date && !missing.length && day && day !== date.dateValue.getDate()) {
      date.clearSegment('day');
      return;
    }
    onIncomplete(missing.length > 0 && missing.length < segments.length);
  }, [date, time, field, onIncomplete]);
  return null;
}

export function incompleteDateSegment(container: HTMLElement | null) {
  return container?.querySelector<HTMLElement>('.date-time-input[data-incomplete] [data-placeholder]');
}

export default function DateTimeInput({ type, value, onChange, onValidityChange, ...attributes }: Props) {
  const t = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const isTime = type === 'time';
  const displayed = isTime ? timeToSeconds(value) : value;
  const [incomplete, setIncomplete] = useState(false);
  useLayoutEffect(() => {
    onValidityChange?.();
  }, [incomplete, onValidityChange]);
  const issueId = useId();
  const date = useMemo(() => !isTime && displayed ? parseDate(displayed) : null, [isTime, displayed]);
  const time = useMemo(() => isTime && displayed ? parseTime(displayed) : null, [isTime, displayed]);
  const fieldProps = {
    'aria-label': attributes['aria-label'],
    'aria-describedby': incomplete ? issueId : undefined,
    isInvalid: incomplete,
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
      <div className="date-time-input" data-disabled={attributes.disabled || undefined} data-incomplete={incomplete || undefined}>
        {isTime ? (
          <TimeField
            {...fieldProps}
            granularity="second"
            hourCycle={24}
            value={time}
            onChange={(time) => onChange(time?.toString() ?? '')}
          >
            <SegmentValidity onIncomplete={setIncomplete} />
            {segments}
          </TimeField>
        ) : (
          <DateField
            {...fieldProps}
            value={date}
            onChange={(date) => onChange(date?.toString() ?? '')}
          >
            <SegmentValidity onIncomplete={setIncomplete} />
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
      {incomplete && (
        <small className="danger" id={issueId} role="alert">
          {t(isTime ? '请补全时间或清空所有时间段。' : '请补全有效日期，检查该月的天数。')}
        </small>
      )}
    </I18nProvider>
  );
}
