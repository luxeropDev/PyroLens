import type { Metadata } from "next";
import { ResetForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Восстановление доступа" };

export default function Page() {
  return (<><h1 className="mb-4 text-lg font-semibold">Восстановление доступа</h1><ResetForm /></>);
}
