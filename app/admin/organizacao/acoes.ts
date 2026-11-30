"use server";
import type { Estado } from "@/components/formulario";
import { dataOuNull, executar, txt } from "@/lib/acao";
import { ampliarEscopo, revogarEscopo } from "@/lib/servicos/escopo";
import { exigirEquipe } from "@/lib/sessao";
import { alterarObra, criarEquipe, criarUnidade } from "@/lib/servicos/organizacao";

export async function criarUnidadeAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("obra.gerir");
  return executar(async () => { const u = await criarUnidade(a, { empresaId: txt(f, "empresaId"), nome: txt(f, "nome"), cidade: txt(f, "cidade"), uf: txt(f, "uf") }); return `Unidade ${u.nome} cadastrada.`; }, ["/admin/organizacao"]);
}
export async function criarEquipeAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("obra.gerir");
  return executar(async () => { const e = await criarEquipe(a, { obraId: txt(f, "obraId"), nome: txt(f, "nome"), liderId: txt(f, "liderId") || null }); return `Equipe ${e.nome} cadastrada.`; }, ["/admin/organizacao"]);
}
export async function alterarObraAcao(obraId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("obra.gerir");
  return executar(async () => {
    await alterarObra(a, obraId, {
      unidadeId: txt(f, "unidadeId") || null, status: txt(f, "status") as "EM_ANDAMENTO", cidade: txt(f, "cidade") || null,
      uf: txt(f, "uf").toUpperCase().slice(0, 2) || null, gestorId: txt(f, "gestorId") || null,
    });
    return "Obra atualizada.";
  }, ["/admin/organizacao"]);
}

export async function ampliarEscopoAcao(usuarioId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("escopo.gerir");
  return executar(async () => { await ampliarEscopo(a, { usuarioId, obraId: txt(f, "obraId"), validoAte: dataOuNull(f, "validoAte"), motivo: txt(f, "motivo") }); return "Obra autorizada."; }, ["/admin/equipe"]);
}
export async function revogarEscopoAcao(escopoId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("escopo.gerir");
  return executar(async () => { await revogarEscopo(a, escopoId); return "Autorização revogada."; }, ["/admin/equipe"]);
}
