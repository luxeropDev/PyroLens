"use client";
import { Activity, Atom, Database, Gem, Info, TriangleAlert, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bars } from "@/components/charts";
import { MapLegend, SiteMap } from "@/components/site-map";
import { SimulationTable, SiteSummaryTable } from "@/components/tables";
import { Card, Empty, ErrorState, PageHeader, PageSkeleton } from "@/components/ui";
import { METALS, num, range } from "@/lib/format";
import type { GeoSites, Metal, MetalsData, Overview, ScenariosData } from "@/lib/types";
import { useApi } from "@/lib/use-api";

function Kpi({ label, value, hint, Icon }: { label: string; value: string; hint: string; Icon: typeof Database }) {
  return (
    <div className="rounded-lg border border-line bg-card p-4">
      <div className="flex items-start justify-between gap-2 text-xs text-muted"><span>{label}</span><Icon className="size-4 shrink-0" aria-hidden /></div>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p>
    </div>
  );
}

export function DashboardView() {
  const router = useRouter();
  const overview = useApi<Overview>("/analytics/overview");
  const [metal, setMetal] = useState<Metal>("Cu");
  const metals = useApi<MetalsData>(`/analytics/metals?metal=${metal}`);
  const scenarios = useApi<ScenariosData>("/analytics/scenarios");
  const geo = useApi<GeoSites>("/sites/geojson");

  if (overview.error) return <ErrorState message={overview.error} retry={overview.reload} />;
  const d = overview.data;
  if (!d) return <PageSkeleton />;
  const recovery = d.recovery_potential;

  return (
    <div className="space-y-4">
      <PageHeader title="Обзор" description={d.includes_synthetic ? "Внимание: показатели включают синтетические (DEMO) объекты и расчёты." : "Сводные показатели по доступным вам объектам и исследованиям."} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi Icon={Database} label="Исследуемые объекты" value={num(d.sites_count)} hint={`Без достаточных данных: ${d.insufficient_count}`} />
        <Kpi Icon={Atom} label="Проведённые симуляции" value={num(d.simulations_count)} hint="Сохранены в базе данных" />
        <Kpi Icon={Activity} label="Средняя сумма Cu+Zn+Pb+Cd+As" value={d.mean_trace_sum_mg_kg === null ? "—" : num(d.mean_trace_sum_mg_kg)} hint="mg/kg; сумма средних по последним анализам, без Fe" />
        <Kpi Icon={TriangleAlert} label="Объекты с повышенным риском" value={num(d.elevated_risk_count)} hint="Скрининг относительно геохимического фона" />
        <Kpi Icon={Gem} label={`Расчётный потенциал извлечения ${recovery.metals.join(" + ")}`} value={recovery.sites_counted ? `${range(recovery.low_t, recovery.high_t, (v) => num(v, 2))} т` : "—"}
          hint={recovery.sites_counted ? `Сценарный диапазон по ${recovery.sites_counted} объектам${recovery.includes_synthetic ? ", DEMO" : ""}; не лабораторный результат` : "Нет расчётов с заданной эффективностью выделения"} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Распределение металлов по объектам" subtitle="Последний анализ каждого объекта, твёрдый материал"
          actions={<select aria-label="Металл" className="field !w-24" value={metal} onChange={(e) => setMetal(e.target.value as Metal)}>{METALS.map((m) => <option key={m}>{m}</option>)}</select>}>
          {metals.error ? <ErrorState message={metals.error} retry={metals.reload} /> : <Bars horizontal data={metals.data?.by_site ?? []} x="name" unit="mg/kg" series={[{ key: metal, name: metal, color: "var(--s1)" }]} />}
          <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs sm:grid-cols-6">
            {d.mean_concentrations.map((m) => <div key={m.metal}><dt className="text-muted">ср. {m.metal} (n={m.n})</dt><dd className="num font-medium">{num(m.mean_mg_kg)}</dd></div>)}
          </dl>
        </Card>
        <Card title="Результаты симуляций: мобилизация из твёрдой фазы" subtitle="Сумма по последней симуляции каждого объекта, без Fe; расчётный диапазон. Нижняя граница может быть равна нулю.">
          {scenarios.error ? <ErrorState message={scenarios.error} retry={scenarios.reload} /> :
            <Bars data={(scenarios.data?.comparison ?? []).filter((c) => c.simulations).map((c) => ({ name: c.name.replace(" (без воздействия)", ""), low: c.mobilized_low_kg / 1000, high: c.mobilized_high_kg / 1000 }))}
              x="name" unit="т" height={300} series={[{ key: "low", name: "Нижняя граница", color: "var(--s1)" }, { key: "high", name: "Верхняя граница", color: "var(--s2)" }]} />}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="География объектов" actions={<Link href="/map" className="text-xs text-info hover:underline">Открыть карту</Link>}>
          <SiteMap features={geo.data?.features ?? []} onOpen={(id) => router.push(`/sites/${id}`)} className="h-[320px]" />
          <div className="mt-3"><MapLegend /></div>
        </Card>
        <Card title="Системные уведомления">
          {d.notifications.length === 0 ? <Empty title="Уведомлений нет" /> : (
            <ul className="space-y-3">
              {d.notifications.map((n) => {
                const Icon = n.level === "danger" ? CircleAlert : n.level === "warning" ? TriangleAlert : Info;
                const color = n.level === "danger" ? "text-danger" : n.level === "warning" ? "text-warn" : "text-info";
                const body = (<><Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden /><span><span className="block text-sm font-medium">{n.title}</span><span className="block text-xs text-muted">{n.text}</span></span></>);
                return <li key={n.title}>{n.link ? <Link href={n.link} className="flex gap-2.5 rounded-md p-1 hover:bg-raised">{body}</Link> : <div className="flex gap-2.5 p-1">{body}</div>}</li>;
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Последние исследования"><SimulationTable items={d.recent_simulations} /></Card>
      <Card title="Исследуемые объекты" actions={<Link href="/sites" className="text-xs text-info hover:underline">Весь каталог</Link>}><SiteSummaryTable sites={d.sites} /></Card>
    </div>
  );
}
