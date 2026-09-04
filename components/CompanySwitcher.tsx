"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, CheckIcon } from "./icons";

export interface CompanyOption {
  id: string;
  name: string;
  initials: string;
  deep: string;
  accent: string;
}

export default function CompanySwitcher({
  current,
  companies,
  onSelect,
}: {
  current: string;
  companies: CompanyOption[];
  onSelect: (company: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const active = companies.find((c) => c.id === current);
  const label = active ? active.name : "All companies";
  const initials = active ? active.initials : "ALL";
  const deep = active ? active.deep : "var(--deep)";
  const accent = active ? active.accent : "var(--muted)";

  function pick(id: string) {
    setOpen(false);
    startTransition(async () => {
      await onSelect(id);
      router.refresh();
    });
  }

  return (
    <div className="co-switcher" ref={rootRef}>
      <button
        type="button"
        className="co-switcher-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        disabled={pending}
      >
        <span className="co-switcher-badge" style={{ background: deep, color: accent }}>
          {initials}
        </span>
        <span className="co-switcher-label">{label}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div className="co-switcher-panel" role="listbox">
          <button
            type="button"
            className="co-switcher-item"
            role="option"
            aria-selected={current === "all"}
            onClick={() => pick("all")}
          >
            <span className="co-switcher-badge co-switcher-badge-sm" style={{ background: "var(--muted)", color: "#fff" }}>
              ALL
            </span>
            <span>All companies</span>
            {current === "all" && <CheckIcon />}
          </button>
          {companies.map((c) => (
            <button
              type="button"
              key={c.id}
              className="co-switcher-item"
              role="option"
              aria-selected={current === c.id}
              onClick={() => pick(c.id)}
            >
              <span className="co-switcher-badge co-switcher-badge-sm" style={{ background: c.deep, color: c.accent }}>
                {c.initials}
              </span>
              <span>{c.name}</span>
              {current === c.id && <CheckIcon />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
