import { createContext } from 'react';
import type { Choice } from '../shared/choices';
import type { Message } from './i18n';
import type { Json } from '../shared/types';

export interface FormContext {
  readonly unresolved: string[];
  readonly posts: Choice[];
  readonly links: Choice[];
  readonly values: Record<string, Json>;
  readonly loading: boolean;
  readonly error: Message;
}

export const formContext = createContext<FormContext | undefined>(undefined);
