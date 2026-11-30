import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pode } from "@/lib/permissoes";
import { obterAtor } from "@/lib/sessao";
import { lerArquivo } from "@/lib/servicos/documentos";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  if (!pode(a, "turma.gerir") && !pode(a, "pratica.registrar") && !pode(a, "capacitacao.aprovar")) return new Response("Sem permissão", { status: 403 });
  const t = await db.query.turmas.findFirst({ where: eq(schema.turmas.id, (await params).id) });
  if (!t?.listaAssinadaPath) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(await lerArquivo(t.listaAssinadaPath)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline", "Cache-Control": "private, no-store" } });
}
