import { z } from "zod";

export const passwordSchema = z.string()
  .min(10, "Не менее 10 символов").max(128, "Не более 128 символов")
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), "Нужны буквы и цифры");

export const loginSchema = z.object({
  email: z.email("Введите корректный email"),
  password: z.string().min(1, "Введите пароль"),
});

export const registerSchema = z.object({
  email: z.email("Введите корректный email"),
  username: z.string().regex(/^[A-Za-z0-9_.-]{3,32}$/, "3–32 символа: латиница, цифры, _ . -"),
  password: passwordSchema,
  password_confirm: z.string(),
}).refine((v) => v.password === v.password_confirm, { path: ["password_confirm"], message: "Пароли не совпадают" });

const newPassword = { new_password: passwordSchema, new_password_confirm: z.string() };
const match = (v: { new_password: string; new_password_confirm: string }) => v.new_password === v.new_password_confirm;
const mismatch = { path: ["new_password_confirm"], message: "Пароли не совпадают" };
export const resetSchema = z.object({ code: z.string().trim().min(20, "Введите код восстановления"), ...newPassword }).refine(match, mismatch);
export const changeSchema = z.object({ current_password: z.string().min(1, "Введите текущий пароль"), ...newPassword }).refine(match, mismatch);

/** Пустое поле формы — это «не измерено» (null), а не ноль. */
export function toNumber(value: string): number | null {
  const text = value.trim().replace(/\s/g, "").replace(",", ".");
  return text === "" ? null : Number(text);
}
export function optionalNumber(min: number, max: number) {
  return z.string().refine((v) => {
    const n = toNumber(v);
    return n === null || (Number.isFinite(n) && n >= min && n <= max);
  }, `Число от ${min} до ${max.toLocaleString("ru-RU")}`);
}
export function requiredNumber(min: number, max: number) {
  return z.string().refine((v) => {
    const n = toNumber(v);
    return n !== null && Number.isFinite(n) && n > min && n <= max;
  }, `Число больше ${min}`);
}
