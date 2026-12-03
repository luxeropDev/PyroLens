"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { api, ApiError, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { loginSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { Button, Field, Notice } from "../ui";

export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: string[]) {
  if (error instanceof ApiError) for (const d of error.details) if (fields.includes(d.field)) setError(d.field as Path<T>, { message: d.message });
}

/** Только внутренние пути: защита от открытого перенаправления. */
export function safeNext(search: string): string {
  const next = new URLSearchParams(search).get("next");
  return next && /^\/(?![/\\])/.test(next) ? next : "/dashboard";
}

function useRedirectWhenSignedIn() {
  const { user, ready } = useAuth();
  const router = useRouter();
  useEffect(() => { if (ready && user) router.replace(safeNext(window.location.search)); }, [ready, user, router]);
}

export function LoginForm() {
  const { signIn } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  useRedirectWhenSignedIn();
  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(async (values) => {
      setFailure(null);
      try { await signIn("/auth/login", values); } catch (e) { setFailure(errorText(e)); }
    })}>
      {failure && <Notice tone="danger"><span role="alert" className="whitespace-pre-line">{failure}</span></Notice>}
      <Field label="Email" error={errors.email?.message}><input className="field" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} /></Field>
      <Field label="Пароль" error={errors.password?.message}><input className="field" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} /></Field>
      <Button type="submit" variant="primary" className="w-full" busy={isSubmitting}>Войти</Button>
      <div className="flex justify-between text-xs">
        <Link className="text-info hover:underline" href="/forgot-password">Забыли пароль?</Link>
        <Link className="text-info hover:underline" href="/register">Регистрация</Link>
      </div>
    </form>
  );
}

export function RegisterForm() {
  const { signIn } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema), defaultValues: { email: "", username: "", password: "", password_confirm: "" } });
  useRedirectWhenSignedIn();
  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(async (values) => {
      setFailure(null);
      try { await signIn("/auth/register", values); toast.success("Учётная запись создана"); }
      catch (e) { applyServerErrors(e, setError, Object.keys(values)); setFailure(errorText(e)); }
    })}>
      {failure && <Notice tone="danger"><span role="alert" className="whitespace-pre-line">{failure}</span></Notice>}
      <Field label="Email" error={errors.email?.message}><input className="field" type="email" autoComplete="email" {...register("email")} /></Field>
      <Field label="Имя пользователя" error={errors.username?.message}><input className="field" autoComplete="username" {...register("username")} /></Field>
      <Field label="Пароль" error={errors.password?.message} hint="Не менее 10 символов, буквы и цифры"><input className="field" type="password" autoComplete="new-password" {...register("password")} /></Field>
      <Field label="Подтверждение пароля" error={errors.password_confirm?.message}><input className="field" type="password" autoComplete="new-password" {...register("password_confirm")} /></Field>
      <Button type="submit" variant="primary" className="w-full" busy={isSubmitting}>Зарегистрироваться</Button>
      <p className="text-xs text-muted">Новые пользователи получают роль «Наблюдатель». Права аналитика назначает администратор. <Link className="text-info hover:underline" href="/login">Уже есть аккаунт</Link></p>
    </form>
  );
}

export function ResetForm() {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { code: "", new_password: "", new_password_confirm: "" } });
  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(async (values) => {
      setFailure(null);
      try { await api("/auth/reset-password", { method: "POST", body: values, auth: false }); toast.success("Пароль изменён. Войдите с новым паролем."); router.push("/login"); }
      catch (e) { setFailure(errorText(e)); }
    })}>
      <Notice tone="info">Почтовая рассылка в MVP не подключена. Обратитесь к администратору: он выдаст одноразовый код восстановления с ограниченным сроком действия.</Notice>
      {failure && <Notice tone="danger"><span role="alert" className="whitespace-pre-line">{failure}</span></Notice>}
      <Field label="Код восстановления" error={errors.code?.message}><input className="field font-mono" autoComplete="one-time-code" {...register("code")} /></Field>
      <Field label="Новый пароль" error={errors.new_password?.message}><input className="field" type="password" autoComplete="new-password" {...register("new_password")} /></Field>
      <Field label="Подтверждение пароля" error={errors.new_password_confirm?.message}><input className="field" type="password" autoComplete="new-password" {...register("new_password_confirm")} /></Field>
      <Button type="submit" variant="primary" className="w-full" busy={isSubmitting}>Установить новый пароль</Button>
      <p className="text-center text-xs"><Link className="text-info hover:underline" href="/login">Вернуться ко входу</Link></p>
    </form>
  );
}
