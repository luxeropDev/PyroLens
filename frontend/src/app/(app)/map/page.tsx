import type { Metadata } from "next";
import { MapView } from "@/components/views/map";

export const metadata: Metadata = { title: "Карта" };
export default function Page() { return <MapView />; }
