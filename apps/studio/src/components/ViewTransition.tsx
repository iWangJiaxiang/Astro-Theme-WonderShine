import { useAnimate } from "motion/react-mini";
import { useLayoutEffect, useRef, type ReactNode } from "react";

const depth = { section: 0, detail: 1, edit: 2 };

type Props = {
  viewId: string;
  mode: keyof typeof depth;
  children: ReactNode;
};

export default function ViewTransition({ viewId, mode, children }: Props) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ viewId, mode });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { viewId, mode };
    if (from.viewId === viewId && from.mode === mode) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const view = scope.current;
    const offset = Math.sign(depth[mode] - depth[from.mode]) * 6;
    const animation = animate(
      view,
      {
        opacity: [0.68, 1],
        ...(offset && { transform: [`translateX(${offset}px)`, "none"] }),
      },
      { duration: offset ? 0.26 : 0.22, ease: [0.22, 0.75, 0.3, 1] },
    );
    // A transform makes the fixed Markdown toolbar relative to the page instead of the viewport.
    function focusEditor(event: FocusEvent) {
      if (event.target instanceof HTMLTextAreaElement) animation.cancel();
    }
    view.addEventListener("focusin", focusEditor);
    return () => {
      view.removeEventListener("focusin", focusEditor);
      animation.cancel();
    };
  }, [viewId, mode, scope, animate]);

  return <div className="studio-view" ref={scope}>{children}</div>;
}
