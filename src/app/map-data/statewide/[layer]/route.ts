import { getStatewideLayer, getStatewideOverview } from "@/lib/statewide.server";
import { STATEWIDE_LAYERS } from "@/lib/statewideTypes";

export const dynamic = "force-static";

export function generateStaticParams() {
  return ["overview", ...STATEWIDE_LAYERS].map((layer) => ({ layer: `${layer}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ layer: string }> }) {
  const { layer: filename } = await params;
  if (!filename.endsWith(".json")) return Response.json({ error: "Unknown map layer" }, { status: 404 });
  const layer = filename.slice(0, -5);
  if (layer === "overview") return Response.json(getStatewideOverview());
  const known = STATEWIDE_LAYERS.find((value) => value === layer);
  if (!known) return Response.json({ error: "Unknown map layer" }, { status: 404 });
  return Response.json(getStatewideLayer(known));
}
