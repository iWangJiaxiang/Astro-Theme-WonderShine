import anyAscii from 'any-ascii';
import { asciiSlug } from './content-paths';

/** Use the same word boundaries for headings and article titles. */
export function slugify(value: string): string {
  const separated = value.replace(/\p{Script=Han}/gu, character => ` ${anyAscii(character)} `);
  return asciiSlug(anyAscii(separated));
}
