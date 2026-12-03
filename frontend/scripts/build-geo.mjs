import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";
const world = JSON.parse(readFileSync("node_modules/world-atlas/countries-50m.json", "utf8"));
const kz = feature(world, world.objects.countries).features.find((f) => f.id === "398");
kz.properties = { name: "Kazakhstan", source: "Natural Earth 1:50m (public domain) via world-atlas" };
writeFileSync("public/geo/kazakhstan.json", JSON.stringify(kz));
// SVG-контур для лендинга (равнопромежуточная проекция с поправкой на широту)
const rings = kz.geometry.type === "Polygon" ? kz.geometry.coordinates : kz.geometry.coordinates.flat();
const k = Math.cos((48 * Math.PI) / 180);
const project = ([lon, lat]) => [(lon - 46) * k * 30, (56 - lat) * 30];
const path = rings.map((r) => "M" + r.map((p) => project(p).map((v) => v.toFixed(1)).join(" ")).join("L") + "Z").join("");
const cities = { "Усть-Каменогорск": [82.61, 49.95], "Риддер": [83.51, 50.34], "Балхаш": [74.99, 46.85], "Жезказган": [67.71, 47.8], "Караганда": [73.09, 49.8] };
writeFileSync("src/lib/kz-outline.json", JSON.stringify({
  width: Math.ceil((88 - 46) * k * 30), height: Math.ceil((56 - 40) * 30), path,
  cities: Object.entries(cities).map(([name, c]) => ({ name, x: +project(c)[0].toFixed(1), y: +project(c)[1].toFixed(1) })),
}));
