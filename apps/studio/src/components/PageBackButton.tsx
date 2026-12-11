import { t } from "../i18n";
import type { InjectionKey, Ref } from "../reactivity";
import Icon from "./Icon";

export type PageBackAction = { label: string; onClick: () => void; className?: string };
export const pageBackOverride: InjectionKey<Ref<PageBackAction | null>> = Symbol("page-back");

export default function PageBackButton({ label, onClick, className = "", disabled }: PageBackAction & { disabled?: boolean }) {
  return <button type="button" className={`page-back ${className}`.trim()} onClick={onClick}
    aria-label={t("返回{page}", { page: label })} title={label} disabled={disabled}>
    <Icon name="chevron-left" size={16} /><span>{label}</span>
  </button>;
}
