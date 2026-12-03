"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm, type Path } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SimulationTable } from "@/components/tables";
import { Button, Card, DemoBadge, Empty, ErrorState, Field, Notice, PageHeader, PageSkeleton } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import { date, METALS, MINERALS } from "@/lib/format";
import { optionalNumber, requiredNumber, toNumber } from "@/lib/schemas";
import type { Analysis, Metal, Parameter, Simulation, SimulationList, SiteList } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const CHEM = [["ph", "pH", 14], ["Fe", "Fe, mg/kg", 1e6], ["Cu", "Cu, mg/kg", 1e6], ["Zn", "Zn, mg/kg", 1e6], ["Pb", "Pb, mg/kg", 1e6], ["Cd", "Cd, mg/kg", 1e6], ["As", "As, mg/kg", 1e6], ["sulfide_sulfur_pct", "Сульфидная сера, %", 100], ["moisture_pct", "Влажность, %", 99.9]] as const;
type ChemKey = (typeof CHEM)[number][0];
const percent = optionalNumber(0, 100);
const rangeShape = z.object({ low: percent, high: percent, source: z.string() });

export const simulatorSchema = z.object({
  site_id: z.string().min(1, "Выберите объект"), analysis_id: z.string(), title: z.string(),
  material_mass_t: requiredNumber(0, 1e12), mass_basis: z.enum(["wet", "dry"]), waste_type: z.string().trim().min(2, "Укажите тип отходов"),
  mineralogy: z.array(z.string()), mineralogy_note: z.string(), sulfides_present: z.enum(["yes", "no", "unknown"]),
  chemistry: z.object(Object.fromEntries(CHEM.map(([k, , max]) => [k, optionalNumber(0, max)])) as unknown as Record<ChemKey, z.ZodType<string, string>>),
  data_confidence: z.enum(["low", "medium", "high", "unknown"]), lab_source: z.string(), measurement_date: z.string(),
  duration_days: requiredNumber(0, 3650),
  kinetics_mode: z.enum(["illustrative", "calibrated"]), illustrative_set: z.enum(["slow", "moderate", "wide"]),
  k_low: optionalNumber(0, 10), k_mid: optionalNumber(0, 10), k_high: optionalNumber(0, 10), k_source: z.string(),
  as_speciation_known: z.boolean(), as_speciation_note: z.string(), as_labile_pct: percent, as_dissolved_mg_l: optionalNumber(0, 1e6),
  concentration_rsd_pct: optionalNumber(0.01, 50), mass_rsd_pct: optionalNumber(0.01, 50),
  recovery: rangeShape, unaccounted: rangeShape, labile: rangeShape, immobilized: rangeShape,
  availability: z.object(Object.fromEntries(METALS.map((m) => [m, rangeShape])) as Record<Metal, typeof rangeShape>),
}).superRefine((v, ctx) => {
  const issue = (path: string[], message: string) => ctx.addIssue({ code: "custom", path, message });
  const checkRange = (r: z.infer<typeof rangeShape>, path: string[]) => {
    const low = toNumber(r.low), high = toNumber(r.high);
    if (low === null && high === null) return;
    if (low === null || high === null) issue([...path, low === null ? "low" : "high"], "Нужны обе границы");
    else if (low > high) issue([...path, "high"], "Меньше нижней границы");
    if (r.source.trim().length < 3) issue([...path, "source"], "Укажите основание значения");
  };
  checkRange(v.recovery, ["recovery"]); checkRange(v.unaccounted, ["unaccounted"]); checkRange(v.labile, ["labile"]); checkRange(v.immobilized, ["immobilized"]);
  METALS.forEach((m) => checkRange(v.availability[m], ["availability", m]));
  if ((v.labile.low.trim() === "") !== (v.immobilized.low.trim() === "")) issue([v.labile.low.trim() ? "immobilized" : "labile", "low"], "Для микосценария нужны оба диапазона");
  if (v.kinetics_mode === "calibrated") {
    const [a, b, c] = [v.k_low, v.k_mid, v.k_high].map(toNumber);
    if (a === null || b === null || c === null || a <= 0 || !(a <= b && b <= c)) issue(["k_low"], "Нужно 0 < k_low ≤ k_mid ≤ k_high");
    if (v.k_source.trim().length < 5) issue(["k_source"], "Укажите источник калибровки");
  }
});
export type SimulatorValues = z.infer<typeof simulatorSchema>;

