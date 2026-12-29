import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

// Each history entry owns its own section choices. Never store form values here.
export const PageSections = createContext<Map<string, string> | undefined>(undefined);

export function usePageSection(key: string, initial = '') {
  const sections = useContext(PageSections);
  const [selected, select] = useState(() => sections?.get(key) ?? initial);
  useLayoutEffect(() => {
    // A first-launch guide can start on deployment without an explicit click.
    if (initial && sections && !sections.has(key)) sections.set(key, initial);
    select(sections?.get(key) ?? initial);
  }, [key, sections, initial]);
  const selectSection = useCallback((id: string) => {
    sections?.set(key, id);
    select(id);
  }, [sections, key]);
  return [selected, selectSection] as const;
}
