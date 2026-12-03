import type { Metadata } from "next";
import { AdminView } from "@/components/views/admin";

export const metadata: Metadata = { title: "Администрирование" };
export default function Page() { return <AdminView />; }
