// Cronograma de treinamentos (Etapa 3). Versão desta etapa: o sistema SUGERE as datas a partir da data de registro e da
// matriz aplicável (pré-requisitos, 8 h por dia, jornada 08–12 e 13–17, sem fins de semana e feriados nacionais),
// SINALIZA sobreposição e o que não fica pronto antes do início na obra, e o RH/SST ajusta. Ajuste manual exige motivo
// e não aceita sobreposição. Calendário por obra e recursos práticos (PTA, guindaste, instrutor) ficam como evolução.
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { exigir, type Ator } from "@/lib/permissoes";
import { programar } from "./programacao";

/** Situações que já não entram no cronograma (concluídas, encerradas ou aguardando só a assinatura do RT). */
export const FORA_DO_CRONOGRAMA = new Set(["CAPACITADO", "CANCELADA", "AGUARDANDO_APROVACAO"]);
const ETAPA_ORDEM: Record<string, number> = { ANTES_DO_INICIO: 0, ANTES_DA_ATIVIDADE: 1, APOS_INICIO: 2 };
export const ETAPA_EXIGIDA: Record<string, string> = {
  ANTES_DO_INICIO: "Antes de começar na obra", ANTES_DA_ATIVIDADE: "Antes da atividade específica", APOS_INICIO: "Pode ser depois do início",
};

// ---------------------------------------------------------------- horário (Brasília, UTC−3, sem horário de verão)
const HORA_INICIO = 8; // 08:00; almoço 12:00–13:00
const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
/** Converte "horas de trabalho já usadas no dia" em relógio (pula o almoço). */
const relogio = (usadas: number, fim = false) => HORA_INICIO + usadas + (usadas > 4 || (!fim && usadas === 4) ? 1 : 0);
export const emHorario = (diaIso: string, usadas: number, fim = false) => new Date(`${diaIso}T${hhmm(relogio(usadas, fim))}:00-03:00`);
export const isoDia = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

type MatComCurso = typeof schema.matriculas.$inferSelect & { curso: typeof schema.cursos.$inferSelect };

/** Ordena respeitando pré-requisitos (códigos de curso), depois a etapa exigida e a ordem do catálogo. */
export function ordenar<T extends MatComCurso>(lista: T[]): T[] {
  const base = [...lista].sort((a, b) => (ETAPA_ORDEM[a.curso.etapaExigida] ?? 9) - (ETAPA_ORDEM[b.curso.etapaExigida] ?? 9) || a.curso.ordem - b.curso.ordem);
  const codigos = new Set(base.map((m) => m.curso.codigo));
  const feitos = new Set<string>();
  const r: T[] = [];
  while (r.length < base.length) {
    const prox = base.find((m) => !feitos.has(m.id) && (m.curso.preRequisitosCursos ?? []).every((c) => !codigos.has(c) || r.some((x) => x.curso.codigo === c)))
      ?? base.find((m) => !feitos.has(m.id))!; // ciclo de pré-requisitos: segue a ordem base
    feitos.add(prox.id);
    r.push(prox);
  }
  return r;
}

async function pendentesSemTurma(colaboradorId: string) {
  const mats = await db.query.matriculas.findMany({
    where: eq(schema.matriculas.colaboradorId, colaboradorId),
    with: { curso: true, participacoes: { with: { turma: true } } },
  });
  // recomendados ficam fora da sugestão (o RH agenda se quiser); quem já está numa turma mantém a data da turma
  return mats.filter((m) => !FORA_DO_CRONOGRAMA.has(m.status) && m.classificacao !== "RECOMENDADO")
    .filter((m) => !m.participacoes.some((p) => p.turma.status !== "CANCELADA"));
}

