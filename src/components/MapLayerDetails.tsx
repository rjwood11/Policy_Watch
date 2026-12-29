"use client";

import { useState } from "react";
import type { Feature } from "geojson";
import type { LayerKey } from "@/components/CountyMapLegend";
import { GlossaryText } from "@/components/GlossaryText";
import type { LandUseClass } from "@/lib/landuse";

export type LayerDetailsGroup = {
  key: LayerKey;
  label: string;
  status?: string;
  features: Feature[];
};

function recordText(key: LayerKey, feature: Feature): [string, string] {
  const p = feature.properties ?? {};
  const text = (...fields: string[]) => fields.map((field) => p[field]).find((value) => value !== undefined && value !== null && value !== "")?.toString() ?? "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" · ");
  switch (key) {
    case "echo": {
      const count = Number(p.echo_violation_count) || 0;
      return [text("echo_source_id", "SourceID", "echo_display_name") || "ECHO permit", join(`${count} noncompliance quarter${count === 1 ? "" : "s"}`, text("echo_latest_violation"))];
    }
    case "impaired": return [text("assessmentunitname", "waterbody", "assessmentunitidentifier") || "Assessment segment", join(text("status_label", "overallstatus", "status"), text("impairment_causes"))];
    case "permits": return [text("PERMIT_NUMBER") || "TDEC permit", join(text("PERMITTEE_NAME"), text("permit_status", "PERMITTING_ACTION"), text("PERMIT_TYPE"))];
    case "utilities": return [text("system_name") || "Drinking water utility", join(text("pwsid"), text("source_type"), text("ownership"))];
    case "protected": return [text("unit_name", "local_name") || "Protected area", join(text("category"), text("owner_name", "owner_type_label"))];
    case "landfills": return [text("landfill_name") || "Landfill", join(text("status_label"), text("permit_numbers"))];
    case "wastewater": return [text("system_name") || "Decentralized wastewater system", join(text("permit_number"), text("permittee"))];
    case "superfund": return [text("Site_Name") || "Superfund site", join(text("Site_EPA_ID"), text("Status"))];
    case "ms4": return [text("NAME") || "MS4 permit area", text("PERMIT_NUM") ? `Permit: ${text("PERMIT_NUM")}` : "Permit number not listed"];
    case "watershed": return [text("name") || "Watershed", text("huc8") ? `HUC8: ${text("huc8")}` : ""];
    case "districts": return [join(text("panel_chamber"), `District ${text("district")}`), text("panel_member")];
    case "landuse": return ["Land cover", ""];
  }
}

function LayerRecords({ group, areaName, onSelect, landUseClasses }: {
  group: LayerDetailsGroup;
  areaName: string;
  onSelect: (key: LayerKey, feature: Feature) => void;
  landUseClasses: LandUseClass[];
}) {
  const [limit, setLimit] = useState(8);
  return <section className="py-4 first:pt-0 last:pb-0" aria-label={group.label}>
    <h4 className="text-sm font-semibold"><GlossaryText text={group.key === "echo" ? "ECHO permit violations" : group.label} /></h4>
    {group.status ? <p className="mt-3 text-sm leading-6 text-ink/65" role="status">{group.status}</p> : group.key === "landuse" ? <>
      <p className="mt-2 text-xs leading-5 text-ink/65">Land cover describes mapped surface categories, rather than individual facility records. Hover over the map for the category at a location.</p>
      <ul className="mt-3 max-h-72 space-y-3 overflow-auto pr-1">{landUseClasses.map((category) => <li key={category.id} className="text-sm">
        <span className="font-medium">{category.label}</span>
        <p className="mt-1 text-xs leading-5 text-ink/65">{category.description}</p>
      </li>)}</ul>
    </> : group.features.length ? <>
      <p className="mt-2 text-xs leading-5 text-ink/65">{group.features.length.toLocaleString()} loaded records for {areaName}. Select a record to locate it on the map.</p>
      <ul className="mt-3 max-h-72 space-y-2 overflow-auto pr-1">
        {group.features.slice(0, limit).map((feature, index) => {
          const [title, detail] = recordText(group.key, feature);
          return <li key={index}><button type="button" onClick={() => onSelect(group.key, feature)} className="min-h-11 w-full rounded-lg border border-ink/10 bg-sand px-3 py-2 text-left text-sm text-ink transition hover:border-gold/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-river">
            <span className="block break-words font-medium">{title}</span>
            {detail && <span className="mt-1 block break-words text-xs leading-5 text-ink/65"><GlossaryText text={detail} /></span>}
          </button></li>;
        })}
      </ul>
      {group.features.length > limit && <button type="button" className="mt-3 min-h-11 text-sm font-medium text-river underline" onClick={() => setLimit((value) => value + 8)}>Show more records ({Math.min(limit, group.features.length).toLocaleString()} of {group.features.length.toLocaleString()})</button>}
    </> : <p className="mt-3 text-sm leading-6 text-ink/65">{group.key === "echo" ? `No current or recent ECHO CWA permit violations are listed for ${areaName}.` : `No records are available in the loaded ${group.label.toLowerCase()} layer for ${areaName}.`}</p>}
  </section>;
}

export function MapLayerDetails({ groups, areaName, onSelect, landUseClasses }: {
  groups: LayerDetailsGroup[];
  areaName: string;
  onSelect: (key: LayerKey, feature: Feature) => void;
  landUseClasses: LandUseClass[];
}) {
  return <section aria-labelledby="map-layer-details-title" className="min-w-0 rounded-lg border border-ink/10 bg-white/90 p-5">
    <h3 id="map-layer-details-title" className="text-xs uppercase tracking-normal text-river">Selected layer details</h3>
    {groups.length ? <div className="mt-4 divide-y divide-ink/10">{groups.map((group) => <LayerRecords key={group.key} group={group} areaName={areaName} onSelect={onSelect} landUseClasses={landUseClasses} />)}</div> : <p className="mt-4 text-sm leading-6 text-ink/65">Select a map layer to see its records and details.</p>}
  </section>;
}
