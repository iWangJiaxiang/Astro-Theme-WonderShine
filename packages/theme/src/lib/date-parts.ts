/** Parse the calendar dates and optional times used by both Studio and the theme. */
export function dateParts(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:([Tt ])(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)([Zz]|[+-]\d{2}:\d{2})?)?$/.exec(value);
  if (!match) return null;

  const [, date, separator = 'T', time = '', zone = ''] = match;
  const [year, month, day] = date.split('-').map(Number);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!year || month < 1 || month > 12 || day < 1 || day > daysPerMonth[month - 1]) return null;

  if (time) {
    const [hour, minute, second = 0] = time.split(':').map(Number);
    if (hour > 23 || minute > 59 || second >= 60) return null;
  }
  if (zone.startsWith('+') || zone.startsWith('-')) {
    const [hour, minute] = zone.slice(1).split(':').map(Number);
    if (hour > 23 || minute > 59) return null;
  }
  return {date, separator, time, zone};
}

/** Keep calendar dates intact. Older Studio timestamps without an offset use UTC. */
export function normalizedDate(value: string): string | undefined {
  const parts = dateParts(value);
  if (!parts) return;
  if (!parts.time) return parts.date;
  return parts.date + 'T' + parts.time + (parts.zone.toUpperCase() || 'Z');
}
