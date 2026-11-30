import { NextResponse, type NextRequest } from "next/server";
import { obterAtor } from "@/lib/sessao";
import { concluirEnvio, jaImportado, receberParte } from "@/lib/servicos/importacao";

export const maxDuration = 26;

/** Importação de pastas: ?acao=verificar | parte | concluir. Só para a equipe com permissão de cadastro. */
export async function POST(req: NextRequest) {
  const a = await obterAtor();
  if (!a) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  const acao = req.nextUrl.searchParams.get("acao");
  try {
    if (acao === "verificar") {
      const b = await req.json();
      const itens: { chave: string; colaboradorId: string; hash: string }[] = Array.isArray(b?.itens) ? b.itens.slice(0, 500) : [];
      const existentes: string[] = [];
      for (const i of itens) if (await jaImportado(String(i.colaboradorId), String(i.hash))) existentes.push(String(i.chave));
      return NextResponse.json({ existentes });
    }
    if (acao === "parte") {
      const envio = req.nextUrl.searchParams.get("envio") ?? "";
      const indice = Number(req.nextUrl.searchParams.get("indice"));
      if (!Number.isInteger(indice) || indice < 0 || indice > 50) throw new Error("Parte inválida.");
      await receberParte(a, envio, indice, Buffer.from(await req.arrayBuffer()));
      return NextResponse.json({ ok: true });
    }
    if (acao === "concluir") {
      const b = await req.json();
      const data = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00`) : null);
      const r = await concluirEnvio(a, {
        envioId: String(b.envioId), partes: Number(b.partes), colaboradorId: String(b.colaboradorId), tipo: String(b.tipo),
        descricao: String(b.descricao ?? ""), caminhoOriginal: String(b.caminhoOriginal ?? ""), hash: String(b.hash),
        nomeArquivo: String(b.nomeArquivo ?? "arquivo"), mime: String(b.mime ?? ""), emitidoEm: data(b.emitidoEm), validoAte: data(b.validoAte),
      });
      return NextResponse.json(r);
    }
    return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message || "Falha no envio." }, { status: 400 });
  }
}
