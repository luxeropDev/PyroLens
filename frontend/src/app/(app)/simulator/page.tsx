import type { Metadata } from "next";
import { SimulatorView } from "@/components/views/simulator";

export const metadata: Metadata = { title: "Симулятор" };
export default function Page() { return <SimulatorView />; }
