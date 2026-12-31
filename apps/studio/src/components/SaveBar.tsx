import { StatusBadge } from "./design/StatusBadge";
import type { ReactNode } from "react";

export default function SaveBar({ active, busy, children }: { active: boolean; busy?: boolean; children: ReactNode }) {
  return <div className="studio-save-bar" data-active={active || undefined} data-busy={busy || undefined}>
    {active && <span className="save-bar-status" role="status">
      <StatusBadge compact="static" status={busy ? "正在保存…" : "未保存"} />
    </span>}
    {children}
  </div>;
}
