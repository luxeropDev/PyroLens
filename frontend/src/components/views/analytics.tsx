"use client";
import { useState } from "react";
import { Bars, Lines } from "@/components/charts";
import { Button, Card, ErrorState, Field, Notice, PageHeader, PageSkeleton, RISK } from "@/components/ui";
import { date, METALS, VERIFICATION } from "@/lib/format";
import type { Metal, MetalsData, RiskCategory, RisksData, ScenariosData } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const empty = { region: "", waste_type: "", metal: "", date_from: "", date_to: "", verification: "" };
const RISKS: RiskCategory[] = ["low", "moderate", "elevated", "insufficient"];

export function AnalyticsView() {
  const [f, setF] = useState(empty);
  const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const metals = useApi<MetalsData>(`/analytics/metals?${params}`);
  const risks = useApi<RisksData>(`/analytics/risks?${params}`);
  const scenarios = useApi<ScenariosData>(`/analytics/scenarios?${params}`);
  const error = metals.error ?? risks.error ?? scenarios.error;
  const metal = (f.metal || "Cu") as Metal;
  const set = (key: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [key]: e.target.value });
  const scope = f.metal ? f.metal : "все измеренные без Fe";
  const s = scenarios.data;

  return (
    <div className="space-y-4">
      <PageHeader title="Аналитика" description="Все графики построены по данным базы с учётом ваших прав доступа." />
      <div className="grid gap-3 rounded-lg border border-line bg-card p-3 sm:grid-cols-3 xl:grid-cols-7">
        <Field label="Регион"><select className="field" value={f.region} onChange={set("region")}><option value="">Все</option>{metals.data?.regions.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Металл"><select className="field" value={f.metal} onChange={set("metal")}><option value="">Все</option>{METALS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Тип объекта"><select className="field" value={f.waste_type} onChange={set("waste_type")}><option value="">Все</option>{metals.data?.all_waste_types.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Дата с"><input type="date" className="field" value={f.date_from} onChange={set("date_from")} /></Field>
        <Field label="Дата по"><input type="date" className="field" value={f.date_to} onChange={set("date_to")} /></Field>
        <Field label="Верификация"><select className="field" value={f.verification} onChange={set("verification")}><option value="">Все (кроме отклонённых)</option>{Object.entries(VERIFICATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <div className="flex items-end"><Button className="w-full" onClick={() => setF(empty)}>Сбросить</Button></div>
      </div>
      <p className="text-xs text-muted">Фильтр дат применяется к дате анализа (концентрации, риски) и к дате расчёта (сценарии и динамика).</p>
      {s?.includes_synthetic && <Notice>В выборку входят синтетические (DEMO) расчёты.</Notice>}
      {error ? <ErrorState message={error} retry={() => { metals.reload(); risks.reload(); scenarios.reload(); }} /> : !metals.data || !risks.data || !s ? <PageSkeleton /> : (
        <div className={`grid gap-4 xl:grid-cols-2 ${metals.loading || scenarios.loading ? "opacity-70" : ""}`}>
          <Card title={`Концентрации ${metal} по объектам`} subtitle={f.metal ? undefined : "Выберите металл в фильтре; по умолчанию Cu"}>
            <Bars horizontal data={metals.data.by_site} x="name" unit="mg/kg" series={[{ key: metal, name: metal, color: "var(--s1)" }]} />
          </Card>
          <Card title="Распределение типов отходов"><Bars horizontal data={metals.data.waste_types} x="waste_type" unit="объектов" series={[{ key: "count", name: "Объектов", color: "var(--s1)" }]} /></Card>
          <Card title="Сравнение сценариев: остаточная масса" subtitle={`${s.note} Выборка: ${scope}; объектов с расчётами: ${s.sites_counted}`}>
            <Bars data={s.comparison.filter((c) => c.simulations).map((c) => ({ name: c.name.replace(" (без воздействия)", ""), lo: c.residual_low_kg / 1000, hi: c.residual_high_kg / 1000 }))} x="name" unit="т"
              series={[{ key: "lo", name: "Нижняя граница", color: "var(--s1)" }, { key: "hi", name: "Верхняя граница", color: "var(--s2)" }]} />
          </Card>
          <Card title="Изменение расчётной массы: биовыщелачивание" subtitle={`Исходная и мобилизованная масса по расчётам (${scope})`}>
            <Bars horizontal data={s.series.slice(-8).map((x) => ({ name: x.title.replace(/^DEMO · /, ""), initial: x.initial_kg / 1000, low: x.mobilized_low_kg / 1000, high: x.mobilized_high_kg / 1000 }))} x="name" unit="т"
              series={[{ key: "initial", name: "Исходно", color: "var(--s1)" }, { key: "low", name: "Мобилиз. (ниж.)", color: "var(--s2)" }, { key: "high", name: "Мобилиз. (верх.)", color: "var(--s3)" }]} />
          </Card>
          <Card title="Динамика симуляций"><Lines data={s.timeline.map((x) => ({ ...x, day: date(x.date) }))} x="day" unit="шт." series={[{ key: "cumulative", name: "Накопленным итогом", color: "var(--s1)" }, { key: "count", name: "За день", color: "var(--s2)" }]} /></Card>
          <Card title="Распределение экологических рисков" subtitle="Объекты по скрининговым категориям">
            <ul className="space-y-3">{risks.data.distribution.map((r) => { const total = risks.data!.sites.length || 1; return (
              <li key={r.category} className="grid grid-cols-[170px_1fr_32px] items-center gap-3 text-sm"><span className="flex items-center gap-1.5">{(() => { const I = RISK[r.category].Icon; return <I className="size-4" style={{ color: RISK[r.category].color }} aria-hidden />; })()}{RISK[r.category].label}</span>
                <span className="h-3 rounded-sm bg-raised"><span className="block h-3 rounded-sm" style={{ width: `${(r.count / total) * 100}%`, background: RISK[r.category].color }} /></span><span className="num text-right">{r.count}</span></li>
            ); })}</ul>
          </Card>
          <Card className="xl:col-span-2" title="Категории риска по элементам">
            {risks.data.by_metal.length === 0 ? <p className="text-sm text-muted">Для выбранного элемента экологический скрининг не выполняется.</p> :
              <Bars stacked data={risks.data.by_metal} x="metal" unit="объектов" series={RISKS.map((k) => ({ key: k, name: RISK[k].label, color: RISK[k].color }))} />}
          </Card>
        </div>
      )}
    </div>
  );
}
