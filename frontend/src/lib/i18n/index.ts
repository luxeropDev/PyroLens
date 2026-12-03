import { ru, type Dictionary } from "./ru";

export type Locale = "ru" | "kk" | "en";
// Казахский и английский подключаются добавлением словаря того же типа Dictionary.
const dictionaries: Partial<Record<Locale, Dictionary>> = { ru };

export function getDictionary(locale: Locale = "ru"): Dictionary {
  return dictionaries[locale] ?? ru;
}
export const t = getDictionary();
