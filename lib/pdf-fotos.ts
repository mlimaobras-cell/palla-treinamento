// Junta fotos (JPG/PNG) e PDFs num único PDF — várias fotos do celular viram um documento só.
// As fotos chegam já reduzidas pelo navegador (lado maior até 1600 px, JPEG ~80%), o que poupa dados no canteiro.
import { PDFDocument } from "pdf-lib";

export type Parte = { tipo: string; bytes: Buffer };

const A4 = { w: 595.28, h: 841.89 };
const MARGEM = 24;

export async function juntarEmPdf(partes: Parte[]): Promise<Buffer> {
  if (!partes.length) throw new Error("Nenhum arquivo recebido.");
  const doc = await PDFDocument.create();
  for (const p of partes) {
    // cópia própria: o pdf-lib lê o ArrayBuffer inteiro e ignora o deslocamento de Buffers do pool do Node
    const bytes = new Uint8Array(p.bytes);
    if (p.tipo === "application/pdf") {
      const origem = await PDFDocument.load(bytes, { ignoreEncryption: true }).catch(() => { throw new Error("Um dos PDFs está danificado ou protegido por senha."); });
      const paginas = await doc.copyPages(origem, origem.getPageIndices());
      paginas.forEach((pg) => doc.addPage(pg));
      continue;
    }
    if (p.tipo !== "image/jpeg" && p.tipo !== "image/png") throw new Error("Formato não aceito. Envie foto (JPG/PNG) ou PDF.");
    const img = p.tipo === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const paisagem = img.width > img.height;
    const pagina = doc.addPage(paisagem ? [A4.h, A4.w] : [A4.w, A4.h]);
    const { width, height } = pagina.getSize();
    const escala = Math.min((width - 2 * MARGEM) / img.width, (height - 2 * MARGEM) / img.height, 1.5);
    const w = img.width * escala, h = img.height * escala;
    pagina.drawImage(img, { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
  }
  doc.setProducer("Portal Grupo Palla");
  return Buffer.from(await doc.save());
}
