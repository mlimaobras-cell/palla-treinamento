import { obterAtor } from "@/lib/sessao";
import { pode } from "@/lib/permissoes";
import { lerParametros } from "@/lib/emissao-parametros";
import { pdfDoLote } from "@/lib/servicos/emissao-livre";

/** PDF único com os documentos escolhidos na emissão livre (certificados, avaliação, carta de anuência, proficiência). */
export async function GET(req: Request) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  if (!pode(a, "certificado.emitir_livre")) return new Response("Sem permissão", { status: 403 });
  const url = new URL(req.url);
  try {
    const pdf = await pdfDoLote(a, lerParametros(url.searchParams));
    const nome = (url.searchParams.get("arquivo") || "documentos-treinamento").replace(/[^\w.-]+/g, "-");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${nome}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return new Response((e as Error).message || "Não foi possível gerar o PDF.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
