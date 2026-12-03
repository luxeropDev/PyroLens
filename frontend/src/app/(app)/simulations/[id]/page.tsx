import type { Metadata } from "next";
import { SimulationResultView } from "@/components/views/simulation-result";

export const metadata: Metadata = { title: "Результаты симуляции" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SimulationResultView id={encodeURIComponent((await params).id)} />;
}
