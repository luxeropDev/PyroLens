"use client";
import { Check, FileText, Globe, Minus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Bars, KineticsEnvelope } from "@/components/charts";
import { RiskTable } from "@/components/risk-table";
import { Badge, Button, Card, ConfirmDialog, DemoBadge, ErrorState, Notice, PageHeader, PageSkeleton, Tabs, type Tone } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import { dateTime, METALS, num, pct, range } from "@/lib/format";
import type { Bound, Scenario, Simulation, SimulationOutput } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Tab = "summary" | "scenarios" | "balance" | "risks" | "uncertainty" | "method";
const SCENARIO_KEYS = ["baseline", "bioleaching", "mycoremediation", "combined"] as const;
const SUIT_TONE: Record<string, Tone> = { promising: "ok", conditional: "warn", limited: "danger", not_applicable: "neutral", insufficient_data: "neutral" };
const FACTOR: Record<string, [Tone, string]> = { favorable: ["ok", "благоприятно"], limiting: ["danger", "ограничивает"], conditional: ["warn", "условно"], unknown: ["neutral", "неизвестно"] };
const tonnes = (kg: number | null | undefined) => (kg === null || kg === undefined ? null : kg / 1000);

function total(s: Scenario, key: string): [number, number] {
  const a = Number(s.totals.low[key]), b = Number(s.totals.high[key]);
  return [Math.min(a, b), Math.max(a, b)];
}
const cell = (pair: [number, number]) => range(tonnes(pair[0]), tonnes(pair[1]));

function Headline({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint: string }) {
  return <div className="rounded-lg border border-line bg-card p-4"><p className="text-xs text-muted">{label}</p><p className={`mt-1.5 text-base font-semibold ${tone ?? ""}`}>{value}</p><p className="mt-1 text-[11px] text-muted">{hint}</p></div>;
}

