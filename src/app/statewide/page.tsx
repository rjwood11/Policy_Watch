import type { Metadata } from "next";
import Link from "next/link";
import { StatewideMap } from "@/components/StatewideMap";
import { getCounty, getCountyIndex, getLastUpdated, getStateStreamMiles } from "@/lib/data";
import { formatStreamPercentage, streamStatusPercentages } from "@/lib/streamStatus";

export const metadata: Metadata = {
  title: "Tennessee Statewide Overview | Water Policy Watch",
  description: "Explore Tennessee water quality, utilities, stormwater permit areas, protected lands, permits, and environmental context on one interactive map."
};

export default function StatewidePage() {
  const counties = getCountyIndex().map(({ slug }) => getCounty(slug));
  const miles = getStateStreamMiles();
  const percentages = streamStatusPercentages(miles);
  const updated = getLastUpdated();
  const population = counties.reduce((sum, county) => sum + county.population, 0);
  const tractCount = counties.reduce((sum, county) => sum + county.stressSummary.water.tractCount, 0);
  const waterTracts = counties.reduce((sum, county) => sum + county.stressSummary.water.tracts, 0);
  const climateTracts = counties.reduce((sum, county) => sum + county.stressSummary.climate.tracts, 0);
  const climateTractCount = counties.reduce((sum, county) => sum + county.stressSummary.climate.tractCount, 0);
  const status = [
    { label: "Polluted", percent: percentages.polluted, miles: miles.impaired },
    { label: "Good", percent: percentages.good, miles: miles.fullAttainment },
    { label: "Threatened", percent: percentages.threatened, miles: miles.otherAssessed },
    { label: "Unassessed", percent: percentages.unassessed, miles: miles.notAssessed }
  ];
  const snapshot = [
    ["Counties covered", String(counties.length)],
    ["Population", population.toLocaleString()],
    ["Polluted stream miles", formatStreamPercentage(percentages.polluted)],
    ["Unassessed stream miles", formatStreamPercentage(percentages.unassessed)]
  ];

  return <div className="shell space-y-6 py-6 lg:py-10">
    <section className="card border-river/30 p-5 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-normal text-river">Tennessee</p>
      <h1 className="mt-2 text-3xl font-bold text-black sm:text-5xl">Statewide overview</h1>
      <p className="mt-4 max-w-3xl text-sm leading-7 text-ink/75">Explore water quality, stormwater, utilities, protected lands, and policy context across Tennessee. Turn layers on and off, zoom to a community, and click map features for details.</p>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href="/counties">Find a county report</Link>
        <Link href="/sources">Data sources and update dates</Link>
      </div>
    </section>

    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {snapshot.map(([label, value]) => <div key={label} className="card p-4 sm:p-5">
        <dt className="text-sm text-ink/65">{label}</dt>
        <dd className="mt-2 text-2xl font-semibold tabular-nums text-ink sm:text-3xl">{value}</dd>
      </div>)}
    </dl>

    <StatewideMap streamMiles={miles} echoUpdatedAt={updated["epa-echo-cwa"]} />

    <section className="grid gap-5 lg:grid-cols-2" aria-label="Statewide context">
      <article className="card p-5 sm:p-7">
        <p className="text-xs uppercase tracking-normal text-river">Water quality</p>
        <h2 className="mt-2 text-2xl font-semibold">Stream status across Tennessee</h2>
        <p className="mt-3 text-sm leading-6 text-ink/70">Share of mapped stream miles in the local 2026 assessment summaries.</p>
        <table className="mt-4 w-full text-left text-sm">
          <thead><tr className="border-b border-ink/15"><th scope="col" className="py-2">Status</th><th scope="col" className="py-2 text-right">% of stream miles</th></tr></thead>
          <tbody>{status.map((row) => <tr key={row.label} className="border-b border-ink/10"><th scope="row" className="py-3 font-medium">{row.label}</th><td className="py-3 text-right tabular-nums">{formatStreamPercentage(row.percent)}</td></tr>)}</tbody>
        </table>
        <p className="mt-4 text-xs leading-6 text-ink/65">Polluted means impaired; good means fully supporting. These percentages are weighted by mileage across all 95 county summaries. Shared boundary waters may contribute to multiple counties, so this is a county-based statewide comparison, not a separate statewide stream census. Rounded values may not total 100%.</p>
      </article>
      <article className="card p-5 sm:p-7">
        <p className="text-xs uppercase tracking-normal text-river">People and screening</p>
        <h2 className="mt-2 text-2xl font-semibold">Statewide community context</h2>
        <p className="mt-3 text-sm leading-7 text-ink/75">The county summaries cover {population.toLocaleString()} residents using ACS population estimates. Environmental justice screening adds context for comparing water and climate pressures.</p>
        <dl className="mt-5 space-y-4 text-sm">
          {([["Water stressed tracts", waterTracts, tractCount], ["Climate stressed tracts", climateTracts, climateTractCount]] as const).map(([label, count, total]) => <div key={label} className="rounded-md bg-sand p-4">
            <dt className="font-medium">{label}</dt>
            <dd className="mt-1 text-xl font-semibold">{formatStreamPercentage(total > 0 ? count / total * 100 : undefined)}</dd>
            <dd className="mt-1 text-xs text-ink/65">{count.toLocaleString()} of {total.toLocaleString()} census tracts</dd>
          </div>)}
        </dl>
        <p className="mt-4 text-xs leading-6 text-ink/65">Tract shares are weighted by tract counts across counties. Justice40 / CEJST screening indicators provide context, not a determination of individual risk, regulatory status, or community need. Screening snapshot: {updated.justice40}. County summaries rebuilt: {updated["county-pages"]}.</p>
        <Link href="/sources" className="mt-4 inline-block text-sm">Indicator sources and notes</Link>
      </article>
    </section>
  </div>;
}
