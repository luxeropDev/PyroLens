"use client";
/** Единый набор базовых компонентов в духе shadcn/ui. */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { AlertTriangle, CircleAlert, CircleCheck, CircleHelp, FlaskConical, Inbox, Loader2, X } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { t } from "@/lib/i18n";
import type { RiskCategory } from "@/lib/types";

export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));

const buttonStyles = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:brightness-110",
        secondary: "border border-line-strong bg-surface hover:bg-raised",
        ghost: "hover:bg-raised text-muted hover:text-fg",
        danger: "border border-danger/50 text-danger hover:bg-danger/10",
      },
      size: { md: "h-9 px-3.5", sm: "h-8 px-2.5 text-xs", icon: "size-9" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonStyles> & { asChild?: boolean; busy?: boolean };
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild, busy, children, type = "button", disabled, ...props }, ref,
) {
  const classes = cn(buttonStyles({ variant, size }), className);
  if (asChild) return <Slot ref={ref} className={classes} {...props}>{children}</Slot>;
  return (
    <button ref={ref} type={type} className={classes} disabled={disabled || busy} {...props}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function Card({ title, subtitle, actions, children, className }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border border-line bg-card", className)}>
      {title && (
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1 block text-xs text-danger">{error}</span>
        : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

const tones = {
  neutral: "border-line-strong text-muted", ok: "border-ok/50 text-ok", warn: "border-warn/50 text-warn",
  danger: "border-danger/50 text-danger", info: "border-info/50 text-info",
};
export type Tone = keyof typeof tones;
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium", tones[tone])}>{children}</span>;
}
export const DemoBadge = () => <Badge tone="warn"><FlaskConical className="size-3" aria-hidden />{t.common.demo}</Badge>;

export const RISK: Record<RiskCategory, { tone: Tone; label: string; color: string; Icon: typeof CircleCheck }> = {
  low: { tone: "ok", label: "Низкий", color: "var(--ok)", Icon: CircleCheck },
  moderate: { tone: "warn", label: "Умеренный", color: "var(--warn)", Icon: AlertTriangle },
  elevated: { tone: "danger", label: "Повышенный", color: "var(--danger)", Icon: CircleAlert },
  insufficient: { tone: "neutral", label: "Недостаточно данных", color: "var(--muted)", Icon: CircleHelp },
};
export function RiskBadge({ category }: { category: RiskCategory }) {
  const { tone, label, Icon } = RISK[category];
  return <Badge tone={tone}><Icon className="size-3" aria-hidden />{label}</Badge>;
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-md bg-raised", className)} />;
export function PageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label={t.common.loading}>
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      <Skeleton className="h-72" />
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <Inbox className="size-7 text-muted" aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      {text && <p className="max-w-md text-xs text-muted">{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-danger/40 bg-danger/5 p-4 text-sm">
      <p className="whitespace-pre-line text-danger">{message}</p>
      {retry && <Button size="sm" className="mt-3" onClick={retry}>{t.common.retry}</Button>}
    </div>
  );
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "info" | "danger"; children: ReactNode }) {
  const styles = { warn: "border-warn/40 bg-warn/5", info: "border-info/40 bg-info/5", danger: "border-danger/40 bg-danger/5" };
  const color = { warn: "text-warn", info: "text-info", danger: "text-danger" };
  return (
    <div className={cn("flex gap-2.5 rounded-md border px-3 py-2.5 text-xs leading-relaxed", styles[tone])}>
      <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", color[tone])} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Modal({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1000] bg-black/60" />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("fade-in fixed left-1/2 top-1/2 z-[1001] max-h-[90vh] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-line-strong bg-card p-5 shadow-2xl", wide ? "max-w-3xl" : "max-w-md")}
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-1 text-xs text-muted">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close aria-label={t.common.close} className="cursor-pointer text-muted hover:text-fg"><X className="size-4" /></DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, text, onConfirm, busy }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; text: string; onConfirm: () => void; busy?: boolean }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} description={text}>
      <div className="flex justify-end gap-2">
        <Button onClick={() => onOpenChange(false)}>{t.common.cancel}</Button>
        <Button variant="danger" onClick={onConfirm} busy={busy}>{t.common.delete}</Button>
      </div>
    </Modal>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
      {items.map((item) => (
        <button key={item.value} role="tab" aria-selected={value === item.value} onClick={() => onChange(item.value)}
          className={cn("-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm transition-colors", value === item.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg")}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
