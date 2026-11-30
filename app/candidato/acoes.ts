"use server";
import { revalidatePath } from "next/cache";
import type { Estado } from "@/components/formulario";
import { executar, txt } from "@/lib/acao";
import { exigirCandidato } from "@/lib/sessao";
import { desistir, novaCandidatura, salvarCandidatura } from "@/lib/servicos/selecao";

/** Salva o rascunho ou envia. As respostas chegam como r_<perguntaId> (várias, nas de múltipla escolha). */
export async function salvarCandidaturaAcao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirCandidato();
  const enviar = f.get("enviar") === "1";
  const respostas: Record<string, string | string[]> = {};
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("r_")) continue;
    const pid = k.slice(2);
    const val = String(v);
    const atual = respostas[pid];
    respostas[pid] = atual === undefined ? val : ([] as string[]).concat(atual, val);
  }
  // múltipla escolha sempre como lista
  for (const k of f.getAll("multi")) if (respostas[String(k)] !== undefined) respostas[String(k)] = ([] as string[]).concat(respostas[String(k)]);
  const r = await executar(async () => {
    const s = await salvarCandidatura(a, id, {
      funcaoId: txt(f, "funcaoId"), cidade: txt(f, "cidade"), uf: txt(f, "uf"),
      experiencia: txt(f, "experiencia"), disponibilidade: txt(f, "disponibilidade"), qualificacoes: txt(f, "qualificacoes"),
    }, respostas, enviar);
    return s.enviada ? "Candidatura enviada! O RH vai analisar e você acompanha por aqui." : "Rascunho salvo. Você pode continuar depois.";
  });
  revalidatePath("/candidato");
  return r;
}

export async function desistirAcao(id: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirCandidato();
  return executar(async () => { await desistir(a, id); return "Candidatura encerrada."; }, ["/candidato"]);
}

export async function novaCandidaturaAcao(_: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirCandidato();
  return executar(async () => { await novaCandidatura(a); return "Nova candidatura criada."; }, ["/candidato"]);
}
