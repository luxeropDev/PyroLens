"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button, Card, Field, PageHeader } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { changeSchema } from "@/lib/schemas";

export function ProfileView() {
  const { user, clear } = useAuth();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof changeSchema>>({ resolver: zodResolver(changeSchema), defaultValues: { current_password: "", new_password: "", new_password_confirm: "" } });
  if (!user) return null;
  return (
    <div>
      <PageHeader title="Профиль" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Учётная запись">
          <dl className="space-y-3 text-sm">{[["Имя пользователя", user.username], ["Email", user.email], ["Роль", t.roles[user.role]], ["Создана", dateTime(user.created_at)], ["Последний вход", user.last_login_at ? dateTime(user.last_login_at) : "—"]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
        </Card>
        <Card title="Изменение пароля" subtitle="После смены все сессии завершаются">
          <form noValidate className="space-y-3" onSubmit={handleSubmit(async (v) => {
            try { await api("/auth/change-password", { method: "POST", body: v }); toast.success("Пароль изменён. Войдите снова."); clear(); }
            catch (e) { toast.error(errorText(e)); }
          })}>
            <Field label="Текущий пароль" error={errors.current_password?.message}><input type="password" autoComplete="current-password" className="field" {...register("current_password")} /></Field>
            <Field label="Новый пароль" error={errors.new_password?.message}><input type="password" autoComplete="new-password" className="field" {...register("new_password")} /></Field>
            <Field label="Подтверждение" error={errors.new_password_confirm?.message}><input type="password" autoComplete="new-password" className="field" {...register("new_password_confirm")} /></Field>
            <Button type="submit" variant="primary" busy={isSubmitting}>Изменить пароль</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
