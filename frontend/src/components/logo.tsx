export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <path d="M16 2 28.5 9v14L16 30 3.5 23V9Z" fill="none" stroke="var(--accent)" strokeWidth="1.8" />
        <path d="M7.5 21.5 13 13l4 5 3-3.5 4.5 7" fill="none" stroke="var(--info)" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="16" cy="8.5" r="1.8" fill="var(--accent)" />
      </svg>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight">MycoMine <span className="text-accent">KZ</span></span>
        {!compact && <span className="block text-[10px] uppercase tracking-[0.12em] text-muted">BioGeo Intelligence</span>}
      </span>
    </span>
  );
}
