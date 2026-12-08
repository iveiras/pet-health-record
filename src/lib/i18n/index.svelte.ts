import { DEFAULT_LANGUAGE, LOCALE, readLanguage, saveLanguage, type Language } from '../schema';
import { es, type MessageKey } from './es';
import { en } from './en';

export const DICTIONARIES: Record<Language, Record<MessageKey, string>> = { es, en };

const state = $state<{ language: Language }>({ language: DEFAULT_LANGUAGE });

export const language = () => state.language;
export const locale = () => LOCALE[state.language];

/** Reactive translation: reading it inside a component re-renders on language change. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let s: string = DICTIONARIES[state.language][key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Translates a key that comes from data (e.g. schema messages); falls back to the raw text. */
export function tMaybe(key: string, params?: Record<string, string | number>): string {
  return key in es ? t(key as MessageKey, params) : key;
}

export async function loadLanguage() {
  setDocumentLanguage(await readLanguage());
}

export async function setLanguage(l: Language) {
  setDocumentLanguage(l);
  await saveLanguage(l);
}

function setDocumentLanguage(l: Language) {
  state.language = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}
