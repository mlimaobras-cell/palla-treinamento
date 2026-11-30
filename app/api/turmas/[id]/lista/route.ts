import { auditar } from "@/lib/auditoria";
import { pode } from "@/lib/permissoes";
import { obterAtor } from "@/lib/sessao";
import { pdfListaPresenca } from "@/lib/servicos/turmas";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  if (!pode(a, "turma.gerir") && !pode(a, "pratica.registrar")) return new Response("Sem permissão", { status: 403 });
  const { id } = await params;
  const pdf = await pdfListaPresenca(id).catch(() => null);
  if (!pdf) return new Response("Não encontrado", { status: 404 });
  await auditar(a, "turma.lista_gerada", "turma", id);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="lista-presenca-${id.slice(0, 8)}.pdf"`, "Cache-Control": "private, no-store" } });
}
