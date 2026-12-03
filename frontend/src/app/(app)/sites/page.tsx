import type { Metadata } from "next";
import { SitesView } from "@/components/views/sites";

export const metadata: Metadata = { title: "Объекты" };
export default function Page() { return <SitesView />; }
