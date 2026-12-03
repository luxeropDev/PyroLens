import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm, RegisterForm, safeNext } from "@/components/forms/auth-forms";
import { AnalyticsView } from "@/components/views/analytics";
import { DashboardView } from "@/components/views/dashboard";
import { SitesView } from "@/components/views/sites";
import { buildPayload, simulatorDefaults, simulatorSchema, SimulatorView } from "@/components/views/simulator";
import { toNumber } from "@/lib/schemas";
import fixtures from "./fixtures.json";

// Фикстуры сняты с реального backend на синтетическом демо-наборе.
const state = vi.hoisted(() => ({ role: "ANALYST" as "ANALYST" | "VIEWER" | null, signIn: vi.fn(), calls: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/components/site-map", () => ({ SiteMap: ({ features }: { features: unknown[] }) => <div>markers:{features.length}</div>, MapLegend: () => null }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: state.role ? { ...fixtures.user, role: state.role } : null, ready: true, signIn: state.signIn }),
  canWrite: (u: { role: string } | null) => u?.role === "ADMIN" || u?.role === "ANALYST",
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: vi.fn(async (path: string) => {
    state.calls.push(path);
    const [base] = path.split("?");
    const map: Record<string, unknown> = {
      "/analytics/overview": fixtures.overview, "/analytics/metals": fixtures.metals, "/analytics/risks": fixtures.risks,
      "/analytics/scenarios": fixtures.scenarios, "/sites": fixtures.sites, "/sites/geojson": fixtures.geo,
      "/simulations": fixtures.simulations, "/parameters": fixtures.parameters,
    };
    if (base.endsWith("/analyses")) return fixtures.analyses;
    if (!(base in map)) throw new Error("нет фикстуры " + path);
    return map[base];
  }),
}));

beforeEach(() => { state.role = "ANALYST"; state.calls = []; });

describe("Login", () => {
  it("валидирует поля и не отправляет пустую форму", async () => {
    state.role = null;
    render(<LoginForm />);
    await userEvent.click(screen.getByRole("button", { name: "Войти" }));
    expect(await screen.findByText("Введите корректный email")).toBeInTheDocument();
    expect(state.signIn).not.toHaveBeenCalled();
  });
  it("отправляет учётные данные", async () => {
    state.role = null;
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText("Email"), "a@example.com");
    await userEvent.type(screen.getByLabelText("Пароль"), "secret-pass-1");
    await userEvent.click(screen.getByRole("button", { name: "Войти" }));
    await waitFor(() => expect(state.signIn).toHaveBeenCalledWith("/auth/login", { email: "a@example.com", password: "secret-pass-1" }));
  });
  it("не допускает открытого перенаправления", () => {
    expect(safeNext("?next=/sites")).toBe("/sites");
    expect(safeNext("?next=//evil.example")).toBe("/dashboard");
    expect(safeNext("?next=https://evil.example")).toBe("/dashboard");
    expect(safeNext("?next=/%5Cevil.example")).toBe("/dashboard");
  });
});

describe("Register", () => {
  it("проверяет совпадение паролей", async () => {
    state.role = null;
    render(<RegisterForm />);
    await userEvent.type(screen.getByLabelText(/Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/Имя пользователя/), "tester");
    await userEvent.type(screen.getByLabelText(/^Пароль/), "Long-password-1");
    await userEvent.type(screen.getByLabelText(/Подтверждение/), "Long-password-2");
    await userEvent.click(screen.getByRole("button", { name: "Зарегистрироваться" }));
    expect(await screen.findByText("Пароли не совпадают")).toBeInTheDocument();
    expect(state.signIn).not.toHaveBeenCalled();
  });
});

describe("Dashboard", () => {
  it("показывает KPI из API", async () => {
    render(<DashboardView />);
    expect(await screen.findByText("Исследуемые объекты", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("DEMO / SYNTHETIC DATA")).toBeInTheDocument();
    expect(await screen.findByText(`markers:${fixtures.geo.features.length}`)).toBeInTheDocument();
    expect(state.calls).toContain("/analytics/overview");
  });
});

describe("Sites", () => {
  it("выводит каталог и действия аналитика", async () => {
    render(<SitesView />);
    expect(await screen.findByText(fixtures.sites.items[0].name)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Новый объект/ })).toBeInTheDocument();
  });
  it("не даёт наблюдателю создавать объекты", async () => {
    state.role = "VIEWER";
    render(<SitesView />);
    await screen.findByText(fixtures.sites.items[0].name);
    expect(screen.queryByRole("button", { name: /Новый объект/ })).not.toBeInTheDocument();
  });
});

describe("Simulator", () => {
  it("заполняет форму из последнего анализа объекта", async () => {
    render(<SimulatorView />);
    const site = fixtures.sites.items.find((s) => s.name.includes("Риддер-С1"))!;
    await userEvent.selectOptions(await screen.findByLabelText(/^Объект/), site.id);
    expect(screen.getByLabelText("Cu, mg/kg")).toHaveValue(String(site.latest_analysis!.cu_mg_kg));
    expect(screen.getByText(/Иллюстративная модель, не валидированная/)).toBeInTheDocument();
  });
  it("пустые поля передаются как null, а не ноль", () => {
    const body = buildPayload({ ...simulatorDefaults, site_id: "x", material_mass_t: "10", waste_type: "Хвосты" });
    expect(body.input.chemistry.Cu).toBeNull();
    expect(body.input.recovery_efficiency).toBeNull();
    expect(body.input.myco).toBeNull();
    expect(toNumber("2,5")).toBe(2.5);
  });
  it("отклоняет калибровку без источника и отрицательные концентрации", () => {
    const base = { ...simulatorDefaults, site_id: "x", material_mass_t: "10", waste_type: "Хвосты" };
    expect(simulatorSchema.safeParse(base).success).toBe(true);
    expect(simulatorSchema.safeParse({ ...base, kinetics_mode: "calibrated", k_low: "1", k_mid: "2", k_high: "3" }).success).toBe(false);
    expect(simulatorSchema.safeParse({ ...base, chemistry: { ...base.chemistry, Cu: "-1" } }).success).toBe(false);
  });
  it("закрыт для наблюдателя", async () => {
    state.role = "VIEWER";
    render(<SimulatorView />);
    expect(await screen.findByText(/не запускает симуляции/)).toBeInTheDocument();
  });
});

describe("Analytics", () => {
  it("перезапрашивает данные при смене фильтра", async () => {
    render(<AnalyticsView />);
    expect(await screen.findByText("Динамика симуляций")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getAllByRole("combobox")[1], "Zn");
    await waitFor(() => expect(state.calls).toContain("/analytics/scenarios?metal=Zn"));
  });
});
