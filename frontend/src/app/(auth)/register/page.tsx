import type { Metadata } from "next";
import { RegisterForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Регистрация" };

export default function Page() {
  return (<><h1 className="mb-4 text-lg font-semibold">Регистрация</h1><RegisterForm /></>);
}
