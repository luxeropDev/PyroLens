"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, type UseFormRegister, type FieldErrors } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { api, errorText } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MINERALS, SOURCE_TYPES } from "@/lib/format";
import { optionalNumber, requiredNumber, toNumber } from "@/lib/schemas";
import type { Site } from "@/lib/types";
import { Button, Field, Notice } from "../ui";

export const CHEM_FIELDS = [
  ["ph", "pH", 14], ["fe_mg_kg", "Fe, mg/kg", 1000000], ["cu_mg_kg", "Cu, mg/kg", 1000000], ["zn_mg_kg", "Zn, mg/kg", 1000000],
  ["pb_mg_kg", "Pb, mg/kg", 1000000], ["cd_mg_kg", "Cd, mg/kg", 1000000], ["as_mg_kg", "As, mg/kg", 1000000],
  ["sulfide_sulfur_pct", "Сульфидная сера, %", 100], ["moisture_pct", "Влажность, %", 99.9],
  ["as_labile_fraction", "Подвижная доля As (0–1)", 1], ["concentration_rsd_pct", "Станд. неопределённость анализа, %", 50],
] as const;

const analysisShape = {
  measured_at: z.string(), source_name: z.string(), source_type: z.string(), source_reference: z.string(), data_confidence: z.string(),
  as_speciation: z.string(), notes: z.string(),
  ...(Object.fromEntries(CHEM_FIELDS.map(([key, , max]) => [key, optionalNumber(0, max)])) as unknown as Record<(typeof CHEM_FIELDS)[number][0], z.ZodType<string, string>>),
};
type AnalysisValues = z.infer<z.ZodObject<typeof analysisShape>>;

const emptyAnalysis: AnalysisValues = {
  measured_at: "", source_name: "", source_type: "laboratory", source_reference: "", data_confidence: "unknown", as_speciation: "", notes: "",
  ...(Object.fromEntries(CHEM_FIELDS.map(([key]) => [key, ""])) as Record<(typeof CHEM_FIELDS)[number][0], string>),
};

function checkAnalysis(v: AnalysisValues, ctx: z.RefinementCtx, prefix: string[] = []) {
  const issue = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [...prefix, field], message });
  if (!v.measured_at) issue("measured_at", "Укажите дату измерения");
  else if (new Date(v.measured_at) > new Date()) issue("measured_at", "Дата в будущем");
  if (v.source_name.trim().length < 2) issue("source_name", "Укажите источник данных");
  if (CHEM_FIELDS.slice(0, 7).every(([key]) => v[key].trim() === "")) issue("ph", "Укажите хотя бы pH или одну концентрацию");
}

function analysisPayload(v: AnalysisValues) {
  const numbers = Object.fromEntries(CHEM_FIELDS.map(([key]) => [key, toNumber(v[key])]));
  return {
    ...numbers, measured_at: v.measured_at, source_name: v.source_name, source_type: v.source_type,
    source_reference: v.source_reference || null, data_confidence: v.data_confidence,
    as_speciation: v.as_speciation || null, notes: v.notes || null,
  };
}

