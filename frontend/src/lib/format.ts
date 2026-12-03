import type { Metal } from "./types";

export const METALS: Metal[] = ["Fe", "Cu", "Zn", "Pb", "Cd", "As"];
export const MINERALS: Record<string, string> = {
  pyrite: "Пирит", pyrrhotite: "Пирротин", chalcopyrite: "Халькопирит", chalcocite: "Халькозин", covellite: "Ковеллин",
  sphalerite: "Сфалерит", galena: "Галенит", arsenopyrite: "Арсенопирит", iron_oxides: "Оксиды железа",
  carbonates: "Карбонаты", silicates: "Силикаты",
};
export const SULFIDES = { yes: "Есть", no: "Отсутствуют", unknown: "Неизвестно" } as const;
export const VERIFICATION: Record<string, string> = { unverified: "Не верифицирован", verified: "Верифицирован", rejected: "Отклонён" };
export const CONFIDENCE: Record<string, string> = { low: "Низкая", medium: "Средняя", high: "Высокая", unknown: "Не указана" };
export const SOURCE_TYPES: Record<string, string> = { laboratory: "Лаборатория", literature: "Литература", field: "Полевое измерение", demo: "DEMO DATA", other: "Другое" };

export function num(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined) return "—";
  if (value === 0) return "0";
  if (Math.abs(value) >= 1000) return Math.round(value).toLocaleString("ru-RU");
  return value.toLocaleString("ru-RU", { maximumSignificantDigits: digits });
}
export const compact = (v: number) => new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(v);
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);
export function range(low: number | null | undefined, high: number | null | undefined, fmt: (v: number) => string = num): string {
  if (low === null || low === undefined || high === null || high === undefined) return "не определено";
  return Math.abs(high - low) < 1e-9 ? fmt(low) : `${fmt(low)} – ${fmt(high)}`;
}
export const date = (iso: string) => new Date(iso).toLocaleDateString("ru-RU");
export const dateTime = (iso: string) => new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
