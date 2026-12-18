"use client";

import { useEffect } from "react";

export function PrintCountyReport() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const prepare = () => {
      opened = Array.from(document.querySelectorAll<HTMLDetailsElement>(".county-report details:not([open])"));
      opened.forEach((detail) => { detail.open = true; });
    };
    const restore = () => {
      opened.forEach((detail) => { detail.open = false; });
      opened = [];
    };
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", restore);
    return () => {
      restore();
      window.removeEventListener("beforeprint", prepare);
      window.removeEventListener("afterprint", restore);
    };
  }, []);

  return (
    <div className="county-print-controls mt-4">
      <button
        type="button"
        onClick={() => window.print()}
        className="min-h-11 rounded-md bg-river px-4 py-2 text-sm font-semibold text-white hover:bg-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-river"
      >
        Print county report
      </button>
      <p className="mt-2 text-xs text-ink/70">Print or save as PDF. For best results, use Letter portrait, 100% scale, and turn off browser headers and footers.</p>
    </div>
  );
}
