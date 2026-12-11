import { useState } from "react";
import { t } from "../i18n";
import { useSignals } from "../reactivity";
import { ContentGroupToggle } from "./ContentGroup";

interface FilterLabels {
  language: string;
  status: string;
  nonDraftLabel?: string;
}

export default function LibraryFilterToggle({ language, status, nonDraftLabel = "已发布" }: FilterLabels) {
  useSignals();
  const [expanded, setExpanded] = useState(false);
  const label = t(status === "draft" ? "草稿" : status === "published" ? nonDraftLabel : "全部状态");
  return <ContentGroupToggle className="library-filter-toggle" expanded={expanded}
    onClick={() => setExpanded(!expanded)}>
    <strong>{t("筛选")}</strong>
    <span className="filter-selection">{[language, label].filter(Boolean).join(" ")}</span>
  </ContentGroupToggle>;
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
