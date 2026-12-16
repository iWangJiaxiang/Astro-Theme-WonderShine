import { dateParts, editorDateParts, editorDateValue, isActivityTimestamp } from '../shared/form-fields';

export interface PublicationDateDraft {
  date: string;
  time: string;
  zone: string;
  original?: string;
}

export function publicationDateDraft(value: string): PublicationDateDraft {
  const parts = editorDateParts(value);
  return {
    date: parts?.date || '',
    time: parts?.time || '00:00:00',
    zone: parts?.zone || 'Z',
    original: value,
  };
}

export function publicationDateValue({ date, time, zone, original }: PublicationDateDraft): string | null {
  if (!date || !time || !zone) return null;
  const seconds = time.length === 5 ? `${time}:00` : time;
  if (!dateParts(`${date}T${seconds}${zone}`)) return null;
  // Two instants can share the same local time when daylight saving ends.
  // Applying an untouched draft must keep the author's exact instant.
  if (original && isActivityTimestamp(original)) {
    const prior = editorDateParts(original);
    if (prior?.date === date && prior.time === time && prior.zone === zone) return original;
  }
  return editorDateValue(date, seconds, zone);
}
