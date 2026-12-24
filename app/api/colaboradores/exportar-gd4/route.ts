import { pode } from "@/lib/permissoes";
import { obterAtor } from "@/lib/sessao";
import { exportarGd4 } from "@/lib/servicos/gd4";

/** Planilha de apoio ao cadastro no GD4. Leva CPF: só administração e RH. */
export async function GET(req: Request) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  if (!pode(a, "admissao.gerir")) return new Response("Sem permissão", { status: 403 });
  const q = new URL(req.url).searchParams;
  const r = await exportarGd4(a, { obraId: q.get("obra") || null, incluirAfastados: q.get("afastados") === "1" });
  if (!r) return new Response("Obra não encontrada", { status: 404 });
  return new Response(r.arquivo, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${r.nome}"`, "Cache-Control": "private, no-store",
  } });
}
