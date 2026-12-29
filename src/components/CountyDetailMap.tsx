"use client";

import { loadMs4Areas, MS4_SOURCE_URL } from "@/lib/ms4";
import { STATEWIDE_LAYERS, type StatewideLayerData } from "@/lib/statewideTypes";
import { streamStatusPercentages } from "@/lib/streamStatus";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MobileDisclosure } from "@/components/MobileDisclosure";
import { GlossaryText } from "@/components/GlossaryText";
import maplibregl, {
  type GeoJSONSource,
  type LngLatBoundsLike,
  type Map as MapLibreMap,
  type StyleSpecification
} from "maplibre-gl";
import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Geometry,
  Position
} from "geojson";
import type { CountyMapRecord, CountyRecord } from "@/lib/data";
import { loadCountyLandUse, loadStateLandUse, sampleLandUse, type LoadedLandUse, type LandUseClass } from "@/lib/landuse";
import { CountyMapLegend, type LayerKey, type LegendGroup } from "@/components/CountyMapLegend";
import { MapLayerDetails } from "@/components/MapLayerDetails";
import {
  TENNESSEE_LEGISLATORS,
  TENNESSEE_CONGRESSIONAL_ELECTION_WINNERS,
  tennesseeLegislatorUrl,
  tennesseeCongressionalResultUrl
} from "@/lib/tennesseeLegislators";
import { assetPath } from "@/lib/assetPath";

type Bounds = {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
};

type MapFilter = Parameters<MapLibreMap["setFilter"]>[1];

type AddressCandidate = {
  address: string;
  score: number;
  location: {
    x: number;
    y: number;
  };
  attributes?: Record<string, string | number | null>;
};

type GeocodeResponse = {
  candidates?: AddressCandidate[];
};

const EMPTY_COLLECTION: FeatureCollection = {
  type: "FeatureCollection",
  features: []
};

const EPA_ATTAINS_LINES_URL =
  "https://gispub.epa.gov/arcgis/rest/services/OW/ATTAINS_Assessment/MapServer/1/query";
const TDEC_PERMITS_URL =
  "https://tdeconline.tn.gov/arcgis/rest/services/DWR_Public/MapServer/1/query";
const ECHO_CWA_SERVICES_URL = "https://echodata.epa.gov/echo/cwa_rest_services";
const ATTAINS_CAUSE_FIELDS = [
  { key: "algal_growth", label: "Algal growth" },
  { key: "ammonia", label: "Ammonia" },
  { key: "biotoxins", label: "Biotoxins" },
  { key: "cause_unknown", label: "Cause unknown" },
  { key: "cause_unknown_fish_kills", label: "Cause unknown, fish kills" },
  { key: "cause_unknown_impaired_biota", label: "Cause unknown, impaired biota" },
  { key: "chlorine", label: "Chlorine" },
  { key: "dioxins", label: "Dioxins" },
  { key: "fish_consumption_advisory", label: "Fish consumption advisory" },
  { key: "flow_alterations", label: "Flow alterations" },
  { key: "habitat_alterations", label: "Habitat alterations" },
  { key: "hydrologic_alteration", label: "Hydrologic alteration" },
  { key: "mercury", label: "Mercury" },
  { key: "metals_other_than_mercury", label: "Metals other than mercury" },
  { key: "noxious_aquatic_plants", label: "Noxious aquatic plants" },
  { key: "nuisance_exotic_species", label: "Nuisance exotic species" },
  { key: "nuisance_native_species", label: "Nuisance native species" },
  { key: "nutrients", label: "Nutrients" },
  { key: "oil_and_grease", label: "Oil and grease" },
  { key: "oxygen_depletion", label: "Oxygen depletion" },
  { key: "other_cause", label: "Other cause" },
  { key: "pathogens", label: "Pathogens / bacteria" },
  { key: "pesticides", label: "Pesticides" },
  { key: "pfas", label: "PFAS" },
  { key: "ph_acidity_caustic_conditions", label: "pH / acidity" },
  { key: "polychlorinated_biphenyls_pcbs", label: "PCBs" },
  { key: "radiation", label: "Radiation" },
  { key: "solids_chlorides_sulfates", label: "Solids / chlorides / sulfates" },
  { key: "sediment", label: "Sediment" },
  { key: "taste_color_and_odor", label: "Taste, color, and odor" },
  { key: "temperature", label: "Temperature" },
  { key: "total_toxics", label: "Total toxics" },
  { key: "toxic_inorganics", label: "Toxic inorganics" },
  { key: "toxic_organics", label: "Toxic organics" },
  { key: "trash", label: "Trash" },
  { key: "turbidity", label: "Turbidity" }
];
const ECHO_RESPONSE_SET = 1000;
const ECHO_QUERY_COLUMNS = [
  1, // CWPName
  2, // SourceID
  9, // RegistryID
  24, // FacLat
  25, // FacLong
  46, // PermitName
  98, // CWPSNCStatus
  99, // CWPVioStatus
  100, // CWPSNCStatusDate
  101, // CWPQtrsWithNC
  102, // CWPViolStatus
  103, // CWPQtrsWithSNC
  192, // CWPSNCEventDesc
  195, // CWP13qtrsComplHistory
  204, // ViolFlag
  205, // CurrVioFlag
  215, // EffExceeds
  230 // VioLastYear
].join(",");
const TNMAP_LOCATOR_URL =
  "https://tnmap.tn.gov/arcgis/rest/services/LOCATORS/TN_COMPOSITE/GeocodeServer/findAddressCandidates";

const LAYER_GROUPS: Record<LayerKey, string[]> = {
  ms4: ["ms4-fill", "ms4-line", "ms4-hover-fill", "ms4-hover-line"],
  landuse: ["landuse-raster"],
  superfund: ["superfund-sites"],
  wastewater: ["decentralized-wastewater"],
  watershed: ["watershed-fill", "watershed-line", "watershed-hover-fill", "watershed-hover-line"],
  utilities: [
    "utility-fill",
    "utility-line",
    "utility-hit-fill",
    "utility-hover-fill",
    "utility-hover-line"
  ],
  protected: [
    "protected-area-fill",
    "protected-area-line",
    "protected-area-hit-fill",
    "protected-area-hover-fill",
    "protected-area-hover-line"
  ],
  landfills: ["landfill-inactive", "landfill-pending", "landfill-active", "landfill-hover"],
  districts: [
    "congressional-fill",
    "senate-fill",
    "house-fill",
    "congressional-line",
    "senate-line",
    "house-line",
    "congressional-hit-fill",
    "senate-hit-fill",
    "house-hit-fill",
    "congressional-hover-line",
    "senate-hover-line",
    "house-hover-line"
  ],
  impaired: ["epa-impairment-line"],
  permits: ["permit-active", "permit-pending"],
  echo: ["echo-current-violation", "echo-recent-violation"]
};

const INTERACTIVE_LAYERS = [
  "decentralized-wastewater",
  "superfund-sites",
  "echo-current-violation",
  "echo-recent-violation",
  "landfill-active",
  "landfill-pending",
  "landfill-inactive",
  "permit-active",
  "permit-pending",
  "epa-impairment-line",
  "protected-area-hit-fill",
  "ms4-fill",
  "utility-hit-fill",
  "house-hit-fill",
  "senate-hit-fill",
  "congressional-hit-fill",
  "watershed-fill"
];

const DISTRICT_HOVER_LAYERS = [
  "house-hit-fill",
  "senate-hit-fill",
  "congressional-hit-fill"
];

const HOVER_LAYERS = [
  ...DISTRICT_HOVER_LAYERS,
  "landfill-active",
  "landfill-pending",
  "landfill-inactive",
  "protected-area-hit-fill",
  "ms4-fill",
  "utility-hit-fill",
  "watershed-fill"
];

const MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "OpenStreetMap contributors"
    }
  },
  layers: [
    {
      id: "osm",
      type: "raster",
      source: "osm",
      paint: {
        "raster-opacity": 0.88
      }
    }
  ]
};

function featureCollection(collection?: FeatureCollection | null): FeatureCollection {
  return collection ?? EMPTY_COLLECTION;
}

function toFeatureCollection(value: unknown): FeatureCollection {
  if (
    value &&
    typeof value === "object" &&
    (value as FeatureCollection).type === "FeatureCollection" &&
    Array.isArray((value as FeatureCollection).features)
  ) {
    return value as FeatureCollection;
  }
  return EMPTY_COLLECTION;
}

function walkPositions(value: unknown, positions: Position[]) {
  if (!Array.isArray(value)) {
    return;
  }

  if (
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number"
  ) {
    positions.push(value as Position);
    return;
  }

  value.forEach((entry) => walkPositions(entry, positions));
}

function geometryPositions(geometry: Geometry | null | undefined) {
  const positions: Position[] = [];
  if (!geometry || geometry.type === "GeometryCollection") {
    if (geometry?.type === "GeometryCollection") {
      geometry.geometries.forEach((item) => {
        positions.push(...geometryPositions(item));
      });
    }
    return positions;
  }

  walkPositions(geometry.coordinates, positions);
  return positions;
}

function collectionBounds(collections: Array<FeatureCollection | null | undefined>): Bounds | null {
  const positions = collections.flatMap((collection) =>
    featureCollection(collection).features.flatMap((feature) => geometryPositions(feature.geometry))
  );

  if (positions.length === 0) {
    return null;
  }

  const lons = positions.map((position) => Number(position[0]));
  const lats = positions.map((position) => Number(position[1]));
  return {
    minLon: Math.min(...lons),
    minLat: Math.min(...lats),
    maxLon: Math.max(...lons),
    maxLat: Math.max(...lats)
  };
}

function paddedBounds(bounds: Bounds, ratio = 0.08): LngLatBoundsLike {
  const lonPadding = Math.max((bounds.maxLon - bounds.minLon) * ratio, 0.015);
  const latPadding = Math.max((bounds.maxLat - bounds.minLat) * ratio, 0.015);
  return [
    [bounds.minLon - lonPadding, bounds.minLat - latPadding],
    [bounds.maxLon + lonPadding, bounds.maxLat + latPadding]
  ];
}

function boundsEnvelope(bounds: Bounds) {
  return {
    xmin: bounds.minLon,
    ymin: bounds.minLat,
    xmax: bounds.maxLon,
    ymax: bounds.maxLat,
    spatialReference: { wkid: 4326 }
  };
}

function pointIsInBounds(lon: number, lat: number, bounds: Bounds) {
  return lon >= bounds.minLon && lon <= bounds.maxLon && lat >= bounds.minLat && lat <= bounds.maxLat;
}

