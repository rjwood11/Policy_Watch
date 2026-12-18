"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

const links = [
  ["/", "Home"], ["/statewide", "Statewide"], ["/counties", "Counties"], ["/rankings", "Rankings"],
  ["/sources", "Data sources"], ["/glossary", "Glossary"]
];

export function SiteHeader({ credit }: { credit: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);

  return (
    <header
      className="border-b border-ink/10 bg-white/95"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          menuRef.current?.focus();
        }
      }}
    >
      <div className="shell flex flex-wrap items-center justify-between gap-x-3 py-2 lg:flex-nowrap lg:gap-6 lg:py-4">
        <Link href="/" onClick={() => setOpen(false)} aria-label="PolicyWatch home" className="flex min-h-11 min-w-0 items-center gap-2 text-ink no-underline lg:gap-3">
          <span aria-hidden="true" className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md bg-river lg:h-10 lg:w-10">
            <span className="absolute left-0 top-2 h-1.5 w-full bg-gold" />
            <span className="absolute bottom-2 left-0 h-1.5 w-full bg-white/35" />
          </span>
          <span>
            <span className="block text-lg font-semibold leading-6">PolicyWatch</span>
            <span className="block text-[11px] leading-4 text-ink/65 lg:hidden">Harpeth Conservancy</span>
            <span className="hidden text-xs uppercase tracking-normal text-ink/55 lg:block">Tennessee water and policy context</span>
          </span>
        </Link>
        <button
          ref={menuRef}
          type="button"
          aria-expanded={open}
          aria-controls="primary-navigation"
          onClick={() => setOpen((current) => !current)}
          className="min-h-11 rounded-md border border-ink/15 px-3 text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-river lg:hidden"
        >
          {open ? "Close menu" : "Menu"}
        </button>
        <div className={`${open ? "flex" : "hidden"} w-full flex-col gap-3 pb-2 lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-6 lg:pb-0`}>
          <nav id="primary-navigation" aria-label="Primary navigation" className="flex flex-col gap-1 border-t border-ink/10 pt-2 text-sm font-medium lg:flex-row lg:flex-wrap lg:gap-3 lg:border-0 lg:pt-0">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-md px-2 text-ink/75 no-underline hover:bg-sand hover:text-river focus-visible:outline focus-visible:outline-2 focus-visible:outline-river">{label}</Link>
            ))}
          </nav>
          <div className="hidden lg:block">{credit}</div>
        </div>
      </div>
    </header>
  );
}
