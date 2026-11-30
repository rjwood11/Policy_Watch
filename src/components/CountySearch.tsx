"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import type { CountyIndexRecord } from "@/lib/data";
import { matchesCounty, normalizeCountyQuery } from "@/lib/countySearch";

export function CountySearch({ counties }: { counties: CountyIndexRecord[] }) {
  const [query, setQuery] = useState("");
  const id = useId();
  const router = useRouter();
  const hasQuery = Boolean(normalizeCountyQuery(query));
  const matches = hasQuery ? counties.filter((county) => matchesCounty(county.name, query)) : [];
  const results = matches.slice(0, 8);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const exact = matches.find((county) => normalizeCountyQuery(county.name) === normalizeCountyQuery(query));
    const county = exact ?? (matches.length === 1 ? matches[0] : undefined);
    if (county) router.push(`/counties/${county.slug}`);
  }

  return (
    <form role="search" aria-label="Find a Tennessee county" onSubmit={submit}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">Find your county</label>
      <input
        id={id} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="Search Tennessee counties" autoComplete="off" enterKeyHint="search"
        aria-describedby={`${id}-hint`}
        className="mt-2 min-h-11 w-full rounded-md border border-ink/20 bg-sand px-3 py-2 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-river"
      />
      <p id={`${id}-hint`} role="status" className="mt-2 text-xs leading-5 text-ink/65">
        {hasQuery ? matches.length ? `${matches.length} matching ${matches.length === 1 ? "county" : "counties"}. Select a county below.` : "No counties match. Try another name." : "Type a county name, then select its page. You can also tap the map below."}
      </p>
      {results.length ? (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {results.map((county) => (
            <li key={county.slug}>
              <Link href={`/counties/${county.slug}`} className="flex min-h-11 items-center justify-between gap-2 rounded-md border border-ink/10 bg-white px-3 py-2 text-sm text-ink no-underline hover:bg-sand focus-visible:outline focus-visible:outline-2 focus-visible:outline-river">
                <span>{county.name} County</span><span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {matches.length > results.length ? <p className="mt-2 text-xs text-ink/65">Showing the first 8 matches. Keep typing to narrow your search.</p> : null}
    </form>
  );
}
