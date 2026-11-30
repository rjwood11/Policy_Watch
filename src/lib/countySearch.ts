export function normalizeCountyQuery(value: string) {
  return value.toLowerCase().replace(/\bcounty\b/g, "").replace(/[^a-z0-9]/g, "");
}

export function matchesCounty(name: string, query: string) {
  return normalizeCountyQuery(name).includes(normalizeCountyQuery(query));
}
