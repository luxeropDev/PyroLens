import type { Metadata } from "next";
import { LoginForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Вход в систему" };

export default function Page() {
  return (<><h1 className="mb-4 text-lg font-semibold">Вход в систему</h1><LoginForm /></>);
}
