"use client";

import { useId, useState, type ReactNode } from "react";

/** One copy of the content: expandable on phones, always visible on desktop. */
export function MobileDisclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-river lg:hidden"
      >
        <span>{title}</span>
        <span aria-hidden="true" className="shrink-0 text-lg text-river">{open ? "−" : "+"}</span>
      </button>
      <div id={id} className={`mobile-disclosure-content ${open ? "block" : "hidden lg:block"}`}>{children}</div>
    </>
  );
}
