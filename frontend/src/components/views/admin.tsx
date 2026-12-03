"use client";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, ConfirmDialog, Empty, ErrorState, Field, Modal, Notice, PageHeader, Skeleton, Tabs } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { date, dateTime, METALS, num } from "@/lib/format";
import { t } from "@/lib/i18n";
import { toNumber } from "@/lib/schemas";
import type { Parameter, Role, User } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Tab = "users" | "parameters" | "audit";
interface Audit { id: string; created_at: string; action: string; user: string | null; entity_type: string | null; details: Record<string, unknown> | null; ip: string | null }

function Users() {
  const { user: me } = useAuth();
  const users = useApi<User[]>("/admin/users");
  const [code, setCode] = useState<{ user: string; code: string; minutes: number } | null>(null);
  const change = async (path: string, body: unknown) => { try { await api(path, { method: "PUT", body }); toast.success("Сохранено"); users.reload(); } catch (e) { toast.error(errorText(e)); } };
  if (users.error) return <ErrorState message={users.error} retry={users.reload} />;
  return (
    <Card title="Пользователи и роли">
      {!users.data ? <Skeleton className="h-40" /> : (
        <div className="overflow-x-auto"><table className="data">
          <thead><tr><th>Пользователь</th><th>Email</th><th>Роль</th><th>Статус</th><th>Последний вход</th><th /></tr></thead>
          <tbody>{users.data.map((u) => (
            <tr key={u.id}>
              <td className="font-medium">{u.username}</td><td>{u.email}</td>
              <td><select aria-label={`Роль ${u.username}`} className="field !w-40" value={u.role} disabled={u.id === me?.id} onChange={(e) => change(`/admin/users/${u.id}/role`, { role: e.target.value })}>{(Object.keys(t.roles) as Role[]).map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}</select></td>
              <td><Badge tone={u.is_active ? "ok" : "neutral"}>{u.is_active ? "Активен" : "Заблокирован"}</Badge></td>
              <td className="text-muted">{u.last_login_at ? dateTime(u.last_login_at) : "—"}</td>
              <td className="whitespace-nowrap text-right">{u.id !== me?.id && <div className="inline-flex gap-1.5">
                <Button size="sm" onClick={() => change(`/admin/users/${u.id}/active`, { is_active: !u.is_active })}>{u.is_active ? "Заблокировать" : "Активировать"}</Button>
                <Button size="sm" onClick={async () => { try { const r = await api<{ code: string; expires_in_minutes: number }>(`/admin/users/${u.id}/reset-code`, { method: "POST" }); setCode({ user: u.username, code: r.code, minutes: r.expires_in_minutes }); } catch (e) { toast.error(errorText(e)); } }}><KeyRound className="size-3.5" />Код сброса</Button>
              </div>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Modal open={!!code} onOpenChange={(o) => !o && setCode(null)} title={`Код восстановления: ${code?.user ?? ""}`} description={`Показывается один раз, действует ${code?.minutes} мин. Передайте пользователю по защищённому каналу.`}>
        <p className="select-all break-all rounded-md border border-line bg-surface p-3 font-mono text-sm">{code?.code}</p>
      </Modal>
    </Card>
  );
}

const blank = { category: "regulatory_reference", name: "", metal: "Pb", value: "", k_low: "", k_mid: "", k_high: "", source: "", effective_date: "" };

function Parameters() {
  const parameters = useApi<Parameter[]>("/parameters");
  const [form, setForm] = useState<typeof blank | null>(null);
  const [doomed, setDoomed] = useState<Parameter | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof typeof blank, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label}><input className="field" {...props} value={form![key]} onChange={(e) => setForm({ ...form!, [key]: e.target.value })} /></Field>;
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const regulatory = form!.category === "regulatory_reference";
    setBusy(true);
    try {
      await api("/admin/parameters", { method: "POST", body: { category: form!.category, name: form!.name, source: form!.source, effective_date: form!.effective_date || null,
        ...(regulatory ? { metal: form!.metal, value: toNumber(form!.value) } : { k_low: toNumber(form!.k_low), k_mid: toNumber(form!.k_mid), k_high: toNumber(form!.k_high) }) } });
      toast.success("Параметр добавлен"); setForm(null); parameters.reload();
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Card title="Научные параметры" subtitle="Нормативы и калибровки вносятся только с указанием источника и даты актуальности" actions={<Button variant="primary" onClick={() => setForm(blank)}><Plus className="size-4" />Добавить</Button>}>
      {parameters.error ? <ErrorState message={parameters.error} /> : !parameters.data?.length ? <Empty title="Справочник пуст" text="Платформа не содержит предзаполненных нормативов. Скрининг идёт относительно опубликованного геохимического фона." /> : (
        <div className="overflow-x-auto"><table className="data">
          <thead><tr><th>Тип</th><th>Название</th><th>Значение</th><th>Источник</th><th>Дата</th><th /></tr></thead>
          <tbody>{parameters.data.map((p) => <tr key={p.id}><td>{p.category === "regulatory_reference" ? "Норматив" : "Калибровка k"}</td><td className="font-medium">{p.name}</td><td className="num whitespace-nowrap">{p.value !== null ? `${p.metal}: ${num(p.value)} ${p.unit}` : `${p.payload?.k_low} / ${p.payload?.k_mid} / ${p.payload?.k_high} ${p.unit}`}</td><td className="text-xs text-muted">{p.source}</td><td>{date(p.effective_date)}</td><td><Button variant="ghost" size="icon" aria-label="Удалить" onClick={() => setDoomed(p)}><Trash2 className="size-3.5" /></Button></td></tr>)}</tbody>
        </table></div>
      )}
      <Modal open={!!form} onOpenChange={(o) => !o && setForm(null)} title="Новый параметр">
        {form && <form className="space-y-3" onSubmit={save}>
          <Field label="Тип"><select className="field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option value="regulatory_reference">Норматив содержания (mg/kg)</option><option value="kinetic_calibration">Калибровка кинетики (1/сут)</option></select></Field>
          {field("name", "Название", { required: true, minLength: 3 })}
          {form.category === "regulatory_reference" ? <div className="grid grid-cols-2 gap-3"><Field label="Элемент"><select className="field" value={form.metal} onChange={(e) => setForm({ ...form, metal: e.target.value })}>{METALS.map((m) => <option key={m}>{m}</option>)}</select></Field>{field("value", "Значение, mg/kg", { required: true })}</div>
            : <div className="grid grid-cols-3 gap-3">{field("k_low", "k_low", { required: true })}{field("k_mid", "k_mid", { required: true })}{field("k_high", "k_high", { required: true })}</div>}
          {field("source", "Источник (документ, протокол)", { required: true, minLength: 10 })}
          {field("effective_date", "Дата актуальности", { type: "date", required: true })}
          <div className="flex justify-end"><Button type="submit" variant="primary" busy={busy}>Сохранить</Button></div>
        </form>}
      </Modal>
      <ConfirmDialog open={!!doomed} onOpenChange={(o) => !o && setDoomed(null)} title="Удалить параметр?" text={doomed?.name ?? ""} onConfirm={async () => { try { await api(`/admin/parameters/${doomed!.id}`, { method: "DELETE" }); setDoomed(null); parameters.reload(); } catch (e) { toast.error(errorText(e)); } }} />
    </Card>
  );
}

function AuditView() {
  const audit = useApi<Audit[]>("/admin/audit?limit=200");
  return (
    <Card title="Журнал аудита" subtitle="Последние 200 событий">
      {audit.error ? <ErrorState message={audit.error} /> : !audit.data ? <Skeleton className="h-40" /> : (
        <div className="max-h-[65vh] overflow-auto"><table className="data"><thead><tr><th>Время</th><th>Пользователь</th><th>Действие</th><th>Объект</th><th>Детали</th><th>IP</th></tr></thead>
          <tbody>{audit.data.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{dateTime(a.created_at)}</td><td>{a.user ?? "система"}</td><td className="font-mono text-xs">{a.action}</td><td>{a.entity_type ?? "—"}</td><td className="max-w-xs break-words font-mono text-[11px] text-muted">{a.details ? JSON.stringify(a.details) : ""}</td><td className="text-muted">{a.ip ?? ""}</td></tr>)}</tbody></table></div>
      )}
    </Card>
  );
}

export function AdminView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("users");
  if (user?.role !== "ADMIN") return <Notice tone="danger">Раздел доступен только администратору.</Notice>;
  return (
    <div className="space-y-4">
      <PageHeader title="Администрирование" />
      <Tabs<Tab> value={tab} onChange={setTab} items={[{ value: "users", label: "Пользователи" }, { value: "parameters", label: "Научные параметры" }, { value: "audit", label: "Аудит" }]} />
      {tab === "users" ? <Users /> : tab === "parameters" ? <Parameters /> : <AuditView />}
    </div>
  );
}