function AnalysisFields({ register, errors, prefix = "" }: { register: UseFormRegister<any>; errors: FieldErrors<any>; prefix?: string }) {
  const err = (name: string) => (errors as Record<string, { message?: string }>)[name]?.message;
  const reg = (name: string) => register(prefix + name);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Дата измерения *" error={err("measured_at")}><input type="date" className="field" {...reg("measured_at")} /></Field>
        <Field label="Источник данных *" error={err("source_name")}><input className="field" placeholder="Лаборатория, протокол №…" {...reg("source_name")} /></Field>
        <Field label="Тип источника"><select className="field" {...reg("source_type")}>{Object.entries(SOURCE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Ссылка / идентификатор"><input className="field" {...reg("source_reference")} /></Field>
        <Field label="Достоверность данных"><select className="field" {...reg("data_confidence")}><option value="unknown">Не указана</option><option value="low">Низкая</option><option value="medium">Средняя</option><option value="high">Высокая</option></select></Field>
        <Field label="Химическая форма As"><input className="field" placeholder="если определялась" {...reg("as_speciation")} /></Field>
      </div>
      <p className="mt-4 text-xs text-muted">Твёрдый материал: mg/kg сухого вещества. Пустое поле означает «не измерено», а не ноль.</p>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {CHEM_FIELDS.map(([key, label]) => <Field key={key} label={label} error={err(key)}><input inputMode="decimal" className="field num" {...reg(key)} /></Field>)}
      </div>
    </>
  );
}

export function AnalysisForm({ siteId, onDone }: { siteId: string; onDone: () => void }) {
  const schema = z.object(analysisShape).superRefine((v, ctx) => checkAnalysis(v, ctx));
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<AnalysisValues>({ resolver: zodResolver(schema), defaultValues: emptyAnalysis });
  return (
    <form noValidate onSubmit={handleSubmit(async (v) => {
      try { await api(`/sites/${siteId}/analyses`, { method: "POST", body: analysisPayload(v) }); toast.success("Анализ добавлен"); onDone(); }
      catch (e) { toast.error(errorText(e)); }
    })}>
      <AnalysisFields register={register} errors={errors} />
      <div className="mt-4 flex justify-end"><Button type="submit" variant="primary" busy={isSubmitting}>Добавить анализ</Button></div>
    </form>
  );
}

const siteShape = {
  name: z.string().trim().min(2, "Не менее 2 символов"), region: z.string().trim().min(2, "Укажите регион"), city: z.string(),
  latitude: optionalNumber(40, 56), longitude: optionalNumber(46, 88), coordinate_source: z.string(),
  waste_type: z.string().trim().min(2, "Укажите тип отходов"), mass_t: requiredNumber(0, 1e12), description: z.string(),
  sulfides_present: z.string(), mineralogy: z.array(z.string()), is_synthetic: z.boolean(), is_published: z.boolean(),
  with_analysis: z.boolean(), analysis: z.object(Object.fromEntries(Object.keys(analysisShape).map((k) => [k, z.string()]))),
};

export const REGIONS = ["Восточно-Казахстанская область", "Карагандинская область", "Улытауская область", "Абайская область", "Павлодарская область", "Актюбинская область", "Костанайская область", "Жамбылская область", "Туркестанская область"];
export const WASTE_TYPES = ["Флотационные хвосты", "Забалансовые руды", "Вскрышные породы", "Металлургические кеки", "Шлаки", "Смешанные техногенные отходы"];

export function SiteForm({ site, onDone }: { site?: Site; onDone: (saved: Site) => void }) {
  const { user } = useAuth();
  const [failure, setFailure] = useState<string | null>(null);
  const schema = z.object(siteShape).superRefine((v, ctx) => {
    const lat = v.latitude.trim() !== "", lon = v.longitude.trim() !== "";
    if (lat !== lon) ctx.addIssue({ code: "custom", path: [lat ? "longitude" : "latitude"], message: "Нужны обе координаты" });
    if (lat && lon && !v.is_synthetic && !v.coordinate_source.trim()) ctx.addIssue({ code: "custom", path: ["coordinate_source"], message: "Укажите подтверждающий источник координат" });
    if (v.with_analysis) {
      const analysis = v.analysis as unknown as AnalysisValues;
      checkAnalysis(analysis, ctx, ["analysis"]);
      for (const [key, , max] of CHEM_FIELDS) if (!optionalNumber(0, max).safeParse(analysis[key]).success) ctx.addIssue({ code: "custom", path: ["analysis", key], message: `Число от 0 до ${max}` });
    }
  });
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: site?.name ?? "", region: site?.region ?? "", city: site?.city ?? "", latitude: site?.latitude?.toString() ?? "", longitude: site?.longitude?.toString() ?? "",
      coordinate_source: site?.coordinate_source ?? "", waste_type: site?.waste_type ?? "", mass_t: site?.mass_t?.toString() ?? "", description: site?.description ?? "",
      sulfides_present: site?.sulfides_present ?? "unknown", mineralogy: site?.mineralogy ?? [], is_synthetic: site?.is_synthetic ?? false,
      is_published: site?.is_published ?? false, with_analysis: !site, analysis: emptyAnalysis,
    },
  });
  const withAnalysis = watch("with_analysis");

  return (
    <form noValidate onSubmit={handleSubmit(async (v) => {
      setFailure(null);
      const body = {
        name: v.name, region: v.region, city: v.city || null, latitude: toNumber(v.latitude), longitude: toNumber(v.longitude),
        coordinate_source: v.coordinate_source || null, waste_type: v.waste_type, mass_t: toNumber(v.mass_t), description: v.description || null,
        sulfides_present: v.sulfides_present, mineralogy: v.mineralogy, is_synthetic: v.is_synthetic, is_published: v.is_published,
        ...(!site && v.with_analysis ? { analysis: analysisPayload(v.analysis as unknown as AnalysisValues) } : {}),
      };
      try {
        const saved = await api<Site>(site ? `/sites/${site.id}` : "/sites", { method: site ? "PUT" : "POST", body });
        toast.success(site ? "Объект обновлён" : "Объект создан");
        onDone(saved);
      } catch (e) { setFailure(errorText(e)); }
    })}>
      {failure && <div className="mb-3"><Notice tone="danger"><span role="alert" className="whitespace-pre-line">{failure}</span></Notice></div>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field className="sm:col-span-3" label="Название объекта *" error={errors.name?.message}><input className="field" {...register("name")} /></Field>
        <Field label="Регион *" error={errors.region?.message}><input className="field" list="regions" {...register("region")} /><datalist id="regions">{REGIONS.map((r) => <option key={r} value={r} />)}</datalist></Field>
        <Field label="Населённый пункт"><input className="field" {...register("city")} /></Field>
        <Field label="Тип отходов *" error={errors.waste_type?.message}><input className="field" list="waste" {...register("waste_type")} /><datalist id="waste">{WASTE_TYPES.map((r) => <option key={r} value={r} />)}</datalist></Field>
        <Field label="Масса отходов, т *" error={errors.mass_t?.message}><input className="field num" inputMode="decimal" {...register("mass_t")} /></Field>
        <Field label="Широта" error={errors.latitude?.message}><input className="field num" inputMode="decimal" {...register("latitude")} /></Field>
        <Field label="Долгота" error={errors.longitude?.message}><input className="field num" inputMode="decimal" {...register("longitude")} /></Field>
        <Field className="sm:col-span-2" label="Источник координат" error={errors.coordinate_source?.message}><input className="field" {...register("coordinate_source")} /></Field>
        <Field label="Сульфидные минералы"><select className="field" {...register("sulfides_present")}><option value="unknown">Неизвестно</option><option value="yes">Есть</option><option value="no">Отсутствуют</option></select></Field>
        <Field className="sm:col-span-3" label="Описание"><textarea className="field" rows={2} {...register("description")} /></Field>
      </div>
      <fieldset className="mt-3"><legend className="mb-1.5 text-xs font-medium text-muted">Минералогия (только подтверждённые минералы)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">{Object.entries(MINERALS).map(([k, v]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" value={k} {...register("mineralogy")} />{v}</label>)}</div>
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-1.5"><input type="checkbox" disabled={site?.is_synthetic} {...(site?.is_synthetic ? { checked: true, readOnly: true } : register("is_synthetic"))} />Синтетические (DEMO) данные</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" {...register("is_published")} />Опубликовать для наблюдателей</label>
        {!site && <label className="flex items-center gap-1.5"><input type="checkbox" {...register("with_analysis")} />Добавить первый химический анализ</label>}
      </div>
      {!site && withAnalysis && (
        <div className="mt-4 border-t border-line pt-4"><AnalysisFields register={register} prefix="analysis." errors={(errors.analysis ?? {}) as FieldErrors} /></div>
      )}
      {user?.role === "ANALYST" && <p className="mt-3 text-xs text-muted">Статус «верифицирован» присваивает администратор.</p>}
      <div className="mt-4 flex justify-end"><Button type="submit" variant="primary" busy={isSubmitting}>{site ? "Сохранить" : "Создать объект"}</Button></div>
    </form>
  );
}
