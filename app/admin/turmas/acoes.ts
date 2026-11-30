"use server";
import { redirect } from "next/navigation";
import type { Estado } from "@/components/formulario";
import { executar, txt } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { anexarListaAssinada, cancelarTurma, criarTurma, incluirParticipante, registrarPresencas, removerParticipante } from "@/lib/servicos/turmas";
import { aplicarMudancaRegistro, definirInicioObra, gerarCronograma, isoDia, reagendar } from "@/lib/servicos/cronograma";

const dataHora = (f: FormData, d: string, h: string) => new Date(`${txt(f, d)}T${txt(f, h) || "08:00"}:00-03:00`);

export async function criarTurmaAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  let id = "";
  const r = await executar(async () => {
    id = (await criarTurma(a, {
      cursoId: txt(f, "cursoId"), inicio: dataHora(f, "data", "horaInicio"), fim: dataHora(f, txt(f, "dataFim") ? "dataFim" : "data", "horaFim"),
      local: txt(f, "local"), instrutorId: txt(f, "instrutorId") || null, obraId: txt(f, "obraId") || null,
      vagas: txt(f, "vagas") ? Number(txt(f, "vagas")) : null, instrucoes: txt(f, "instrucoes"),
    })).id;
  });
  if (r?.erro) return r;
  redirect(`/admin/turmas/${id}`);
}

export async function incluirAcao(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    const ids = f.getAll("matriculaId").map(String).filter(Boolean);
    if (!ids.length) throw new Error("Marque pelo menos um funcionário.");
    const erros: string[] = [];
    let ok = 0;
    for (const id of ids) { try { await incluirParticipante(a, turmaId, id); ok++; } catch (e) { erros.push((e as Error).message); } }
    if (erros.length && !ok) throw new Error(erros.join(" "));
    return `${ok} incluído(s).${erros.length ? ` Não incluídos: ${erros.join(" ")}` : ""}`;
  }, ["/admin/turmas"]);
}

export async function removerAcao(turmaId: string, matriculaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => { await removerParticipante(a, turmaId, matriculaId, txt(f, "motivo") || "Retirado da turma"); return "Removido."; }, ["/admin/turmas"]);
}

export async function presencaAcao(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => {
    const itens = f.getAll("mid").map(String).map((mid) => ({
      matriculaId: mid, presenca: (txt(f, `p_${mid}`) === "AUSENTE" ? "AUSENTE" : "PRESENTE") as "PRESENTE" | "AUSENTE",
      nota: txt(f, `n_${mid}`) ? Number(txt(f, `n_${mid}`)) : null,
    }));
    await registrarPresencas(a, turmaId, itens);
    return "Presenças registradas. A prática de cada um é validada no registro prático do instrutor.";
  }, ["/admin/turmas"]);
}

export async function listaAssinadaAcao(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => {
    const arqs = f.getAll("arquivo").filter((x): x is File => x instanceof File && x.size > 0);
    if (!arqs.length) throw new Error("Escolha o arquivo (foto ou PDF).");
    await anexarListaAssinada(a, turmaId, await Promise.all(arqs.map(async (x) => ({ tipo: x.type, bytes: Buffer.from(await x.arrayBuffer()) }))));
    return "Lista assinada anexada.";
  }, ["/admin/turmas"]);
}

export async function cancelarTurmaAcao(turmaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => { await cancelarTurma(a, turmaId, txt(f, "motivo")); return "Turma cancelada. As datas dos participantes ficaram em aberto para reagendar."; }, ["/admin/turmas"]);
}

// ---------------------------------------------------------------- cronograma do funcionário
const rotaCrono = (id: string) => `/admin/colaboradores/${id}`;

export async function reagendarAcao(colaboradorId: string, matriculaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    await reagendar(a, matriculaId, dataHora(f, "data", "horaInicio"), dataHora(f, txt(f, "dataFim") ? "dataFim" : "data", "horaFim"), txt(f, "motivo"));
    return "Reagendado.";
  }, [rotaCrono(colaboradorId)]);
}

export async function gerarCronogramaAcao(colaboradorId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    const base = txt(f, "base") || isoDia(new Date());
    const n = await gerarCronograma(a, colaboradorId, base, { somenteSemData: f.get("todos") !== "on", motivo: txt(f, "motivo") || "Cronograma regerado pela equipe" });
    return n ? `${n} treinamento(s) com data sugerida.` : "Nada a mudar.";
  }, [rotaCrono(colaboradorId)]);
}

export async function inicioObraAcao(colaboradorId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => { await definirInicioObra(a, colaboradorId, txt(f, "data") ? new Date(`${txt(f, "data")}T08:00:00-03:00`) : null); return "Início na obra salvo."; }, [rotaCrono(colaboradorId)]);
}

export async function mudarRegistroAcao(colaboradorId: string, novaData: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    const n = await aplicarMudancaRegistro(a, colaboradorId, novaData, txt(f, "motivo"));
    return `Data de registro alterada. ${n} treinamento(s) pendente(s) mudaram de data; os concluídos ficaram como estavam.`;
  }, [rotaCrono(colaboradorId)]);
}

export async function avisarTurmaAcao(turmaId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    const { fichaTurma } = await import("@/lib/servicos/turmas");
    const { prepararMensagem } = await import("@/lib/servicos/mensagens");
    const { fmtDataHora } = await import("@/lib/formato");
    const t = await fichaTurma(turmaId);
    if (!t) throw new Error("Turma não encontrada.");
    const link = `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/colaborador`;
    let n = 0; const sem: string[] = [];
    for (const p of t.participacoes) {
      const c = p.matricula.colaborador;
      try {
        await prepararMensagem(a, { modelo: "TREINAMENTO_AGENDADO", contextoTipo: "TURMA", contextoId: turmaId, telefone: c.telefone, nome: c.nome, vars: { curso: t.curso.titulo, data: fmtDataHora(t.inicio), local: t.local, link } });
        n++;
      } catch { sem.push(c.nome); }
    }
    return `${n} mensagem(ns) pronta(s).${sem.length ? ` Sem celular válido: ${sem.join(", ")}.` : ""}`;
  }, ["/admin/turmas"]);
}

export async function renovarAcao(matriculaId: string, colaboradorId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("turma.gerir");
  return executar(async () => {
    const { renovarTreinamento } = await import("@/lib/servicos/cronograma");
    await renovarTreinamento(a, matriculaId);
    return "Renovação aberta: nova matrícula criada; o certificado anterior fica no histórico e continua valendo até a nova conclusão.";
  }, [`/admin/colaboradores/${colaboradorId}`]);
}
