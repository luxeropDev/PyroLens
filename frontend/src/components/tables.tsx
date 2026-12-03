"use client";
import Link from "next/link";
import { date, dateTime, num } from "@/lib/format";
import type { SimulationSummary, Site } from "@/lib/types";
import { Badge, DemoBadge, Empty, RiskBadge } from "./ui";

export function SimulationTable({ items, actions }: { items: SimulationSummary[]; actions?: (s: SimulationSummary) => React.ReactNode }) {
  if (!items.length) return <Empty title="Симуляций пока нет" text="Запустите расчёт в научном симуляторе." />;
  return (
    <div className="overflow-x-auto">
      <table className="data">
        <thead><tr><th>Исследование</th><th>Предпосылки биовыщелачивания</th><th>Риск As</th><th>Уверенность</th><th>Автор / дата</th>{actions && <th />}</tr></thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id}>
              <td><Link href={`/simulations/${s.id}`} className="font-medium text-info hover:underline">{s.title}</Link>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted">{s.site_name} · {num(s.duration_days)} сут {s.is_synthetic && <DemoBadge />} {s.is_published && <Badge tone="info">Опубликовано</Badge>}</div></td>
              <td>{s.suitability_label}</td><td>{s.arsenic_label}</td><td>{s.confidence_label}</td>
              <td className="whitespace-nowrap text-muted">{s.author}<br />{dateTime(s.created_at)}</td>
              {actions && <td className="text-right">{actions(s)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SiteSummaryTable({ sites }: { sites: Site[] }) {
  if (!sites.length) return <Empty title="Объектов пока нет" />;
  return (
    <div className="overflow-x-auto">
      <table className="data">
        <thead><tr><th>Объект</th><th>Регион</th><th>Тип отходов</th><th className="!text-right">Масса, т</th><th className="!text-right">pH</th><th className="!text-right">Σ изм. металлов, mg/kg</th><th>Анализ</th><th>Риск</th></tr></thead>
        <tbody>
          {sites.map((s) => (
            <tr key={s.id}>
              <td><Link href={`/sites/${s.id}`} className="font-medium text-info hover:underline">{s.name}</Link> {s.is_synthetic && <DemoBadge />}</td>
              <td>{s.region}</td><td>{s.waste_type}</td><td className="num text-right">{num(s.mass_t)}</td>
              <td className="num text-right">{num(s.latest_analysis?.ph)}</td><td className="num text-right">{num(s.latest_analysis?.total_metals_mg_kg)}</td>
              <td className="whitespace-nowrap text-muted">{s.latest_analysis ? date(s.latest_analysis.measured_at) : "нет"}</td>
              <td><RiskBadge category={s.risk_category} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
