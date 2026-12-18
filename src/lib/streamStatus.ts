import type { CountyRecord } from "@/lib/data";

export function streamStatusPercentages(miles: CountyRecord["streamMiles"]) {
  const percentage = (value: number) => miles.total > 0 ? (value / miles.total) * 100 : undefined;
  return {
    polluted: percentage(miles.impaired),
    good: percentage(miles.fullAttainment),
    threatened: percentage(miles.otherAssessed),
    unassessed: percentage(miles.notAssessed)
  };
}

export function formatStreamPercentage(value: number | undefined) {
  if (value === undefined) return "Unavailable";
  return value > 0 && value < 0.1 ? "<0.1%" : `${value.toFixed(1)}%`;
}
