"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MapLegend, SiteMap } from "@/components/site-map";
import { Card, DemoBadge, Empty, ErrorState, PageHeader, RiskBadge, Skeleton } from "@/components/ui";
import type { GeoSites } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function MapView() {
  const router = useRouter();
  const { data, error, reload } = useApi<GeoSites>("/sites/geojson");
  const [region, setRegion] = useState("");
  const [search, setSearch] = useState("");
  const features = useMemo(() => (data?.features ?? []).filter((f) =>
    (!region || f.properties.region === region) && `${f.properties.name} ${f.properties.city ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())), [data, region, search]);
  const regions = [...new Set((data?.features ?? []).map((f) => f.properties.region))].sort();

  return (
    <div>
      <PageHeader title="Геопространственный модуль" description="Цвет маркера — скрининговая категория относительно геохимического фона, а не юридическая оценка. Объекты без координат на карте не отображаются." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Поиск на карте" className="field sm:!w-72" placeholder="Поиск объекта" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Регион" className="field sm:!w-auto" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">Все регионы</option>{regions.map((r) => <option key={r}>{r}</option>)}</select>
        <div className="ml-auto"><MapLegend /></div>
      </div>
      {error ? <ErrorState message={error} retry={reload} /> : (
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
          <SiteMap features={features} onOpen={(id) => router.push(`/sites/${id}`)} className="h-[70vh] min-h-[380px]" />
          <Card title={`Объекты на карте: ${features.length}`} className="max-h-[70vh] overflow-y-auto">
            {!data ? <Skeleton className="h-40" /> : features.length === 0 ? <Empty title="Нет объектов по фильтру" /> : (
              <ul className="space-y-2">{features.map(({ properties: p }) => (
                <li key={p.id}><Link href={`/sites/${p.id}`} className="block rounded-md border border-line p-2.5 transition-colors hover:border-info">
                  <p className="text-sm font-medium">{p.name}</p><p className="text-xs text-muted">{p.region} · {p.waste_type}</p>
                  <p className="mt-1.5 flex flex-wrap gap-1.5"><RiskBadge category={p.risk} />{p.synthetic && <DemoBadge />}</p></Link></li>
              ))}</ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
