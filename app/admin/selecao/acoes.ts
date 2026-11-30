"use server";
import { redirect } from "next/navigation";
import type { Estado } from "@/components/formulario";
import type { Pergunta } from "@/db/schema";
import { executar, txt } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { criarQuestionario, decidirCandidatura, novaVersao, publicarVersao, salvarRascunhoQuestionario } from "@/lib/servicos/selecao";

export async function decidirAcao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("selecao.decidir");
  return executar(async () => { await decidirCandidatura(a, id, txt(f, "para"), txt(f, "motivo")); return "Situação atualizada."; }, ["/admin/selecao"]);
}

export async function criarQuestionarioAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("questionario.editar");
  let id = "";
  const r = await executar(async () => { id = (await criarQuestionario(a, { titulo: txt(f, "titulo"), funcaoId: txt(f, "funcaoId") || null })).id; });
  if (r?.erro) return r;
  redirect(`/admin/selecao/questionarios/${id}`);
}

export async function salvarQuestionarioAcao(versaoId: string, dados: { instrucoes: string; perguntas: Pergunta[] }): Promise<Estado> {
  const a = await exigirEquipe("questionario.editar");
  return executar(async () => { await salvarRascunhoQuestionario(a, versaoId, dados); return "Rascunho salvo."; }, ["/admin/selecao/questionarios"]);
}

export async function publicarAcao(versaoId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("questionario.editar");
  return executar(async () => { await publicarVersao(a, versaoId); return "Versão publicada. Novas candidaturas usam esta versão; as antigas continuam com a que responderam."; }, ["/admin/selecao/questionarios"]);
}

export async function novaVersaoAcao(questionarioId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("questionario.editar");
  let id = "";
  const r = await executar(async () => { id = (await novaVersao(a, questionarioId)).id; });
  if (r?.erro) return r;
  redirect(`/admin/selecao/questionarios/${id}`);
}
