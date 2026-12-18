import type { FeatureCollection } from "geojson";
import { assetPath } from "@/lib/assetPath";

export const MS4_SOURCE_URL = "https://tdec-division-of-water-tdec.hub.arcgis.com/datasets/ms4-areas/about";

type CachedMs4 = FeatureCollection & { scope: string; retrievedAt: string; sourceLastEdited?: number };

export async function loadMs4Areas(slug: string, signal: AbortSignal) {
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(slug)) throw new Error("Invalid MS4 area");
  const url = slug === "tennessee" ? "/data/layers/ms4-areas.geojson" : `/data/ms4/${slug}.geojson`;
  const response = await fetch(assetPath(url), { signal });
  if (!response.ok) throw new Error("Saved MS4 data unavailable");
  const payload = await response.json() as CachedMs4;
  if (payload.type !== "FeatureCollection" || !Array.isArray(payload.features) || payload.scope !== slug || !payload.retrievedAt) {
    throw new Error("Invalid saved MS4 data");
  }
  return { collection: payload as FeatureCollection, lastEdited: payload.sourceLastEdited, retrievedAt: payload.retrievedAt };
}