function escapeSqlLiteral(value: string) {
  return value.replaceAll("'", "''");
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatArcGisDate(value: unknown) {
  if (typeof value !== "number") {
    return "";
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(new Date(value));
}

function epaStatus(properties: GeoJsonProperties | null | undefined) {
  if (properties?.isimpaired === "Y") {
    return "Polluted";
  }
  if (properties?.isthreatened === "Y") {
    return "Threatened";
  }
  if (properties?.isassessed === "Y") {
    return "Good";
  }
  return "Unassessed";
}

function permitStatus(properties: GeoJsonProperties | null | undefined) {
  const action = String(properties?.PERMITTING_ACTION ?? "");
  return action === "Active" ? "Active" : "Pending";
}

function propertyText(properties: GeoJsonProperties | null | undefined, key: string) {
  const value = properties?.[key];
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).trim();
}

function propertyNumber(properties: GeoJsonProperties | null | undefined, key: string) {
  const value = properties?.[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const parsed = Number.parseFloat(String(value ?? "").replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function propertyOptionalNumber(properties: GeoJsonProperties | null | undefined, key: string) {
  const value = properties?.[key];
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const parsed = Number.parseFloat(String(value).replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatLineCount(value: number | null) {
  return value === null ? "Not listed" : Math.round(value).toLocaleString();
}

function flagIsYes(value: unknown) {
  if (typeof value === "number") {
    return value > 0;
  }

  const text = String(value ?? "").trim().toLowerCase();
  return ["1", "y", "yes", "true"].includes(text);
}

function isCauseFlag(value: unknown) {
  const text = String(value ?? "").trim().toLowerCase();
  return text.length > 0 && !["0", "n", "no", "false", "not a cause"].includes(text);
}

function impairmentCauseLabels(properties: GeoJsonProperties | null | undefined) {
  const localCauses = propertyText(properties, "impairment_causes");
  if (localCauses) {
    return localCauses
      .split(";")
      .map((cause) => cause.trim())
      .filter(Boolean);
  }

  return ATTAINS_CAUSE_FIELDS
    .filter((field) => isCauseFlag(properties?.[field.key]))
    .map((field) => field.label);
}

function complianceHistory(properties: GeoJsonProperties | null | undefined) {
  return propertyText(properties, "CWP13qtrsComplHistory").replace(/\s/g, "");
}

function countComplianceViolations(history: string) {
  return [...history].filter((char) => char === "V" || char === "S").length;
}

function echoViolationCount(properties: GeoJsonProperties | null | undefined) {
  const reportedQuarters = propertyNumber(properties, "CWPQtrsWithNC");
  if (reportedQuarters > 0) {
    return reportedQuarters;
  }

  const historyCount = countComplianceViolations(complianceHistory(properties));
  if (historyCount > 0) {
    return historyCount;
  }

  return propertyNumber(properties, "EffExceeds");
}

function echoCurrentViolation(properties: GeoJsonProperties | null | undefined) {
  const status = propertyText(properties, "CWPViolStatus").toLowerCase();
  const cwpStatus = propertyText(properties, "CWPStatus").toLowerCase();
  return (
    flagIsYes(properties?.CurrVioFlag) ||
    status === "yes" ||
    (cwpStatus.length > 0 && !cwpStatus.includes("no violation"))
  );
}

function echoSignificantViolation(properties: GeoJsonProperties | null | undefined) {
  const status = `${propertyText(properties, "CWPStatus")} ${propertyText(properties, "CWPSNCStatus")}`.toLowerCase();
  return flagIsYes(properties?.CurrSvFlag) || status.includes("significant") || status.includes("snc");
}

function echoLatestViolationLabel(properties: GeoJsonProperties | null | undefined) {
  const currentStatus = propertyText(properties, "CWPStatus");
  const currentViolationStatus = propertyText(properties, "CWPViolStatus");
  const sncEvent = propertyText(properties, "CWPSNCEventDesc");
  const sncDate = propertyText(properties, "CWPSNCStatusDate");

  if (echoCurrentViolation(properties)) {
    if (sncEvent && sncDate) {
      return `${sncEvent} (${sncDate})`;
    }
    if (sncEvent) {
      return sncEvent;
    }
    if (currentStatus && !currentStatus.toLowerCase().includes("no violation")) {
      return currentStatus;
    }
    if (currentViolationStatus && currentViolationStatus.toLowerCase() !== "no") {
      return currentViolationStatus;
    }
    return "Current violation flagged by ECHO";
  }

  const history = complianceHistory(properties);
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const marker = history[index];
    if (marker !== "V" && marker !== "S") {
      continue;
    }

    const quartersAgo = history.length - index - 1;
    const kind = marker === "S" ? "Significant noncompliance" : "Violation";
    if (quartersAgo === 0) {
      return `${kind} in the most recent ECHO quarter`;
    }
    if (quartersAgo === 1) {
      return `${kind} 1 quarter ago`;
    }
    return `${kind} ${quartersAgo} quarters ago`;
  }

  if (flagIsYes(properties?.VioLastYear)) {
    return "Violation in the last 4 quarters";
  }
  if (flagIsYes(properties?.ViolFlag)) {
    return "Violation within the last 3 years";
  }

  return "Violation history reported by ECHO";
}

function echoDetailUrl(properties: GeoJsonProperties | null | undefined) {
  const registryId = propertyText(properties, "RegistryID");
  if (registryId) {
    return `https://echo.epa.gov/detailed-facility-report?fid=${encodeURIComponent(registryId)}`;
  }

  const sourceId = propertyText(properties, "SourceID");
  return sourceId
    ? `https://echo.epa.gov/facilities/facility-search/results?search=permit&keyword=${encodeURIComponent(sourceId)}`
    : "";
}

function echoFeatureDisplayName(properties: GeoJsonProperties | null | undefined) {
  return propertyText(properties, "CWPName") || propertyText(properties, "PermitName") || "ECHO permit";
}

function pointCoordinates(feature: Feature) {
  if (feature.geometry?.type !== "Point") {
    return null;
  }

  const [lon, lat] = feature.geometry.coordinates;
  if (typeof lon !== "number" || typeof lat !== "number") {
    return null;
  }

  return [lon, lat] as [number, number];
}

function normalizeEchoFeature(feature: Feature): Feature {
  const properties = feature.properties ?? {};
  const violationCount = echoViolationCount(properties);
  const currentViolation = echoCurrentViolation(properties);
  const significantViolation = echoSignificantViolation(properties);
  const latestViolation = echoLatestViolationLabel(properties);
  const sourceId = propertyText(properties, "SourceID");

  return {
    ...feature,
    properties: {
      ...properties,
      echo_source_id: sourceId,
      echo_display_name: echoFeatureDisplayName(properties),
      echo_violation_count: violationCount,
      echo_current_violation: currentViolation,
      echo_significant_violation: significantViolation,
      echo_latest_violation: latestViolation,
      echo_detail_url: echoDetailUrl(properties),
      echo_status_label: currentViolation ? "Current violation" : "Recent violation"
    }
  };
}

function normalizeEchoCollection(collection: FeatureCollection): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: collection.features
      .map(normalizeEchoFeature)
      .filter((feature) => pointCoordinates(feature) && propertyNumber(feature.properties, "echo_violation_count") > 0)
  };
}

function facilitiesToFeatureCollection(payload: unknown): FeatureCollection {
  const root = payload as {
    Results?: { Facilities?: Array<Record<string, unknown>> };
    Facilities?: Array<Record<string, unknown>>;
  };
  const facilities = root.Results?.Facilities ?? root.Facilities ?? [];

  return {
    type: "FeatureCollection",
    features: facilities.flatMap((facility): Feature[] => {
      const lon = Number.parseFloat(String(facility.FacLong ?? ""));
      const lat = Number.parseFloat(String(facility.FacLat ?? ""));
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
        return [];
      }

      return [
        {
          type: "Feature",
          properties: facility as GeoJsonProperties,
          geometry: {
            type: "Point",
            coordinates: [lon, lat]
          }
        }
      ];
    })
  };
}

function echoResults(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const results = (payload as { Results?: unknown }).Results;
  return results && typeof results === "object" ? (results as Record<string, unknown>) : null;
}

function echoErrorMessage(payload: unknown) {
  const results = echoResults(payload);
  const error = results?.Error;
  if (!error || typeof error !== "object") {
    return "";
  }

  const message = (error as { ErrorMessage?: unknown }).ErrorMessage;
  return typeof message === "string" ? message : "";
}

function echoQueryId(payload: unknown) {
  const queryId = echoResults(payload)?.QueryID;
  return typeof queryId === "string" || typeof queryId === "number" ? String(queryId) : "";
}

function echoQueryRows(payload: unknown) {
  const queryRows = echoResults(payload)?.QueryRows;
  const parsed = Number.parseInt(String(queryRows ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function echoFacilityCollection(payload: unknown): FeatureCollection {
  const geoJson = toFeatureCollection(payload);
  if (geoJson.features.length > 0) {
    return geoJson;
  }
  return facilitiesToFeatureCollection(payload);
}

const sourceCollections = new WeakMap<GeoJSONSource, FeatureCollection>();

function setGeoJsonSource(map: MapLibreMap, id: string, data: FeatureCollection) {
  const existing = map.getSource(id) as GeoJSONSource | undefined;
  if (existing) {
    if (sourceCollections.get(existing) !== data) {
      existing.setData(data);
      sourceCollections.set(existing, data);
    }
    return;
  }
  map.addSource(id, {
    type: "geojson",
    data
  });
  const source = map.getSource(id) as GeoJSONSource;
  sourceCollections.set(source, data);
}

function ensureLayer(map: MapLibreMap, layer: maplibregl.LayerSpecification) {
  if (!map.getLayer(layer.id)) {
    map.addLayer(layer);
  }
}

function normalizeEpaFeature(feature: Feature): Feature {
  const properties = feature.properties ?? {};
  const causes = impairmentCauseLabels(properties);
  return {
    ...feature,
    properties: {
      ...properties,
      status_label: epaStatus(properties),
      impairment_causes: causes.join("; ")
    }
  };
}

function localImpairmentFallback(map: CountyMapRecord): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: map.impairment.features.map((feature) => {
      const status = String(feature.properties.status ?? "Unknown");
      return {
        ...feature,
        properties: {
          ...feature.properties,
          assessmentunitname: feature.properties.waterbody ?? "Unnamed waterbody",
          overallstatus: status,
          isassessed: status === "Not Assessed" ? "N" : "Y",
          isimpaired: status.includes("Not Supporting") ? "Y" : "N",
          isthreatened: status === "Threatened" ? "Y" : "N",
          reportingcycle: "2026",
          status_label: status.includes("Not Supporting")
            ? "Polluted"
            : status === "Threatened"
              ? "Threatened"
              : status === "Not Assessed"
                ? "Unassessed"
                : "Good",
          source_label: "Local 2026 303(d) fallback"
        }
      } as Feature;
    })
  };
}

async function fetchGeoJson(url: string, params: URLSearchParams) {
  const response = await fetch(`${url}?${params.toString()}`);
  if (!response.ok) {
    throw new Error(`Request failed with ${response.status}`);
  }
  return toFeatureCollection(await response.json());
}

async function loadCachedWeeklyLayer(slug: string, filename: string) {
  const response = await fetch(assetPath(`/data/weekly/${slug}/${filename}`));
  if (!response.ok) {
    return null;
  }
  return toFeatureCollection(await response.json());
}

async function fetchPagedGeoJson(
  url: string,
  baseParams: URLSearchParams,
  pageSize = 1000,
  maxPages = 8
): Promise<FeatureCollection> {
  const features: Feature[] = [];

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams(baseParams);
    params.set("resultOffset", String(page * pageSize));
    params.set("resultRecordCount", String(pageSize));

    const collection = await fetchGeoJson(url, params);
    features.push(...collection.features);

    if (collection.features.length < pageSize || !(collection as { exceededTransferLimit?: boolean }).exceededTransferLimit) {
      break;
    }
  }

  return {
    type: "FeatureCollection",
    features
  };
}

async function loadEpaImpairment(bounds: Bounds) {
  const params = new URLSearchParams({
    where: "state = 'TN'",
    outFields:
      [
        "assessmentunitname",
        "overallstatus",
        "isassessed",
        "isimpaired",
        "isthreatened",
        "on303dlist",
        "ircategory",
        "reportingcycle",
        "waterbodyreportlink",
        "organizationname",
        "state",
        ...ATTAINS_CAUSE_FIELDS.map((field) => field.key)
      ].join(","),
    returnGeometry: "true",
    geometry: JSON.stringify(boundsEnvelope(bounds)),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    f: "geojson"
  });

  const collection = await fetchPagedGeoJson(EPA_ATTAINS_LINES_URL, params, 10000, 2);
  return {
    type: "FeatureCollection",
    features: collection.features.map(normalizeEpaFeature)
  } satisfies FeatureCollection;
}

async function loadTdecPermits(countyName: string) {
  const county = escapeSqlLiteral(countyName);
  const params = new URLSearchParams({
    where:
      `COUNTY = '${county}' AND PERMITTING_ACTION IN (` +
      "'Active','Pending','Incomplete')",
    outFields:
      "PERMIT_NUMBER,PERMITTEE_NAME,PERMITTING_ACTION,PERMIT_TYPE,ISSUANCE_DATE,EFFECTIVE_DATE,EXPIRATION_DATE,TERMINATION_DATE,COUNTY,SITE_LOCATION,URL,LATITUDE,LONGITUDE",
    returnGeometry: "true",
    outSR: "4326",
    f: "geojson"
  });

  const collection = await fetchPagedGeoJson(TDEC_PERMITS_URL, params);
  return {
    type: "FeatureCollection",
    features: collection.features.map((feature) => {
      const properties = feature.properties ?? {};
      return {
        ...feature,
        properties: {
          ...properties,
          permit_status: permitStatus(properties)
        }
      };
    })
  } satisfies FeatureCollection;
}

async function loadEchoViolations(countyName: string) {
  const params = new URLSearchParams({
    output: "JSON",
    p_st: "TN",
    p_co: countyName,
    p_act: "Y",
    responseset: String(ECHO_RESPONSE_SET)
  });

  const queryResponse = await fetch(`${ECHO_CWA_SERVICES_URL}.get_facilities?${params.toString()}`, {
    headers: {
      Accept: "application/json"
    }
  });
  if (!queryResponse.ok) {
    throw new Error(`ECHO query request failed with ${queryResponse.status}`);
  }

  const queryPayload = await queryResponse.json();
  const queryError = echoErrorMessage(queryPayload);
  if (queryError) {
    throw new Error(`ECHO query failed: ${queryError}`);
  }

  const queryId = echoQueryId(queryPayload);
  if (!queryId) {
    return normalizeEchoCollection(echoFacilityCollection(queryPayload));
  }

  const pages = Math.max(1, Math.ceil(echoQueryRows(queryPayload) / ECHO_RESPONSE_SET));
  const features: Feature[] = [];

  for (let page = 1; page <= pages; page += 1) {
    const pageParams = new URLSearchParams({
      output: "JSON",
      qid: queryId,
      pageno: String(page),
      responseset: String(ECHO_RESPONSE_SET),
      qcolumns: ECHO_QUERY_COLUMNS
    });

    const pageResponse = await fetch(`${ECHO_CWA_SERVICES_URL}.get_qid?${pageParams.toString()}`, {
      headers: {
        Accept: "application/json"
      }
    });
    if (!pageResponse.ok) {
      throw new Error(`ECHO page request failed with ${pageResponse.status}`);
    }

    const pagePayload = await pageResponse.json();
    const pageError = echoErrorMessage(pagePayload);
    if (pageError) {
      throw new Error(`ECHO page request failed: ${pageError}`);
    }

    const pageFeatures = echoFacilityCollection(pagePayload).features;
    features.push(...pageFeatures);

    if (pageFeatures.length < ECHO_RESPONSE_SET) {
      break;
    }
  }

  return normalizeEchoCollection({
    type: "FeatureCollection",
    features
  });
}

function addCountyMapLayers(map: MapLibreMap) {
  ensureLayer(map, {
    id: "ms4-fill", type: "fill", source: "ms4-areas",
    paint: { "fill-color": "#be185d", "fill-opacity": 0.2 }
  });
  ensureLayer(map, {
    id: "ms4-line", type: "line", source: "ms4-areas",
    paint: { "line-color": "#831843", "line-width": 2, "line-opacity": 0.9 }
  });
  ensureLayer(map, {
    id: "ms4-hover-fill", type: "fill", source: "ms4-areas",
    filter: ["==", ["get", "OBJECTID"], -1],
    paint: { "fill-color": "#be185d", "fill-opacity": 0.36 }
  });
  ensureLayer(map, {
    id: "ms4-hover-line", type: "line", source: "ms4-areas",
    filter: ["==", ["get", "OBJECTID"], -1],
    paint: { "line-color": "#831843", "line-width": 4 }
  });

  ensureLayer(map, {
    id: "watershed-fill",
    type: "fill",
    source: "watersheds",
    paint: {
      "fill-color": "#6f8f5f",
      "fill-opacity": 0.34
    }
  });
  ensureLayer(map, {
    id: "watershed-line",
    type: "line",
    source: "watersheds",
    paint: {
      "line-color": "#3b6e63",
      "line-opacity": 0.88,
      "line-width": 2.2
    }
  });
  ensureLayer(map, {
    id: "utility-fill",
    type: "fill",
    source: "water-utilities",
    paint: {
      "fill-color": [
        "match",
        ["get", "source_group"],
        "surface",
        "#2e7d9a",
        "groundwater",
        "#6f8f5f",
        "mixed",
        "#af8401",
        "#8a9890"
      ],
      "fill-opacity": 0.26
    }
  });
  ensureLayer(map, {
    id: "utility-line",
    type: "line",
    source: "water-utilities",
    paint: {
      "line-color": [
        "match",
        ["get", "source_group"],
        "surface",
        "#1f5f78",
        "groundwater",
        "#547a5b",
        "mixed",
        "#8b742f",
        "#66746c"
      ],
      "line-opacity": 0.88,
      "line-width": 1.6
    }
  });
  ensureLayer(map, {
    id: "utility-hit-fill",
    type: "fill",
    source: "water-utilities",
    paint: {
      "fill-color": "#2f3834",
      "fill-opacity": 0.01
    }
  });
  ensureLayer(map, {
    id: "protected-area-fill",
    type: "fill",
    source: "protected-areas",
    paint: {
      "fill-color": [
        "match",
        ["get", "category_group"],
        "fee",
        "#2e7d4f",
        "easement",
        "#9f4f2a",
        "designation",
        "#7554a1",
        "planning",
        "#66746c",
        "#8a9890"
      ],
      "fill-opacity": 0.26
    }
  });
  ensureLayer(map, {
    id: "protected-area-line",
    type: "line",
    source: "protected-areas",
    paint: {
      "line-color": [
        "match",
        ["get", "category_group"],
        "fee",
        "#1f6b42",
        "easement",
        "#7f3e24",
        "designation",
        "#5f4385",
        "planning",
        "#4f5f56",
        "#66746c"
      ],
      "line-opacity": 0.84,
      "line-width": 1.35
    }
  });
  ensureLayer(map, {
    id: "protected-area-hit-fill",
    type: "fill",
    source: "protected-areas",
    paint: {
      "fill-color": "#2f3834",
      "fill-opacity": 0.01
    }
  });
  ensureLayer(map, {
    id: "county-fill",
    type: "fill",
    source: "county",
    paint: {
      "fill-color": "#ffffff",
      "fill-opacity": 0.06
    }
  });
  ensureLayer(map, {
    id: "watershed-hover-fill",
    type: "fill",
    source: "watersheds",
    filter: ["==", ["get", "huc8"], "__none__"],
    paint: {
      "fill-color": "#3b6e63",
      "fill-opacity": 0.3
    }
  });
  ensureLayer(map, {
    id: "watershed-hover-line",
    type: "line",
    source: "watersheds",
    filter: ["==", ["get", "huc8"], "__none__"],
    paint: {
      "line-color": "#2f3834",
      "line-opacity": 0.95,
      "line-width": 4.2
    }
  });
  ensureLayer(map, {
    id: "utility-hover-fill",
    type: "fill",
    source: "water-utilities",
    filter: ["==", ["get", "pwsid"], "__none__"],
    paint: {
      "fill-color": [
        "match",
        ["get", "source_group"],
        "surface", "#2e7d9a",
        "groundwater", "#6f8f5f",
        "mixed", "#af8401",
        "#8a9890"
      ],
      "fill-opacity": 0.48
    }
  });
  ensureLayer(map, {
    id: "utility-hover-line",
    type: "line",
    source: "water-utilities",
    filter: ["==", ["get", "pwsid"], "__none__"],
    paint: {
      "line-color": [
        "match",
        ["get", "source_group"],
        "surface", "#1f5f78",
        "groundwater", "#547a5b",
        "mixed", "#8b742f",
        "#66746c"
      ],
      "line-opacity": 0.98,
      "line-width": 3.8
    }
  });
  ensureLayer(map, {
    id: "protected-area-hover-fill",
    type: "fill",
    source: "protected-areas",
    filter: ["==", ["get", "padus_id"], -1],
    paint: {
      "fill-color": "#f5bf54",
      "fill-opacity": 0.34
    }
  });
  ensureLayer(map, {
    id: "protected-area-hover-line",
    type: "line",
    source: "protected-areas",
    filter: ["==", ["get", "padus_id"], -1],
    paint: {
      "line-color": "#2f3834",
      "line-opacity": 0.98,
      "line-width": 3.8
    }
  });
  ensureLayer(map, {
    id: "congressional-fill",
    type: "fill",
    source: "congressional",
    paint: {
      "fill-color": "#547a76",
      "fill-opacity": 0.08
    }
  });
  ensureLayer(map, {
    id: "senate-fill",
    type: "fill",
    source: "senate",
    paint: {
      "fill-color": "#af8401",
      "fill-opacity": 0.06
    }
  });
  ensureLayer(map, {
    id: "house-fill",
    type: "fill",
    source: "house",
    paint: {
      "fill-color": "#8b742f",
      "fill-opacity": 0.045
    }
  });
  ensureLayer(map, {
    id: "congressional-line",
    type: "line",
    source: "congressional",
    paint: {
      "line-color": "#547a76",
      "line-dasharray": [3, 2],
      "line-opacity": 0.86,
      "line-width": 2.1
    }
  });
  ensureLayer(map, {
    id: "senate-line",
    type: "line",
    source: "senate",
    paint: {
      "line-color": "#af8401",
      "line-dasharray": [2, 2],
      "line-opacity": 0.82,
      "line-width": 1.7
    }
  });
  ensureLayer(map, {
    id: "house-line",
    type: "line",
    source: "house",
    paint: {
      "line-color": "#8b742f",
      "line-dasharray": [1, 2],
      "line-opacity": 0.75,
      "line-width": 1.2
    }
  });
  ensureLayer(map, {
    id: "congressional-hit-fill",
    type: "fill",
    source: "congressional",
    paint: {
      "fill-color": "#547a76",
      "fill-opacity": 0.01
    }
  });
  ensureLayer(map, {
    id: "senate-hit-fill",
    type: "fill",
    source: "senate",
    paint: {
      "fill-color": "#af8401",
      "fill-opacity": 0.01
    }
  });
  ensureLayer(map, {
    id: "house-hit-fill",
    type: "fill",
    source: "house",
    paint: {
      "fill-color": "#8b742f",
      "fill-opacity": 0.01
    }
  });
  ensureLayer(map, {
    id: "congressional-hover-line",
    type: "line",
    source: "congressional",
    filter: ["==", ["get", "district"], "__none__"],
    paint: {
      "line-color": "#2f3834",
      "line-opacity": 0.98,
      "line-width": 4.6
    }
  });
  ensureLayer(map, {
    id: "senate-hover-line",
    type: "line",
    source: "senate",
    filter: ["==", ["get", "district"], "__none__"],
    paint: {
      "line-color": "#9f4f2a",
      "line-opacity": 0.98,
      "line-width": 4.4
    }
  });
  ensureLayer(map, {
    id: "house-hover-line",
    type: "line",
    source: "house",
    filter: ["==", ["get", "district"], "__none__"],
    paint: {
      "line-color": "#6f5c24",
      "line-opacity": 0.98,
      "line-width": 4.2
    }
  });
  ensureLayer(map, {
    id: "epa-impairment-line",
    type: "line",
    source: "epa-impairment",
    paint: {
      "line-color": [
        "case",
        ["==", ["get", "isimpaired"], "Y"],
        "#c6283e",
        ["==", ["get", "isthreatened"], "Y"],
        "#b87500",
        ["==", ["get", "isassessed"], "Y"],
        "#2e7d4f",
        "#7554a1"
      ],
      "line-opacity": 0.92,
      "line-width": [
        "case",
        ["==", ["get", "isimpaired"], "Y"],
        2.6,
        1.8
      ]
    }
  });
  ensureLayer(map, {
    id: "county-outline",
    type: "line",
    source: "county",
    paint: {
      "line-color": "#2f3834",
      "line-opacity": 0.95,
      "line-width": 2.3
    }
  });
  ensureLayer(map, {
    id: "landfill-inactive",
    type: "circle",
    source: "landfills",
    filter: ["==", ["get", "status_group"], "inactive"],
    paint: {
      "circle-color": "#665f56",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 5.2, 12, 8.2],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.5,
      "circle-opacity": 0.9
    }
  });
  ensureLayer(map, {
    id: "landfill-pending",
    type: "circle",
    source: "landfills",
    filter: ["==", ["get", "status_group"], "pending"],
    paint: {
      "circle-color": "#af8401",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6, 12, 9.5],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.8,
      "circle-opacity": 0.94
    }
  });
  ensureLayer(map, {
    id: "landfill-active",
    type: "circle",
    source: "landfills",
    filter: ["==", ["get", "status_group"], "active"],
    paint: {
      "circle-color": "#9f4f2a",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6.4, 12, 10.2],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
      "circle-opacity": 0.95
    }
  });
  ensureLayer(map, {
    id: "landfill-hover",
    type: "circle",
    source: "landfills",
    filter: ["==", ["get", "landfill_id"], "__none__"],
    paint: {
      "circle-color": "#f5bf54",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 9, 12, 14],
      "circle-stroke-color": "#2f3834",
      "circle-stroke-width": 2.6,
      "circle-opacity": 0.36
    }
  });
  ensureLayer(map, {
    id: "permit-active",
    type: "circle",
    source: "permits",
    filter: ["==", ["get", "permit_status"], "Active"],
    paint: {
      "circle-color": "#3b6e63",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 4.5, 12, 7.5],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.4,
      "circle-opacity": 0.9
    }
  });
  ensureLayer(map, {
    id: "permit-pending",
    type: "circle",
    source: "permits",
    filter: ["==", ["get", "permit_status"], "Pending"],
    paint: {
      "circle-color": "#f5bf54",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 5, 12, 8],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 1.6,
      "circle-opacity": 0.94
    }
  });
  ensureLayer(map, {
    id: "echo-recent-violation",
    type: "circle",
    source: "echo-violations",
    filter: ["==", ["get", "echo_current_violation"], false],
    paint: {
      "circle-color": "#6b4bb1",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6.5, 12, 11],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
      "circle-opacity": 0.9
    }
  });
  ensureLayer(map, {
    id: "echo-current-violation",
    type: "circle",
    source: "echo-violations",
    filter: ["==", ["get", "echo_current_violation"], true],
    paint: {
      "circle-color": [
        "case",
        ["==", ["get", "echo_significant_violation"], true],
        "#b91c1c",
        "#df5b2f"
      ],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 7, 12, 12.5],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2.4,
      "circle-opacity": 0.95
    }
  });
  ensureLayer(map, {
    id: "decentralized-wastewater",
    type: "circle",
    source: "decentralized-wastewater",
    paint: {
      "circle-color": "#7c3aed",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 6, 12, 10],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
      "circle-opacity": 0.95
    }
  });
  ensureLayer(map, {
    id: "superfund-sites",
    type: "circle",
    source: "superfund",
    paint: {
      "circle-color": ["match", ["get", "Status"],
        "NPL Site", "#b91c1c", "Deleted NPL Site", "#64748b", "#d97706"],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 7, 12, 11],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2.5,
      "circle-opacity": 0.95
    }
  });
}