export function ResultBody({ o }: { o: SimulationOutput }) {
  const [tab, setTab] = useState<Tab>("summary");
  const [scenarioKey, setScenarioKey] = useState<(typeof SCENARIO_KEYS)[number]>("bioleaching");
  const [bound, setBound] = useState<Bound>("high");
  const bio = o.scenarios.bioleaching;
  const targets = METALS.filter((m) => bio.metals[m]?.mobilization_modelled && o.mobilization[m]?.modelled);
  const scenario = o.scenarios[scenarioKey];
  const effective: Bound = bound === "mid" && o.illustrative ? "high" : bound;
  const balanceData = METALS.filter((m) => m !== "Fe" && scenario.metals[m]).map((m) => {
    const c = scenario.metals[m]!.cases[effective]!;
    return { metal: m, residual: c.residual_kg / 1000, dissolved: c.dissolved_kg / 1000, recovered: c.recovered_kg / 1000, unaccounted: c.unaccounted_kg / 1000 };
  });
  const suitabilityColor = o.suitability.category === "promising" ? "text-ok" : o.suitability.category === "limited" ? "text-danger" : o.suitability.category === "conditional" ? "text-warn" : "";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Headline label="1. Пригодность для биовыщелачивания" value={o.suitability.label} tone={suitabilityColor} hint="Качественный скрининг, не лабораторный тест" />
        <Headline label="4. Риск мобилизации As" value={o.arsenic.label} tone={o.arsenic.level === "elevated" ? "text-danger" : o.arsenic.level === "moderate" ? "text-warn" : ""} hint="Потенциал, а не измеренная концентрация в растворе" />
        <Headline label="5. Потенциал биостабилизации" value={o.stabilization.label} hint="Стабилизация не удаляет металл" />
        <Headline label="8. Уровень уверенности модели" value={o.uncertainty.label} hint={`${o.uncertainty.criteria_met} из ${o.uncertainty.criteria_total} критериев полноты данных`} />
      </div>
      {o.illustrative && <Notice>{o.kinetics.label}. Диапазоны отражают заданные предположения, а не измеренную степень извлечения.</Notice>}

      <Tabs<Tab> value={tab} onChange={setTab} items={[{ value: "summary", label: "Результаты" }, { value: "scenarios", label: "Сравнение сценариев" }, { value: "balance", label: "Материальный баланс" }, { value: "risks", label: "Риски" }, { value: "uncertainty", label: "Неопределённость" }, { value: "method", label: "Предположения и ограничения" }]} />

      {tab === "summary" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="xl:col-span-2" title="2–3. Целевые металлы: расчётный потенциал и остаток" subtitle="Сценарий биовыщелачивания; диапазоны">
            {targets.length === 0 ? <p className="text-sm text-muted">Мобилизация ни для одного металла не моделируется при этих входных данных.</p> : (
              <div className="overflow-x-auto"><table className="data">
                <thead><tr><th>Эл.</th><th className="!text-right">Содержится, т</th><th className="!text-right">Мобилизация из твёрдой фазы</th><th className="!text-right">Потенциально извлечено, т</th><th className="!text-right">Остаётся в твёрдой фазе</th></tr></thead>
                <tbody>{targets.map((m) => {
                  const d = bio.metals[m]!, f = o.mobilization[m]!.fraction!;
                  return <tr key={m}><td className="font-medium">{m}</td><td className="num text-right">{num(d.initial_kg / 1000)}</td><td className="num text-right">{range(f.low, f.high, pct)}{f.mid !== undefined && <span className="block text-xs text-muted">k_mid: {pct(f.mid)}</span>}</td>
                    <td className="num text-right">{bio.recovery_defined ? range(tonnes(d.cases.low.recovered_kg), tonnes(d.cases.high.recovered_kg)) : <span className="text-muted">не определено</span>}</td>
                    <td className="num text-right">{range(o.residual_share[m]?.min, o.residual_share[m]?.max, pct)}</td></tr>;
                })}</tbody>
              </table></div>
            )}
            <ul className="mt-3 space-y-1 text-xs text-muted">{METALS.filter((m) => o.mobilization[m]?.note).map((m) => <li key={m}><strong className="text-fg">{m}:</strong> {o.mobilization[m]!.note}</li>)}</ul>
          </Card>
          <Card className="xl:col-span-2" title="Объяснение результата">
            <ul className="list-disc space-y-1.5 pl-4 text-sm">{o.explanation.map((t) => <li key={t}>{t}</li>)}</ul>
          </Card>
          <Card title="Факторы пригодности" actions={<Badge tone={SUIT_TONE[o.suitability.category]}>{o.suitability.label}</Badge>}>
            <table className="data"><tbody>{o.suitability.factors.map((f) => <tr key={f.factor}><td className="font-medium">{f.factor}</td><td><Badge tone={FACTOR[f.status][0]}>{FACTOR[f.status][1]}</Badge></td><td className="text-xs text-muted">{f.comment}</td></tr>)}</tbody></table>
            <p className="mt-2 text-xs text-muted">{o.suitability.disclaimer}</p>
          </Card>
          <Card title="Кинетическая огибающая" subtitle={`k = ${num(o.kinetics.k_low)} – ${num(o.kinetics.k_high)} 1/сут. ${o.kinetics.source}`}><KineticsEnvelope curve={o.kinetics.curve} /></Card>
        </div>
      )}

      {tab === "scenarios" && (
        <div className="space-y-4">
          <Card title="6. Сравнение сценариев" subtitle="Суммы по измеренным элементам без Fe, тонны; расчётные диапазоны">
            <div className="overflow-x-auto"><table className="data">
              <thead><tr><th>Показатель</th>{SCENARIO_KEYS.map((k) => <th key={k}>{o.scenarios[k].name}</th>)}</tr></thead>
              <tbody>
                {([["Остаточная масса в твёрдой фазе, т", "residual_excl_fe_kg"], ["Мобилизованная масса, т", "mobilized_excl_fe_kg"], ["Растворено (не извлечено), т", "dissolved_excl_fe_kg"]] as const).map(([label, key]) => (
                  <tr key={key}><td className="text-muted">{label}</td>{SCENARIO_KEYS.map((k) => <td key={k} className="num">{cell(total(o.scenarios[k], key))}</td>)}</tr>
                ))}
                <tr><td className="text-muted">Потенциально извлечённая масса, т</td>{SCENARIO_KEYS.map((k) => { const s = o.scenarios[k]; const leaching = k === "bioleaching" || k === "combined"; return <td key={k} className="num">{s.recovery_defined ? cell(total(s, "recovered_excl_fe_kg")) : leaching ? "не определено" : "0"}</td>; })}</tr>
                <tr><td className="text-muted">Иммобилизовано в остатке (все металлы), т</td>{SCENARIO_KEYS.map((k) => { const s = o.scenarios[k]; const stab = k === "mycoremediation" || k === "combined"; return <td key={k} className="num">{s.immobilization_defined ? cell(total(s, "immobilized_in_residual_kg")) : stab ? "не определено" : "—"}</td>; })}</tr>
                <tr><td className="text-muted">Риск вторичного загрязнения</td>{SCENARIO_KEYS.map((k) => { const r = o.scenarios[k].secondary_risk; return <td key={k}><Badge tone={r.level === "elevated" ? "danger" : r.level === "moderate" ? "warn" : r.level === "low" ? "ok" : "neutral"}>{r.label}</Badge><ul className="mt-1 text-xs text-muted">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul></td>; })}</tr>
                <tr><td className="text-muted">Неопределённость</td>{SCENARIO_KEYS.map((k) => <td key={k}>Уверенность: {o.uncertainty.label.toLowerCase()}</td>)}</tr>
                <tr><td className="text-muted">Требуемые лабораторные данные</td>{SCENARIO_KEYS.map((k) => <td key={k}><ul className="list-disc space-y-1 pl-3.5 text-xs">{o.scenarios[k].data_needed.map((x) => <li key={x}>{x}</li>)}</ul></td>)}</tr>
              </tbody>
            </table></div>
          </Card>
          <Card title="Остаточная масса в твёрдой фазе по сценариям (без Fe)">
            <Bars data={SCENARIO_KEYS.map((k) => { const [lo, hi] = total(o.scenarios[k], "residual_excl_fe_kg"); return { name: o.scenarios[k].name.replace(" (без воздействия)", ""), lo: lo / 1000, hi: hi / 1000 }; })} x="name" unit="т"
              series={[{ key: "lo", name: "Нижняя граница", color: "var(--s1)" }, { key: "hi", name: "Верхняя граница", color: "var(--s2)" }]} />
          </Card>
        </div>
      )}

      {tab === "balance" && (
        <Card title="Материальный баланс" subtitle="M_initial = M_residual + M_dissolved + M_recovered + M_unaccounted"
          actions={<div className="flex gap-2">
            <select aria-label="Сценарий" className="field !w-56" value={scenarioKey} onChange={(e) => setScenarioKey(e.target.value as typeof scenarioKey)}>{SCENARIO_KEYS.map((k) => <option key={k} value={k}>{o.scenarios[k].name}</option>)}</select>
            <select aria-label="Граница" className="field !w-64" value={effective} onChange={(e) => setBound(e.target.value as Bound)}><option value="low">Нижняя граница мобилизации</option>{!o.illustrative && <option value="mid">Средняя (k_mid)</option>}<option value="high">Верхняя граница мобилизации</option></select>
          </div>}>
          <Bars horizontal stacked data={balanceData} x="metal" unit="т" series={[{ key: "residual", name: "Остаток", color: "var(--s1)" }, { key: "dissolved", name: "Растворено", color: "var(--s2)" }, { key: "recovered", name: "Извлечено", color: "var(--s3)" }, { key: "unaccounted", name: "Неучтено", color: "var(--s4)" }]} />
          <div className="mt-4 overflow-x-auto"><table className="data">
            <thead><tr><th>Эл.</th>{["Исходно, кг", "Остаток, кг", "Растворено, кг", "Извлечено, кг", "Неучтено, кг", "Иммобилиз. в остатке, кг"].map((h) => <th key={h} className="!text-right">{h}</th>)}</tr></thead>
            <tbody>{METALS.filter((m) => scenario.metals[m]).map((m) => { const d = scenario.metals[m]!, c = d.cases[effective]!; return (
              <tr key={m}><td className="font-medium">{m}{!d.mobilization_modelled && <span className="block text-[10px] font-normal text-muted">мобилизация не моделируется</span>}</td>{[d.initial_kg, c.residual_kg, c.dissolved_kg, c.recovered_kg, c.unaccounted_kg].map((v, i) => <td key={i} className="num text-right">{num(v, 4)}</td>)}<td className="num text-right">{c.immobilized_in_residual_kg === null ? "—" : num(c.immobilized_in_residual_kg, 4)}</td></tr>
            ); })}</tbody>
          </table></div>
          <p className="mt-2 text-xs text-muted">Сухая масса материала: {num(o.dry_mass_t, 6)} т. Иммобилизованная часть входит в остаток и не удаляется из системы.</p>
        </Card>
      )}

      {tab === "risks" && (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Мышьяк: риск мобилизации" actions={<Badge tone={o.arsenic.level === "elevated" ? "danger" : o.arsenic.level === "moderate" ? "warn" : "neutral"}>{o.arsenic.label}</Badge>}>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {[["Общая концентрация, mg/kg", num(o.arsenic.total_mg_kg)], ["Химическая форма", o.arsenic.speciation_known ? o.arsenic.speciation_note ?? "указана как известная" : "неизвестна"], ["Подвижная фракция", pct(o.arsenic.labile_fraction)], ["В растворе, mg/L", num(o.arsenic.dissolved_mg_l)], ["Fe/As (моль/моль)", num(o.arsenic.fe_as_molar_ratio)]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
              </dl>
              <p className="mt-1 text-[11px] text-muted">{o.arsenic.fe_as_note}</p>
              <ul className="mt-3 list-disc space-y-1 pl-4 text-sm">{o.arsenic.factors.map((t) => <li key={t}>{t}</li>)}</ul>
              <ul className="mt-3 space-y-1 text-xs text-warn">{o.arsenic.limitations.map((t) => <li key={t}>{t}</li>)}</ul>
            </Card>
            <Card title="Стабилизация и фиторемедиация" subtitle={o.stabilization.label}>
              <ul className="list-disc space-y-1 pl-4 text-sm">{[...o.stabilization.factors, ...o.stabilization.limitations].map((t) => <li key={t}>{t}</li>)}</ul>
              <div className="mt-3 space-y-2">{o.phytoremediation.approaches.map((a) => <div key={a.key} className="rounded-md border border-line p-2.5"><p className="flex flex-wrap items-center gap-2 text-sm font-medium">{a.name}<Badge tone={a.removes_contaminant ? "info" : "neutral"}>{a.removes_contaminant ? "перенос из среды" : "без удаления"}</Badge></p><p className="mt-1 text-xs text-muted">{a.comment}</p></div>)}</div>
              <ul className="mt-2 text-xs text-warn">{o.phytoremediation.constraints.map((t) => <li key={t}>{t}</li>)}</ul>
            </Card>
          </div>
          <Card title="Экологический скрининг исходного материала"><RiskTable risk={o.environmental_risk} /></Card>
        </div>
      )}

      {tab === "uncertainty" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title={`Уверенность: ${o.uncertainty.label}`} subtitle={o.uncertainty.note}>
            <ul className="space-y-1.5 text-sm">{o.uncertainty.criteria.map((c) => <li key={c.name} className="flex items-center gap-2">{c.met ? <Check className="size-4 text-ok" aria-label="выполнено" /> : <Minus className="size-4 text-muted" aria-label="не выполнено" />}<span className={c.met ? "" : "text-muted"}>{c.name}</span></li>)}</ul>
            {o.uncertainty.caps.length > 0 && <div className="mt-3"><Notice>{o.uncertainty.caps.map((c) => <p key={c}>{c}</p>)}</Notice></div>}
          </Card>
          <Card title="Источники неопределённости"><table className="data"><tbody>{o.uncertainty.sources.map((s) => <tr key={s.source}><td className="font-medium">{s.source}</td><td className="text-xs text-muted">{s.comment}</td></tr>)}</tbody></table></Card>
          <Card className="xl:col-span-2" title="Monte Carlo: исходная содержащаяся масса">
            {!o.monte_carlo ? <p className="text-sm text-muted">Не выполнялся: не заданы обоснованные распределения входных параметров.</p> : (<>
              <table className="data"><thead><tr><th>Эл.</th><th className="!text-right">P5, кг</th><th className="!text-right">P50, кг</th><th className="!text-right">P95, кг</th></tr></thead><tbody>{METALS.filter((m) => o.monte_carlo!.initial_mass[m]).map((m) => { const v = o.monte_carlo!.initial_mass[m]!; return <tr key={m}><td>{m}</td><td className="num text-right">{num(v.p5_kg, 4)}</td><td className="num text-right">{num(v.p50_kg, 4)}</td><td className="num text-right">{num(v.p95_kg, 4)}</td></tr>; })}</tbody></table>
              <p className="mt-2 text-xs text-muted">n = {o.monte_carlo.samples}. {o.monte_carlo.assumption}</p>
            </>)}
          </Card>
        </div>
      )}

      {tab === "method" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Измеренные (входные) показатели">
            <table className="data"><tbody>
              <tr><td className="text-muted">pH</td><td className="num text-right">{num(o.measured.ph)}</td></tr>
              {METALS.map((m) => <tr key={m}><td className="text-muted">{m}, mg/kg</td><td className="num text-right">{num(o.measured.concentrations_mg_kg[m], 6)}</td></tr>)}
              <tr><td className="text-muted">Сульфидная сера, %</td><td className="num text-right">{num(o.measured.sulfide_sulfur_pct)}</td></tr>
              <tr><td className="text-muted">Влажность, %</td><td className="num text-right">{num(o.measured.moisture_pct)}</td></tr>
            </tbody></table>
          </Card>
          <Card title="Предположения модели"><ul className="list-disc space-y-1.5 pl-4 text-sm">{o.assumptions.map((t) => <li key={t}>{t}</li>)}</ul></Card>
          <Card title="7. Научные ограничения"><ul className="list-disc space-y-1.5 pl-4 text-sm">{o.limitations.map((t) => <li key={t}>{t}</li>)}</ul></Card>
          <Card title="Литература" subtitle={`Версия модели: ${o.model_version}`}><ul className="space-y-2 text-xs">{o.literature.map((l) => <li key={l.id}>{l.citation} <a className="text-info hover:underline" href={`https://doi.org/${l.doi}`} target="_blank" rel="noreferrer">doi:{l.doi}</a></li>)}</ul></Card>
        </div>
      )}
    </div>
  );
}