const emptyRange = { low: "", high: "", source: "" };
const emptyChem = Object.fromEntries(CHEM.map(([k]) => [k, ""])) as Record<ChemKey, string>;
export const simulatorDefaults: SimulatorValues = {
  site_id: "", analysis_id: "", title: "", material_mass_t: "", mass_basis: "wet", waste_type: "", mineralogy: [], mineralogy_note: "", sulfides_present: "unknown",
  chemistry: emptyChem, data_confidence: "unknown", lab_source: "", measurement_date: "", duration_days: "180", kinetics_mode: "illustrative", illustrative_set: "wide",
  k_low: "", k_mid: "", k_high: "", k_source: "", as_speciation_known: false, as_speciation_note: "", as_labile_pct: "", as_dissolved_mg_l: "", concentration_rsd_pct: "", mass_rsd_pct: "",
  recovery: emptyRange, unaccounted: emptyRange, labile: emptyRange, immobilized: emptyRange,
  availability: Object.fromEntries(METALS.map((m) => [m, emptyRange])) as Record<Metal, typeof emptyRange>,
};

const fraction = (r: { low: string; high: string; source: string }) =>
  toNumber(r.low) === null ? null : { low: toNumber(r.low)! / 100, high: toNumber(r.high)! / 100, source: r.source.trim() };

