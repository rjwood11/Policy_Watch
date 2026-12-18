import type { FeatureCollection } from "geojson";
import type { CountyMapRecord } from "@/lib/data";

export const STATEWIDE_LAYERS = ["impaired", "permits", "echo", "districts", "utilities", "protected", "landfills", "superfund", "wastewater", "watershed"] as const;
export type StatewideLayer = typeof STATEWIDE_LAYERS[number];
export type StatewideLayerData = {
  map?: Partial<CountyMapRecord>;
  collection?: FeatureCollection;
};