function echoPopupHtml(properties: GeoJsonProperties | null | undefined) {
  const detailUrl = propertyText(properties, "echo_detail_url");
  const status = propertyText(properties, "CWPStatus") || propertyText(properties, "CWPViolStatus");
  const permitId = propertyText(properties, "echo_source_id") || propertyText(properties, "SourceID");
  const count = propertyNumber(properties, "echo_violation_count");
  const sourceLink = detailUrl.startsWith("http")
    ? `<a href="${escapeHtml(detailUrl)}" target="_blank" rel="noreferrer">EPA ECHO detailed report</a>`
    : "";

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(permitId || "ECHO CWA permit")}</p>
      <p>${escapeHtml(propertyText(properties, "echo_display_name"))}</p>
      <p>${escapeHtml(count)} noncompliance quarter${count === 1 ? "" : "s"} in the last 12-quarter ECHO window</p>
      <p>Most recent: ${escapeHtml(propertyText(properties, "echo_latest_violation"))}</p>
      ${status ? `<p>Current status: ${escapeHtml(status)}</p>` : ""}
      ${sourceLink}
    </div>
  `;
}

function districtInfo(layerId: string) {
  if (layerId.startsWith("house")) {
    return { chamber: "House", prefix: "H" };
  }
  if (layerId.startsWith("senate")) {
    return { chamber: "Senate", prefix: "S" };
  }
  if (layerId.startsWith("congressional")) {
    return { chamber: "Congressional", prefix: "" };
  }
  return null;
}

function districtPopupHtml(layerId: string, properties: GeoJsonProperties | null | undefined) {
  const district = propertyText(properties, "district");
  const info = districtInfo(layerId);

  if (!info || !district) {
    return "";
  }

  if (info.prefix === "") {
    const member = TENNESSEE_CONGRESSIONAL_ELECTION_WINNERS[`TN-${district.padStart(2, "0")}`];
    return `
      <div class="space-y-1 text-sm">
        <p class="font-semibold">Congressional District ${escapeHtml(district)} · 2026 plan</p>
        ${member ? `<p>${escapeHtml(member.name)} (${escapeHtml(member.party)})</p>` : ""}
        <p>2026 election winner · unofficial results</p>
        <p>Congressional term begins January 3, 2027.</p>
        <a href="${escapeHtml(tennesseeCongressionalResultUrl(district))}" target="_blank" rel="noreferrer">View reported election result</a>
      </div>
    `;
  }

  const code = `${info.prefix}${district}`;
  const legislator = TENNESSEE_LEGISLATORS[code];
  const party = legislator?.party ? ` (${legislator.party})` : "";

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(info.chamber)} District ${escapeHtml(district)}</p>
      ${
        legislator
          ? `<p>${escapeHtml(legislator.name)}${escapeHtml(party)}${legislator.newlyElected ? " · Newly elected in 2026" : ""}</p>`
          : `<p>Member not found in the local legislator lookup.</p>`
      }
      <a href="${escapeHtml(tennesseeLegislatorUrl(code))}" target="_blank" rel="noreferrer">115th General Assembly profile</a>
    </div>
  `;
}

function districtFeatureCode(feature: maplibregl.MapGeoJSONFeature) {
  const district = propertyText(feature.properties, "district");
  const info = districtInfo(feature.layer.id);

  if (!info || !district) {
    return "";
  }

  return info.prefix ? `${info.prefix}${district}` : `C${district}`;
}

function uniqueDistrictFeatures(features: maplibregl.MapGeoJSONFeature[]) {
  const byCode = new Map<string, maplibregl.MapGeoJSONFeature>();

  features.forEach((feature) => {
    if (!DISTRICT_HOVER_LAYERS.includes(feature.layer.id)) {
      return;
    }

    const code = districtFeatureCode(feature);
    if (code && !byCode.has(code)) {
      byCode.set(code, feature);
    }
  });

  const sortOrder = new Map([
    ["H", 0],
    ["S", 1],
    ["C", 2]
  ]);

  return [...byCode.entries()]
    .sort(([left], [right]) => {
      const chamberDiff = (sortOrder.get(left[0]) ?? 9) - (sortOrder.get(right[0]) ?? 9);
      return chamberDiff || Number.parseInt(left.slice(1), 10) - Number.parseInt(right.slice(1), 10);
    })
    .map(([, feature]) => feature);
}

function districtStackKey(features: maplibregl.MapGeoJSONFeature[]) {
  return uniqueDistrictFeatures(features)
    .map(districtFeatureCode)
    .join("|");
}

function districtStackPopupHtml(features: maplibregl.MapGeoJSONFeature[]) {
  const districtFeatures = uniqueDistrictFeatures(features);

  if (districtFeatures.length === 0) {
    return "";
  }

  const rows = districtFeatures.map((feature) => {
    const district = propertyText(feature.properties, "district");
    const info = districtInfo(feature.layer.id);

    if (!info || !district) {
      return "";
    }

    if (info.prefix === "") {
      const member = TENNESSEE_CONGRESSIONAL_ELECTION_WINNERS[`TN-${district.padStart(2, "0")}`];
      const label = member ? `${member.name} (${member.party})` : "Result not found";
      return `<p><span class="font-semibold">Congressional District ${escapeHtml(district)} · 2026 plan</span><br />
        <a href="${escapeHtml(tennesseeCongressionalResultUrl(district))}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a><br />
        <span>2026 winner · unofficial; term begins January 3, 2027</span></p>`;
    }

    const code = `${info.prefix}${district}`;
    const legislator = TENNESSEE_LEGISLATORS[code];
    const party = legislator?.party ? ` (${legislator.party})` : "";
    const label = legislator ? `${legislator.name}${party}${legislator.newlyElected ? " · Newly elected in 2026" : ""}` : "Member not found";

    return `
      <p>
        <span class="font-semibold">${escapeHtml(info.chamber)} District ${escapeHtml(district)}</span><br />
        <a href="${escapeHtml(tennesseeLegislatorUrl(code))}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>
      </p>
    `;
  });

  return `
    <div class="space-y-2 text-sm">
      <p class="font-semibold">Districts at this point</p>
      ${rows.join("")}
    </div>
  `;
}

