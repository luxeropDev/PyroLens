"use client";
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";
import { SiteForm } from "@/components/forms/site-forms";
import { Button, Card, ConfirmDialog, DemoBadge, Empty, ErrorState, Field, Modal, PageHeader, RISK, RiskBadge, Skeleton } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import { date, METALS, num, VERIFICATION } from "@/lib/format";
import type { Site, SiteList } from "@/lib/types";
import { useApi } from "@/lib/use-api";

interface ImportResult { rows: number; sites_created: number; analyses_created: number; dry_run: boolean }

function ImportDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (!open) { setFile(null); setMessage(null); } }, [open]);
  const send = async (dry: boolean) => {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api<ImportResult>(`/sites/import?dry_run=${dry}`, { method: "POST", body: form });
      const text = `Строк: ${r.rows}. Новых объектов: ${r.sites_created}, анализов: ${r.analyses_created}.`;
      if (dry) setMessage({ ok: true, text: "Проверка пройдена. " + text });
      else { toast.success("Импорт выполнен. " + text); onOpenChange(false); onDone(); }
    } catch (e) { setMessage({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} wide title="Импорт CSV" description="UTF-8, разделитель «,» или «;». Концентрации только в mg/kg. Импорт выполняется целиком или не выполняется.">
      <p className="mb-3 break-words font-mono text-[11px] text-muted">name, region, waste_type, mass_t (обязательные); city, latitude, longitude, coordinate_source, sulfides_present, mineralogy, is_synthetic, measured_at, source_name, source_type, source_reference, ph, fe_mg_kg, cu_mg_kg, zn_mg_kg, pb_mg_kg, cd_mg_kg, as_mg_kg, sulfide_sulfur_pct, moisture_pct, data_confidence</p>
      <Field label="CSV-файл"><input type="file" accept=".csv,text/csv" className="field" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setMessage(null); }} /></Field>
      {message && <p role="status" className={`mt-3 whitespace-pre-line text-xs ${message.ok ? "text-ok" : "text-danger"}`}>{message.text}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button disabled={!file} busy={busy} onClick={() => send(true)}>Проверить</Button>
        <Button variant="primary" disabled={!file} busy={busy} onClick={() => send(false)}>Импортировать</Button>
      </div>
    </Modal>
  );
}

