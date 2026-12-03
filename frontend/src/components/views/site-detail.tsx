"use client";
import { Atom, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Bars } from "@/components/charts";
import { AnalysisForm, SiteForm } from "@/components/forms/site-forms";
import { RiskTable } from "@/components/risk-table";
import { SimulationTable } from "@/components/tables";
import { Badge, Button, Card, ConfirmDialog, DemoBadge, Empty, ErrorState, Modal, Notice, PageHeader, PageSkeleton, RiskBadge, Tabs } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import { CONFIDENCE, date, METALS, MINERALS, num, SOURCE_TYPES, SULFIDES, VERIFICATION } from "@/lib/format";
import type { Analysis, Risk, SimulationList, Site } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Tab = "profile" | "risk" | "history" | "simulations" | "sources";
const metalValue = (a: Analysis, m: string) => a[`${m.toLowerCase()}_mg_kg` as "fe_mg_kg"];

export function SiteDetailView({ id }: { id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const site = useApi<Site>(`/sites/${id}`);
  const analyses = useApi<Analysis[]>(`/sites/${id}/analyses`);
  const risk = useApi<Risk>(`/sites/${id}/risk`);
  const simulations = useApi<SimulationList>(`/simulations?site_id=${id}`);
  const [tab, setTab] = useState<Tab>("profile");
  const [modal, setModal] = useState<"edit" | "analysis" | "delete" | null>(null);
  const [doomed, setDoomed] = useState<Analysis | null>(null);

  if (site.error) return <ErrorState message={site.error} retry={site.reload} />;
  const s = site.data;
  if (!s) return <PageSkeleton />;
  const a = s.latest_analysis;
  const refresh = () => { site.reload(); analyses.reload(); risk.reload(); };
  const run = async (action: () => Promise<unknown>, message: string) => {
    try { await action(); toast.success(message); refresh(); } catch (e) { toast.error(errorText(e)); }
  };
  const profile = a ? METALS.filter((m) => metalValue(a, m) !== null).map((m) => ({ metal: m, value: metalValue(a, m) })) : [];
  const trace = profile.filter((p) => p.metal !== "Fe");
  const iron = profile.find((p) => p.metal === "Fe");
  const info: [string, React.ReactNode][] = [
    ["Регион", s.region], ["Населённый пункт", s.city ?? "—"], ["Тип отходов", s.waste_type], ["Масса отходов", `${num(s.mass_t)} т`],
    ["Координаты", s.latitude === null ? "не указаны" : `${s.latitude}, ${s.longitude}`], ["Источник координат", s.coordinate_source ?? "—"],
    ["Сульфиды", SULFIDES[s.sulfides_present]], ["Минералогия", s.mineralogy.map((m) => MINERALS[m]).join(", ") || "не задана"],
    ["Автор записи", s.author ?? "—"], ["Видимость", s.is_published ? "Опубликован" : "Не опубликован"],
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={s.name} description={<span className="flex flex-wrap items-center gap-2">{s.is_synthetic && <DemoBadge />}<RiskBadge category={s.risk_category} />{s.description}</span>}
        actions={<>
          {canWrite(user) && <Button asChild variant="primary"><Link href={`/simulator?site=${s.id}`}><Atom className="size-4" />Моделировать</Link></Button>}
          {s.can_edit && <><Button onClick={() => setModal("analysis")}><Plus className="size-4" />Анализ</Button><Button onClick={() => setModal("edit")}><Pencil className="size-4" />Изменить</Button><Button variant="danger" onClick={() => setModal("delete")}><Trash2 className="size-4" />Удалить</Button></>}
        </>} />
      {s.is_synthetic && <Notice>DEMO / SYNTHETIC DATA: объект, координаты и все значения вымышлены и не описывают реальное предприятие.</Notice>}

      <Card title="Общая информация">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-5">{info.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}</dl>
      </Card>

      <Tabs<Tab> value={tab} onChange={setTab} items={[{ value: "profile", label: "Химический профиль" }, { value: "risk", label: "Экологические риски" }, { value: "history", label: `История анализов (${s.analyses_count})` }, { value: "simulations", label: `Симуляции (${simulations.data?.total ?? 0})` }, { value: "sources", label: "Источники" }]} />

      {tab === "profile" && (!a ? <Card><Empty title="Нет химических анализов" text="Добавьте анализ, чтобы увидеть профиль и оценить риски." /></Card> : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2" title="Распределение загрязнителей (без Fe)" subtitle={`Анализ от ${date(a.measured_at)}`}><Bars data={trace as object[]} x="metal" unit="mg/kg" series={[{ key: "value", name: "Концентрация", color: "var(--s1)" }]} /></Card>
            <Card title="Матричный элемент и сумма">
              <dl className="space-y-4">
                <div><dt className="text-xs text-muted">Fe, mg/kg (показан отдельно из-за масштаба)</dt><dd className="text-2xl font-semibold">{num(iron?.value)}</dd></div>
                <div><dt className="text-xs text-muted">pH</dt><dd className="text-2xl font-semibold">{num(a.ph)}</dd></div>
                <div><dt className="text-xs text-muted">Σ измеренных металлов ({a.metals_measured} из 6), mg/kg</dt><dd className="text-2xl font-semibold">{num(a.total_metals_mg_kg)}</dd></div>
              </dl>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Измеренные показатели" subtitle="Из лабораторной записи">
              <table className="data"><tbody>
                {[["pH", num(a.ph)], ...METALS.map((m) => [`${m}, mg/kg`, num(metalValue(a, m), 6)]), ["Сульфидная сера, %", num(a.sulfide_sulfur_pct)], ["Влажность, %", num(a.moisture_pct)], ["Подвижная доля As", num(a.as_labile_fraction)], ["Форма As", a.as_speciation ?? "не определялась"]].map(([k, v]) => <tr key={k}><td className="text-muted">{k}</td><td className="num text-right">{v}</td></tr>)}
              </tbody></table>
            </Card>
            <Card title="Расчётные показатели" subtitle="Вычислены платформой из измеренных">
              <table className="data"><thead><tr><th>Элемент</th><th className="!text-right">Содержится в массе, т</th></tr></thead><tbody>
                {profile.map((p) => <tr key={p.metal}><td>{p.metal}</td><td className="num text-right">{num((p.value! * s.mass_t * (1 - (a.moisture_pct ?? 0) / 100)) / 1e6)}</td></tr>)}
              </tbody></table>
              <p className="mt-2 text-xs text-muted">M = C · m_dry. Содержание в твёрдой фазе не означает извлекаемость.</p>
            </Card>
            <Card title="Предположения">
              <ul className="list-disc space-y-2 pl-4 text-xs text-muted">
                <li>Последний анализ представителен для всей массы объекта.</li>
                <li>Концентрации отнесены к сухому веществу; масса объекта считается влажной.</li>
                {a.moisture_pct === null && <li className="text-warn">Влажность не измерена: содержащиеся массы — оценка сверху.</li>}
                <li>Пространственная неоднородность отвала не учитывается.</li>
              </ul>
            </Card>
          </div>
        </div>
      ))}

      {tab === "risk" && <Card title="Экологический скрининг по элементам">{risk.data ? <RiskTable risk={risk.data} /> : risk.error ? <ErrorState message={risk.error} /> : <PageSkeleton />}</Card>}

      {tab === "history" && (
        <Card>
          {!analyses.data?.length ? <Empty title="Анализов нет" /> : (
            <div className="overflow-x-auto"><table className="data">
              <thead><tr><th>Дата</th><th>Источник</th><th className="!text-right">pH</th>{METALS.map((m) => <th key={m} className="!text-right">{m}, mg/kg</th>)}<th>Достоверность</th><th>Верификация</th><th /></tr></thead>
              <tbody>{analyses.data.map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap">{date(x.measured_at)}</td><td className="min-w-40">{x.source_name} {x.is_synthetic && <DemoBadge />}</td><td className="num text-right">{num(x.ph)}</td>
                  {METALS.map((m) => <td key={m} className="num text-right">{num(metalValue(x, m))}</td>)}
                  <td>{CONFIDENCE[x.data_confidence]}</td>
                  <td>{user?.role === "ADMIN" ? (
                    <select aria-label="Статус верификации" className="field !w-44" value={x.verification_status} onChange={(e) => run(() => api(`/analyses/${x.id}/verification`, { method: "PUT", body: { status: e.target.value } }), "Статус изменён")}>
                      {Object.entries(VERIFICATION).map(([k, v]) => <option key={k} value={k} disabled={k === "verified" && x.is_synthetic}>{v}</option>)}
                    </select>) : <Badge tone={x.verification_status === "verified" ? "ok" : x.verification_status === "rejected" ? "danger" : "neutral"}>{VERIFICATION[x.verification_status]}</Badge>}</td>
                  <td>{s.can_edit && <Button variant="ghost" size="icon" aria-label="Удалить анализ" onClick={() => setDoomed(x)}><Trash2 className="size-3.5" /></Button>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}

      {tab === "simulations" && <Card><SimulationTable items={simulations.data?.items ?? []} /></Card>}

      {tab === "sources" && (
        <Card>
          {!analyses.data?.length ? <Empty title="Источников нет" /> : (
            <table className="data"><thead><tr><th>Источник</th><th>Тип</th><th>Ссылка</th><th>Дата измерения</th></tr></thead>
              <tbody>{analyses.data.map((x) => <tr key={x.id}><td>{x.source_name}</td><td>{SOURCE_TYPES[x.source_type]}</td><td>{x.source_reference ?? "—"}</td><td>{date(x.measured_at)}</td></tr>)}</tbody></table>
          )}
        </Card>
      )}

      <Modal wide open={modal === "edit"} onOpenChange={(o) => !o && setModal(null)} title="Редактирование объекта">{modal === "edit" && <SiteForm site={s} onDone={() => { setModal(null); refresh(); }} />}</Modal>
      <Modal wide open={modal === "analysis"} onOpenChange={(o) => !o && setModal(null)} title="Новый химический анализ">{modal === "analysis" && <AnalysisForm siteId={s.id} onDone={() => { setModal(null); refresh(); }} />}</Modal>
      <ConfirmDialog open={modal === "delete"} onOpenChange={(o) => !o && setModal(null)} title="Удалить объект?" text="Объект, его анализы и симуляции будут удалены безвозвратно."
        onConfirm={async () => { try { await api(`/sites/${s.id}`, { method: "DELETE" }); toast.success("Объект удалён"); router.push("/sites"); } catch (e) { toast.error(errorText(e)); } }} />
      <ConfirmDialog open={!!doomed} onOpenChange={(o) => !o && setDoomed(null)} title="Удалить анализ?" text="Сохранённые симуляции останутся, но потеряют связь с этой записью."
        onConfirm={() => { const target = doomed!; setDoomed(null); run(() => api(`/analyses/${target.id}`, { method: "DELETE" }), "Анализ удалён"); }} />
    </div>
  );
}
