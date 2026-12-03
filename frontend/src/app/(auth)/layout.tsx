import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative grid min-h-screen place-items-center px-4 py-10">
      <div className="absolute right-4 top-4"><ThemeToggle /></div>
      <div className="fade-in w-full max-w-sm">
        <Link href="/" className="mb-6 flex justify-center"><Logo /></Link>
        <div className="rounded-lg border border-line bg-card p-6">{children}</div>
      </div>
    </main>
  );
}
