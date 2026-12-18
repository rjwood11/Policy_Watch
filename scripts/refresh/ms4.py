"""Cache TDEC MS4 polygons and prepare small county-specific map files."""
from __future__ import annotations

import argparse
import copy
import math
from datetime import date
import requests
import geopandas as gpd
from shapely import make_valid
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from scripts.common.prototype_config import PUBLIC_DATA, COUNTY_MAPS_DIR, LAYERS_DIR, METADATA_DIR
from scripts.common.source_archive import archived_refresh, archive_json
from scripts.refresh.weekly_layers import read_json, write_json, request_json, fetch_paged_geojson

DATASET = "MS4 stormwater permit areas"
SOURCE_URL = "https://services5.arcgis.com/bPacKTm9cauMXVfn/ArcGIS/rest/services/MS4_Areas/FeatureServer/0"
ABOUT_URL = "https://tdec-division-of-water-tdec.hub.arcgis.com/datasets/ms4-areas/about"
CACHE_PATH = LAYERS_DIR / "ms4-areas.geojson"
COUNTY_DIR = PUBLIC_DATA / "ms4"
FIELDS = ("OBJECTID", "NAME", "PERMIT_NUM", "LASTUPDATE", "VERIFIED", "QLP", "LAST_EDITED_DATE")


def validate_collection(payload: dict, expected_ids=None, *, allow_invalid: bool = False) -> None:
    if payload.get("type") != "FeatureCollection" or not payload.get("features"):
        raise ValueError("Invalid or empty TDEC MS4 response; previous data retained")
    seen = set()
    for feature in payload["features"]:
        properties = feature.get("properties") or {}
        identifier = properties.get("OBJECTID")
        geometry = feature.get("geometry") or {}
        if identifier is None or identifier in seen or not properties.get("NAME") or not properties.get("PERMIT_NUM"):
            raise ValueError("Missing or duplicate TDEC MS4 ID, area name, or permit number")
        if geometry.get("type") not in {"Polygon", "MultiPolygon"}:
            raise ValueError("Invalid TDEC MS4 polygon geometry")
        polygon = shape(geometry)
        if polygon.is_empty or (not allow_invalid and not polygon.is_valid) or not all(math.isfinite(value) for value in polygon.bounds):
            raise ValueError("Invalid TDEC MS4 polygon boundary")
        west, south, east, north = polygon.bounds
        if not (-180 <= west <= east <= 180 and -90 <= south <= north <= 90):
            raise ValueError("TDEC MS4 coordinates must be longitude/latitude")
        seen.add(identifier)
    if expected_ids is not None and seen != set(expected_ids):
        raise ValueError("Incomplete TDEC MS4 download; previous data retained")


def prepare_geometry(payload: dict) -> dict:
    """Repair source topology and simplify display boundaries in metres, retaining every area ID."""
    result = copy.deepcopy(payload)
    def polygon_parts(geometry):
        if geometry.geom_type == "Polygon":
            return [geometry]
        return [part for child in getattr(geometry, "geoms", []) for part in polygon_parts(child)]
    boundaries = [unary_union(polygon_parts(make_valid(shape(feature["geometry"])))) for feature in result["features"]]
    projected = gpd.GeoSeries(boundaries, crs="EPSG:4326").to_crs("EPSG:5070")
    simplified = projected.simplify(20, preserve_topology=True).to_crs("EPSG:4326")
    for feature, geometry in zip(result["features"], simplified):
        feature["geometry"] = mapping(geometry)
    result["geometrySimplificationMeters"] = 20
    return result