function watershedPopupHtml(properties: GeoJsonProperties | null | undefined) {
  const name = propertyText(properties, "name") || "Watershed";
  const huc8 = propertyText(properties, "huc8");
  const area = propertyNumber(properties, "areasqkm");

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(name)}</p>
      ${huc8 ? `<p>Watershed code (8-digit Hydrologic Unit Code): ${escapeHtml(huc8)}</p>` : ""}
      ${area > 0 ? `<p>${escapeHtml(area.toLocaleString(undefined, { maximumFractionDigits: 1 }))} sq km</p>` : ""}
    </div>
  `;
}

function waterUtilityPopupHtml(properties: GeoJsonProperties | null | undefined) {
  const name = propertyText(properties, "system_name") || "Drinking water utility";
  const pwsid = propertyText(properties, "pwsid");
  const sourceType = propertyText(properties, "source_type") || "Source type not listed";
  const sourceCode = propertyText(properties, "source_code");
  const sourceLabel = sourceCode ? `${sourceType} (${sourceCode})` : sourceType;
  const population = propertyNumber(properties, "population_served");
  const ownership = propertyText(properties, "ownership");
  const dwwLink = propertyText(properties, "dww_link");
  const sourceLink = dwwLink.startsWith("http")
    ? `<a href="${escapeHtml(dwwLink)}" target="_blank" rel="noreferrer">TDEC Drinking Water Watch record</a>`
    : "";
  const hasServiceLineInventory = propertyText(properties, "service_line_inventory_status") === "available";
  const serviceLineRows = [
    ["Total Lines", "total_lines"],
    ["Lead Lines", "lead_lines"],
    ["Non-Lead Lines", "non_lead_lines"],
    ["Galvanized requiring replacement (GRR)", "grr_lines"],
    ["Unknown Lines", "unknown_lines"]
  ]
    .map(([label, key]) => {
      const value = hasServiceLineInventory ? propertyOptionalNumber(properties, key) : null;
      return `<p>${escapeHtml(label)}: ${escapeHtml(formatLineCount(value))}</p>`;
    })
    .join("");

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(name)}</p>
      ${pwsid ? `<p>${escapeHtml(pwsid)}</p>` : ""}
      <p>Primary source type: ${escapeHtml(sourceLabel)}</p>
      ${population > 0 ? `<p>Population served: ${escapeHtml(population.toLocaleString())}</p>` : ""}
      ${ownership ? `<p>Ownership: ${escapeHtml(ownership)}</p>` : ""}
      <div class="mt-2 border-t border-ink/10 pt-2">
        <p class="font-medium">Service line inventory</p>
        ${serviceLineRows}
      </div>
      ${sourceLink}
    </div>
  `;
}

function protectedAreaPopupHtml(properties: GeoJsonProperties | null | undefined) {
  const name =
    propertyText(properties, "unit_name") ||
    propertyText(properties, "local_name") ||
    "Protected area";
  const category = propertyText(properties, "category") || "Protected area";
  const designation = propertyText(properties, "designation_type");
  const ownerName = propertyText(properties, "owner_name");
  const ownerType = propertyText(properties, "owner_type_label");
  const managerName = propertyText(properties, "manager_name");
  const managerType = propertyText(properties, "manager_type_label");
  const acres = propertyNumber(properties, "acres");
  const easementHolder = propertyText(properties, "easement_holder");
  const easementHolderType = propertyText(properties, "easement_holder_type_label");
  const access = propertyText(properties, "public_access_label");
  const gapStatus = propertyText(properties, "gap_status_label");
  const sourceName = propertyText(properties, "source_name");
  const sourceDate = propertyText(properties, "source_date");

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(name)}</p>
      <p>${escapeHtml(category)}${designation ? ` - ${escapeHtml(designation)}` : ""}</p>
      ${ownerName || ownerType ? `<p>Owner: ${escapeHtml(ownerName || ownerType)}${ownerName && ownerType ? ` (${escapeHtml(ownerType)})` : ""}</p>` : ""}
      ${managerName || managerType ? `<p>Manager: ${escapeHtml(managerName || managerType)}${managerName && managerType ? ` (${escapeHtml(managerType)})` : ""}</p>` : ""}
      ${easementHolder ? `<p>Easement holder: ${escapeHtml(easementHolder)}${easementHolderType ? ` (${escapeHtml(easementHolderType)})` : ""}</p>` : ""}
      ${acres > 0 ? `<p>${escapeHtml(acres.toLocaleString(undefined, { maximumFractionDigits: 1 }))} acres</p>` : ""}
      ${access ? `<p>${escapeHtml(access)}</p>` : ""}
      ${gapStatus ? `<p>${escapeHtml(gapStatus)}</p>` : ""}
      ${sourceName ? `<p>Source: ${escapeHtml(sourceName)}${sourceDate ? ` (${escapeHtml(sourceDate)})` : ""}</p>` : ""}
    </div>
  `;
}

function landfillPopupHtml(properties: GeoJsonProperties | null | undefined) {
  const name = propertyText(properties, "landfill_name") || "Landfill";
  const status = propertyText(properties, "status_label") || "Landfill permit record";
  const permitTypes = propertyText(properties, "permit_types");
  const permitTypeCounts = propertyText(properties, "permit_type_counts");
  const permitActions = propertyText(properties, "permit_actions");
  const permitNumbers = propertyText(properties, "permit_numbers");
  const additionalPermitCount = propertyNumber(properties, "additional_permit_count");
  const permitCount = propertyNumber(properties, "unique_permit_count") || propertyNumber(properties, "permit_count");
  const activePermits = propertyNumber(properties, "active_permits");
  const pendingPermits = propertyNumber(properties, "pending_permits");
  const siteId = propertyText(properties, "site_id");
  const siteLocation = propertyText(properties, "site_location");
  const city = propertyText(properties, "site_city");
  const county = propertyText(properties, "county");
  const zip = propertyText(properties, "site_zip");
  const latestIssued = propertyText(properties, "latest_issuance_date");
  const latestEffective = propertyText(properties, "latest_effective_date");
  const latestExpires = propertyText(properties, "latest_expiration_date");
  const latestTerminated = propertyText(properties, "latest_termination_date");
  const recordUrl = propertyText(properties, "record_url");
  const sourceLink = recordUrl.startsWith("http")
    ? `<a href="${escapeHtml(recordUrl)}" target="_blank" rel="noreferrer">TDEC solid waste permit record</a>`
    : "";
  const permitSummary =
    permitCount > 0
      ? `${permitCount.toLocaleString()} permit record${permitCount === 1 ? "" : "s"}${
          activePermits > 0 ? `; ${activePermits.toLocaleString()} active` : ""
        }${pendingPermits > 0 ? `; ${pendingPermits.toLocaleString()} pending` : ""}`
      : "";
  const locationLabel = [siteLocation, city, county ? `${county} County` : "", zip].filter(Boolean).join(", ");

  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(name)}</p>
      <p>${escapeHtml(status)}</p>
      ${permitTypes ? `<p>Landfill class: ${escapeHtml(permitTypes)}</p>` : ""}
      ${permitTypeCounts && permitTypeCounts !== permitTypes ? `<p>Class records: ${escapeHtml(permitTypeCounts)}</p>` : ""}
      ${permitSummary ? `<p>${escapeHtml(permitSummary)}</p>` : ""}
      ${permitActions ? `<p>Permit actions: ${escapeHtml(permitActions)}</p>` : ""}
      ${permitNumbers ? `<p>Permit numbers: ${escapeHtml(permitNumbers)}${additionalPermitCount > 0 ? `; +${escapeHtml(additionalPermitCount.toLocaleString())} more` : ""}</p>` : ""}
      ${locationLabel ? `<p>${escapeHtml(locationLabel)}</p>` : ""}
      ${siteId ? `<p>Site ID: ${escapeHtml(siteId)}</p>` : ""}
      ${latestIssued ? `<p>Latest issued: ${escapeHtml(latestIssued)}</p>` : ""}
      ${latestEffective ? `<p>Latest effective: ${escapeHtml(latestEffective)}</p>` : ""}
      ${latestExpires ? `<p>Latest expires: ${escapeHtml(latestExpires)}</p>` : ""}
      ${latestTerminated ? `<p>Latest termination: ${escapeHtml(latestTerminated)}</p>` : ""}
      ${sourceLink}
    </div>
  `;
}

function ms4PopupHtml(properties: GeoJsonProperties | null | undefined) {
  const updated = formatArcGisDate(properties?.LASTUPDATE ?? properties?.LAST_EDITED_DATE);
  const verified = propertyText(properties, "VERIFIED").trim().toLowerCase() === "yes";
  return `<div class="space-y-1 text-sm">
    <p class="font-semibold">${escapeHtml(propertyText(properties, "NAME") || "MS4 permit area")}</p>
    <p>Municipal Separate Storm Sewer System (MS4)</p>
    <p>Permit: ${escapeHtml(propertyText(properties, "PERMIT_NUM") || "Not listed")}</p>
    <p>Boundary verification: ${verified ? "Marked verified by TDEC" : "Not marked verified by TDEC"}</p>
    ${updated ? `<p>Record updated: ${escapeHtml(updated)}</p>` : ""}
    <p>Approximate permit area, not a legal boundary or a map of pipes and outfalls.</p>
    <a href="${MS4_SOURCE_URL}" target="_blank" rel="noopener noreferrer">TDEC MS4 Areas source</a>
  </div>`;
}

type PopupFeature = { layer: { id: string }; properties: GeoJsonProperties };

function hoverPopupHtml(feature: PopupFeature) {
  if (feature.layer.id.startsWith("ms4-")) return ms4PopupHtml(feature.properties);
  if (feature.layer.id.startsWith("landfill")) {
    return landfillPopupHtml(feature.properties);
  }
  if (feature.layer.id.startsWith("protected-area")) {
    return protectedAreaPopupHtml(feature.properties);
  }
  if (feature.layer.id.startsWith("utility")) {
    return waterUtilityPopupHtml(feature.properties);
  }
  if (feature.layer.id.startsWith("watershed")) {
    return watershedPopupHtml(feature.properties);
  }
  if (
    feature.layer.id.startsWith("house") ||
    feature.layer.id.startsWith("senate") ||
    feature.layer.id.startsWith("congressional")
  ) {
    return districtPopupHtml(feature.layer.id, feature.properties);
  }
  return "";
}

function popupHtml(feature: PopupFeature) {
  if (feature.layer.id.startsWith("ms4-")) return ms4PopupHtml(feature.properties);
  const properties = feature.properties ?? {};

  if (feature.layer.id === "decentralized-wastewater") {
    const number = String(properties.permit_number ?? "");
    const permitUrl = `https://dataviewers.tdec.tn.gov/dataviewers/f?p=2005:34051::::34051:P34051_PERMIT_NUMBER:${encodeURIComponent(number)}`;
    return `<div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(properties.system_name || "Decentralized wastewater system")}</p>
      <p><a href="${escapeHtml(permitUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(number)} · TDEC permit record</a></p>
      <p>Listed permittee: ${escapeHtml(properties.permittee || "Not available in the permit data")}</p>
      ${properties.address ? `<p>Permit location: ${escapeHtml(properties.address)}</p>` : ""}
      ${properties.serves ? `<p>Serves: ${escapeHtml(properties.serves)}</p>` : ""}
      ${properties.permit_action ? `<p>Recorded permit action: ${escapeHtml(properties.permit_action)}</p>` : ""}
      ${properties.expires ? `<p>Recorded expiration: ${escapeHtml(properties.expires)}</p>` : ""}
      ${properties.survey_date ? `<p>Latest survey: ${escapeHtml(properties.survey_date)}</p>` : ""}
      <p>${escapeHtml(properties.survey_count)} survey record(s) grouped under this permit.</p>
      ${properties.permit_details_date ? `<p>Permit details retrieved: ${escapeHtml(properties.permit_details_date)}</p>` : ""}
      <p>Survey location; may be a drip field. Listed permittee; legal ownership unverified.</p>
      <p>Source: <a href="https://www.arcgis.com/apps/dashboards/c83fa34306ce4283b6cdec1f8e35259a" target="_blank" rel="noopener noreferrer">TDEC Drip Survey Dashboard</a></p>
    </div>`;
  }

  if (feature.layer.id === "superfund-sites") {
    const url = String(properties.profile_url ?? "");
    const link = url.startsWith("https://cumulis.epa.gov/")
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">EPA site profile</a>`
      : "";
    return `<div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(properties.Site_Name ?? "Superfund site")}</p>
      <p>${escapeHtml(properties.Status)}</p>
      <p>EPA ID: ${escapeHtml(properties.Site_EPA_ID)}</p>
      <p>${escapeHtml(properties.City)}, ${escapeHtml(properties.State)}</p>
      <p>EPA county: ${escapeHtml(properties.County)}</p>
      ${properties.Listing_Date ? `<p>Listed: ${escapeHtml(properties.Listing_Date)}</p>` : ""}
      ${properties.Deletion_Date ? `<p>Deleted: ${escapeHtml(properties.Deletion_Date)}</p>` : ""}
      <p>Reference location; not a contamination boundary.</p>
      ${link}
    </div>`;
  }

  if (feature.layer.id.startsWith("echo-")) {
    return echoPopupHtml(properties);
  }

  if (feature.layer.id.startsWith("permit")) {
    const effective = formatArcGisDate(properties.EFFECTIVE_DATE);
    const expires = formatArcGisDate(properties.EXPIRATION_DATE);
    const url = String(properties.URL ?? "");
    const link = url.startsWith("http")
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">Permit record</a>`
      : "";

    return `
      <div class="space-y-1 text-sm">
        <p class="font-semibold">${escapeHtml(properties.PERMIT_NUMBER ?? "TDEC permit")}</p>
        <p>${escapeHtml(properties.PERMITTEE_NAME ?? "")}</p>
        <p>${escapeHtml(properties.permit_status)} · ${escapeHtml(properties.PERMIT_TYPE ?? "")}</p>
        <p>${escapeHtml(properties.SITE_LOCATION ?? "")}</p>
        ${effective ? `<p>Effective ${escapeHtml(effective)}</p>` : ""}
        ${expires ? `<p>Expires ${escapeHtml(expires)}</p>` : ""}
        ${link}
      </div>
    `;
  }

  if (feature.layer.id.startsWith("landfill")) {
    return landfillPopupHtml(properties);
  }

  if (feature.layer.id.startsWith("utility")) {
    return waterUtilityPopupHtml(properties);
  }

  if (feature.layer.id.startsWith("protected-area")) {
    return protectedAreaPopupHtml(properties);
  }

  if (
    feature.layer.id.startsWith("watershed") ||
    feature.layer.id.startsWith("house") ||
    feature.layer.id.startsWith("senate") ||
    feature.layer.id.startsWith("congressional")
  ) {
    return hoverPopupHtml(feature);
  }

  const causes = impairmentCauseLabels(properties);
  return `
    <div class="space-y-1 text-sm">
      <p class="font-semibold">${escapeHtml(properties.assessmentunitname ?? "Assessment unit")}</p>
      <p>${escapeHtml(properties.status_label ?? properties.overallstatus ?? "")}</p>
      ${
        causes.length > 0
          ? `<p>Impairment cause${causes.length === 1 ? "" : "s"}: ${escapeHtml(causes.join(", "))}</p>`
          : ""
      }
      <p>Cycle ${escapeHtml(properties.reportingcycle ?? "")} · IR ${escapeHtml(properties.ircategory ?? "n/a")}</p>
      ${
        String(properties.waterbodyreportlink ?? "").startsWith("http")
          ? `<a href="${escapeHtml(properties.waterbodyreportlink)}" target="_blank" rel="noreferrer">EPA waterbody report</a>`
          : ""
      }
    </div>
  `;
}

