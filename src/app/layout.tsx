import type { Metadata } from "next";
import Image from "next/image";
import { assetPath } from "@/lib/assetPath";
import { SiteHeader } from "@/components/SiteHeader";
import { CensusAttribution } from "@/components/CensusAttribution";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "PolicyWatch",
  description:
    "Tennessee environmental health, water, and policy context by county."
};

function HarpethCredit({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-center gap-3 rounded-md border border-ink/10 bg-foam/80 px-3 py-2 ${
        compact ? "max-w-fit" : ""
      }`}
    >
      <Image
        src={assetPath("/brand/HC-Logo.png")}
        alt=""
        width={523}
        height={771}
        className={compact ? "h-12 w-auto object-contain" : "h-16 w-auto object-contain"}
      />
      <div className="leading-tight">
        <p className="text-xs uppercase tracking-normal text-ink/55">Developed by</p>
        <p className="text-sm font-semibold text-ink">Harpeth Conservancy</p>
      </div>
    </div>
  );
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <SiteHeader credit={<HarpethCredit compact />} />
        <main>{children}</main>
        <footer className="mt-10 border-t border-ink/10 bg-white/80">
          <div className="shell pt-6"><CensusAttribution /></div>
          <div className="shell flex flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-ink">PolicyWatch</p>
              <p className="mt-1 text-xs leading-5 text-ink/60">
                Tennessee river health, water, and policy context by county.
              </p>
            </div>
            <HarpethCredit />
          </div>
        </footer>
      </body>
    </html>
  );
}
