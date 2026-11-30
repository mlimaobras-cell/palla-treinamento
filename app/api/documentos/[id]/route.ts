import { auditar } from "@/lib/auditoria";
import { podeAbrirDocumento } from "@/lib/servicos/admissao";
import { obterAtor } from "@/lib/sessao";
import { lerArquivo, urlAssinada } from "@/lib/servicos/documentos";

const TIPOS: Record<string, string> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

/** Download de documento com controle de acesso e registro (ASO é dado sensível). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  const { d, ok } = await podeAbrirDocumento(a, id);
  if (!d?.arquivoPath) return new Response("Não encontrado", { status: 404 });
  if (!ok) return new Response("Sem permissão", { status: 403 });
  await auditar(a, "documento.acessado", "documento", id, { tipo: d.tipo, colaboradorId: d.colaboradorId, categoriaId: d.categoriaId ?? null });
  // Storage: URL assinada de 60 s gerada agora, depois da checagem (nunca link público permanente)
  const assinada = await urlAssinada(d.arquivoPath, 60);
  if (assinada) return Response.redirect(assinada, 302);
  const bytes = await lerArquivo(d.arquivoPath);
  const ext = d.arquivoPath.slice(d.arquivoPath.lastIndexOf("."));
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": TIPOS[ext] ?? "application/octet-stream", "Content-Disposition": "inline", "Cache-Control": "private, no-store" },
  });
}