/** Sugestão de datas a partir de uma data-base (normalmente a data de registro). */
export async function sugerirCronograma(colaboradorId: string, baseIso: string) {
  const pend = ordenar(await pendentesSemTurma(colaboradorId));
  const prog = programar(pend.map((m) => ({
    id: m.id, codigo: m.curso.codigo, titulo: m.curso.titulo, horas: m.curso.cargaHoraria, modalidade: m.curso.modalidade, exigePratica: m.curso.exigePratica,
  })), baseIso);
  const usadoNoDia = new Map<string, number>();
  return prog.map((p) => {
    const primeiro = p.blocos[0], ultimo = p.blocos[p.blocos.length - 1];
    const ini = usadoNoDia.get(primeiro.data) ?? 0;
    for (const b of p.blocos) usadoNoDia.set(b.data, (usadoNoDia.get(b.data) ?? 0) + b.horas);
    const fimUsadas = usadoNoDia.get(ultimo.data)!;
    return { matriculaId: p.id, codigo: p.codigo, titulo: p.titulo, cargaADefinir: p.cargaADefinir, inicio: emHorario(primeiro.data, ini), fim: emHorario(ultimo.data, fimUsadas, true) };
  });
}

async function registrarReagendamento(matriculaId: string, de: { inicio: Date | null; fim: Date | null }, para: { inicio: Date | null; fim: Date | null }, motivo: string, ator: Pick<Ator, "id" | "nome"> | null) {
  await db.insert(schema.reagendamentos).values({
    matriculaId, deInicio: de.inicio, deFim: de.fim, paraInicio: para.inicio, paraFim: para.fim, motivo, porNome: ator?.nome ?? "sistema", porUsuarioId: ator?.id ?? null,
  });
}

/**
 * Grava as datas sugeridas. `somenteSemData`: só preenche o que ainda não tem data (usado na contratação).
 * Datas que mudam ficam registradas como reagendamento, com o motivo.
 */
export async function gerarCronograma(ator: Pick<Ator, "id" | "nome"> | null, colaboradorId: string, baseIso: string, opcoes: { somenteSemData?: boolean; motivo?: string } = {}) {
  const sug = await sugerirCronograma(colaboradorId, baseIso);
  const atuais = new Map((await db.query.matriculas.findMany({ where: inArray(schema.matriculas.id, sug.map((s) => s.matriculaId).concat("—")) })).map((m) => [m.id, m]));
  let n = 0;
  for (const s of sug) {
    const m = atuais.get(s.matriculaId)!;
    if (opcoes.somenteSemData && m.previstoInicio) continue;
    if (m.previstoInicio?.getTime() === s.inicio.getTime() && m.previstoFim?.getTime() === s.fim.getTime()) continue;
    await db.update(schema.matriculas).set({ previstoInicio: s.inicio, previstoFim: s.fim }).where(eq(schema.matriculas.id, m.id));
    if (m.previstoInicio) await registrarReagendamento(m.id, { inicio: m.previstoInicio, fim: m.previstoFim }, s, opcoes.motivo ?? "Cronograma regerado", ator);
    n++;
  }
  if (n) await auditar(ator, "cronograma.gerado", "colaborador", colaboradorId, { base: baseIso, itens: n });
  return n;
}

/** Matrículas pendentes do colaborador cujo período previsto se cruza com [inicio, fim). */
export async function conflitos(colaboradorId: string, inicio: Date, fim: Date, exceto?: string) {
  const mats = await db.query.matriculas.findMany({
    where: and(eq(schema.matriculas.colaboradorId, colaboradorId), exceto ? ne(schema.matriculas.id, exceto) : undefined),
    with: { curso: true },
  });
  return mats.filter((m) => !FORA_DO_CRONOGRAMA.has(m.status) && m.previstoInicio && m.previstoFim && m.previstoInicio < fim && inicio < m.previstoFim);
}

