import type { ButtonHTMLAttributes, ReactNode } from "react";
import Icon from "./Icon";
import { useTranslation } from "../i18n";

function GroupLabel({ children, expanded }: { children: ReactNode; expanded?: boolean }) {
  const t = useTranslation();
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

export function ContentGroupSummary({ children, chevron }: { children: ReactNode; chevron?: boolean }) {
  if (chevron) {
    return <summary className="content-group-summary">
      <span className="content-group-title">{children}</span>
      <Icon name="chevron-down" size={16} />
    </summary>;
  }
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
