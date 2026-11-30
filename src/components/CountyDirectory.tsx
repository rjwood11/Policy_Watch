"use client";

import { useId, useState } from "react";
import { CountyList } from "@/components/CountyList";
import type { CountyIndexRecord } from "@/lib/data";
import { matchesCounty } from "@/lib/countySearch";

export function CountyDirectory({ counties }: { counties: CountyIndexRecord[] }) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const id = useId();
  const results = counties.filter((county) => matchesCounty(county.name, query) && (!region || county.region === region));

  return (
    <section aria-labelledby="county-directory-title" className="space-y-4">
      <div className="card p-4 sm:p-6">
        <h2 id="county-directory-title" className="text-xl font-semibold">Find a county</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <div>
            <label htmlFor={`${id}-search`} className="block text-sm font-medium">County name</label>
            <input id={`${id}-search`} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search all 95 counties" autoComplete="off" className="mt-1 min-h-11 w-full rounded-md border border-ink/20 bg-sand px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-river" />
          </div>
          <div>
            <label htmlFor={`${id}-region`} className="block text-sm font-medium">Region</label>
            <select id={`${id}-region`} value={region} onChange={(event) => setRegion(event.target.value)} className="mt-1 min-h-11 w-full rounded-md border border-ink/20 bg-sand px-3 py-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-river">
              <option value="">All regions</option>
              {["West Tennessee", "Middle Tennessee", "East Tennessee"].map((name) => <option key={name}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-ink/70">{results.length} of {counties.length} counties</p>
          {query || region ? <button type="button" onClick={() => { setQuery(""); setRegion(""); }} className="min-h-11 rounded-md px-3 text-sm font-semibold text-river underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-river">Clear filters</button> : null}
        </div>
      </div>
      {results.length ? <CountyList counties={results} compactMobile /> : <p className="card p-5 text-sm text-ink/75">No counties match these filters. Try another name or choose All regions.</p>}
    </section>
  );
}
