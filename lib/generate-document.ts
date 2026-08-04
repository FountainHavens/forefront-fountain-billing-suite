import { PDFDocument, rgb, LineCapStyle } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { createBillingGenerator, type BillingData } from "./generator2";
import { loadGeneratorAssets } from "./generator-assets";
import { documentFilename } from "./billing-format";

export type GenerateDocumentInput = BillingData;

export async function generateDocumentPdf(
  data: GenerateDocumentInput
): Promise<{ bytes: Uint8Array; filename: string }> {
  const assets = await loadGeneratorAssets();
  const generate = createBillingGenerator({ PDFDocument, rgb, LineCapStyle, fontkit }, assets);
  const bytes = await generate(data);
  const filename = documentFilename({
    company: data.company,
    type: data.type,
    customerName: data.customerName,
    number: data.number,
  });
  return { bytes, filename };
}
