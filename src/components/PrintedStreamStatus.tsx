import type { CountyRecord } from "@/lib/data";
import { formatStreamPercentage, streamStatusPercentages } from "@/lib/streamStatus";

export function PrintedStreamStatus({ countyMiles, stateMiles }: {
  countyMiles: CountyRecord["streamMiles"];
  stateMiles: CountyRecord["streamMiles"];
}) {
  const county = streamStatusPercentages(countyMiles);
  const state = streamStatusPercentages(stateMiles);
  const categories = [
    ["polluted", "Polluted"], ["good", "Good"],
    ["threatened", "Threatened"], ["unassessed", "Unassessed"]
  ] as const;

  return (
    <div className="county-print-only printed-stream-status">
      <table>
        <caption>Stream status — % of mapped stream miles</caption>
        <thead><tr><th scope="col">Status</th><th scope="col">County</th><th scope="col">State average</th></tr></thead>
        <tbody>
          {categories.map(([key, label]) => (
            <tr key={key}><th scope="row">{label}</th><td>{formatStreamPercentage(county[key])}</td><td>{formatStreamPercentage(state[key])}</td></tr>
          ))}
        </tbody>
      </table>
      <p>Local 2026 assessment: polluted = impaired; good = fully supporting. County miles are clipped to county boundaries. State averages use mileage totals from all 95 counties; shared boundary waters may count in multiple counties. Rounding may affect totals.</p>
    </div>
  );
}
