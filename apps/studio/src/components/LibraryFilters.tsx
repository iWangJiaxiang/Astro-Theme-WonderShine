import { languageName, t } from "../i18n";
import { useSignals } from "../reactivity";
import Icon from "./Icon";

interface FilterProps {
  languages?: string[];
  language: string;
  status: string;
  languageField: string;
  statusField: string;
  nonDraftLabel?: string;
  onLanguage(value: string): void;
  onStatus(value: string): void;
}

export default function LibraryFilters(props: FilterProps) {
  useSignals();
  return <div className="library-filters" role="group" aria-label={t("筛选")}>
    <Icon name="sliders" size={16} />
    {props.languages && <label data-field={props.languageField}>
      <span className="sr-only">{t("内容语言")}</span>
      <select name={props.languageField} value={props.language} onChange={event => props.onLanguage(event.currentTarget.value)}>
        {props.languages.map(code => <option key={code} value={code}>{languageName(code)}</option>)}
      </select>
    </label>}
    <label data-field={props.statusField}>
      <span className="sr-only">{t("筛选状态")}</span>
      <select name={props.statusField} value={props.status} onChange={event => props.onStatus(event.currentTarget.value)}>
        <option value="all">{t("全部状态")}</option>
        <option value="draft">{t("草稿")}</option>
        <option value="published">{t(props.nonDraftLabel || "已发布")}</option>
      </select>
    </label>
  </div>;
}

export function ClearLibraryFilters({ searchId, onClear }: { searchId: string; onClear: () => void }) {
  useSignals();
  return <>
    <p className="muted">{t("试试其他关键词或筛选条件。")}</p>
    <button type="button" className="secondary" onClick={() => {
      onClear();
      document.getElementById(searchId)?.focus();
    }}>{t("清除筛选")}</button>
  </>;
}
