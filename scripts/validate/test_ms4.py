"""Checks for complete MS4 downloads, prepared county files, and failed-refresh retention."""
import copy
import json
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

from shapely.geometry import box, mapping, shape
from scripts.refresh import ms4, online_sources


def fixture():
    return {"type": "FeatureCollection", "scope": "tennessee", "retrievedAt": "2026-01-01", "sourceLastEdited": 1767225600000,
            "features": [{"type": "Feature", "properties": {"OBJECTID": 1, "NAME": "Example", "PERMIT_NUM": "TNS000001"},
                          "geometry": mapping(box(-87, 35, -86, 36))}]}


class Ms4Tests(unittest.TestCase):
    def test_incomplete_empty_and_duplicate_downloads_are_rejected(self):
        for payload in [{"type": "FeatureCollection", "features": []},
                        {**fixture(), "features": fixture()["features"] * 2}, fixture()]:
            with self.assertRaises(ValueError):
                ms4.validate_collection(payload, [1, 2])

    def test_bad_coordinates_and_point_geometry_are_rejected(self):
        for geometry in [mapping(box(1000, 1000, 1001, 1001)), {"type": "Point", "coordinates": [-86, 35]}]:
            payload = fixture()
            payload["features"][0]["geometry"] = geometry
            with self.assertRaises(ValueError):
                ms4.validate_collection(payload)

    def test_source_topology_is_repaired_without_losing_permit_details(self):
        payload = fixture()
        payload["features"][0]["geometry"] = {"type": "Polygon", "coordinates": [[[-87, 35], [-86, 36], [-86, 35], [-87, 36], [-87, 35]]]}
        self.assertFalse(shape(payload["features"][0]["geometry"]).is_valid)
        prepared = ms4.prepare_geometry(payload)
        ms4.validate_collection(prepared, [1])
        self.assertEqual(prepared["features"][0]["properties"], payload["features"][0]["properties"])
        self.assertFalse(shape(payload["features"][0]["geometry"]).is_valid, "Original source remains intact")

    def cache_paths(self, root, stack):
        public = root / "data"
        paths = dict(PUBLIC_DATA=public, CACHE_PATH=public / "layers/ms4-areas.geojson",
                     COUNTY_DIR=public / "ms4", COUNTY_MAPS_DIR=public / "county-maps", METADATA_DIR=public / "metadata")
        stack.enter_context(patch.multiple(ms4, **paths))
        stack.enter_context(patch.object(online_sources.config, "PUBLIC_DATA", public))
        def write(path, value):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(value), encoding="utf8")
        write(paths["CACHE_PATH"], fixture())
        write(public / "counties/index.json", [{"slug": "inside"}, {"slug": "outside"}])
        for slug, geometry in [("inside", box(-86.8, 35.2, -86.2, 35.8)), ("outside", box(-85, 35, -84, 36))]:
            write(paths["COUNTY_MAPS_DIR"] / f"{slug}.json", {"county": {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": mapping(geometry)}]}})
        write(paths["METADATA_DIR"] / "data-sources.json", [])
        write(paths["METADATA_DIR"] / "last-updated.json", {})
        return paths

    def test_county_membership_empty_county_and_dates(self):
        with tempfile.TemporaryDirectory() as directory, ExitStack() as stack:
            paths = self.cache_paths(Path(directory), stack)
            ms4.apply_cached_ms4()
            inside = json.loads((paths["COUNTY_DIR"] / "inside.geojson").read_text())
            outside = json.loads((paths["COUNTY_DIR"] / "outside.geojson").read_text())
            self.assertEqual([f["properties"]["OBJECTID"] for f in inside["features"]], [1])
            self.assertEqual(outside["features"], [])
            self.assertEqual(inside["scope"], "inside")
            self.assertEqual(outside["scope"], "outside")
            self.assertEqual(inside["retrievedAt"], "2026-01-01")
            source = json.loads((paths["METADATA_DIR"] / "data-sources.json").read_text())[0]
            self.assertEqual(source["lastUpdated"], "2026-01-01", "Rebuilding from cache must not redate the download")

    def test_partial_refresh_write_restores_previous_complete_cache(self):
        with tempfile.TemporaryDirectory() as directory, ExitStack() as stack:
            paths = self.cache_paths(Path(directory), stack)
            original = paths["CACHE_PATH"].read_bytes()
            def download():
                value = copy.deepcopy(fixture())
                value["retrievedAt"] = "2026-02-01"
                paths["CACHE_PATH"].write_text(json.dumps(value))
            def fail(**_kwargs):
                paths["COUNTY_DIR"].mkdir(parents=True)
                (paths["COUNTY_DIR"] / "partial.geojson").write_text("partial")
                raise OSError("Test write failure")
            with patch.object(ms4, "refresh_cache", side_effect=download), patch.object(ms4, "apply_cached_ms4", side_effect=fail):
                with self.assertRaises(OSError):
                    ms4.refresh()
            self.assertEqual(paths["CACHE_PATH"].read_bytes(), original)
            self.assertFalse((paths["COUNTY_DIR"] / "partial.geojson").exists())

    def test_partial_source_download_does_not_replace_cache(self):
        with tempfile.TemporaryDirectory() as directory, ExitStack() as stack:
            paths = self.cache_paths(Path(directory), stack)
            original = paths["CACHE_PATH"].read_bytes()
            responses = [{"fields": [{"name": name} for name in ms4.FIELDS]}, {"objectIds": [1, 2]}]
            with patch.object(ms4, "request_json", side_effect=responses), patch.object(ms4, "fetch_paged_geojson", return_value=fixture()):
                with self.assertRaisesRegex(ValueError, "Incomplete"):
                    ms4.refresh_cache()
            self.assertEqual(paths["CACHE_PATH"].read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
