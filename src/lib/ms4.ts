import type { FeatureCollection } from "geojson";

export const MS4_SOURCE_URL = "https://tdec-division-of-water-tdec.hub.arcgis.com/datasets/ms4-areas/about";
export const MS4_SERVICE_URL = "https://services5.arcgis.com/bPacKTm9cauMXVfn/ArcGIS/rest/services/MS4_Areas/FeatureServer/0";

async function arcGisJson(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, cache: "no-store" });
  if (!response.ok) throw new Error(`TDEC MS4 request failed (${response.status})`);
  const payload = await response.json();
  if (payload.error) throw new Error("TDEC MS4 service returned an error");
  return payload;
}

/** Query the actual county polygon, rather than surrounding counties in its bounds. */
export async function loadMs4Areas(county: FeatureCollection, signal: AbortSignal) {
  const rings = county.features.flatMap(({ geometry }) => {
    if (geometry?.type === "Polygon") return geometry.coordinates;
    if (geometry?.type === "MultiPolygon") return geometry.coordinates.flat();
    return [];
  });
  if (!rings.length) throw new Error("County boundary is unavailable");

  const metadataRequest = arcGisJson(`${MS4_SERVICE_URL}?f=json`, { signal }).catch(() => null);
  const features: FeatureCollection["features"] = [];
  const pageSize = 1000;
  for (let page = 0; page < 20; page += 1) {
    const body = new URLSearchParams({
      f: "geojson", where: "1=1",
      outFields: "OBJECTID,NAME,PERMIT_NUM,LASTUPDATE,VERIFIED,QLP,LAST_EDITED_DATE",
      returnGeometry: "true", outSR: "4326", inSR: "4326",
      geometry: JSON.stringify({ rings, spatialReference: { wkid: 4326 } }),
      geometryType: "esriGeometryPolygon", spatialRel: "esriSpatialRelIntersects",
      orderByFields: "OBJECTID", resultOffset: String(features.length), resultRecordCount: String(pageSize)
    });
    const payload = await arcGisJson(`${MS4_SERVICE_URL}/query`, { method: "POST", body, signal });
    if (payload.type !== "FeatureCollection" || !Array.isArray(payload.features)) {
      throw new Error("Invalid TDEC MS4 response");
    }
    features.push(...payload.features);
    const truncated = payload.exceededTransferLimit ?? payload.properties?.exceededTransferLimit;
    if (!truncated && payload.features.length < pageSize) {
      const metadata = await metadataRequest;
      const edited = metadata?.editingInfo?.dataLastEditDate ?? metadata?.editingInfo?.lastEditDate;
      const lastEdited = typeof edited === "number" && Number.isFinite(edited) ? edited : undefined;
      return { collection: { type: "FeatureCollection", features } as FeatureCollection, lastEdited };
    }
    if (payload.features.length === 0) throw new Error("Incomplete TDEC MS4 response");
  }
  throw new Error("TDEC MS4 result limit exceeded");
}
