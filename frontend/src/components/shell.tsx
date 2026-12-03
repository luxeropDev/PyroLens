"use client";
import { BarChart3, Database, FileText, LayoutDashboard, LogOut, Map, Menu, Settings, UserRound, X, Atom } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { Button, cn, ErrorState, PageSkeleton } from "./ui";

const NAV = [
  { href: "/dashboard", label: t.nav.dashboard, Icon: LayoutDashboard },
  { href: "/sites", label: t.nav.sites, Icon: Database },
  { href: "/simulator", label: t.nav.simulator, Icon: Atom },
  { href: "/map", label: t.nav.map, Icon: Map },
  { href: "/analytics", label: t.nav.analytics, Icon: BarChart3 },
  { href: "/reports", label: t.nav.reports, Icon: FileText },
  { href: "/admin", label: t.nav.admin, Icon: Settings, admin: true },
];
const CRUMBS: Record<string, string> = { dashboard: t.nav.dashboard, sites: t.nav.sites, simulator: t.nav.simulator, simulations: "Симуляции", map: t.nav.map, analytics: t.nav.analytics, reports: t.nav.reports, admin: t.nav.admin, profile: t.nav.profile };

function Breadcrumbs({ path }: { path: string }) {
  const parts = path.split("/").filter(Boolean);
  return (
    <nav aria-label="Breadcrumbs" className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
      <span className="hidden sm:inline">MycoMine KZ</span>
      {parts.map((part, i) => {
        const label = CRUMBS[part] ?? "Карточка";
        const href = part === "simulations" ? "/simulator" : "/" + parts.slice(0, i + 1).join("/");
        return (
          <span key={href + i} className="flex items-center gap-1.5">
            <span aria-hidden className={i === 0 ? "hidden sm:inline" : ""}>/</span>
            {i === parts.length - 1 ? <span aria-current="page" className="text-fg">{label}</span> : <Link href={href} className="hover:text-fg">{label}</Link>}
          </span>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, ready, offline, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const leaving = useRef(false);

  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    if (ready && !user && !offline) router.replace(leaving.current ? "/login" : `/login?next=${encodeURIComponent(path)}`);
  }, [ready, user, offline, router, path]);

  if (offline) return <div className="mx-auto max-w-md p-10"><ErrorState message="Не удаётся связаться с сервером API." retry={() => window.location.reload()} /></div>;
  if (!ready || !user) return <div className="mx-auto max-w-5xl p-8"><PageSkeleton /></div>;

  const items = NAV.filter((item) => !item.admin || user.role === "ADMIN");
  return (
    <div className="min-h-screen lg:pl-56">
      {menu && <div className="fixed inset-0 z-[900] bg-black/50 lg:hidden" onClick={() => setMenu(false)} />}
      <aside className={cn("fixed inset-y-0 left-0 z-[901] flex w-56 flex-col border-r border-line bg-surface transition-transform lg:translate-x-0", menu ? "translate-x-0" : "-translate-x-full max-lg:invisible")}>
        <div className="flex h-14 items-center justify-between border-b border-line px-4">
          <Link href="/dashboard"><Logo /></Link>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenu(false)} aria-label="Закрыть меню"><X className="size-4" /></Button>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {items.map(({ href, label, Icon }) => {
            const active = path === href || path.startsWith(href + "/") || (href === "/simulator" && path.startsWith("/simulations"));
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn("flex items-center gap-2.5 rounded-md border-l-2 px-3 py-2 text-sm transition-colors", active ? "border-accent bg-raised text-fg" : "border-transparent text-muted hover:bg-raised hover:text-fg")}>
                <Icon className="size-4" aria-hidden />{label}
              </Link>
            );
          })}
        </nav>
        <p className="border-t border-line p-3 text-[10px] leading-relaxed text-muted">Предварительный научный скрининг. Расчёты не заменяют лабораторные исследования.</p>
      </aside>
      <header className="sticky top-0 z-[800] flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenu(true)} aria-label="Меню"><Menu className="size-4" /></Button>
          <Breadcrumbs path={path} />
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link href="/profile" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-raised">
            <UserRound className="size-4 text-muted" aria-hidden />
            <span className="hidden leading-tight sm:block"><span className="block text-xs font-medium">{user.username}</span><span className="block text-[10px] text-muted">{t.roles[user.role]}</span></span>
          </Link>
          <Button variant="ghost" size="icon" aria-label={t.nav.logout} onClick={async () => { leaving.current = true; await signOut(); router.replace("/login"); }}><LogOut className="size-4" /></Button>
        </div>
      </header>
      <main key={path} className="fade-in mx-auto max-w-[1400px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
