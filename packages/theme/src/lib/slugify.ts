import anyAscii from 'any-ascii';

/** Use the same word boundaries for headings and article titles. */
export function slugify(value: string): string {
  const separated = value.replace(/\p{Script=Han}/gu, character => ` ${anyAscii(character)} `);
  return anyAscii(separated)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
