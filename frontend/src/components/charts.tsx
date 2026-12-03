"use client";
import { Bar, BarChart, CartesianGrid, ComposedChart, Area, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { compact, num, pct } from "@/lib/format";
import { Empty } from "./ui";

const grid = <CartesianGrid stroke="var(--line)" vertical={false} />;
const tooltip = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--line-strong)", borderRadius: 6, fontSize: 12 },
  labelStyle: { color: "var(--fg)", marginBottom: 4 },
  itemStyle: { color: "var(--fg)", padding: 0 },
  cursor: { fill: "var(--raised)", opacity: 0.6, stroke: "var(--line-strong)" },
};
const axis = { tickLine: false, axisLine: { stroke: "var(--line-strong)" } };
const legend = <Legend itemSorter={null} iconSize={9} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "var(--muted)" }}>{v}</span>} />;
const short = (s: string) => { const clean = s.replace(/^DEMO · /, ""); return clean.length > 26 ? clean.slice(0, 25) + "…" : clean; };

export interface Series { key: string; name: string; color: string }

export function Bars({ data, x, series, unit, stacked, horizontal, height = 280, empty = "Нет данных для графика" }: {
  data: object[]; x: string; series: Series[]; unit: string; stacked?: boolean; horizontal?: boolean; height?: number; empty?: string;
}) {
  if (!data.length) return <Empty title={empty} />;
  const h = horizontal ? Math.max(height, data.length * (stacked ? 38 : 20 * series.length + 18) + 50) : height;
  return (
    <figure>
      <figcaption className="mb-1 text-[11px] text-muted">Единица: {unit}</figcaption>
      <div style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} barGap={2} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--line)" vertical={Boolean(horizontal)} horizontal={!horizontal} />
            {horizontal ? (
              <>
                <XAxis type="number" tickFormatter={compact} allowDecimals={unit !== "объектов"} {...axis} />
                <YAxis type="category" dataKey={x} width={200} tickFormatter={short} interval={0} {...axis} />
              </>
            ) : (
              <>
                <XAxis dataKey={x} tickFormatter={short} {...axis} />
                <YAxis tickFormatter={compact} width={62} allowDecimals={unit !== "объектов"} {...axis} />
              </>
            )}
            <Tooltip {...tooltip} formatter={(v) => `${num(Number(v))} ${unit}`} />
            {series.length > 1 && legend}
            {series.map((s, i) => {
              const last = !stacked || i === series.length - 1;
              return <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} stackId={stacked ? "a" : undefined} maxBarSize={36}
                stroke="var(--card)" strokeWidth={stacked ? 1 : 0} isAnimationActive={false}
                radius={last ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0} />;
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function Lines({ data, x, series, unit, height = 240 }: { data: object[]; x: string; series: Series[]; unit: string; height?: number }) {
  if (!data.length) return <Empty title="Нет данных для графика" />;
  return (
    <figure>
      <figcaption className="mb-1 text-[11px] text-muted">Единица: {unit}</figcaption>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            {grid}
            <XAxis dataKey={x} {...axis} />
            <YAxis tickFormatter={compact} width={55} allowDecimals={false} {...axis} />
            <Tooltip {...tooltip} formatter={(v) => `${num(Number(v))} ${unit}`} />
            {series.length > 1 && legend}
            {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 4, fill: s.color }} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

/** Огибающая X(t): диапазон, а не одна «точная» кривая. */
export function KineticsEnvelope({ curve }: { curve: { t_days: number; x_low: number; x_high: number; x_mid?: number }[] }) {
  const data = curve.map((p) => ({ t: Math.round(p.t_days), band: [p.x_low, p.x_high], mid: p.x_mid }));
  return (
    <figure>
      <figcaption className="mb-1 text-[11px] text-muted">X(t) — доля превращения доступной фазы; время, сут</figcaption>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            {grid}
            <XAxis dataKey="t" {...axis} />
            <YAxis domain={[0, 1]} tickFormatter={(v) => pct(v)} width={45} {...axis} />
            <Tooltip {...tooltip} labelFormatter={(v) => `t = ${v} сут`}
              formatter={(v) => (Array.isArray(v) ? `${pct(Number(v[0]))} – ${pct(Number(v[1]))}` : pct(Number(v)))} />
            <Area dataKey="band" name="Диапазон X(t)" stroke="var(--s1)" strokeWidth={2} fill="var(--s1)" fillOpacity={0.22} isAnimationActive={false} />
            {curve[0]?.x_mid !== undefined && <Line dataKey="mid" name="k_mid" stroke="var(--s2)" strokeWidth={2} dot={false} isAnimationActive={false} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
