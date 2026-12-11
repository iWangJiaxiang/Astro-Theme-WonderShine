import type { ReactNode } from "react";
import { t } from "../i18n";

export default function SaveBar({ active, busy, children }: { active: boolean; busy?: boolean; children: ReactNode }) {
  return <div className="studio-save-bar" data-active={active || undefined}>
    {active && <span className="save-bar-status" role="status">
      <i aria-hidden="true" />{t(busy ? "正在保存…" : "有未保存的更改")}
    </span>}
    {children}
  </div>;
}
