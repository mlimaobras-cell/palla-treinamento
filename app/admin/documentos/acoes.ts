"use server";
import { redirect } from "next/navigation";
import type { Estado } from "@/components/formulario";
import { dataOuNull, executar, txt } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { anexarCentral, aprovarRevisao, criarDocumentoCentral, devolverRevisao, novaRevisao, registrarConferenciaCentral, salvarCategoria } from "@/lib/servicos/central";

const BASE = "/admin/documentos";
async function arquivos(f: FormData, campo = "arquivo") {
  const l = f.getAll(campo).filter((x): x is File => x instanceof File && x.size > 0);
  if (!l.length) throw new Error("Escolha o arquivo (PDF ou fotos).");
  return Promise.all(l.map(async (x) => ({ tipo: x.type, bytes: Buffer.from(await x.arrayBuffer()) })));
}
const dados = (f: FormData) => ({
  titulo: txt(f, "titulo"), setor: txt(f, "setor"), revisao: txt(f, "revisao"),
  emitidoEm: dataOuNull(f, "emitidoEm"), proximaRevisao: dataOuNull(f, "proximaRevisao"), validoAte: dataOuNull(f, "validoAte"), observacao: txt(f, "observacao"),
});

export async function criarDocumentoAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("documento.gerir");
  let serie = "";
  const r = await executar(async () => {
    const d = await criarDocumentoCentral(a, {
      ...dados(f), categoriaId: txt(f, "categoriaId"), escopo: txt(f, "escopo") as "EMPRESA",
      empresaId: txt(f, "empresaId") || null, unidadeId: txt(f, "unidadeId") || null, obraId: txt(f, "obraId") || null, colaboradorId: txt(f, "colaboradorId") || null,
    }, await arquivos(f));
    serie = d.serieId!;
  });
  if (r?.erro) return r;
  redirect(`${BASE}/${serie}`);
}

export async function novaRevisaoAcao(serieId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("documento.gerir");
  return executar(async () => { await novaRevisao(a, serieId, dados(f), await arquivos(f)); return "Revisão enviada. A vigente continua disponível até a aprovação."; }, [BASE]);
}

export async function decidirRevisaoAcao(documentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("documento.gerir");
  return executar(async () => {
    if (txt(f, "decisao") === "devolver") { await devolverRevisao(a, documentoId, txt(f, "motivo")); return "Revisão devolvida."; }
    await aprovarRevisao(a, documentoId);
    return "Revisão aprovada: agora é a vigente; a anterior ficou obsoleta.";
  }, [BASE]);
}

export async function anexarAcao(documentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("documento.gerir");
  return executar(async () => { await anexarCentral(a, documentoId, txt(f, "papel") === "ASSINADA" ? "ASSINADA" : "ANEXO", await arquivos(f), txt(f, "descricao")); return "Anexado."; }, [BASE]);
}

export async function conferenciaAcao(documentoId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => { await registrarConferenciaCentral(a, documentoId); return "Conferência registrada."; }, [BASE]);
}

export async function salvarCategoriaAcao(id: string | null, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => {
    await salvarCategoria(a, { id: id ?? undefined, codigo: txt(f, "codigo"), nome: txt(f, "nome"), sensivel: f.get("sensivel") === "on", perfis: f.getAll("perfis").map(String), aprovadorDiferente: f.get("aprovadorDiferente") === "on", ativo: id ? f.get("ativo") === "on" : true });
    return "Categoria salva.";
  }, [BASE]);
}