export function SimulationResultView({ id }: { id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const sim = useApi<Simulation>(`/simulations/${id}`);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sim.error) return <ErrorState message={sim.error} retry={sim.reload} />;
  const s = sim.data;
  if (!s) return <PageSkeleton />;

  const act = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); } };

  return (
    <div>
      <PageHeader title={s.title} description={<span className="flex flex-wrap items-center gap-2">{s.is_synthetic && <DemoBadge />}<Link className="text-info hover:underline" href={`/sites/${s.site_id}`}>{s.site_name}</Link>· {num(s.duration_days)} сут · {s.author} · {dateTime(s.created_at)} · {s.model_version}</span>}
        actions={<>
          {canWrite(user) && <Button variant="primary" busy={busy} onClick={() => act(async () => { await api("/reports/generate", { method: "POST", body: { simulation_id: s.id } }); toast.success("Отчёт сформирован"); router.push("/reports"); })}><FileText className="size-4" />Сформировать отчёт</Button>}
          {s.can_edit && <Button busy={busy} onClick={() => act(async () => { await api(`/simulations/${s.id}/publish`, { method: "PATCH", body: { is_published: !s.is_published } }); toast.success(s.is_published ? "Снято с публикации" : "Опубликовано"); sim.reload(); })}><Globe className="size-4" />{s.is_published ? "Снять с публикации" : "Опубликовать"}</Button>}
          {s.can_edit && <Button variant="danger" onClick={() => setConfirm(true)}><Trash2 className="size-4" />Удалить</Button>}
        </>} />
      <ResultBody o={s.output} />
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Удалить симуляцию?" text="Сохранённые отчёты останутся (в них зафиксирован снимок данных)."
        onConfirm={() => act(async () => { await api(`/simulations/${s.id}`, { method: "DELETE" }); toast.success("Симуляция удалена"); router.push("/simulator"); })} />
    </div>
  );
}