export function buildPayload(v: SimulatorValues) {
  const availability = Object.fromEntries(METALS.map((m) => [m, fraction(v.availability[m])]).filter(([, r]) => r));
  const labile = fraction(v.labile), immobilized = fraction(v.immobilized), asLabile = toNumber(v.as_labile_pct);
  return {
    site_id: v.site_id, analysis_id: v.analysis_id || null, title: v.title || null,
    input: {
      material_mass_t: toNumber(v.material_mass_t), mass_basis: v.mass_basis, waste_type: v.waste_type,
      mineralogy: v.mineralogy, mineralogy_note: v.mineralogy_note || null, sulfides_present: v.sulfides_present,
      chemistry: Object.fromEntries(CHEM.map(([k]) => [k, toNumber(v.chemistry[k])])),
      arsenic: { speciation_known: v.as_speciation_known, speciation_note: v.as_speciation_note || null, labile_fraction: asLabile === null ? null : asLabile / 100, dissolved_mg_l: toNumber(v.as_dissolved_mg_l) },
      data_confidence: v.data_confidence, lab_source: v.lab_source || null, measurement_date: v.measurement_date || null,
      concentration_rsd_pct: toNumber(v.concentration_rsd_pct), mass_rsd_pct: toNumber(v.mass_rsd_pct), duration_days: toNumber(v.duration_days),
      kinetics: v.kinetics_mode === "calibrated"
        ? { mode: "calibrated", k_low: toNumber(v.k_low), k_mid: toNumber(v.k_mid), k_high: toNumber(v.k_high), source: v.k_source }
        : { mode: "illustrative", illustrative_set: v.illustrative_set },
      availability, recovery_efficiency: fraction(v.recovery), unaccounted_fraction: fraction(v.unaccounted),
      myco: labile && immobilized ? { labile_fraction: labile, immobilized_fraction: immobilized } : null,
    },
  };
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function SimulatorView() {
  const { user } = useAuth();
  const router = useRouter();
  const sites = useApi<SiteList>("/sites");
  const history = useApi<SimulationList>("/simulations?limit=10");
  const parameters = useApi<Parameter[]>("/parameters");
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<SimulatorValues>({ resolver: zodResolver(simulatorSchema), defaultValues: simulatorDefaults });
  const { register, handleSubmit, watch, setValue, getValues, reset, formState: { errors, isSubmitting } } = form;
  const siteId = watch("site_id"), analysisId = watch("analysis_id"), mode = watch("kinetics_mode");
  const analyses = useApi<Analysis[]>(siteId ? `/sites/${siteId}/analyses` : null);
  const site = sites.data?.items.find((s) => s.id === siteId);

  useEffect(() => {
    const preset = new URLSearchParams(window.location.search).get("site");
    if (preset && sites.data?.items.some((s) => s.id === preset) && !getValues("site_id")) pickSite(preset);
  }, [sites.data]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickSite(id: string) {
    const s = sites.data?.items.find((x) => x.id === id);
    reset({ ...simulatorDefaults, site_id: id, material_mass_t: text(s?.mass_t), waste_type: s?.waste_type ?? "", mineralogy: s?.mineralogy ?? [], sulfides_present: s?.sulfides_present ?? "unknown" });
    if (s?.latest_analysis) applyAnalysis(s.latest_analysis);
  }
  function applyAnalysis(a: Analysis) {
    setValue("analysis_id", a.id);
    for (const [key] of CHEM) {
      const column = key === "ph" || key.endsWith("pct") ? key : `${key.toLowerCase()}_mg_kg`;
      setValue(`chemistry.${key}`, text(a[column as keyof Analysis]), { shouldValidate: false });
    }
    setValue("data_confidence", a.data_confidence as SimulatorValues["data_confidence"]);
    setValue("lab_source", a.source_name);
    setValue("measurement_date", a.measured_at);
    setValue("as_speciation_known", Boolean(a.as_speciation));
    setValue("as_speciation_note", a.as_speciation ?? "");
    setValue("as_labile_pct", a.as_labile_fraction === null ? "" : text(a.as_labile_fraction * 100));
    setValue("concentration_rsd_pct", text(a.concentration_rsd_pct));
  }

  if (sites.error) return <ErrorState message={sites.error} retry={sites.reload} />;
  if (!sites.data) return <PageSkeleton />;

  const header = <PageHeader title="Научный симулятор" description="Предварительное сценарное моделирование. Результат — расчётная оценка, а не лабораторное измерение и не протокол обработки отходов." />;
  if (!canWrite(user)) return (<div className="space-y-4">{header}<Notice tone="info">Роль «Наблюдатель» не запускает симуляции. Доступен просмотр опубликованных исследований.</Notice><Card title="Опубликованные исследования"><SimulationTable items={history.data?.items ?? []} /></Card></div>);

  const message = (path: string) => path.split(".").reduce<any>((node, key) => node?.[key], errors)?.message as string | undefined;
  const input = (path: Path<SimulatorValues>, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} error={message(path)}><input className="field num" aria-invalid={!!message(path)} {...props} {...register(path)} /></Field>
  );
  const rangeFields = (path: string, label: string) => (
    <fieldset className="grid grid-cols-[1fr_1fr] gap-2 sm:grid-cols-[110px_110px_1fr]">
      <legend className="mb-1 text-xs font-medium">{label}</legend>
      {input(`${path}.low` as Path<SimulatorValues>, "от, %", { inputMode: "decimal" })}
      {input(`${path}.high` as Path<SimulatorValues>, "до, %", { inputMode: "decimal" })}
      <div className="col-span-2 sm:col-span-1">{input(`${path}.source` as Path<SimulatorValues>, "Основание (эксперимент, литература, предположение)")}</div>
    </fieldset>
  );
  const calibrations = (parameters.data ?? []).filter((p) => p.category === "kinetic_calibration" && p.is_active);

  return (
    <div className="space-y-4">
      {header}
      {sites.data.items.length === 0 ? <Card><Empty title="Нет объектов для моделирования" action={<Button asChild variant="primary"><Link href="/sites">Создать объект</Link></Button>} /></Card> : (
        <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => {
          setFailure(null);
          try {
            const result = await api<Simulation>("/simulations/run", { method: "POST", body: buildPayload(v) });
            toast.success("Симуляция выполнена и сохранена");
            router.push(`/simulations/${result.id}`);
          } catch (e) { setFailure(errorText(e)); toast.error("Расчёт не выполнен"); }
        }, () => toast.error("Проверьте поля формы"))}>
          <Card title="1. Общая информация" actions={site?.is_synthetic ? <DemoBadge /> : undefined}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Объект *" error={errors.site_id?.message} className="lg:col-span-2">
                <select className="field" value={siteId} onChange={(e) => pickSite(e.target.value)}><option value="">— выберите объект —</option>{sites.data.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </Field>
              <Field label="Химический анализ" className="lg:col-span-2" hint="Изменение значений ниже будет отмечено в предположениях">
                <select className="field" value={analysisId} onChange={(e) => { const a = analyses.data?.find((x) => x.id === e.target.value); if (a) applyAnalysis(a); else setValue("analysis_id", ""); }}>
                  <option value="">— ручной ввод —</option>{(analyses.data ?? []).filter((a) => a.verification_status !== "rejected").map((a) => <option key={a.id} value={a.id}>{date(a.measured_at)} · {a.source_name}</option>)}
                </select>
              </Field>
              {input("material_mass_t", "Масса материала, т *", { inputMode: "decimal" })}
              <Field label="Базис массы"><select className="field" {...register("mass_basis")}><option value="wet">Влажная масса</option><option value="dry">Сухая масса</option></select></Field>
              {input("waste_type", "Тип отходов *")}
              <Field label="Сульфидные минералы"><select className="field" {...register("sulfides_present")}><option value="unknown">Неизвестно</option><option value="yes">Есть</option><option value="no">Отсутствуют</option></select></Field>
            </div>
            <fieldset className="mt-3"><legend className="mb-1.5 text-xs font-medium text-muted">Минералогическая характеристика</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">{Object.entries(MINERALS).map(([k, v]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" value={k} {...register("mineralogy")} />{v}</label>)}</div>
            </fieldset>
            <div className="mt-3">{input("mineralogy_note", "Примечание к минералогии")}</div>
          </Card>

          <Card title="2. Химический состав" subtitle="Твёрдый материал, mg/kg сухого вещества. Пустое поле — «не измерено».">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{CHEM.map(([key, label]) => <div key={key}>{input(`chemistry.${key}`, label, { inputMode: "decimal" })}</div>)}</div>
          </Card>

          <Card title="3. Происхождение и достоверность данных">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Field label="Достоверность исходных данных"><select className="field" {...register("data_confidence")}><option value="unknown">Не указана</option><option value="low">Низкая</option><option value="medium">Средняя</option><option value="high">Высокая</option></select></Field>
              <div className="lg:col-span-2">{input("lab_source", "Источник лабораторного анализа")}</div>
              {input("measurement_date", "Дата измерений", { type: "date" })}
              {input("title", "Название исследования")}
            </div>
          </Card>

          <Card title="4. Кинетика сценария" subtitle="X(t) = 1 − exp(−k·t). Константа не выводится из pH или концентраций.">
            <div className="grid gap-3 sm:grid-cols-3">
              {input("duration_days", "Длительность t, сут *", { inputMode: "decimal" })}
              <Field label="Режим"><select className="field" {...register("kinetics_mode")}><option value="illustrative">Иллюстративный (без калибровки)</option><option value="calibrated">Калиброванный</option></select></Field>
              {mode === "illustrative" ? <Field label="Сценарный набор k, 1/сут"><select className="field" {...register("illustrative_set")}><option value="slow">Медленная: 0,001–0,005</option><option value="moderate">Умеренная: 0,005–0,02</option><option value="wide">Широкая огибающая: 0,001–0,05</option></select></Field>
                : <Field label="Загрузить калибровку из справочника"><select className="field" defaultValue="" onChange={(e) => { const p = calibrations.find((x) => x.id === e.target.value); if (!p?.payload) return; setValue("k_low", String(p.payload.k_low)); setValue("k_mid", String(p.payload.k_mid)); setValue("k_high", String(p.payload.k_high)); setValue("k_source", `${p.name}: ${p.source} (${p.effective_date})`); }}><option value="">{calibrations.length ? "— выбрать —" : "справочник пуст"}</option>{calibrations.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
            </div>
            {mode === "illustrative" ? <div className="mt-3"><Notice>Иллюстративная модель, не валидированная для данного объекта. Результаты показываются только диапазоном.</Notice></div> : (
              <div className="mt-3 grid gap-3 sm:grid-cols-4">{input("k_low", "k_low, 1/сут")}{input("k_mid", "k_mid, 1/сут")}{input("k_high", "k_high, 1/сут")}{input("k_source", "Источник калибровки *")}</div>
            )}
          </Card>

          <details className="rounded-lg border border-line bg-card">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">5. Дополнительные данные и предположения <span className="font-normal text-muted">— необязательно</span></summary>
            <div className="space-y-4 border-t border-line p-4">
              <p className="text-xs text-muted">Без этих данных платформа не придумывает значения: извлечение и иммобилизация останутся «не определены».</p>
              {rangeFields("recovery", "Эффективность выделения металла из раствора")}
              {rangeFields("unaccounted", "Неучтённая доля мобилизованного (переосаждение, потери)")}
              {rangeFields("labile", "Микосценарий: подвижная фракция металлов в остатке")}
              {rangeFields("immobilized", "Микосценарий: иммобилизуемая часть подвижной фракции")}
              <p className="pt-2 text-xs font-medium">Доступная фаза металлов (если измерена; иначе — широкое сценарное предположение для Cu, Zn, Cd)</p>
              {(["Cu", "Zn", "Cd", "Pb", "As"] as Metal[]).map((m) => <div key={m}>{rangeFields(`availability.${m}`, `Доступная фаза ${m}`)}</div>)}
              <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-4">
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" {...register("as_speciation_known")} />Спецификация As известна</label>
                {input("as_speciation_note", "Химическая форма As")}
                {input("as_labile_pct", "Подвижная фракция As, %")}
                {input("as_dissolved_mg_l", "As в растворе, mg/L")}
                {input("concentration_rsd_pct", "Станд. неопределённость анализа, %", { inputMode: "decimal" })}
                {input("mass_rsd_pct", "Станд. неопределённость массы, %", { inputMode: "decimal" })}
              </div>
              <p className="text-xs text-muted">Monte Carlo выполняется только если задана неопределённость анализа.</p>
            </div>
          </details>

          {failure && <Notice tone="danger"><span role="alert" className="whitespace-pre-line">{failure}</span></Notice>}
          <div className="flex justify-end"><Button type="submit" variant="primary" busy={isSubmitting}><Play className="size-4" />Запустить симуляцию</Button></div>
        </form>
      )}
      <Card title="Последние симуляции"><SimulationTable items={history.data?.items ?? []} /></Card>
    </div>
  );
}