function setLayerFilter(map: MapLibreMap, layerId: string, filter: MapFilter) {
  if (map.getLayer(layerId)) {
    map.setFilter(layerId, filter);
  }
}

function clearHoverHighlight(map: MapLibreMap) {
  setLayerFilter(map, "ms4-hover-fill", ["==", ["get", "OBJECTID"], -1]);
  setLayerFilter(map, "ms4-hover-line", ["==", ["get", "OBJECTID"], -1]);
  setLayerFilter(map, "watershed-hover-fill", ["==", ["get", "huc8"], "__none__"]);
  setLayerFilter(map, "watershed-hover-line", ["==", ["get", "huc8"], "__none__"]);
  setLayerFilter(map, "utility-hover-fill", ["==", ["get", "pwsid"], "__none__"]);
  setLayerFilter(map, "utility-hover-line", ["==", ["get", "pwsid"], "__none__"]);
  setLayerFilter(map, "protected-area-hover-fill", ["==", ["get", "padus_id"], -1]);
  setLayerFilter(map, "protected-area-hover-line", ["==", ["get", "padus_id"], -1]);
  setLayerFilter(map, "landfill-hover", ["==", ["get", "landfill_id"], "__none__"]);
  setLayerFilter(map, "house-hover-line", ["==", ["get", "district"], "__none__"]);
  setLayerFilter(map, "senate-hover-line", ["==", ["get", "district"], "__none__"]);
  setLayerFilter(map, "congressional-hover-line", ["==", ["get", "district"], "__none__"]);
}

function hoverFeatureKey(feature: maplibregl.MapGeoJSONFeature) {
  if (feature.layer.id.startsWith("ms4-")) return `ms4:${feature.properties.OBJECTID}`;
  if (feature.layer.id.startsWith("landfill")) {
    const landfillId = propertyText(feature.properties, "landfill_id");
    return landfillId ? `landfill:${landfillId}` : "";
  }

  if (feature.layer.id.startsWith("protected-area")) {
    const padusId = propertyText(feature.properties, "padus_id");
    return padusId ? `protected:${padusId}` : "";
  }

  if (feature.layer.id.startsWith("utility")) {
    const pwsid = propertyText(feature.properties, "pwsid");
    return pwsid ? `utility:${pwsid}` : "";
  }

  if (feature.layer.id.startsWith("watershed")) {
    const huc8 = propertyText(feature.properties, "huc8");
    return huc8 ? `watershed:${huc8}` : "";
  }

  const district = propertyText(feature.properties, "district");
  if (!district) {
    return "";
  }

  if (feature.layer.id.startsWith("house")) {
    return `house:${district}`;
  }
  if (feature.layer.id.startsWith("senate")) {
    return `senate:${district}`;
  }
  if (feature.layer.id.startsWith("congressional")) {
    return `congressional:${district}`;
  }

  return "";
}

function setHoverHighlight(map: MapLibreMap, feature: maplibregl.MapGeoJSONFeature) {
  clearHoverHighlight(map);

  if (feature.layer.id.startsWith("ms4-")) {
    setLayerFilter(map, "ms4-hover-fill", ["==", ["get", "OBJECTID"], feature.properties.OBJECTID]);
    setLayerFilter(map, "ms4-hover-line", ["==", ["get", "OBJECTID"], feature.properties.OBJECTID]);
    return;
  }

  if (feature.layer.id.startsWith("landfill")) {
    const landfillId = propertyText(feature.properties, "landfill_id");
    if (landfillId) {
      setLayerFilter(map, "landfill-hover", ["==", ["get", "landfill_id"], landfillId]);
    }
    return;
  }

  if (feature.layer.id.startsWith("protected-area")) {
    const padusId = propertyNumber(feature.properties, "padus_id");
    if (padusId > 0) {
      setLayerFilter(map, "protected-area-hover-fill", ["==", ["get", "padus_id"], padusId]);
      setLayerFilter(map, "protected-area-hover-line", ["==", ["get", "padus_id"], padusId]);
    }
    return;
  }

  if (feature.layer.id.startsWith("utility")) {
    const pwsid = propertyText(feature.properties, "pwsid");
    if (pwsid) {
      setLayerFilter(map, "utility-hover-fill", ["==", ["get", "pwsid"], pwsid]);
      setLayerFilter(map, "utility-hover-line", ["==", ["get", "pwsid"], pwsid]);
    }
    return;
  }

  if (feature.layer.id.startsWith("watershed")) {
    const huc8 = propertyText(feature.properties, "huc8");
    if (huc8) {
      setLayerFilter(map, "watershed-hover-fill", ["==", ["get", "huc8"], huc8]);
      setLayerFilter(map, "watershed-hover-line", ["==", ["get", "huc8"], huc8]);
    }
    return;
  }

  const district = propertyText(feature.properties, "district");
  if (!district) {
    return;
  }

  if (feature.layer.id.startsWith("house")) {
    setLayerFilter(map, "house-hover-line", ["==", ["get", "district"], district]);
  } else if (feature.layer.id.startsWith("senate")) {
    setLayerFilter(map, "senate-hover-line", ["==", ["get", "district"], district]);
  } else if (feature.layer.id.startsWith("congressional")) {
    setLayerFilter(map, "congressional-hover-line", ["==", ["get", "district"], district]);
  }
}

function setDistrictHoverHighlights(map: MapLibreMap, features: maplibregl.MapGeoJSONFeature[]) {
  clearHoverHighlight(map);

  uniqueDistrictFeatures(features).forEach((feature) => {
    const district = propertyText(feature.properties, "district");
    if (!district) {
      return;
    }

    if (feature.layer.id.startsWith("house")) {
      setLayerFilter(map, "house-hover-line", ["==", ["get", "district"], district]);
    } else if (feature.layer.id.startsWith("senate")) {
      setLayerFilter(map, "senate-hover-line", ["==", ["get", "district"], district]);
    } else if (feature.layer.id.startsWith("congressional")) {
      setLayerFilter(map, "congressional-hover-line", ["==", ["get", "district"], district]);
    }
  });
}

function LayerToggle({
  checked,
  label,
  descriptionId,
  onChange
}: {
  checked: boolean;
  label: string;
  descriptionId?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-ink/10 bg-white px-3 py-2 text-sm">
      <span className="font-medium text-ink"><GlossaryText text={label} /></span>
      <input
        type="checkbox"
        checked={checked}
        aria-describedby={descriptionId}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-river"
      />
    </label>
  );
}