/** Ajuste manual: exige motivo e bloqueia sobreposição com outro treinamento do mesmo funcionário. */
export async function reagendar(ator: Ator, matriculaId: string, inicio: Date, fim: Date, motivo: string) {
  exigir(ator, "turma.gerir");
  if (!motivo?.trim()) throw new Error("Informe o motivo do reagendamento.");
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()) || fim <= inicio) throw new Error("Período inválido: o fim precisa ser depois do início.");
  const m = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, matriculaId), with: { curso: true } });
  if (!m) throw new Error("Matrícula não encontrada.");
  if (FORA_DO_CRONOGRAMA.has(m.status)) throw new Error("Treinamento já concluído ou encerrado: a data não muda (as evidências ficam preservadas).");
  const choque = await conflitos(m.colaboradorId, inicio, fim, m.id);
  if (choque.length) throw new Error(`Sobreposição com ${choque.map((c) => `${c.curso.codigo} (${fmtDataHora(c.previstoInicio)}–${fmtDataHora(c.previstoFim)})`).join(", ")}. Ajuste um dos dois.`);
  await db.update(schema.matriculas).set({ previstoInicio: inicio, previstoFim: fim }).where(eq(schema.matriculas.id, m.id));
  await registrarReagendamento(m.id, { inicio: m.previstoInicio, fim: m.previstoFim }, { inicio, fim }, motivo.trim(), ator);
  await auditar(ator, "cronograma.reagendado", "matricula", m.id, { de: m.previstoInicio, para: inicio, motivo });
}

export async function definirInicioObra(ator: Ator, colaboradorId: string, data: Date | null) {
  exigir(ator, "turma.gerir");
  await db.update(schema.colaboradores).set({ inicioObraPrevisto: data }).where(eq(schema.colaboradores.id, colaboradorId));
  await auditar(ator, "cronograma.inicio_obra", "colaborador", colaboradorId, { data });
}

/** Impacto de mudar a data de registro: o que muda de data (só pendentes) e o que fica preservado (concluídos, com evidência). */
export async function impactoMudancaRegistro(colaboradorId: string, novaIso: string) {
  const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!c) throw new Error("Funcionário não encontrado.");
  const sug = await sugerirCronograma(colaboradorId, novaIso);
  const mats = await db.query.matriculas.findMany({ where: eq(schema.matriculas.colaboradorId, colaboradorId), with: { curso: true, praticas: true, participacoes: { with: { turma: true } } } });
  const porId = new Map(mats.map((m) => [m.id, m]));
  const mudancas = sug.map((s) => ({ matricula: porId.get(s.matriculaId)!, deInicio: porId.get(s.matriculaId)!.previstoInicio, paraInicio: s.inicio, paraFim: s.fim }))
    .filter((x) => x.deInicio?.getTime() !== x.paraInicio.getTime());
  const preservados = mats.filter((m) => FORA_DO_CRONOGRAMA.has(m.status) && m.status !== "CANCELADA");
  const emTurma = mats.filter((m) => !FORA_DO_CRONOGRAMA.has(m.status) && m.participacoes.some((p) => p.turma.status !== "CANCELADA"));
  return { registroAtual: c.dataAdmissao, novaData: novaIso, mudancas, preservados, emTurma };
}

export async function aplicarMudancaRegistro(ator: Ator, colaboradorId: string, novaIso: string, motivo: string) {
  exigir(ator, "turma.gerir");
  if (!motivo?.trim()) throw new Error("Informe o motivo da mudança da data de registro.");
  const nova = new Date(`${novaIso}T12:00:00-03:00`);
  if (Number.isNaN(nova.getTime())) throw new Error("Data inválida.");
  const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!c) throw new Error("Funcionário não encontrado.");
  await db.update(schema.colaboradores).set({ dataAdmissao: nova }).where(eq(schema.colaboradores.id, colaboradorId));
  const n = await gerarCronograma(ator, colaboradorId, novaIso, { motivo: `Data de registro: ${fmtData(c.dataAdmissao)} → ${fmtData(nova)}. ${motivo.trim()}` });
  await auditar(ator, "cronograma.registro_alterado", "colaborador", colaboradorId, { de: c.dataAdmissao, para: nova, motivo, itens: n });
  return n;
}

