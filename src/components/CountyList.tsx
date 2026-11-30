import Link from "next/link";
import type { CountyIndexRecord } from "@/lib/data";

export function CountyList({ counties, compactMobile = false }: { counties: CountyIndexRecord[]; compactMobile?: boolean }) {
  return (
    <div className={`grid ${compactMobile ? "gap-2 md:gap-4" : "gap-4"} md:grid-cols-2 xl:grid-cols-4`}>
      {counties.map((county) => (
        <Link
          key={county.slug}
          href={`/counties/${county.slug}`}
          className={`card ${compactMobile ? "p-3 md:p-5" : "p-5"} no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-river`}
        >
          <p className="text-xs uppercase tracking-normal text-river">{county.region}</p>
          <p className={`mt-3 ${compactMobile ? "hidden md:inline-flex" : "inline-flex"} rounded-full bg-gold/15 px-3 py-1 text-[11px] font-medium uppercase tracking-normal text-ink`}>
            {county.isFeatured ? "Featured page" : county.hasPage ? "County page live" : "Map only"}
          </p>
          <h3 className={`${compactMobile ? "mt-1 text-base md:mt-2 md:text-xl" : "mt-2 text-xl"} font-semibold text-ink`}>{county.name}<span className="sr-only"> County</span></h3>
          <p className={`mt-3 ${compactMobile ? "hidden md:block" : ""} text-sm leading-6 text-ink/75`}>{county.summary}</p>
        </Link>
      ))}
    </div>
  );
}
