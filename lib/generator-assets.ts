import type { GeneratorAssets } from "./generator2";

const ASSET_FILES: Record<keyof GeneratorAssets, string> = {
  ffHeaderInvoice: "ffHeaderInvoice.png",
  ffHeaderReceipt: "ffHeaderReceipt.png",
  ffFooter: "ffFooter.png",
  fhSidebar: "fhSidebar.png",
  mvLogo: "mvLogo.png",
  fontReg: "fontReg.ttf",
  fontBold: "fontBold.ttf",
  fontItal: "fontItal.ttf",
  fontPopBold: "fontPopBold.ttf",
  fontPopMed: "fontPopMed.ttf",
};

let cached: Promise<GeneratorAssets> | null = null;

async function fetchBytes(filename: string): Promise<Uint8Array> {
  const res = await fetch(`/generator-assets/${filename}`);
  if (!res.ok) throw new Error(`Failed to load generator asset: ${filename}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function loadGeneratorAssets(): Promise<GeneratorAssets> {
  if (!cached) {
    cached = (async () => {
      const [
        ffHeaderInvoice,
        ffHeaderReceipt,
        ffFooter,
        fhSidebar,
        mvLogo,
        fontReg,
        fontBold,
        fontItal,
        fontPopBold,
        fontPopMed,
      ] = await Promise.all([
        fetchBytes(ASSET_FILES.ffHeaderInvoice),
        fetchBytes(ASSET_FILES.ffHeaderReceipt),
        fetchBytes(ASSET_FILES.ffFooter),
        fetchBytes(ASSET_FILES.fhSidebar),
        fetchBytes(ASSET_FILES.mvLogo),
        fetchBytes(ASSET_FILES.fontReg),
        fetchBytes(ASSET_FILES.fontBold),
        fetchBytes(ASSET_FILES.fontItal),
        fetchBytes(ASSET_FILES.fontPopBold),
        fetchBytes(ASSET_FILES.fontPopMed),
      ]);
      return {
        ffHeaderInvoice,
        ffHeaderReceipt,
        ffFooter,
        fhSidebar,
        mvLogo,
        fontReg,
        fontBold,
        fontItal,
        fontPopBold,
        fontPopMed,
      };
    })();
  }
  return cached;
}
