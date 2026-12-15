import { glyphs, spriteURL, symbolChoices } from '../icons';

export default function ChoicePreview({ kind, value }: { value: string; kind?: string }) {
  if (kind === 'icon' && glyphs.has(value)) {
    return <span aria-hidden="true" className="studio-glyph">{glyphs.get(value)}</span>;
  }
  if (kind === 'symbol' && symbolChoices.some(option => option.value === value)) {
    return <svg aria-hidden="true" className="symbol-preview"><use href={`${spriteURL}#${value}`} /></svg>;
  }
  return kind === 'emoji' && value ? <span aria-hidden="true" className="emoji-preview">{value}</span> : null;
}