export function SitesView() {
  const { user } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ region: "", waste_type: "", risk: "", verification: "" });
  const [sort, setSort] = useState({ key: "name", order: "asc" });
  const [editing, setEditing] = useState<Site | "new" | null>(null);
  const [removing, setRemoving] = useState<Site | null>(null);
  const [importing, setImporting] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setQuery(search), 300); return () => clearTimeout(timer); }, [search]);

  const params = new URLSearchParams({ sort: sort.key, order: sort.order });
  if (query) params.set("search", query);
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
  const { data, error, loading, reload } = useApi<SiteList>(`/sites?${params}`);
  const writer = canWrite(user);

  const header = (key: string, label: string, numeric = false) => (
    <th aria-sort={sort.key === key ? (sort.order === "asc" ? "ascending" : "descending") : "none"} className={numeric ? "!text-right" : ""}>
      <button className="inline-flex cursor-pointer items-center gap-1 hover:text-fg" onClick={() => setSort({ key, order: sort.key === key && sort.order === "asc" ? "desc" : "asc" })}>
        {label}{sort.key === key && (sort.order === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );
  const select = (key: keyof typeof filters, label: string, options: [string, string][]) => (
    <select aria-label={label} className="field sm:!w-auto" value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
      <option value="">{label}: все</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  const remove = async () => {
    if (!removing) return;
    try { await api(`/sites/${removing.id}`, { method: "DELETE" }); toast.success("Объект удалён"); setRemoving(null); reload(); }
    catch (e) { toast.error(errorText(e)); }
  };

  return (
    <div>
      <PageHeader title="Каталог техногенных объектов" description="Химические показатели — по последнему неотклонённому анализу. Твёрдый материал: mg/kg; масса отходов: тонны."
        actions={<>
          <Button onClick={() => download("/sites/export", "mycomine_sites.csv").catch((e) => toast.error(errorText(e)))}><Download className="size-4" />Экспорт CSV</Button>
          {writer && <Button onClick={() => setImporting(true)}><Upload className="size-4" />Импорт CSV</Button>}
          {writer && <Button variant="primary" onClick={() => setEditing("new")}><Plus className="size-4" />Новый объект</Button>}
        </>} />
      <div className="mb-3 flex flex-wrap gap-2">
        <input type="search" aria-label="Поиск объектов" placeholder="Поиск по названию, городу, региону" className="field sm:!w-80" value={search} onChange={(e) => setSearch(e.target.value)} />
        {select("region", "Регион", (data?.regions ?? []).map((r) => [r, r]))}
        {select("waste_type", "Тип отходов", (data?.waste_types ?? []).map((r) => [r, r]))}
        {select("risk", "Риск", Object.entries(RISK).map(([k, v]) => [k, v.label]))}
        {select("verification", "Верификация", Object.entries(VERIFICATION))}
      </div>
      {error ? <ErrorState message={error} retry={reload} /> : (
        <Card>
          {!data ? <Skeleton className="h-72" /> : data.items.length === 0 ? (
            <Empty title="Объекты не найдены" text="Измените фильтры или создайте новый объект." />
          ) : (
            <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}>
              <table className="data">
                <thead><tr>
                  {header("name", "Название")}{header("region", "Регион")}<th>Координаты</th><th>Тип отходов</th>{header("mass_t", "Масса, т", true)}{header("ph", "pH", true)}
                  {METALS.map((m) => <Fragment key={m}>{header(m.toLowerCase(), `${m}, mg/kg`, true)}</Fragment>)}
                  {header("total_metals", "Σ изм., mg/kg", true)}<th>Источник</th>{header("measured_at", "Дата")}<th>Статус</th>{header("risk", "Риск")}<th />
                </tr></thead>
                <tbody>
                  {data.items.map((s) => {
                    const a = s.latest_analysis;
                    return (
                      <tr key={s.id}>
                        <td className="min-w-56"><Link href={`/sites/${s.id}`} className="font-medium text-info hover:underline">{s.name}</Link>{s.is_synthetic && <div className="mt-1"><DemoBadge /></div>}</td>
                        <td className="min-w-40">{s.region}</td>
                        <td className="num whitespace-nowrap text-muted">{s.latitude === null ? "—" : `${s.latitude.toFixed(2)}, ${s.longitude!.toFixed(2)}`}</td>
                        <td className="min-w-36">{s.waste_type}</td><td className="num text-right">{num(s.mass_t)}</td><td className="num text-right">{num(a?.ph)}</td>
                        {METALS.map((m) => <td key={m} className="num text-right">{num(a?.[`${m.toLowerCase()}_mg_kg` as "fe_mg_kg"])}</td>)}
                        <td className="num text-right">{num(a?.total_metals_mg_kg)}{a && a.metals_measured < 6 && <span className="block text-[10px] text-muted">{a.metals_measured} из 6</span>}</td>
                        <td className="min-w-40 text-xs text-muted">{a?.source_name ?? "—"}</td>
                        <td className="whitespace-nowrap">{a ? date(a.measured_at) : "—"}</td>
                        <td className="whitespace-nowrap text-xs">{a ? VERIFICATION[a.verification_status] : "Нет анализа"}</td>
                        <td><RiskBadge category={s.risk_category} /></td>
                        <td className="whitespace-nowrap text-right">
                          {s.can_edit && <>
                            <Button variant="ghost" size="icon" aria-label={`Изменить ${s.name}`} onClick={() => setEditing(s)}><Pencil className="size-3.5" /></Button>
                            <Button variant="ghost" size="icon" aria-label={`Удалить ${s.name}`} onClick={() => setRemoving(s)}><Trash2 className="size-3.5" /></Button>
                          </>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data && <p className="mt-3 text-xs text-muted">Найдено: {data.total}</p>}
        </Card>
      )}
      <Modal wide open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title={editing === "new" ? "Новый объект" : "Редактирование объекта"}>
        {editing !== null && <SiteForm site={editing === "new" ? undefined : editing} onDone={(saved) => { const isNew = editing === "new"; setEditing(null); if (isNew) router.push(`/sites/${saved.id}`); else reload(); }} />}
      </Modal>
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} onConfirm={remove} title="Удалить объект?" text={`«${removing?.name ?? ""}» будет удалён вместе с анализами и симуляциями. Действие необратимо.`} />
      <ImportDialog open={importing} onOpenChange={setImporting} onDone={reload} />
    </div>
  );
}
