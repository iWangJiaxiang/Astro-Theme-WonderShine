import type { ButtonHTMLAttributes, ReactNode } from "react";
import { t } from "../i18n";
import { useSignals } from "../reactivity";

function GroupLabel({ children, expanded }: { children: ReactNode; expanded?: boolean }) {
  useSignals();
  return <>
    <span className="content-group-title">{children}</span>
    <span className="content-group-action">
      {expanded === undefined ? <>
        <span className="when-closed">{t("展开")}</span>
        <span className="when-open">{t("收起")}</span>
      </> : t(expanded ? "收起" : "展开")}
    </span>
  </>;
}

export function ContentGroupSummary({ children }: { children: ReactNode }) {
  return <summary className="content-group-summary"><GroupLabel>{children}</GroupLabel></summary>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;
type ToggleProps = Omit<ButtonProps, "aria-expanded" | "type" | "onClick"> & {
  expanded: boolean;
  onClick: NonNullable<ButtonProps["onClick"]>;
};

export function ContentGroupToggle({ children, expanded, className = "", ...props }: ToggleProps) {
  return <button {...props} type="button" aria-expanded={expanded} className={`content-group-toggle ${className}`}>
    <GroupLabel expanded={expanded}>{children}</GroupLabel>
  </button>;
}
