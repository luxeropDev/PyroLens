"use client";
import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { useEffect, useRef, useState } from "react";
import type { GeoSites } from "@/lib/types";
import { num } from "@/lib/format";
import { cn, RISK } from "./ui";

const COLORS = { low: "#3fc07a", moderate: "#e5b13a", elevated: "#ef6b6b", insufficient: "#8b98a9" };
const el = (tag: string, text: string, style = "") => { const node = document.createElement(tag); node.textContent = text; node.style.cssText = style; return node; };

export function SiteMap({ features, onOpen, className }: { features: GeoSites["features"]; onOpen: (id: string) => void; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef<LayerGroup | null>(null);
  const [L, setL] = useState<typeof import("leaflet") | null>(null);
  const open = useRef(onOpen);
  open.current = onOpen;

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((module) => {
      const leaflet = ((module as unknown as { default?: typeof import("leaflet") }).default ?? module) as typeof import("leaflet");
      if (cancelled || !container.current) return;
      const instance = leaflet.map(container.current, { scrollWheelZoom: false, zoomSnap: 0.25 }).fitBounds([[40.5, 46.5], [55.5, 87.5]]);
      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(instance);
      // Контур страны из локального GeoJSON: карта читаема и без доступа к тайлам.
      fetch("/geo/kazakhstan.json").then((r) => r.json()).then((geo) => {
        if (!cancelled) leaflet.geoJSON(geo, { style: { color: "#39bfa0", weight: 1.2, fillOpacity: 0.04 }, interactive: false }).addTo(instance);
      }).catch(() => {});
      markers.current = leaflet.layerGroup().addTo(instance);
      map.current = instance;
      setL(() => leaflet);
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!L || !markers.current) return;
    markers.current.clearLayers();
    for (const feature of features) {
      const p = feature.properties;
      const [lon, lat] = feature.geometry.coordinates;
      const popup = document.createElement("div");
      popup.append(
        el("strong", p.name, "display:block;margin-bottom:4px"),
        el("div", `${p.region}${p.city ? ", " + p.city : ""}`),
        el("div", `${p.waste_type} · ${num(p.mass_t)} т`),
        el("div", `Скрининговый риск: ${p.risk_label}`),
      );
      if (p.synthetic) popup.append(el("div", "SYNTHETIC: объект и координаты условные", "color:var(--warn);margin-top:4px"));
      const button = el("button", "Открыть карточку объекта →", "margin-top:8px;color:var(--info);cursor:pointer;font-weight:600");
      button.addEventListener("click", () => open.current(p.id));
      popup.append(button);
      L.circleMarker([lat, lon], { radius: 8, color: "#0b1220", weight: 2, fillColor: COLORS[p.risk], fillOpacity: 1, dashArray: undefined })
        .bindPopup(popup).bindTooltip(p.name).addTo(markers.current);
    }
  }, [L, features]);

  return <div ref={container} className={cn("h-[420px] w-full overflow-hidden rounded-md border border-line", className)} aria-label="Карта исследуемых объектов" />;
}

export function MapLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Легенда">
      {(Object.keys(COLORS) as (keyof typeof COLORS)[]).map((key) => (
        <li key={key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: COLORS[key] }} />{RISK[key].label}</li>
      ))}
    </ul>
  );
}
