"use client";
import { num } from "@/lib/format";
import type { Risk } from "@/lib/types";
import { RiskBadge } from "./ui";

export function RiskTable({ risk }: { risk: Risk }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">Категория объекта: <RiskBadge category={risk.overall_category} />{risk.drivers.length > 0 && risk.overall_category !== "insufficient" && <span className="text-xs text-muted">определяется: {risk.drivers.join(", ")}</span>}</div>
      <div className="overflow-x-auto">
        <table className="data">
          <thead><tr><th>Элемент</th><th className="!text-right">C, mg/kg</th><th className="!text-right">Референс (фон), mg/kg</th><th className="!text-right">C / реф.</th><th className="!text-right">Igeo</th><th>Категория</th><th>Официальный норматив</th></tr></thead>
          <tbody>
            {risk.metals.map((m) => (
              <tr key={m.metal}>
                <td className="font-medium">{m.metal}</td><td className="num text-right">{num(m.concentration_mg_kg, 5)}</td><td className="num text-right">{num(m.reference_mg_kg)}</td>
                <td className="num text-right">{num(m.ratio)}</td><td className="num text-right">{m.igeo === null ? "—" : m.igeo.toFixed(1)}</td><td><RiskBadge category={m.category} /></td>
                <td className="text-xs">{m.regulatory.length === 0 ? <span className="text-muted">не загружен</span> : m.regulatory.map((n) => (
                  <div key={n.name}>{n.name}: {num(n.value_mg_kg)} mg/kg {n.ratio !== null && <span className={n.exceeded ? "text-danger" : "text-ok"}>({num(n.ratio)}×)</span>}<div className="text-muted">{n.source}, {n.effective_date}</div></div>
                ))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-1 text-xs text-muted">
        <p><strong className="text-fg">Источник референса:</strong> {risk.metals[0]?.reference_source}, {risk.metals[0]?.reference_date} г.</p>
        <p>{risk.methodology}</p><p>{risk.disclaimer}</p>
      </div>
    </div>
  );
}
