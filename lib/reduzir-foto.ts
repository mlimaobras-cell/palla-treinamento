// Só no navegador: reduz a foto no próprio aparelho antes do envio (lado maior até 1600 px, JPEG 80%).
const LADO_MAX = 1600;

export async function reduzirFoto(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error(`Não consegui abrir a foto ${f.name}. Tente tirar de novo.`);
  const esc = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("Falha ao preparar a foto."))), "image/jpeg", 0.8));
}
