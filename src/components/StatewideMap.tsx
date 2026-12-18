"use client";

import { useEffect, useState } from "react";
import { CountyDetailMapView } from "@/components/CountyDetailMap";
import { assetPath } from "@/lib/assetPath";
import type { CountyMapRecord, CountyRecord } from "@/lib/data";

export function StatewideMap({ streamMiles, echoUpdatedAt }: { streamMiles: CountyRecord["streamMiles"]; echoUpdatedAt?: string }) {
  const [map, setMap] = useState<CountyMapRecord>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void fetch(assetPath("/map-data/statewide/overview.json"), { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Statewide overview unavailable");
      const data = await response.json() as CountyMapRecord;
      if (data.county?.type !== "FeatureCollection" || !data.county.features.length) throw new Error("Invalid state boundary");
      setMap(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  if (map) return <CountyDetailMapView map={map} streamMiles={streamMiles} stateStreamMiles={streamMiles} echoUpdatedAt={echoUpdatedAt} statewide />;
  return <section className="card p-6" aria-live="polite">
    <h2 className="text-2xl font-semibold">Tennessee interactive map</h2>
    <p className="mt-4">{failed ? "The statewide map could not be loaded." : "Loading the statewide map…"}</p>
    {failed ? <button type="button" className="mt-4 min-h-11 rounded-md border border-ink/20 px-4 py-2" onClick={() => setAttempt((value) => value + 1)}>Retry statewide map</button> : null}
  </section>;
}
