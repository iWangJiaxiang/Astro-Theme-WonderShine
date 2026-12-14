export const defaultTimeZone = 'Asia/Shanghai';
type DateInput = string | Date | undefined;
type Format = 'calendar' | 'clock' | 'localized';
const formatters = new Map<string, Intl.DateTimeFormat>();

export function siteTimeZone(value: unknown): string {
  if (value === undefined) return defaultTimeZone;
  if (typeof value === 'string' && value.trim()) {
    try {
      formatter('en', value, 'calendar');
      return value;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  throw new Error(`Invalid timezone in config.toml: ${String(value)}. Use an IANA time zone such as Asia/Shanghai.`);
}

function formatter(lang: string, timeZone: string, format: Format) {
  const key = JSON.stringify([lang, timeZone, format]);
  let cached = formatters.get(key);
  if (!cached) {
    const chinese = lang === 'zh-CN';
    const options: Intl.DateTimeFormatOptions = format === 'clock'
      ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }
      : { year: 'numeric', month: format === 'calendar' || chinese ? '2-digit' : 'short', day: format === 'calendar' || chinese ? '2-digit' : 'numeric' };
    cached = new Intl.DateTimeFormat(lang, { ...options, timeZone });
    formatters.set(key, cached);
  }
  return cached;
}

function displayParts(input: DateInput, lang: string, timeZone: string, format: Format) {
  if (!input) return '';
  const source = input instanceof Date && Number.isFinite(input.getTime()) ? input.toISOString() : String(input);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(source);
  if (dateOnly && format === 'clock') return '';
  const value = new Date(source);
  if (!Number.isFinite(value.getTime())) return '';
  return formatter(lang, dateOnly ? 'UTC' : timeZone, format).format(value);
}

export function calendarDay(date: DateInput, timeZone = defaultTimeZone): string {
  return displayParts(date, 'sv-SE', timeZone, 'calendar');
}

/** A normalized calendar date becomes public at midnight in the site's time zone. */
export function publicationDue(date: string, now: number, timeZone = defaultTimeZone): boolean {
  const instant = Date.parse(date);
  // Only dates within a day of UTC midnight need the more expensive time zone conversion.
  if (date.length === 10 && Math.abs(instant - now) < 86_400_000) {
    return date <= calendarDay(new Date(now), timeZone);
  }
  return instant <= now;
}

export function archiveMonth(date: string, timeZone = defaultTimeZone): string {
  return calendarDay(date, timeZone).slice(0, 7);
}

export function formatDate(date: DateInput, lang = 'zh-CN', timeZone = defaultTimeZone): string {
  const day = displayParts(date, lang, timeZone, 'localized');
  return lang === 'zh-CN' ? day.replace(/(\d+)\/(\d+)\/(\d+)/, '$1 年 $2 月 $3 日') : day;
}

export function formatClock(date: DateInput, timeZone = defaultTimeZone): string {
  return displayParts(date, 'en-GB', timeZone, 'clock');
}

export function formatDateTime(date?: DateInput, lang = 'zh-CN', timeZone = defaultTimeZone): string {
  const day = formatDate(date, lang, timeZone);
  const clock = formatClock(date, timeZone);
  return clock ? day + ' ' + clock : day;
}

export function dateTitle(date: DateInput, timeZone = defaultTimeZone): string | undefined {
  const day = calendarDay(date, timeZone);
  if (!day) return;
  const clock = formatClock(date, timeZone);
  return clock ? day + ' ' + clock : day;
}
