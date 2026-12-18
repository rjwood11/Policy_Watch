import fs from "node:fs";
import path from "node:path";
import polygonClipping, { type Polygon, type MultiPolygon } from "polygon-clipping";
import type { Feature, FeatureCollection } from "geojson";
import { getCountyIndex, getCountyMap, getLastUpdated, type CountyMapCollection, type CountyMapRecord } from "@/lib/data";
import type { StatewideLayer, StatewideLayerData } from "@/lib/statewideTypes";

const empty = (): CountyMapCollection => ({ type: "FeatureCollection", features: [] });
const cache = new Map<string, StatewideLayerData | CountyMapRecord>();
const root = path.join(process.cwd(), "public", "data");

function readCollection(file: string): FeatureCollection {
  const value = JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as FeatureCollection;
  if (value.type !== "FeatureCollection" || !Array.isArray(value.features)) throw new Error(`Invalid statewide source: ${file}`);
  return value;
}

function collection(features: Feature[]): CountyMapCollection {
  // Five decimal places are about one metre, finer than the prepared map geometry.
  const round = (value: unknown): unknown => Array.isArray(value) ? value.map(round) : typeof value === "number" ? Math.round(value * 1e5) / 1e5 : value;
  const compact = JSON.parse(JSON.stringify(features, (key, value) => key === "coordinates" ? round(value) : value));
  return { type: "FeatureCollection", features: compact } as CountyMapCollection;
}

/** A single feature per stable ID; union viewport fragments to avoid overlap and duplicate counts. */
function mergeFeatures(features: Feature[], id?: string): CountyMapCollection {
  const groups = new Map<string, Map<string, Feature>>();
  for (const feature of features) {
    if (!feature.geometry) continue;
    const identifier = id ? feature.properties?.[id] : undefined;
    const key = identifier != null && String(identifier).trim() !== "" ? String(identifier) : JSON.stringify(feature);
    const parts = groups.get(key) ?? new Map<string, Feature>();
    parts.set(JSON.stringify(feature.geometry), feature);
    groups.set(key, parts);
  }
  const merged: Feature[] = [];
  for (const parts of groups.values()) {
    const values = [...parts.values()];
    const first = values[0];
    if (values.length > 1 && (first.geometry.type === "Polygon" || first.geometry.type === "MultiPolygon")) {
      const geometries = values.map((feature) => {
        if (feature.geometry.type !== "Polygon" && feature.geometry.type !== "MultiPolygon") throw new Error("Mixed statewide geometry types");
        return feature.geometry.coordinates as Polygon | MultiPolygon;
      });
      const coordinates = polygonClipping.union(geometries[0], ...geometries.slice(1));
      merged.push({ ...first, geometry: { type: "MultiPolygon", coordinates } });
    } else {
      merged.push(first);
    }
  }
  return collection(merged);
}

export function getStatewideOverview(): CountyMapRecord {
  const cached = cache.get("overview");
  if (cached) return cached as CountyMapRecord;
  const updated = getLastUpdated();
  const overview: CountyMapRecord = {
    slug: "tennessee", name: "Tennessee", county: readCollection("layers/counties.geojson") as CountyMapCollection,
    rivers: empty(), impairment: empty(), roads: empty(), places: empty(), watersheds: empty(),
    waterUtilities: empty(), protectedAreas: empty(), landfills: empty(), superfundSites: empty(), superfundUpdatedAt: updated.superfund ?? "",
    decentralizedWastewater: empty(), decentralizedWastewaterUpdatedAt: updated["decentralized-wastewater"] ?? "",
    districts: { house: empty(), senate: empty(), congressional: empty() }
  };
  cache.set("overview", overview);
  return overview;
}

export function getStatewideLayer(layer: StatewideLayer): StatewideLayerData {
  const cached = cache.get(layer);
  if (cached) return cached as StatewideLayerData;
  let result: StatewideLayerData;
  if (layer === "districts") {
    const district = (name: string) => collection(readCollection(`layers/${name}-districts.geojson`).features.map((feature) => ({
      ...feature, properties: { ...feature.properties, district: String(feature.properties?.DISTRICT ?? "") }
    })));
    result = { map: { districts: { house: district("house"), senate: district("senate"), congressional: district("congressional") } } };
  } else if (layer === "watershed") {
    result = { map: { watersheds: readCollection("layers/huc8.geojson") as CountyMapCollection } };
  } else if (layer === "permits" || layer === "echo") {
    const filename = layer === "permits" ? "tdec-permits" : "echo-violations";
    const features = getCountyIndex().flatMap(({ slug }) => readCollection(`weekly/${slug}/${filename}.geojson`).features);
    result = { collection: mergeFeatures(features, layer === "permits" ? "PERMIT_NUMBER" : "echo_source_id") as FeatureCollection };
  } else {
    const field = ({ impaired: "impairment", utilities: "waterUtilities", protected: "protectedAreas", landfills: "landfills", superfund: "superfundSites", wastewater: "decentralizedWastewater" } as const)[layer];
    const id = ({ impaired: undefined, utilities: "pwsid", protected: "padus_id", landfills: "landfill_id", superfund: "Site_EPA_ID", wastewater: "permit_number" } as const)[layer];
    const features = getCountyIndex().flatMap(({ slug }) => (getCountyMap(slug)[field] as FeatureCollection).features);
    result = { map: { [field]: mergeFeatures(features, id) } };
  }
  cache.set(layer, result);
  return result;
}