/** Visão completa: data prevista, turma, presença, conclusão, aprovação e prática, com os alertas. */
export async function cronogramaDoColaborador(colaboradorId: string) {
  const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!c) throw new Error("Funcionário não encontrado.");
  const mats = await db.query.matriculas.findMany({
    where: eq(schema.matriculas.colaboradorId, colaboradorId),
    with: { curso: true, praticas: true, participacoes: { with: { turma: { with: { instrutor: true } } } }, reagendamentos: { orderBy: (r, { desc }) => desc(r.em) } },
    orderBy: asc(schema.matriculas.previstoInicio),
  });
  const ativas = mats.filter((m) => m.status !== "CANCELADA");
  const linhas = ativas.map((m) => {
    const part = m.participacoes.find((p) => p.turma.status !== "CANCELADA") ?? null;
    return {
      m, curso: m.curso, turma: part?.turma ?? null, presenca: part?.presenca ?? null,
      conclusao: m.teoriaConcluidaEm ?? m.concluidoEm ?? null,
      aprovada: m.status === "CAPACITADO",
      pratica: !m.curso.exigePratica && m.curso.modalidade !== "PRESENCIAL" ? "NAO_SE_APLICA" as const
        : m.praticas.some((p) => p.resultado === "APTO") ? "VALIDADA" as const : "PENDENTE" as const,
      pendente: !FORA_DO_CRONOGRAMA.has(m.status),
    };
  }).sort((a, b) => (a.m.previstoInicio?.getTime() ?? 9e15) - (b.m.previstoInicio?.getTime() ?? 9e15));
  const pend = linhas.filter((l) => l.pendente && l.m.previstoInicio && l.m.previstoFim);
  const sobreposicoes: [typeof linhas[number], typeof linhas[number]][] = [];
  for (let i = 0; i < pend.length; i++) for (let j = i + 1; j < pend.length; j++) {
    const a = pend[i].m, b = pend[j].m;
    if (a.previstoInicio! < b.previstoFim! && b.previstoInicio! < a.previstoFim!) sobreposicoes.push([pend[i], pend[j]]);
  }
  const naoProntos = c.inicioObraPrevisto
    ? linhas.filter((l) => l.pendente && l.curso.etapaExigida === "ANTES_DO_INICIO" && l.m.classificacao !== "RECOMENDADO" && (!l.m.previstoFim || l.m.previstoFim > c.inicioObraPrevisto!))
    : [];
  const semData = linhas.filter((l) => l.pendente && !l.m.previstoInicio && l.m.classificacao !== "RECOMENDADO");
  return { colaborador: c, linhas, sobreposicoes, naoProntos, semData };
}

/** Renovação (reciclagem): abre uma matrícula nova do mesmo curso. A anterior e o certificado ficam no histórico;
 * quando a nova for concluída, o novo certificado passa a ser o vigente. */
export async function renovarTreinamento(ator: Ator, matriculaId: string) {
  exigir(ator, "turma.gerir");
  const m = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, matriculaId) });
  if (!m) throw new Error("Matrícula não encontrada.");
  if (m.status !== "VENCIDO" && m.status !== "CAPACITADO") throw new Error("Só renova treinamento concluído ou vencido.");
  const aberta = await db.query.matriculas.findFirst({ where: and(eq(schema.matriculas.colaboradorId, m.colaboradorId), eq(schema.matriculas.cursoId, m.cursoId), inArray(schema.matriculas.status, ["MATRICULADO", "EM_ANDAMENTO", "TEORIA_CONCLUIDA", "PENDENTE_PRATICA", "AGUARDANDO_APROVACAO", "REPROVADO"])) });
  if (aberta) return aberta;
  const [n] = await db.insert(schema.matriculas).values({ colaboradorId: m.colaboradorId, cursoId: m.cursoId, classificacao: m.classificacao, observacao: `Renovação da matrícula anterior (validade ${fmtData(m.validoAte)})` }).returning();
  await auditar(ator, "matricula.renovacao", "matricula", n.id, { anterior: m.id });
  return n;
}
