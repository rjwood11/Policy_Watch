// Run after the static build: npm run check:statewide.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const counties = read("public/data/counties/index.json");
const exported = (layer) => read(`out/map-data/statewide/${layer}.json`);
const ms4 = read("out/data/layers/ms4-areas.geojson");
const ms4Ids = new Set(ms4.features.map((feature) => feature.properties.OBJECTID));
assert(ms4.features.length > 0 && ms4Ids.size === ms4.features.length, "Complete statewide MS4 cache needs unique area IDs");
assert.equal(ms4.scope, "tennessee");
for (const { slug } of counties) {
  const cached = read(`out/data/ms4/${slug}.geojson`);
  assert.equal(cached.scope, slug, "MS4 county cache must match its map");
  assert.equal(cached.retrievedAt, ms4.retrievedAt);
  assert.equal(new Set(cached.features.map((feature) => feature.properties.OBJECTID)).size, cached.features.length);
  assert(cached.features.every((feature) => ms4Ids.has(feature.properties.OBJECTID)), "County MS4 areas must come from the complete snapshot");
}
assert(fs.existsSync("out/statewide/index.html"), "Statewide page must have a directory index route");
assert.equal(exported("overview").county.features.length, counties.length);

const comparisons = [
  ["utilities", "waterUtilities", "pwsid"],
  ["protected", "protectedAreas", "padus_id"],
  ["landfills", "landfills", "landfill_id"],
  ["superfund", "superfundSites", "Site_EPA_ID"],
  ["wastewater", "decentralizedWastewater", "permit_number"]
];
const maps = counties.map(({ slug }) => read(`public/data/county-maps/${slug}.json`));
for (const [layer, field, id] of comparisons) {
  const expected = new Set(maps.flatMap((map) => map[field].features.map((feature) => String(feature.properties[id]))));
  const actual = exported(layer).map[field].features;
  assert.equal(actual.length, expected.size, `${layer}: one statewide feature per record`);
  assert.deepEqual(new Set(actual.map((feature) => String(feature.properties[id]))), expected, `${layer}: every source record retained`);
}
for (const [layer, filename, id] of [["permits", "tdec-permits", "PERMIT_NUMBER"], ["echo", "echo-violations", "echo_source_id"]]) {
  const expected = new Set(counties.flatMap(({ slug }) => read(`public/data/weekly/${slug}/${filename}.geojson`).features.map((feature) => feature.properties[id])));
  const actual = exported(layer).collection.features;
  assert.equal(actual.length, expected.size, `${layer}: deduplicated across all counties`);
  assert.deepEqual(new Set(actual.map((feature) => feature.properties[id])), expected);
}
const districts = exported("districts").map.districts;
assert.deepEqual(Object.fromEntries(Object.entries(districts).map(([key, value]) => [key, value.features.length])), { house: 99, senate: 33, congressional: 9 });
for (const value of Object.values(districts)) assert(value.features.every((feature) => feature.properties.district), "District popup identifiers must be present");
assert.equal(exported("watershed").map.watersheds.features.length, read("public/data/layers/huc8.geojson").features.length);
assert.equal(exported("impaired").map.impairment.features.length, new Set(maps.flatMap((map) => map.impairment.features.map((feature) => JSON.stringify(feature)))).size);

// Every static data response must be JSON in the export, not an extensionless API route.
for (const file of fs.readdirSync("out/map-data/statewide")) {
  assert.equal(path.extname(file), ".json", `Unexpected static data file: ${file}`);
}
console.log(`Statewide export verified: ${counties.length} counties, all local layers, complete record IDs, no duplicate facility or permit IDs.`);
