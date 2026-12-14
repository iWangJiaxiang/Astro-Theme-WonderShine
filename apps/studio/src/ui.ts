import type React from 'react';
export function classes(...items: unknown[]): string {
  return items
    .flatMap((item) =>
      typeof item === "string"
        ? [item]
        : Array.isArray(item)
          ? [classes(...item)]
          : item && typeof item === "object"
            ? Object.entries(item)
                .filter(([, value]) => !!value)
                .map(([key]) => key)
            : [],
    )
    .filter(Boolean)
    .join(" ");
}
/** Search Enter must leave IME candidate confirmation to the input method. */
export function preventSearchSubmit(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229)
    event.preventDefault();
}
export interface EditorHandle {
  flush(): void;
  forget(path?: string): void;
  isBusy(): boolean;
  draft(): {
    initial: Record<string, import("../shared/types").Json>;
    initialBody: string;
  };
  open(
    path: string,
    initial?: Record<string, import("../shared/types").Json>,
    initialBody?: string,
  ): void;
}
