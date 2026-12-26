import { parse } from 'smol-toml';

// Studio edits the original bytes. Callers that want normalized line endings do that before parsing.
export function readDocumentHeader(source: string) {
  const opening = /^\uFEFF?\+\+\+[ \t]*\r?\n/.exec(source);
  if (!opening) return { issue: 'opening' as const };

  const start = opening[0].length;
  const delimiters = /^\+\+\+[ \t]*(?:\r?\n|$)/gm;
  delimiters.lastIndex = start;
  let firstError: unknown;
  for (const delimiter of source.matchAll(delimiters)) {
    const end = delimiter.index;
    const header = source.slice(start, end);
    try {
      const metadata = parse(header);
      const body = source.slice(end + delimiter[0].length);
      return { header, metadata, body, start, end };
    } catch (error) {
      // A line containing +++ can be part of a multiline TOML string.
      firstError ??= error;
    }
  }
  if (firstError instanceof Error) return { issue: 'invalid' as const, error: firstError };
  return { issue: 'closing' as const };
}