export function CountyDetailMapView({
  echoUpdatedAt,
  map: initialMap,
  streamMiles,
  stateStreamMiles,
  statewide = false
}: {
  echoUpdatedAt?: string;
  map: CountyMapRecord;
  streamMiles: CountyRecord["streamMiles"];
  stateStreamMiles: CountyRecord["streamMiles"];
  statewide?: boolean;
}) {
  const [stateMapLayers, setStateMapLayers] = useState<Partial<CountyMapRecord>>({});
  const map = useMemo(() => statewide ? { ...initialMap, ...stateMapLayers } : initialMap, [initialMap, stateMapLayers, statewide]);
  const areaName = statewide ? "Tennessee" : `${map.name} County`;
  const [stateLayerStatus, setStateLayerStatus] = useState<Partial<Record<LayerKey, string>>>({});
  const [stateLayerAttempt, setStateLayerAttempt] = useState(0);
  const loadedStateLayers = useRef(new Set<LayerKey>());
  const stateRequests = useRef(new Map<LayerKey, AbortController>());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null);
  const hoveredFeatureKeyRef = useRef("");
  const landUseRef = useRef<LoadedLandUse | null>(null);
  const landUseVisibleRef = useRef(false);
  const landUsePopupRef = useRef<maplibregl.Popup | null>(null);
  const landUseHoveredClassRef = useRef<number | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [ms4Areas, setMs4Areas] = useState<FeatureCollection>(EMPTY_COLLECTION);
  const [ms4Status, setMs4Status] = useState("Select MS4 areas to load saved TDEC data.");
  const [ms4LastEdited, setMs4LastEdited] = useState<number>();
  const [ms4RetrievedAt, setMs4RetrievedAt] = useState("");
  const ms4Loaded = useRef(false);
  const [ms4Attempt, setMs4Attempt] = useState(0);
  const [epaImpairment, setEpaImpairment] = useState<FeatureCollection>(EMPTY_COLLECTION);
  const [permits, setPermits] = useState<FeatureCollection>(EMPTY_COLLECTION);
  const [echoViolations, setEchoViolations] = useState<FeatureCollection>(EMPTY_COLLECTION);
  const [epaStatusLabel, setEpaStatusLabel] = useState("Loading EPA status...");
  const [permitStatusLabel, setPermitStatusLabel] = useState("Loading TDEC permits...");
  const [echoStatusLabel, setEchoStatusLabel] = useState("Loading EPA ECHO violations...");
  const [addressQuery, setAddressQuery] = useState("");
  const [addressStatus, setAddressStatus] = useState("");
  const [addressResults, setAddressResults] = useState<AddressCandidate[]>([]);
  const [landUseStatus, setLandUseStatus] = useState("");
  const [landUseLegend, setLandUseLegend] = useState<{ year: number; classes: LandUseClass[] } | null>(null);
  const [visibleLayers, setVisibleLayers] = useState<Record<LayerKey, boolean>>({
    ms4: false,
    watershed: false,
    utilities: false,
    protected: false,
    landfills: false,
    superfund: false,
    wastewater: false,
    landuse: false,
    districts: false,
    impaired: true,
    permits: false,
    echo: false
  });

  const countyBounds = useMemo(() => collectionBounds([map.county as FeatureCollection]), [map.county]);
  // County summaries measure streams clipped to the county boundary. Live EPA
  // features intersect a bounding box and may extend beyond the county.
  const epaStats = streamStatusPercentages(streamMiles);
  const stateStats = streamStatusPercentages(stateStreamMiles);

  const permitStats = useMemo(() => {
    const active = permits.features.filter((feature) => feature.properties?.permit_status === "Active").length;
    const pending = permits.features.filter((feature) => feature.properties?.permit_status === "Pending").length;
    return { active, pending };
  }, [permits]);

  const echoStats = useMemo(() => {
    const current = echoViolations.features.filter((feature) => feature.properties?.echo_current_violation === true).length;
    return {
      current,
      recent: echoViolations.features.length - current
    };
  }, [echoViolations]);

  const utilityStats = useMemo(() => {
    const features = featureCollection(map.waterUtilities as FeatureCollection).features;
    return {
      total: features.length,
      surface: features.filter((feature) => feature.properties?.source_group === "surface").length,
      groundwater: features.filter((feature) => feature.properties?.source_group === "groundwater").length,
      mixed: features.filter((feature) => feature.properties?.source_group === "mixed").length,
      unknown: features.filter((feature) => feature.properties?.source_group === "unknown").length
    };
  }, [map.waterUtilities]);

  const utilityStatusLabel =
    utilityStats.total === 0
      ? "No TDEC public water system service areas intersect the map viewport."
      : `${utilityStats.total.toLocaleString()} TDEC public water system service area${
          utilityStats.total === 1 ? "" : "s"
        } intersect the map viewport; source-water type is shown where TDEC lists PL_PSRC.`;

  const protectedAreaStats = useMemo(() => {
    const byId = new Map<string, GeoJsonProperties | null | undefined>();
    featureCollection(map.protectedAreas as FeatureCollection).features.forEach((feature) => {
      const id = propertyText(feature.properties, "padus_id");
      if (id && !byId.has(id)) {
        byId.set(id, feature.properties);
      }
    });
    const records = [...byId.values()];
    return {
      total: records.length,
      fee: records.filter((properties) => propertyText(properties, "category_group") === "fee").length,
      easement: records.filter((properties) => propertyText(properties, "category_group") === "easement").length,
      designation: records.filter((properties) => propertyText(properties, "category_group") === "designation").length,
      planning: records.filter((properties) => propertyText(properties, "category_group") === "planning").length,
      other: records.filter((properties) => propertyText(properties, "category_group") === "other").length
    };
  }, [map.protectedAreas]);

  const protectedAreaStatusLabel =
    protectedAreaStats.total === 0
      ? "No USGS PAD-US protected-area records intersect the map viewport."
      : `${protectedAreaStats.total.toLocaleString()} USGS PAD-US protected-area record${
          protectedAreaStats.total === 1 ? "" : "s"
        } intersect the map viewport, including ${protectedAreaStats.easement.toLocaleString()} easement${
          protectedAreaStats.easement === 1 ? "" : "s"
        }.`;

  const landfillStats = useMemo(() => {
    const features = featureCollection(map.landfills as FeatureCollection).features;
    return {
      total: features.length,
      active: features.filter((feature) => feature.properties?.status_group === "active").length,
      pending: features.filter((feature) => feature.properties?.status_group === "pending").length,
      inactive: features.filter((feature) => feature.properties?.status_group === "inactive").length
    };
  }, [map.landfills]);

  const landfillStatusLabel =
    landfillStats.total === 0
      ? "No TDEC solid waste landfill permit locations intersect the map viewport."
      : `${landfillStats.total.toLocaleString()} TDEC solid waste landfill location${
          landfillStats.total === 1 ? "" : "s"
        } intersect the map viewport; convenience centers and recycling records are excluded.`;

  function remoteLegendStatus(status: string): string | undefined {
    return /loading|unavailable/i.test(status) ? status : undefined;
  }

  const significantEchoCount = echoViolations.features.filter((feature) =>
    feature.properties?.echo_current_violation === true && feature.properties?.echo_significant_violation === true
  ).length;
  const superfundFeatures = map.superfundSites?.features ?? [];
  const wastewaterFeatures = map.decentralizedWastewater?.features ?? [];
  const legendGroups: LegendGroup[] = [
    {
      key: "ms4", label: "MS4 stormwater permit areas",
      status: ms4Status || undefined,
      entries: [{ label: "MS4 permit area", color: "#be185d", borderColor: "#831843", symbol: "area", count: ms4Areas.features.length }],
      note: `Municipal Separate Storm Sewer System permit areas intersecting ${areaName}. Boundaries are approximate; some are not verified by permittees. Universities and TDOT areas are excluded. Click an area for its name and permit number.${ms4LastEdited ? ` TDEC source data last edited ${formatArcGisDate(ms4LastEdited)}.` : ""}${ms4RetrievedAt ? ` Local copy refreshed ${ms4RetrievedAt}.` : ""}`,
      source: { url: MS4_SOURCE_URL, label: "TDEC MS4 Areas · source" }
    },
    {
      key: "impaired", label: "EPA impaired status", percentageScope: statewide ? "state" : "county",
      status: streamMiles.total > 0 ? undefined : "No county stream mileage data available.",
      entries: [
        { label: "Polluted", color: "#c6283e", symbol: "line", percentage: epaStats.polluted, statePercentage: stateStats.polluted },
        { label: "Good", color: "#2e7d4f", symbol: "line", percentage: epaStats.good, statePercentage: stateStats.good },
        { label: "Threatened", color: "#b87500", symbol: "line", percentage: epaStats.threatened, statePercentage: stateStats.threatened },
        { label: "Unassessed", color: "#7554a1", symbol: "line", percentage: epaStats.unassessed, statePercentage: stateStats.unassessed }
      ],
      note: statewide ? "Percent of mapped stream miles, weighted by mileage across all 95 county summaries (local 2026 assessment). Shared boundary waters may contribute to more than one county. Polluted = impaired; Good = fully supporting; Threatened = threatened; Unassessed = not assessed. Rounded percentages may not total 100%." : `Percent of ${streamMiles.total.toLocaleString(undefined, { maximumFractionDigits: 1 })} mapped stream miles within ${map.name} County, from the local 2026 assessment summary. Polluted = impaired; Good = fully supporting; Threatened = assessed as threatened; Unassessed = not assessed. State averages are weighted by stream miles across all 95 county summaries; shared boundary waters may contribute to more than one county. These county totals do not change with zoom and may differ from live EPA map records. Rounded percentages may not total 100%.`
    },
    {
      key: "districts", label: "Legislative districts",
      entries: [
        { label: "Congressional boundary (2026 plan)", color: "#547a76", symbol: "dashed" },
        { label: "State Senate boundary", color: "#af8401", symbol: "dashed" },
        { label: "State House boundary", color: "#8b742f", symbol: "dashed" }
      ],
      note: "Faint shading shows district areas. Hover for district and representative details."
    },
    {
      key: "utilities", label: "Drinking water utilities",
      entries: [
        { label: "Surface water", color: "#2e7d9a", borderColor: "#1f5f78", symbol: "area", count: utilityStats.surface },
        { label: "Groundwater", color: "#6f8f5f", borderColor: "#547a5b", symbol: "area", count: utilityStats.groundwater },
        { label: "GWUDI / mixed", color: "#af8401", borderColor: "#8b742f", symbol: "area", count: utilityStats.mixed },
        { label: "Unknown source", color: "#8a9890", borderColor: "#66746c", symbol: "area", count: utilityStats.unknown }
      ]
    },
    {
      key: "protected", label: "Protected areas",
      entries: [
        { label: "PAD-US fee area", color: "#2e7d4f", borderColor: "#1f6b42", symbol: "area", count: protectedAreaStats.fee },
        { label: "Conservation easement", color: "#9f4f2a", borderColor: "#7f3e24", symbol: "area", count: protectedAreaStats.easement },
        { label: "Protected designation", color: "#7554a1", borderColor: "#5f4385", symbol: "area", count: protectedAreaStats.designation },
        { label: "Planning boundary", color: "#66746c", borderColor: "#4f5f56", symbol: "area", count: protectedAreaStats.planning },
        { label: "Other protected area", color: "#8a9890", borderColor: "#66746c", symbol: "area", count: protectedAreaStats.other }
      ]
    },
    {
      key: "landfills", label: "Landfills",
      entries: [
        { label: "Active landfill", color: "#9f4f2a", symbol: "point", count: landfillStats.active },
        { label: "Pending landfill", color: "#af8401", symbol: "point", count: landfillStats.pending },
        { label: "Inactive / historic landfill", color: "#665f56", symbol: "point", count: landfillStats.inactive }
      ]
    },
    {
      key: "wastewater", label: "Decentralized wastewater",
      entries: [{ label: "Surveyed system (one point per permit)", color: "#7c3aed", symbol: "point", count: wastewaterFeatures.length }],
      note: "TDEC drip survey locations; may represent a drip field. Survey coverage is not a complete statewide inventory or confirmation of current operation. Click a point for system and permit details."
    },
    {
      key: "superfund", label: "Superfund sites",
      entries: [
        { label: "Current NPL site", color: "#b91c1c", symbol: "point", count: superfundFeatures.filter((feature) => feature.properties.Status === "NPL Site").length },
        { label: "Deleted NPL site", color: "#64748b", symbol: "point", count: superfundFeatures.filter((feature) => feature.properties.Status === "Deleted NPL Site").length },
        { label: "Other Superfund status", color: "#d97706", symbol: "point", count: superfundFeatures.filter((feature) => feature.properties.Status !== "NPL Site" && feature.properties.Status !== "Deleted NPL Site").length }
      ],
      note: "Click a marker for EPA details. These are reference locations, not contamination boundaries; sites may span multiple counties."
    },
    {
      key: "permits", label: "TDEC permits", status: remoteLegendStatus(permitStatusLabel),
      entries: [
        { label: "Active permit", color: "#3b6e63", symbol: "point", count: permitStats.active },
        { label: "Pending permit", color: "#f5bf54", symbol: "point", count: permitStats.pending }
      ]
    },
    {
      key: "echo", label: "ECHO violations", status: remoteLegendStatus(echoStatusLabel),
      entries: [
        { label: "Current significant violation", color: "#b91c1c", symbol: "point", count: significantEchoCount },
        { label: "Other current violation", color: "#df5b2f", symbol: "point", count: echoStats.current - significantEchoCount },
        { label: "Recent violation", color: "#6b4bb1", symbol: "point", count: echoStats.recent }
      ]
    },
    {
      key: "watershed", label: "Watershed area",
      entries: [{ label: "HUC8 watershed area", color: "#6f8f5f", borderColor: "#3b6e63", symbol: "area" }]
    },
    {
      key: "landuse", label: "Land use / land cover",
      entries: landUseLegend?.classes.map((category) => ({ label: category.label, color: category.color, symbol: "area" })) ?? [],
      status: landUseLegend ? undefined : landUseStatus || "Loading land cover...",
      note: landUseLegend ? `${landUseLegend.year} USGS Annual NLCD. Categories present in ${areaName}; hover over the map for details.` : undefined
    }
  ];

  const displayedLegendGroups = legendGroups.map((group) => {
    if (!statewide || !STATEWIDE_LAYERS.some((key) => key === group.key)) return group;
    return { ...group, status: stateLayerStatus[group.key] || (loadedStateLayers.current.has(group.key) ? undefined : "Loading statewide layer...") };
  });

  useEffect(() => {
    const requests = stateRequests.current;
    return () => { requests.forEach((controller) => controller.abort()); requests.clear(); };
  }, []);

  useEffect(() => {
    if (!statewide) return;
    for (const layer of STATEWIDE_LAYERS) {
      if (!visibleLayers[layer] || loadedStateLayers.current.has(layer) || stateRequests.current.has(layer)) continue;
      const controller = new AbortController();
      stateRequests.current.set(layer, controller);
      const timeout = window.setTimeout(() => controller.abort(), 60000);
      setStateLayerStatus((current) => ({ ...current, [layer]: "Loading statewide layer..." }));
      void fetch(assetPath(`/map-data/statewide/${layer}.json`), { signal: controller.signal }).then(async (response) => {
        if (!response.ok) throw new Error("Layer unavailable");
        const data = await response.json() as StatewideLayerData;
        if (controller.signal.aborted) return;
        if (layer === "impaired") {
          if (!data.map?.impairment?.features) throw new Error("Invalid stream layer");
          setEpaImpairment(localImpairmentFallback({ ...initialMap, impairment: data.map.impairment }));
          setEpaStatusLabel("Local 2026 statewide assessment lines, assembled from county data.");
        } else if (layer === "permits" || layer === "echo") {
          if (data.collection?.type !== "FeatureCollection" || !Array.isArray(data.collection.features)) throw new Error("Invalid permit layer");
          if (layer === "permits") {
            setPermits(data.collection);
            setPermitStatusLabel(`${data.collection.features.length.toLocaleString()} active or pending permit records from the statewide prepared data`);
          } else {
            setEchoViolations(data.collection);
            setEchoStatusLabel(`Statewide prepared ECHO records${echoUpdatedAt ? ` updated ${echoUpdatedAt}` : ""}`);
          }
        } else {
          if (!data.map || !Object.keys(data.map).length) throw new Error("Invalid statewide layer");
          setStateMapLayers((current) => ({ ...current, ...data.map }));
        }
        loadedStateLayers.current.add(layer);
        setStateLayerStatus((current) => ({ ...current, [layer]: "" }));
      }).catch(() => {
        // A timeout is retryable; an unmounted view has already cleared its requests.
        if (stateRequests.current.get(layer) === controller) setStateLayerStatus((current) => ({ ...current, [layer]: "Statewide layer unavailable. Use Retry unavailable layers to try again." }));
      }).finally(() => {
        window.clearTimeout(timeout);
        if (stateRequests.current.get(layer) === controller) stateRequests.current.delete(layer);
      });
    }
  }, [statewide, visibleLayers, stateLayerAttempt, initialMap, echoUpdatedAt]);

  const echoViolationRecords = useMemo(() => {
    return [...echoViolations.features].sort((a, b) => {
      const aCurrent = a.properties?.echo_current_violation === true ? 1 : 0;
      const bCurrent = b.properties?.echo_current_violation === true ? 1 : 0;
      if (aCurrent !== bCurrent) {
        return bCurrent - aCurrent;
      }

      const countDiff =
        propertyNumber(b.properties, "echo_violation_count") - propertyNumber(a.properties, "echo_violation_count");
      if (countDiff !== 0) {
        return countDiff;
      }

      return propertyText(a.properties, "echo_display_name").localeCompare(
        propertyText(b.properties, "echo_display_name")
      );
    });
  }, [echoViolations]);

  const detailCollections = useMemo(() => {
    const districts = (Object.keys(map.districts) as Array<keyof CountyMapRecord["districts"]>).flatMap((chamber) =>
      featureCollection(map.districts[chamber] as FeatureCollection).features.map((feature) => {
        const district = propertyText(feature.properties, "district");
        const member = chamber === "congressional"
          ? TENNESSEE_CONGRESSIONAL_ELECTION_WINNERS[`TN-${district.padStart(2, "0")}`]
          : TENNESSEE_LEGISLATORS[`${chamber === "house" ? "H" : "S"}${district}`];
        return { ...feature, properties: { ...feature.properties, panel_layer: `${chamber}-fill`,
          panel_chamber: chamber === "congressional" ? "Congressional" : chamber === "house" ? "State House" : "State Senate",
          panel_member: member ? `${member.name} (${member.party})${chamber === "congressional" ? " · 2026 election winner; term begins January 3, 2027" : ""}` : "Member not listed" } };
      })
    );
    return {
      impaired: epaImpairment.features, echo: echoViolationRecords, permits: permits.features,
      ms4: ms4Areas.features, utilities: featureCollection(map.waterUtilities as FeatureCollection).features, protected: featureCollection(map.protectedAreas as FeatureCollection).features,
      landfills: featureCollection(map.landfills as FeatureCollection).features, wastewater: featureCollection(map.decentralizedWastewater as FeatureCollection).features,
      superfund: featureCollection(map.superfundSites as FeatureCollection).features, watershed: featureCollection(map.watersheds as FeatureCollection).features, districts, landuse: []
    } satisfies Record<LayerKey, Feature[]>;
  }, [map, epaImpairment, echoViolationRecords, permits, ms4Areas]);

  useEffect(() => {
    if (!visibleLayers.ms4 || ms4Loaded.current) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    setMs4Status("Loading saved MS4 areas...");
    setMs4Areas(EMPTY_COLLECTION);
    setMs4LastEdited(undefined);
    void loadMs4Areas(map.slug, controller.signal).then(({ collection, lastEdited, retrievedAt }) => {
      if (cancelled) return;
      setMs4Areas(collection);
      setMs4LastEdited(lastEdited);
      setMs4RetrievedAt(retrievedAt);
      ms4Loaded.current = true;
      setMs4Status(collection.features.length ? "" : `No MS4 areas are mapped by TDEC for ${areaName}. This dataset excludes universities and TDOT areas.`);
    }).catch(() => {
      if (!cancelled) setMs4Status("Saved MS4 data unavailable. Retry to load the layer.");
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [map.slug, visibleLayers.ms4, ms4Attempt, areaName]);

  useEffect(() => {
    if (mapReady && mapRef.current) setGeoJsonSource(mapRef.current, "ms4-areas", ms4Areas);
  }, [mapReady, ms4Areas]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const mapInstance = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [-86.4, 35.85],
      zoom: 6.2,
      attributionControl: false
    });

    mapInstance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapInstance.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: '<a href="https://www.usgs.gov/centers/eros/science/annual-nlcd-data-access" target="_blank" rel="noopener noreferrer">USGS Annual NLCD</a>'
    }), "bottom-right");
    mapRef.current = mapInstance;

    mapInstance.on("load", () => setMapReady(true));

    return () => {
      popupRef.current?.remove();
      hoverPopupRef.current?.remove();
      landUsePopupRef.current?.remove();
      markerRef.current?.remove();
      mapInstance.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mapInstance = mapRef.current;
    landUseVisibleRef.current = visibleLayers.landuse;
    if (!visibleLayers.landuse) {
      landUsePopupRef.current?.remove();
      landUseHoveredClassRef.current = null;
    }
    if (!mapReady || !mapInstance || !visibleLayers.landuse) {
      return;
    }
    if (landUseRef.current) {
      mapInstance.setLayoutProperty("landuse-raster", "visibility", "visible");
      return;
    }
    const controller = new AbortController();
    setLandUseStatus("Loading land cover...");
    (statewide ? loadStateLandUse(controller.signal) : loadCountyLandUse(map.slug, controller.signal)).then((data) => {
      if (controller.signal.aborted) {
        return;
      }
      mapInstance.addSource("landuse", {
        type: "image",
        url: data.county.imageUrl,
        coordinates: data.county.coordinates
      });
      const beforeId = mapInstance.getStyle().layers?.find((layer) => layer.id !== "osm")?.id;
      mapInstance.addLayer({
        id: "landuse-raster",
        type: "raster",
        source: "landuse",
        layout: { visibility: "visible" },
        paint: { "raster-opacity": 0.65, "raster-resampling": "nearest", "raster-fade-duration": 0 }
      }, beforeId);
      landUseRef.current = data;
      setLandUseLegend({
        year: data.year,
        classes: [...data.classesByColor.values()].filter((category) =>
          !data.county.classCounts || (data.county.classCounts[category.id] ?? 0) > 0
        )
      });
      setLandUseStatus(`${data.year} NLCD · Hover over the map for land-cover details.`);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setLandUseStatus("Land cover unavailable. Turn the layer off and on to retry.");
      }
    });
    return () => controller.abort();
  }, [map.slug, mapReady, visibleLayers.landuse, statewide]);

  useEffect(() => {
    if (statewide || !countyBounds) {
      return;
    }

    let cancelled = false;
    const activeCountyBounds = countyBounds;

    async function loadRemoteLayers() {
      setEpaStatusLabel("Loading EPA status...");
      setPermitStatusLabel("Loading TDEC permits...");
      setEchoStatusLabel("Loading EPA ECHO violations...");

      try {
        const epaCollection = await loadEpaImpairment(activeCountyBounds);
        if (!cancelled) {
          setEpaImpairment(epaCollection);
          setEpaStatusLabel(`${epaCollection.features.length.toLocaleString()} EPA assessment segments`);
        }
      } catch {
        if (!cancelled) {
          const fallback = localImpairmentFallback(map);
          setEpaImpairment(fallback);
          setEpaStatusLabel("EPA service unavailable; showing local 2026 303(d) fallback");
        }
      }

      try {
        const cachedPermits = await loadCachedWeeklyLayer(map.slug, "tdec-permits.geojson");
        const permitCollection = cachedPermits ?? (await loadTdecPermits(map.name));
        if (!cancelled) {
          setPermits(permitCollection);
          setPermitStatusLabel(
            `${permitCollection.features.length.toLocaleString()} active or pending permits` +
              (cachedPermits ? " from weekly cache" : " from live TDEC service")
          );
        }
      } catch {
        if (!cancelled) {
          setPermits(EMPTY_COLLECTION);
          setPermitStatusLabel("TDEC permit layer unavailable");
        }
      }

      try {
        const cachedEchoViolations = await loadCachedWeeklyLayer(map.slug, "echo-violations.geojson");
        const echoCollection = cachedEchoViolations ?? (await loadEchoViolations(map.name));
        const storedCacheLabel = echoUpdatedAt
          ? ` from stored ECHO cache updated ${echoUpdatedAt}`
          : " from stored ECHO cache";
        if (!cancelled) {
          setEchoViolations(echoCollection);
          setEchoStatusLabel(
            echoCollection.features.length === 0
              ? `No active ECHO CWA permits with recent noncompliance returned${
                  cachedEchoViolations ? storedCacheLabel : " from live ECHO service"
                }`
              : `${echoCollection.features.length.toLocaleString()} ECHO CWA permits with recent noncompliance` +
                  (cachedEchoViolations ? storedCacheLabel : " from live ECHO service")
          );
        }
      } catch {
        if (!cancelled) {
          setEchoViolations(EMPTY_COLLECTION);
          setEchoStatusLabel("EPA ECHO violation layer unavailable");
        }
      }
    }

    void loadRemoteLayers();
    return () => {
      cancelled = true;
    };
  }, [countyBounds, echoUpdatedAt, map, statewide]);

  useEffect(() => {
    const mapInstance = mapRef.current;
    if (!mapReady || !mapInstance || !countyBounds) {
      return;
    }

    if (!mapInstance.getSource("ms4-areas")) setGeoJsonSource(mapInstance, "ms4-areas", EMPTY_COLLECTION);
    setGeoJsonSource(mapInstance, "watersheds", map.watersheds as FeatureCollection);
    setGeoJsonSource(mapInstance, "county", map.county as FeatureCollection);
    setGeoJsonSource(mapInstance, "senate", map.districts.senate as FeatureCollection);
    setGeoJsonSource(mapInstance, "house", map.districts.house as FeatureCollection);
    setGeoJsonSource(mapInstance, "congressional", map.districts.congressional as FeatureCollection);
    setGeoJsonSource(mapInstance, "water-utilities", featureCollection(map.waterUtilities as FeatureCollection));
    setGeoJsonSource(mapInstance, "protected-areas", featureCollection(map.protectedAreas as FeatureCollection));
    setGeoJsonSource(mapInstance, "landfills", featureCollection(map.landfills as FeatureCollection));
    setGeoJsonSource(mapInstance, "superfund", featureCollection(map.superfundSites as FeatureCollection));
    setGeoJsonSource(mapInstance, "decentralized-wastewater", featureCollection(map.decentralizedWastewater as FeatureCollection));
    setGeoJsonSource(mapInstance, "epa-impairment", epaImpairment);
    setGeoJsonSource(mapInstance, "permits", permits);
    setGeoJsonSource(mapInstance, "echo-violations", echoViolations);
    addCountyMapLayers(mapInstance);

    if (statewide) {
      mapInstance.setPaintProperty("county-outline", "line-width", 0.8);
      mapInstance.setPaintProperty("epa-impairment-line", "line-width", ["interpolate", ["linear"], ["zoom"], 5, 0.4, 8, 1.2, 12, 2.6]);
    }
  }, [countyBounds, echoViolations, epaImpairment, map, mapReady, permits, statewide]);

  useEffect(() => {
    if (mapReady && mapRef.current && countyBounds) {
      mapRef.current.fitBounds(paddedBounds(countyBounds), { padding: 44, duration: 0 });
    }
  }, [countyBounds, mapReady]);

  useEffect(() => {
    const mapInstance = mapRef.current;
    if (!mapReady || !mapInstance) {
      return;
    }

    Object.entries(LAYER_GROUPS).forEach(([key, layerIds]) => {
      layerIds.forEach((layerId) => {
        if (mapInstance.getLayer(layerId)) {
          mapInstance.setLayoutProperty(
            layerId,
            "visibility",
            visibleLayers[key as LayerKey] ? "visible" : "none"
          );
        }
      });
    });
  }, [mapReady, visibleLayers, echoViolations, epaImpairment, permits]);

  useEffect(() => {
    const mapInstance = mapRef.current;
    if (!mapReady || !mapInstance) {
      return;
    }

    const clearHover = () => {
      clearHoverHighlight(mapInstance);
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = null;
      hoveredFeatureKeyRef.current = "";
      mapInstance.getCanvas().style.cursor = "";
      landUsePopupRef.current?.remove();
      landUseHoveredClassRef.current = null;
    };

    const handleClick = (event: maplibregl.MapMouseEvent) => {
      landUsePopupRef.current?.remove();
      const layers = INTERACTIVE_LAYERS.filter((layerId) => mapInstance.getLayer(layerId));
      const features = mapInstance.queryRenderedFeatures(event.point, { layers });
      const districtFeatures = uniqueDistrictFeatures(features);
      const pointFeature = features.find(
        (feature) =>
          feature.layer.id.startsWith("landfill") ||
          feature.layer.id === "superfund-sites" ||
          feature.layer.id === "decentralized-wastewater" ||
          feature.layer.id.startsWith("permit") ||
          feature.layer.id.startsWith("echo-")
      );
      const feature = features[0];

      if (!feature) {
        popupRef.current?.remove();
        return;
      }

      popupRef.current?.remove();
      hoverPopupRef.current?.remove();

      if (pointFeature) {
        popupRef.current = new maplibregl.Popup({
          maxWidth: "340px",
          className: pointFeature.layer.id === "decentralized-wastewater" ? "wastewater-popup" : ""
        })
          .setLngLat(event.lngLat)
          .setHTML(popupHtml(pointFeature))
          .addTo(mapInstance);
        return;
      }

      if (districtFeatures.length > 0) {
        setDistrictHoverHighlights(mapInstance, districtFeatures);
        popupRef.current = new maplibregl.Popup({ maxWidth: "340px" })
          .setLngLat(event.lngLat)
          .setHTML(districtStackPopupHtml(districtFeatures))
          .addTo(mapInstance);
        return;
      }

      popupRef.current = new maplibregl.Popup({ maxWidth: "320px" })
        .setLngLat(event.lngLat)
        .setHTML(popupHtml(feature))
        .addTo(mapInstance);
    };

    const handleMove = (event: maplibregl.MapMouseEvent) => {
      landUsePopupRef.current?.remove();
      const hoverLayers = HOVER_LAYERS.filter((layerId) => mapInstance.getLayer(layerId));
      const hoverFeatures = mapInstance.queryRenderedFeatures(event.point, { layers: hoverLayers });
      const districtFeatures = uniqueDistrictFeatures(hoverFeatures);

      const landfillFeature = hoverFeatures.find((feature) => feature.layer.id.startsWith("landfill"));

      if (landfillFeature) {
        const key = hoverFeatureKey(landfillFeature);
        const html = hoverPopupHtml(landfillFeature);

        if (key && key !== hoveredFeatureKeyRef.current) {
          setHoverHighlight(mapInstance, landfillFeature);
          hoveredFeatureKeyRef.current = key;
        }

        if (html) {
          if (!hoverPopupRef.current) {
            hoverPopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              maxWidth: "340px",
              offset: 12
            });
          }

          hoverPopupRef.current
            .setLngLat(event.lngLat)
            .setHTML(html)
            .addTo(mapInstance);
        }

        mapInstance.getCanvas().style.cursor = "pointer";
        return;
      }

      if (districtFeatures.length > 0) {
        const key = `districts:${districtStackKey(districtFeatures)}`;
        const html = districtStackPopupHtml(districtFeatures);

        if (key !== hoveredFeatureKeyRef.current) {
          setDistrictHoverHighlights(mapInstance, districtFeatures);
          hoveredFeatureKeyRef.current = key;
        }

        if (html) {
          if (!hoverPopupRef.current) {
            hoverPopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              maxWidth: "340px",
              offset: 12
            });
          }

          hoverPopupRef.current
            .setLngLat(event.lngLat)
            .setHTML(html)
            .addTo(mapInstance);
        }

        mapInstance.getCanvas().style.cursor = "pointer";
        return;
      }

      const protectedAreaFeature = hoverFeatures.find((feature) => feature.layer.id.startsWith("protected-area"));

      if (protectedAreaFeature) {
        const key = hoverFeatureKey(protectedAreaFeature);
        const html = hoverPopupHtml(protectedAreaFeature);

        if (key && key !== hoveredFeatureKeyRef.current) {
          setHoverHighlight(mapInstance, protectedAreaFeature);
          hoveredFeatureKeyRef.current = key;
        }

        if (html) {
          if (!hoverPopupRef.current) {
            hoverPopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              maxWidth: "340px",
              offset: 12
            });
          }

          hoverPopupRef.current
            .setLngLat(event.lngLat)
            .setHTML(html)
            .addTo(mapInstance);
        }

        mapInstance.getCanvas().style.cursor = "pointer";
        return;
      }

      const serviceAreaFeature = hoverFeatures.find((feature) => feature.layer.id.startsWith("ms4-") || feature.layer.id.startsWith("utility"));

      if (serviceAreaFeature) {
        const key = hoverFeatureKey(serviceAreaFeature);
        const html = hoverPopupHtml(serviceAreaFeature);

        if (key && key !== hoveredFeatureKeyRef.current) {
          setHoverHighlight(mapInstance, serviceAreaFeature);
          hoveredFeatureKeyRef.current = key;
        }

        if (html) {
          if (!hoverPopupRef.current) {
            hoverPopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              maxWidth: "320px",
              offset: 12
            });
          }

          hoverPopupRef.current
            .setLngLat(event.lngLat)
            .setHTML(html)
            .addTo(mapInstance);
        }

        mapInstance.getCanvas().style.cursor = "pointer";
        return;
      }

      const hoverFeature = hoverFeatures.find((feature) => feature.layer.id.startsWith("watershed"));

      if (hoverFeature) {
        const key = hoverFeatureKey(hoverFeature);
        const html = hoverPopupHtml(hoverFeature);

        if (key && key !== hoveredFeatureKeyRef.current) {
          setHoverHighlight(mapInstance, hoverFeature);
          hoveredFeatureKeyRef.current = key;
        }

        if (html) {
          if (!hoverPopupRef.current) {
            hoverPopupRef.current = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              maxWidth: "300px",
              offset: 12
            });
          }

          hoverPopupRef.current
            .setLngLat(event.lngLat)
            .setHTML(html)
            .addTo(mapInstance);
        }

        mapInstance.getCanvas().style.cursor = "pointer";
        return;
      }

      clearHover();

      const landUse = landUseVisibleRef.current ? landUseRef.current : null;
      const category = landUse ? sampleLandUse(landUse, event.lngLat.lng, event.lngLat.lat) : undefined;
      if (landUse && category) {
        if (!landUsePopupRef.current) {
          landUsePopupRef.current = new maplibregl.Popup({
            closeButton: false, closeOnClick: false, maxWidth: "320px", offset: 12,
            className: "landuse-popup"
          });
        }
        if (landUseHoveredClassRef.current !== category.id) {
          landUsePopupRef.current.setHTML(`<div class="space-y-2 text-sm">
            <p class="font-semibold"><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${category.color}" aria-hidden="true"></span> ${escapeHtml(category.label)}</p>
            <p>${escapeHtml(category.description)}</p>
            <p class="text-xs">USGS Annual NLCD ${landUse.year} · Approx. ${landUse.resolution} m sampled cells.</p>
            <p class="text-xs">NLCD classes: ${category.codes.join(", ")}. General land-cover context; small features may be omitted. Not zoning or a parcel designation.</p>
          </div>`);
          landUseHoveredClassRef.current = category.id;
        }
        landUsePopupRef.current.setLngLat(event.lngLat).addTo(mapInstance);
      }

      const layers = INTERACTIVE_LAYERS.filter((layerId) => mapInstance.getLayer(layerId));
      const features = mapInstance.queryRenderedFeatures(event.point, { layers });
      mapInstance.getCanvas().style.cursor = features.length > 0 ? "pointer" : "";
    };

    mapInstance.on("click", handleClick);
    mapInstance.on("mousemove", handleMove);
    mapInstance.getCanvas().addEventListener("mouseleave", clearHover);
    return () => {
      mapInstance.off("click", handleClick);
      mapInstance.off("mousemove", handleMove);
      mapInstance.getCanvas().removeEventListener("mouseleave", clearHover);
    };
  }, [mapReady]);

  async function handleAddressSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const query = addressQuery.trim();
    if (!query || !countyBounds) {
      return;
    }

    setAddressStatus("Searching...");
    setAddressResults([]);

    try {
      const searchText = /\b(TN|Tennessee)\b/i.test(query)
        ? query
        : statewide ? `${query}, TN` : `${query}, ${map.name} County, TN`;
      const params = new URLSearchParams({
        SingleLine: searchText,
        outFields: "Match_addr,Score,Addr_type,Subregion,City,Postal",
        maxLocations: "6",
        outSR: "4326",
        f: "json"
      });

      const response = await fetch(`${TNMAP_LOCATOR_URL}?${params.toString()}`);
      if (!response.ok) {
        throw new Error(`Locator request failed with ${response.status}`);
      }
      const payload = (await response.json()) as GeocodeResponse;
      const candidates = (payload.candidates ?? []).filter((candidate) =>
        pointIsInBounds(candidate.location.x, candidate.location.y, countyBounds)
      );

      setAddressResults(candidates);
      if (candidates.length === 0) {
        setAddressStatus(statewide ? "No matches in Tennessee." : "No matches inside this county.");
        return;
      }

      setAddressStatus(`${candidates.length} match${candidates.length === 1 ? "" : "es"}`);
      zoomToAddress(candidates[0]);
    } catch {
      setAddressStatus("Address search unavailable.");
    }
  }

  function zoomToAddress(candidate: AddressCandidate) {
    const mapInstance = mapRef.current;
    if (!mapInstance) {
      return;
    }

    markerRef.current?.remove();
    markerRef.current = new maplibregl.Marker({ color: "#2f3834" })
      .setLngLat([candidate.location.x, candidate.location.y])
      .addTo(mapInstance);

    mapInstance.flyTo({
      center: [candidate.location.x, candidate.location.y],
      zoom: Math.max(mapInstance.getZoom(), 12.5),
      essential: true
    });
  }

  function zoomToLayerFeature(key: LayerKey, feature: Feature) {
    const mapInstance = mapRef.current;
    const bounds = collectionBounds([{ type: "FeatureCollection", features: [feature] }]);
    if (!mapInstance || !bounds) return;
    const coordinates: [number, number] = pointCoordinates(feature) ?? [(bounds.minLon + bounds.maxLon) / 2, (bounds.minLat + bounds.maxLat) / 2];
    const layerIds: Record<LayerKey, string> = {
      echo: "echo-violations", impaired: "epa-impairment-line", permits: "permits",
      utilities: "utility-fill", protected: "protected-area-fill", landfills: "landfills",
      wastewater: "decentralized-wastewater", superfund: "superfund-sites", ms4: "ms4-fill",
      watershed: "watershed-fill", districts: propertyText(feature.properties, "panel_layer"), landuse: "landuse"
    };
    popupRef.current?.remove();
    popupRef.current = new maplibregl.Popup({ maxWidth: "320px" })
      .setLngLat(coordinates)
      .setHTML(popupHtml({ layer: { id: layerIds[key] }, properties: feature.properties }))
      .addTo(mapInstance);
    if (feature.geometry?.type === "Point") {
      mapInstance.flyTo({ center: coordinates, zoom: Math.max(mapInstance.getZoom(), 12.5), essential: true });
    } else {
      mapInstance.fitBounds(paddedBounds(bounds), { padding: 44, maxZoom: 13 });
    }
    containerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <section id="county-map" className="card scroll-mt-6 overflow-hidden">
      <div className={`border-b border-ink/10 ${statewide ? "px-4 py-3 sm:px-5" : "p-4 sm:p-6"}`}>
        {!statewide && <p className="text-xs uppercase tracking-normal text-river">County map</p>}
        <h2 className={`${statewide ? "" : "mt-2 "}text-2xl font-semibold`}>{areaName} interactive map</h2>
        {!statewide && <>
        <p className="mt-2 text-sm leading-6 text-ink/75 lg:hidden">Explore water, permits, and policy layers. Open Layers to choose what appears on the map.</p>
        <p className="mt-3 hidden max-w-3xl text-sm leading-6 text-ink/75 lg:block">
          <GlossaryText text="Address search, EPA assessment status, legislative districts, MS4 stormwater permit areas, protected areas, drinking water utility areas, decentralized wastewater systems, landfill locations, TDEC permit records, EPA ECHO compliance signals, and HUC8 watershed areas are now layered on an interactive map." />
        </p>
        <Link href="/glossary" className="mt-2 inline-block text-sm">Acronyms and map terms explained</Link>
        </>}
      </div>

      <div className={`grid min-w-0 gap-4 p-3 sm:p-6 lg:gap-6 ${statewide ? "lg:grid-cols-[minmax(0,1fr)_260px]" : "lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.75fr)]"}`}>
        <aside className="contents lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:block lg:space-y-4">

          <div className="order-1 rounded-lg border border-ink/10 bg-white/90 px-4 py-2 lg:p-5">
            <MobileDisclosure title={`Layers · ${Object.values(visibleLayers).filter(Boolean).length} selected`}>
              <p className="hidden text-xs uppercase tracking-normal text-river lg:block">Layers</p>
              <div className="mt-4 space-y-2">
                <LayerToggle
                  checked={visibleLayers.impaired}
                  label="EPA impaired status"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, impaired: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.districts}
                  label="Legislative districts"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, districts: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.ms4}
                  label="MS4 stormwater permit areas"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, ms4: checked }))}
                />
                {visibleLayers.ms4 && ms4Status.includes("unavailable") ? (
                  <button type="button" onClick={() => setMs4Attempt((attempt) => attempt + 1)} className="min-h-11 rounded-md border border-ink/20 px-3 py-2 text-sm font-semibold text-river">Retry MS4 areas</button>
                ) : null}
                <LayerToggle
                  checked={visibleLayers.utilities}
                  label="Drinking water utilities"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, utilities: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.protected}
                  label="Protected areas"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, protected: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.landfills}
                  label="Landfills"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, landfills: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.wastewater}
                  label="Decentralized wastewater"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, wastewater: checked }))}
                />
                {statewide || (map.superfundSites?.features.length ?? 0) > 0 ? (
                  <LayerToggle
                    checked={visibleLayers.superfund}
                    label="Superfund sites"
                    onChange={(checked) => setVisibleLayers((current) => ({ ...current, superfund: checked }))}
                  />
                ) : null}
                <LayerToggle
                  checked={visibleLayers.permits}
                  label="TDEC permits"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, permits: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.echo}
                  label="ECHO violations"
                  descriptionId={visibleLayers.echo ? "echo-layer-explanation" : undefined}
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, echo: checked }))}
                />
                {visibleLayers.echo ? (
                  <div className="rounded-md border border-ink/10 bg-sand/60 p-3 text-xs leading-5 text-ink/75" id="echo-layer-explanation">
                    <p className="font-semibold text-ink">What do ECHO violations mean?</p>
                    <p className="mt-2">
                      <GlossaryText text="ECHO (Enforcement and Compliance History Online) is EPA's compliance database. These markers show Clean Water Act discharge permits with recent noncompliance. Flags can reflect pollutant-limit exceedances, missed monitoring reports, or other permit requirements." />
                    </p>
                    <p className="mt-2">
                      Counts represent quarters with noncompliance over roughly three years, rather
                      than individual incidents. Current and past violations differ; a marker alone
                      does not establish current river conditions. Open a marker&apos;s detailed report
                      for the reported issues and dates.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                      <a href="https://echo.epa.gov/help/facility-search/water-search-results-help" target="_blank" rel="noreferrer">EPA explanation</a>
                      <Link href="/glossary#echo">Acronym glossary</Link>
                    </div>
                  </div>
                ) : null}
                <LayerToggle
                  checked={visibleLayers.watershed}
                  label="Watershed area"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, watershed: checked }))}
                />
                <LayerToggle
                  checked={visibleLayers.landuse}
                  label="Land use / land cover"
                  onChange={(checked) => setVisibleLayers((current) => ({ ...current, landuse: checked }))}
                />
                {visibleLayers.landuse && landUseStatus ? (
                  <p className="text-xs leading-5 text-ink/65" role="status">{landUseStatus}</p>
                ) : null}
              </div>
              {statewide && Object.entries(stateLayerStatus).some(([key, status]) => visibleLayers[key as LayerKey] && status.includes("unavailable")) ? (
                <button type="button" onClick={() => setStateLayerAttempt((value) => value + 1)} className="mt-3 min-h-11 rounded-md border border-ink/20 px-3 py-2 text-sm font-semibold text-river">Retry unavailable layers</button>
              ) : null}
            </MobileDisclosure>
          </div>

          <div className="order-3">
            <CountyMapLegend groups={displayedLegendGroups.filter((group) => visibleLayers[group.key])} />
          </div>
        </aside>
        <div className={`order-2 min-w-0 lg:col-start-1 lg:row-start-1 ${statewide ? "flex flex-col gap-4" : "space-y-4"}`}>
          <form onSubmit={handleAddressSearch} className={`rounded-lg border border-ink/10 bg-white/90 ${statewide ? "order-2 p-3 lg:order-1" : "p-5"}`}>
            <label htmlFor={`address-search-${map.slug}`} className={statewide ? "sr-only" : "text-xs uppercase tracking-normal text-river"}>
              Address search
            </label>
            {!statewide && <p className="mt-2 text-sm text-ink/65">Include street address and city in your search prompt</p>}
            <div className={`${statewide ? "" : "mt-4 "}flex gap-2`}>
              <input
                id={`address-search-${map.slug}`}
                type="search"
                value={addressQuery}
                onChange={(event) => setAddressQuery(event.target.value)}
                placeholder={statewide ? "Street address and city" : `Search ${areaName}`}
                className="min-w-0 flex-1 rounded-lg border border-ink/15 bg-sand px-3 py-2 text-sm text-ink outline-none ring-0"
              />
              <button
                type="submit"
                className="rounded-lg bg-river px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
              >
                Search
              </button>
            </div>
            {addressStatus ? <p className="mt-3 text-sm text-ink/65">{addressStatus}</p> : null}
            {addressResults.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {addressResults.map((candidate) => (
                  <li key={`${candidate.address}-${candidate.score}`}>
                    <button
                      type="button"
                      onClick={() => zoomToAddress(candidate)}
                      className="w-full rounded-lg border border-ink/10 bg-sand px-3 py-2 text-left text-sm text-ink transition hover:border-gold/45"
                    >
                      <span className="block font-medium">{candidate.address}</span>
                      <span className="text-xs text-ink/55">Score {candidate.score.toFixed(1)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </form>

          <div className={`${statewide ? "order-1 lg:order-2 " : ""}overflow-hidden rounded-lg border border-ink/10 bg-mist`}>
            <div ref={containerRef} className={statewide ? "h-[65svh] min-h-[420px] max-h-[760px] w-full" : "h-[560px] min-h-[420px] w-full"} />
          </div>

        </div>
        <div className="order-4 grid min-w-0 gap-4 md:grid-cols-2 lg:col-start-1 lg:row-start-2">
          <MapLayerDetails
            groups={displayedLegendGroups.filter((group) => visibleLayers[group.key]).map((group) => ({
              key: group.key, label: group.label, features: detailCollections[group.key],
              status: group.key === "impaired" ? (statewide ? stateLayerStatus.impaired || (!loadedStateLayers.current.has("impaired") ? "Loading statewide layer..." : undefined) : /loading/i.test(epaStatusLabel) ? epaStatusLabel : undefined)
                : group.key === "ms4" ? remoteLegendStatus(ms4Status) : group.status
            }))}
            areaName={areaName}
            onSelect={zoomToLayerFeature}
            landUseClasses={landUseLegend?.classes ?? []}
          />

          <div className="rounded-lg border border-ink/10 bg-white/90 p-5 text-sm leading-6 text-ink/70">
            <p className="text-xs uppercase tracking-normal text-river">Map inclusions</p>
            {statewide ? <>
              <p className="mt-4">All county map layers are available across Tennessee. Select the layers you need, then zoom in for details.</p>
              <p className="mt-2">Most layers use the latest prepared datasets in this site; update dates vary by source. MS4 areas use a saved TDEC snapshot, with its refresh date shown in the legend. No records in a layer does not establish that an area has no environmental concerns.</p>
              <Link href="/sources" className="mt-3 inline-block">Review data sources and dates</Link>
            </> : <>            <p className="mt-4">{epaStatusLabel}</p>
            <p className="mt-2">{utilityStatusLabel}</p>
            <p className="mt-2">{protectedAreaStatusLabel}</p>
            <p className="mt-2">{landfillStatusLabel}</p>
            <p className="mt-2">
              {wastewaterFeatures.length} decentralized wastewater survey permit locations in {areaName}
              {map.decentralizedWastewaterUpdatedAt ? `; retrieved ${map.decentralizedWastewaterUpdatedAt}` : ""}.
              {wastewaterFeatures.length === 0 ? " No systems are listed here in this TDEC survey; other systems may exist." : " Click a purple point for the SOP number, system name, and listed permittee."}
            </p>
            <p className="mt-2">
              {map.superfundSites?.features.length ?? 0} EPA Superfund sites associated with {areaName}
              {map.superfundUpdatedAt ? `; retrieved ${map.superfundUpdatedAt}` : ""}.
            </p>
            <p className="mt-2">{permitStatusLabel}</p>
            <p className="mt-2">{echoStatusLabel}</p>
            </>}

          </div>
        </div>
      </div>
    </section>
  );
}

export function CountyDetailMap({
  echoUpdatedAt,
  slug,
  name,
  streamMiles,
  stateStreamMiles
}: {
  echoUpdatedAt?: string;
  slug: string;
  name: string;
  streamMiles: CountyRecord["streamMiles"];
  stateStreamMiles: CountyRecord["streamMiles"];
}) {
  const [map, setMap] = useState<CountyMapRecord | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadMap() {
      setLoadFailed(false);

      try {
        const response = await fetch(assetPath(`/data/county-maps/${slug}.json`));
        if (!response.ok) {
          throw new Error(`Map request failed with ${response.status}`);
        }
        const countyMap = (await response.json()) as CountyMapRecord;
        if (!cancelled) {
          setMap(countyMap);
        }
      } catch {
        if (!cancelled) {
          setLoadFailed(true);
        }
      }
    }

    setMap(null);
    void loadMap();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (map) {
    return <CountyDetailMapView echoUpdatedAt={echoUpdatedAt} map={map} streamMiles={streamMiles} stateStreamMiles={stateStreamMiles} />;
  }

  return (
    <section id="county-map" className="card scroll-mt-6 overflow-hidden">
      <div className="border-b border-ink/10 p-6">
        <p className="text-xs uppercase tracking-normal text-river">County map</p>
        <h2 className="mt-2 text-2xl font-semibold">{name} County interactive map</h2>
      </div>
      <div className="p-6">
        <div className="flex min-h-[420px] items-center justify-center rounded-lg border border-ink/10 bg-mist text-sm text-ink/60">
          {loadFailed ? "County map could not be loaded." : "Loading county map..."}
        </div>
      </div>
    </section>
  );
}
