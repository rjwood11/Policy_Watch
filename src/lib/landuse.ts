import { assetPath } from "@/lib/assetPath";

export type LandUseClass = {
  id: number;
  label: string;
  color: string;
  codes: number[];
  description: string;
};

export type CountyLandUse = {
  classCounts?: Record<string, number>;
  imageUrl: string;
  width: number;
  height: number;
  bounds: [number, number, number, number];
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
};

type LandUseManifest = {
  year: number;
  resolutionMeters: number;
  groundResolutionMeters: number;
  classes: LandUseClass[];
  counties: Record<string, CountyLandUse>;
};

/** Place the small county rasters by their geographic bounds on a common sampling grid. */
export async function loadStateLandUse(signal: AbortSignal): Promise<LoadedLandUse> {
  const response = await fetch(assetPath("/data/landuse/manifest.json"), { signal });
  if (!response.ok) throw new Error("Land-cover data unavailable");
  const manifest = await response.json() as LandUseManifest;
  const entries = Object.values(manifest.counties);
  if (!entries.length) throw new Error("No statewide land-cover data");
  const bounds: CountyLandUse["bounds"] = [
    Math.min(...entries.map((entry) => entry.bounds[0])), Math.min(...entries.map((entry) => entry.bounds[1])),
    Math.max(...entries.map((entry) => entry.bounds[2])), Math.max(...entries.map((entry) => entry.bounds[3]))
  ];
  const resolution = manifest.resolutionMeters;
  if (!(resolution > 0)) throw new Error("Invalid land-cover resolution");
  const width = Math.round((bounds[2] - bounds[0]) / resolution);
  const height = Math.round((bounds[3] - bounds[1]) / resolution);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not assemble statewide land cover");
  context.imageSmoothingEnabled = false;
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, entries.length) }, async () => {
    while (next < entries.length) {
      signal.throwIfAborted();
      const entry = entries[next++];
      const image = new Image();
      image.src = assetPath(entry.imageUrl);
      await image.decode();
      signal.throwIfAborted();
      if (image.naturalWidth !== entry.width || image.naturalHeight !== entry.height) throw new Error("Land-cover dimensions do not match metadata");
      context.drawImage(
        image,
        (entry.bounds[0] - bounds[0]) / resolution,
        (bounds[3] - entry.bounds[3]) / resolution,
        (entry.bounds[2] - entry.bounds[0]) / resolution,
        (entry.bounds[3] - entry.bounds[1]) / resolution
      );
    }
  }));
  const lon = (x: number) => x / 6378137 * 180 / Math.PI;
  const lat = (y: number) => (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI;
  const pixels = context.getImageData(0, 0, width, height).data;
  const classesByColor = new Map(manifest.classes.map((item) => [Number.parseInt(item.color.slice(1), 16), item]));
  const classCounts: Record<string, number> = {};
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (!pixels[offset + 3]) continue;
    const category = classesByColor.get((pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2]);
    if (category) classCounts[category.id] = (classCounts[category.id] ?? 0) + 1;
  }
  return {
    county: {
      width, height, bounds, classCounts, imageUrl: canvas.toDataURL("image/png"),
      coordinates: [[lon(bounds[0]), lat(bounds[3])], [lon(bounds[2]), lat(bounds[3])], [lon(bounds[2]), lat(bounds[1])], [lon(bounds[0]), lat(bounds[1])]]
    },
    year: manifest.year, resolution: manifest.groundResolutionMeters,
    pixels, classesByColor
  };
}

export type LoadedLandUse = {
  county: CountyLandUse;
  year: number;
  resolution: number;
  pixels: Uint8ClampedArray;
  classesByColor: Map<number, LandUseClass>;
};

export async function loadCountyLandUse(slug: string, signal: AbortSignal): Promise<LoadedLandUse> {
  const response = await fetch(assetPath("/data/landuse/manifest.json"), { signal });
  if (!response.ok) {
    throw new Error("Land-cover data unavailable");
  }
  const manifest = (await response.json()) as LandUseManifest;
  const entry = manifest.counties[slug];
  if (!entry) {
    throw new Error("No land-cover data for this county");
  }
  const county = { ...entry, imageUrl: assetPath(entry.imageUrl) };

  const image = new Image();
  image.src = county.imageUrl;
  await image.decode();
  signal.throwIfAborted();
  if (image.naturalWidth !== county.width || image.naturalHeight !== county.height) {
    throw new Error("Land-cover image dimensions do not match metadata");
  }
  const canvas = document.createElement("canvas");
  canvas.width = county.width;
  canvas.height = county.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("Could not read land-cover image");
  }
  context.drawImage(image, 0, 0);
  return {
    county,
    year: manifest.year,
    resolution: manifest.groundResolutionMeters,
    pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
    classesByColor: new Map(manifest.classes.map((item) => [Number.parseInt(item.color.slice(1), 16), item]))
  };
}

export function sampleLandUse(data: LoadedLandUse, longitude: number, latitude: number): LandUseClass | undefined {
  // The image and its sampling grid both use Web Mercator, matching MapLibre.
  const radius = 6378137;
  const x = radius * longitude * Math.PI / 180;
  const clampedLatitude = Math.max(-85.051129, Math.min(85.051129, latitude));
  const y = radius * Math.log(Math.tan(Math.PI / 4 + clampedLatitude * Math.PI / 360));
  const [west, south, east, north] = data.county.bounds;
  if (x < west || x >= east || y <= south || y > north) {
    return undefined;
  }
  const column = Math.floor((x - west) / (east - west) * data.county.width);
  const row = Math.floor((north - y) / (north - south) * data.county.height);
  const offset = (row * data.county.width + column) * 4;
  if (!data.pixels[offset + 3]) {
    return undefined;
  }
  const color = (data.pixels[offset] << 16) | (data.pixels[offset + 1] << 8) | data.pixels[offset + 2];
  return data.classesByColor.get(color);
}