def refresh_cache() -> dict:
    with requests.Session() as session:
        definition = request_json(session, SOURCE_URL, params={"f": "json"})
        if set(FIELDS) - {field["name"] for field in definition.get("fields", [])}:
            raise ValueError("TDEC MS4 schema changed; previous data retained")
        ids = request_json(session, SOURCE_URL + "/query", params={"f": "json", "where": "1=1", "returnIdsOnly": "true"})
        expected = ids.get("objectIds")
        if not isinstance(expected, list) or not expected:
            raise ValueError("TDEC MS4 inventory unavailable; previous data retained")
        payload = fetch_paged_geojson(session, SOURCE_URL + "/query", {
            "f": "geojson", "where": "1=1", "outFields": ",".join(FIELDS),
            "outSR": "4326", "returnGeometry": "true", "orderByFields": "OBJECTID"
        }, max_pages=100)
    validate_collection(payload, expected, allow_invalid=True)
    archive_json("TDEC MS4 layer definition", definition, url=SOURCE_URL, kind="service-definition")
    archive_json("TDEC MS4 source features", payload, url=SOURCE_URL, params={"where": "1=1"})
    print(f"Preparing {len(payload['features'])} MS4 boundaries for local maps...", flush=True)
    payload = prepare_geometry(payload)
    validate_collection(payload, expected)
    for feature in payload["features"]:
        feature["properties"] = {key: feature["properties"].get(key) for key in FIELDS}
    edit = definition.get("editingInfo", {})
    payload.update(scope="tennessee", sourceUrl=SOURCE_URL, retrievedAt=date.today().isoformat(),
                   sourceLastEdited=edit.get("dataLastEditDate") or edit.get("lastEditDate"))
    write_json(CACHE_PATH, payload, compact=True)
    return payload


def apply_cached_ms4(*, refreshed: bool = False) -> None:
    if not CACHE_PATH.exists():
        return
    payload = read_json(CACHE_PATH)
    validate_collection(payload)
    features = [(feature, shape(feature["geometry"])) for feature in payload["features"]]
    outputs = {}
    for county in read_json(PUBLIC_DATA / "counties" / "index.json"):
        slug = county["slug"]
        record = read_json(COUNTY_MAPS_DIR / f"{slug}.json")
        boundaries = [shape(feature["geometry"]) for feature in record["county"]["features"]]
        if not boundaries or any(boundary.is_empty or not boundary.is_valid for boundary in boundaries):
            raise ValueError(f"Invalid county boundary for MS4 preparation: {slug}")
        outputs[slug] = {**payload, "scope": slug, "features": [
            feature for feature, polygon in features if any(polygon.intersects(boundary) for boundary in boundaries)
        ]}
    # Complete spatial validation before replacing files; the outer transaction
    # restores the previous complete snapshot if any write fails.
    for slug, output in outputs.items():
        write_json(COUNTY_DIR / f"{slug}.geojson", output, compact=True)
    sources_path = METADATA_DIR / "data-sources.json"
    sources = read_json(sources_path)
    previous = next((source for source in sources if source["dataset"] == DATASET), {})
    sources = [source for source in sources if source["dataset"] != DATASET]
    sources.append({
        **previous, "dataset": DATASET, "purpose": "Map municipal stormwater permit areas on county and statewide maps.",
        "sourceName": "TDEC MS4 Areas", "sourceUrl": ABOUT_URL,
        "refreshFrequency": "Existing online data refresh; manual: npm run data:refresh-ms4",
        "lastUpdated": payload["retrievedAt"],
        "lastChecked": date.today().isoformat() if refreshed else previous.get("lastChecked", payload["retrievedAt"]),
        "refreshStatus": "Current" if refreshed else previous.get("refreshStatus", "Current"),
        "notes": "Saved TDEC polygons are served locally. Source topology is repaired and map display geometry is simplified at 20 metres; area IDs and permit attributes are retained. County files contain areas intersecting the county boundary; statewide maps use the complete snapshot. Boundaries are approximate and may not be verified by permittees. TDEC excludes universities and TDOT areas. The local refresh date is separate from agency record/edit dates. Failed downloads retain the previous complete cache."
    })
    write_json(sources_path, sources)
    dates_path = METADATA_DIR / "last-updated.json"
    dates = read_json(dates_path)
    dates["ms4-areas"] = payload["retrievedAt"]
    write_json(dates_path, dates)
    print(f"Prepared {len(features)} MS4 areas for statewide and {len(outputs)} county maps.", flush=True)


def refresh() -> None:
    from scripts.refresh.online_sources import transaction
    def update():
        refresh_cache()
        apply_cached_ms4(refreshed=True)
    transaction(update)


@archived_refresh("TDEC MS4 refresh")
def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cached", action="store_true", help="Rebuild county files from the saved snapshot.")
    args = parser.parse_args()
    if args.cached:
        from scripts.refresh.online_sources import transaction
        transaction(apply_cached_ms4)
    else:
        refresh()


if __name__ == "__main__":
    main()
