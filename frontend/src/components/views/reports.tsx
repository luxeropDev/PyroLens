"use client";
import { Download, FileText, Globe } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, DemoBadge, Empty, ErrorState, Field, PageHeader, Skeleton } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import type { Report, SimulationList } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function ReportsView() {
  const { user } = useAuth();
  const reports = useApi<Report[]>("/reports");
  const simulations = useApi<SimulationList>("/simulations?limit=500");
  const [simulation, setSimulation] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    try { const r = await api<Report>("/reports/generate", { method: "POST", body: { simulation_id: simulation, title: title.trim() || null } }); toast.success(`Отчёт ${r.number} сформирован`); setTitle(""); reports.reload(); }
    catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  const fetchFile = (r: Report, format: "pdf" | "csv") => download(`/reports/${r.id}/download?format=${format}`, `${r.number}.${format}`).catch((e) => toast.error(errorText(e)));

  return (
    <div className="space-y-4">
      <PageHeader title="Научно-аналитические отчёты" description="Отчёт фиксирует снимок исходных данных и результатов на момент формирования: методологию, баланс, неопределённость, риски и ограничения." />
      {canWrite(user) && (
        <Card title="Генератор отчёта">
          <div className="grid items-end gap-3 lg:grid-cols-[2fr_2fr_auto]">
            <Field label="Симуляция"><select className="field" value={simulation} onChange={(e) => setSimulation(e.target.value)}><option value="">— выберите —</option>{simulations.data?.items.map((s) => <option key={s.id} value={s.id}>{s.title} · {dateTime(s.created_at)}</option>)}</select></Field>
            <Field label="Заголовок (необязательно)"><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} /></Field>
            <Button variant="primary" disabled={!simulation} busy={busy} onClick={generate}><FileText className="size-4" />Сформировать</Button>
          </div>
        </Card>
      )}
      <Card title="Реестр отчётов">
        {reports.error ? <ErrorState message={reports.error} retry={reports.reload} /> : !reports.data ? <Skeleton className="h-40" /> : reports.data.length === 0 ? <Empty title="Отчётов пока нет" text={canWrite(user) ? "Выберите симуляцию и сформируйте отчёт." : "Опубликованных отчётов нет."} /> : (
          <div className="overflow-x-auto"><table className="data">
            <thead><tr><th>Номер</th><th>Отчёт</th><th>Автор / дата</th><th>Модель</th><th className="!text-right">Файлы</th></tr></thead>
            <tbody>{reports.data.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap font-mono text-xs">{r.number}</td>
                <td><p className="font-medium">{r.title}</p><p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">{r.site_name}{r.simulation_id && <Link className="text-info hover:underline" href={`/simulations/${r.simulation_id}`}>симуляция</Link>}{r.is_demo && <DemoBadge />}{r.is_published && <Badge tone="info">Опубликован</Badge>}</p></td>
                <td className="whitespace-nowrap text-muted">{r.author}<br />{dateTime(r.created_at)}</td><td className="font-mono text-xs">{r.model_version}</td>
                <td className="whitespace-nowrap text-right">
                  <div className="inline-flex gap-1.5">
                    <Button size="sm" onClick={() => fetchFile(r, "pdf")}><Download className="size-3.5" />PDF</Button>
                    <Button size="sm" onClick={() => fetchFile(r, "csv")}><Download className="size-3.5" />CSV</Button>
                    {r.can_edit && <Button size="sm" variant="ghost" aria-label={r.is_published ? "Снять с публикации" : "Опубликовать"} title={r.is_published ? "Снять с публикации" : "Опубликовать"} onClick={async () => { try { await api(`/reports/${r.id}/publish`, { method: "PATCH", body: { is_published: !r.is_published } }); reports.reload(); } catch (e) { toast.error(errorText(e)); } }}><Globe className={`size-3.5 ${r.is_published ? "text-info" : ""}`} /></Button>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}
