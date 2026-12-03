import { ArrowRight, Atom, BarChart3, Database, FileText, FlaskConical, Leaf, Map, ShieldCheck, Sigma, TriangleAlert, Waypoints } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import kz from "@/lib/kz-outline.json";

const SECTIONS = [["about", "О платформе"], ["problem", "Проблема"], ["method", "Методология"], ["geo", "География"], ["features", "Возможности"], ["why", "Преимущества"]];
const FEATURES = [
  [Database, "Каталог техногенных объектов", "Химические анализы с источником, датой и статусом верификации. Импорт и экспорт CSV."],
  [Atom, "Сценарный симулятор", "Четыре сценария с материальным балансом по каждому элементу и явными предположениями."],
  [TriangleAlert, "Экологический скрининг", "Раздельная оценка Pb, Zn, Cd, As, Cu и отдельный модуль риска мобилизации мышьяка."],
  [Map, "Геопространственный обзор", "Объекты на карте Казахстана с категориями скринингового риска."],
  [BarChart3, "Аналитика", "Концентрации, сценарии и динамика расчётов — строятся только по данным базы."],
  [FileText, "Научные отчёты", "PDF и CSV с методологией, неопределённостью, ограничениями и версией модели."],
] as const;
const METHODS = [
  [FlaskConical, "Биовыщелачивание", "Окисление Fe²⁺ и восстановленной серы ацидофилами (Acidithiobacillus ferrooxidans) может способствовать растворению части сульфидных минералов."],
  [Waypoints, "Микоремедиация", "Биосорбция, биоаккумуляция и иммобилизация. Металл не уничтожается — меняется его подвижность."],
  [Leaf, "Фиторемедиация", "Различаются фитоэкстракция, фитостабилизация и ризофильтрация. Стабилизация не равна удалению."],
  [Sigma, "Моделирование", "X(t) = 1 − exp(−k·t) для доступной фазы. Без калибровки — только диапазон и пометка об иллюстративности."],
] as const;

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 border-t border-line py-16">
      <div className="mx-auto max-w-6xl px-5">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        {lead && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{lead}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5">
          <Logo />
          <nav className="hidden gap-5 text-sm text-muted lg:flex">{SECTIONS.map(([id, name]) => <a key={id} href={`#${id}`} className="hover:text-fg">{name}</a>)}</nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/login" className="rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-accent-fg hover:brightness-110">Войти</Link>
          </div>
        </div>
      </header>

      <div className="relative isolate">
        <Image src="/images/tailings.jpg" alt="Хвостохранилище горнодобывающего предприятия (иллюстративная фотография, Монтана, США)" fill priority sizes="100vw" className="-z-10 object-cover" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(11,18,32,0.95)_0%,rgba(11,18,32,0.82)_45%,rgba(11,18,32,0.35)_100%)]" />
        <div className="mx-auto max-w-6xl px-5 py-24 text-[#e8eef5] sm:py-32">
          <p className="text-xs uppercase tracking-[0.2em] text-[#39bfa0]">Kazakhstan BioGeo Environmental Intelligence Platform</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">MycoMine KZ</h1>
          <p className="mt-2 text-xl text-[#e8eef5]">BioGeo Intelligence for Sustainable Mining.</p>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#b9c6d8]">Интеллектуальная платформа научной оценки потенциала биоремедиации техногенных отходов Казахстана.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login" className="inline-flex items-center gap-2 rounded-md bg-[#39bfa0] px-4 py-2.5 text-sm font-medium text-[#06201a] hover:brightness-110">Вход в систему <ArrowRight className="size-4" /></Link>
            <a href="#method" className="rounded-md border border-white/30 px-4 py-2.5 text-sm hover:bg-white/10">Научная методология</a>
          </div>
        </div>
        <p className="absolute bottom-1.5 right-3 text-[10px] text-white/70">
          Фото: James St. John, <a className="underline" href="https://commons.wikimedia.org/wiki/File:Yankee_Doodle_Tailings_Pond_(Butte,_Montana,_USA)_16.jpg" rel="noreferrer" target="_blank">Wikimedia Commons</a>, CC BY 2.0. Монтана, США — не объект платформы.
        </p>
      </div>

      <Section id="about" title="О платформе" lead="Цифровая исследовательская инфраструктура для предварительного скрининга, анализа и поддержки научных решений по техногенным отвалам и хвостохранилищам. Платформа не заменяет лабораторные исследования и не выдаёт юридических заключений.">
        <div className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
          {[["Данные", "Измеренные, расчётные и предположительные величины разделены и подписаны."], ["Расчёт", "Прозрачное вычислительное ядро с версией модели и контролем сохранения массы."], ["Решение", "Явный уровень уверенности и перечень недостающих лабораторных данных."]].map(([a, b]) => (
            <div key={a} className="bg-card p-5"><h3 className="text-sm font-semibold text-accent">{a}</h3><p className="mt-2 text-sm text-muted">{b}</p></div>
          ))}
        </div>
      </Section>

      <Section id="problem" title="Экологическая проблема" lead="Отходы добычи и переработки руд накапливаются десятилетиями и могут содержать сульфидные минералы и токсичные элементы. Их поведение зависит от конкретного объекта.">
        <div className="grid gap-4 md:grid-cols-3">
          {[["Кислый дренаж", "Окисление сульфидов может понижать pH вод и повышать подвижность металлов."], ["Пылевой и водный перенос", "Открытые поверхности отвалов подвержены эрозии и вымыванию."], ["Нереализованный ресурс", "Часть отходов содержит ценные металлы, но содержание в твёрдой фазе ещё не означает извлекаемость."]].map(([a, b]) => (
            <article key={a} className="rounded-lg border border-line bg-card p-5"><h3 className="text-sm font-semibold">{a}</h3><p className="mt-2 text-sm leading-relaxed text-muted">{b}</p></article>
          ))}
        </div>
      </Section>

      <Section id="method" title="Научная методология" lead="Четыре направления анализа. Модели намеренно консервативны: универсальные коэффициенты эффективности не используются.">
        <div className="grid gap-4 sm:grid-cols-2">
          {METHODS.map(([Icon, title, text]) => (
            <article key={title} className="flex gap-4 rounded-lg border border-line bg-card p-5">
              <Icon className="size-6 shrink-0 text-accent" aria-hidden />
              <div><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p></div>
            </article>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface p-4 text-center font-mono text-sm">M<sub>initial</sub> = M<sub>residual</sub> + M<sub>dissolved</sub> + M<sub>recovered</sub> + M<sub>unaccounted</sub></div>
      </Section>

      <Section id="geo" title="География исследований" lead="Фокусные горнопромышленные центры. Демонстрационные объекты в системе синтетические и не описывают реальные предприятия.">
        <div className="overflow-hidden rounded-lg border border-line bg-surface p-4">
          <svg viewBox={`-10 -10 ${kz.width + 20} ${kz.height + 20}`} className="w-full" role="img" aria-label="Контур Казахстана с городами исследований">
            <defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="var(--line)" strokeWidth="0.6" /></pattern></defs>
            <rect x="-10" y="-10" width={kz.width + 20} height={kz.height + 20} fill="url(#grid)" />
            <path d={kz.path} fill="var(--card)" stroke="var(--accent)" strokeWidth="1.4" />
            {kz.cities.map((c) => (
              <g key={c.name}>
                <circle cx={c.x} cy={c.y} r="11" fill="var(--info)" opacity="0.18" /><circle cx={c.x} cy={c.y} r="4" fill="var(--info)" />
                <text x={c.x + (c.name === "Усть-Каменогорск" || c.name === "Риддер" ? -9 : 9)} y={c.y + (c.name === "Риддер" ? -9 : c.name === "Усть-Каменогорск" ? 16 : 4)} textAnchor={c.name === "Усть-Каменогорск" || c.name === "Риддер" ? "end" : "start"} fill="var(--fg)" fontSize="15">{c.name}</text>
              </g>
            ))}
          </svg>
          <p className="mt-2 text-[11px] text-muted">Контур: Natural Earth (public domain).</p>
        </div>
      </Section>

      <Section id="features" title="Основные возможности">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([Icon, title, text]) => (
            <article key={title} className="rounded-lg border border-line bg-card p-5 transition-colors hover:border-line-strong">
              <Icon className="size-5 text-info" aria-hidden /><h3 className="mt-3 text-sm font-semibold">{title}</h3><p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
            </article>
          ))}
        </div>
      </Section>

      <Section id="why" title="Преимущества платформы">
        <ul className="grid gap-3 md:grid-cols-2">
          {["Научная честность: расчётная оценка никогда не подаётся как лабораторный результат.", "Нормативы не выдумываются: без загруженного источника скрининг идёт относительно опубликованного геохимического фона.", "Роли и права доступа, журнал аудита, пароли Argon2id.", "Воспроизводимость: входные параметры, версия модели и результаты сохраняются в базе."].map((text) => (
            <li key={text} className="flex gap-3 rounded-lg border border-line bg-card p-4 text-sm"><ShieldCheck className="size-5 shrink-0 text-accent" aria-hidden />{text}</li>
          ))}
        </ul>
      </Section>

      <Section id="login" title="Вход в систему" lead="Доступ к каталогу, симулятору и аналитике предоставляется зарегистрированным пользователям. Новые учётные записи получают роль наблюдателя.">
        <div className="flex flex-wrap gap-3">
          <Link href="/login" className="rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-fg hover:brightness-110">Войти</Link>
          <Link href="/register" className="rounded-md border border-line-strong px-4 py-2.5 text-sm hover:bg-raised">Создать учётную запись</Link>
        </div>
      </Section>
      <footer className="border-t border-line py-6 text-center text-xs text-muted">MycoMine KZ · исследовательский прототип (MVP). Не является официальным государственным реестром.</footer>
    </div>
  );
}
