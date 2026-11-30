// Turmas presenciais (Etapa 3): curso + versão, data e horário, local, instrutor e participantes.
// Diferencia: data prevista (a da turma) · presença · conclusão · aprovação (RT) · validação da prática (registro prático APTO).
// Lista de presença em PDF para assinatura e upload da lista assinada como evidência.
import { and, eq, inArray, ne } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { mascararCpf } from "@/lib/cripto";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { juntarEmPdf, type Parte } from "@/lib/pdf-fotos";
import { exigir, pode, type Ator } from "@/lib/permissoes";
import { conflitos, FORA_DO_CRONOGRAMA } from "./cronograma";

export const SITUACAO_TURMA: Record<string, { rotulo: string; cor: string }> = {
  PLANEJADA: { rotulo: "Planejada", cor: "azul" }, REALIZADA: { rotulo: "Realizada", cor: "verde" }, CANCELADA: { rotulo: "Cancelada", cor: "cinza" },
};

export async function criarTurma(ator: Ator, d: { cursoId: string; inicio: Date; fim: Date; local: string; instrutorId?: string | null; obraId?: string | null; vagas?: number | null; instrucoes?: string | null }) {
  exigir(ator, "turma.gerir");
  const curso = await db.query.cursos.findFirst({ where: eq(schema.cursos.id, d.cursoId) });
  if (!curso) throw new Error("Curso não encontrado.");
  if (Number.isNaN(d.inicio.getTime()) || Number.isNaN(d.fim.getTime()) || d.fim <= d.inicio) throw new Error("Informe início e fim válidos (o fim depois do início).");
  if (!d.local.trim()) throw new Error("Informe o local.");
  if (d.instrutorId) {
    const instrutor = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.id, d.instrutorId) });
    if (!instrutor?.ativo) throw new Error("Instrutor não encontrado.");
  }
  const [t] = await db.insert(schema.turmas).values({
    cursoId: curso.id, cursoVersao: curso.versao, inicio: d.inicio, fim: d.fim, local: d.local.trim(), instrutorId: d.instrutorId || null,
    obraId: d.obraId || null, vagas: d.vagas ?? null, instrucoes: d.instrucoes?.trim() || null, criadoPorId: ator.id,
  }).returning();
  await auditar(ator, "turma.criada", "turma", t.id, { curso: curso.codigo, inicio: d.inicio });
  return t;
}

/** Inclui um funcionário na turma. Bloqueia sobreposição com outro treinamento ou turma dele no mesmo horário. */
export async function incluirParticipante(ator: Ator, turmaId: string, matriculaId: string) {
  exigir(ator, "turma.gerir");
  const t = await db.query.turmas.findFirst({ where: eq(schema.turmas.id, turmaId), with: { participacoes: true, curso: true } });
  if (!t || t.status === "CANCELADA") throw new Error("Turma não encontrada ou cancelada.");
  if (t.status === "REALIZADA") throw new Error("Turma já realizada.");
  const m = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, matriculaId), with: { colaborador: true } });
  if (!m || m.cursoId !== t.cursoId) throw new Error("A matrícula não é deste curso.");
  if (FORA_DO_CRONOGRAMA.has(m.status)) throw new Error("Este treinamento já foi concluído ou encerrado para o funcionário.");
  if (t.participacoes.some((p) => p.matriculaId === m.id)) return;
  if (t.vagas && t.participacoes.length >= t.vagas) throw new Error("Turma lotada.");
  const outra = await db.query.participacoes.findFirst({
    where: and(eq(schema.participacoes.matriculaId, m.id), ne(schema.participacoes.turmaId, t.id)), with: { turma: true },
  });
  if (outra && outra.turma.status === "PLANEJADA") throw new Error(`Já está na turma de ${fmtDataHora(outra.turma.inicio)}. Remova de lá antes.`);
  const choque = await conflitos(m.colaboradorId, t.inicio, t.fim, m.id);
  if (choque.length) throw new Error(`${m.colaborador.nome}: sobreposição com ${choque.map((c) => `${c.curso.codigo} (${fmtDataHora(c.previstoInicio)})`).join(", ")}.`);
  await db.insert(schema.participacoes).values({ turmaId: t.id, matriculaId: m.id });
  if (m.previstoInicio?.getTime() !== t.inicio.getTime() || m.previstoFim?.getTime() !== t.fim.getTime()) {
    await db.update(schema.matriculas).set({ previstoInicio: t.inicio, previstoFim: t.fim }).where(eq(schema.matriculas.id, m.id));
    await db.insert(schema.reagendamentos).values({
      matriculaId: m.id, deInicio: m.previstoInicio, deFim: m.previstoFim, paraInicio: t.inicio, paraFim: t.fim,
      motivo: `Incluído na turma de ${fmtDataHora(t.inicio)} (${t.local})`, porNome: ator.nome, porUsuarioId: ator.id,
    });
  }
  await auditar(ator, "turma.participante_incluido", "turma", t.id, { matriculaId: m.id });
}

export async function removerParticipante(ator: Ator, turmaId: string, matriculaId: string, motivo: string) {
  exigir(ator, "turma.gerir");
  if (!motivo.trim()) throw new Error("Informe o motivo.");
  const p = await db.query.participacoes.findFirst({ where: and(eq(schema.participacoes.turmaId, turmaId), eq(schema.participacoes.matriculaId, matriculaId)) });
  if (!p) throw new Error("Participante não encontrado.");
  if (p.presenca) throw new Error("A presença já foi registrada: a participação fica como evidência.");
  await db.delete(schema.participacoes).where(eq(schema.participacoes.id, p.id));
  await auditar(ator, "turma.participante_removido", "turma", turmaId, { matriculaId, motivo });
}

/** Presença e nota por participante. Só depois do início da turma. */
export async function registrarPresencas(ator: Ator, turmaId: string, itens: { matriculaId: string; presenca: "PRESENTE" | "AUSENTE"; nota?: number | null }[], agora = new Date()) {
  if (!pode(ator, "turma.gerir")) exigir(ator, "pratica.registrar");
  const t = await db.query.turmas.findFirst({ where: eq(schema.turmas.id, turmaId), with: { participacoes: true } });
  if (!t || t.status === "CANCELADA") throw new Error("Turma não encontrada ou cancelada.");
  if (t.inicio > agora) throw new Error("A presença só pode ser registrada depois do início da turma.");
  for (const it of itens) {
    const p = t.participacoes.find((x) => x.matriculaId === it.matriculaId);
    if (!p) continue;
    if (it.nota != null && (it.nota < 0 || it.nota > 100)) throw new Error("Nota de 0 a 100.");
    await db.update(schema.participacoes).set({ presenca: it.presenca, nota: it.nota ?? null, registradoPorNome: ator.nome, registradoEm: agora }).where(eq(schema.participacoes.id, p.id));
  }
  await db.update(schema.turmas).set({ status: "REALIZADA" }).where(eq(schema.turmas.id, turmaId));
  await auditar(ator, "turma.presencas", "turma", turmaId, { itens: itens.length });
}

export async function cancelarTurma(ator: Ator, turmaId: string, motivo: string) {
  exigir(ator, "turma.gerir");
  if (!motivo.trim()) throw new Error("Informe o motivo.");
  const t = await db.query.turmas.findFirst({ where: eq(schema.turmas.id, turmaId), with: { participacoes: true } });
  if (!t) throw new Error("Turma não encontrada.");
  if (t.participacoes.some((p) => p.presenca)) throw new Error("Turma com presença registrada não pode ser cancelada.");
  await db.update(schema.turmas).set({ status: "CANCELADA" }).where(eq(schema.turmas.id, turmaId));
  // as datas previstas voltam a ficar sem data, para o RH reagendar
  const ids = t.participacoes.map((p) => p.matriculaId);
  if (ids.length) await db.update(schema.matriculas).set({ previstoInicio: null, previstoFim: null }).where(inArray(schema.matriculas.id, ids));
  await auditar(ator, "turma.cancelada", "turma", turmaId, { motivo });
}

export async function anexarListaAssinada(ator: Ator, turmaId: string, arquivos: Parte[]) {
  if (!pode(ator, "turma.gerir")) exigir(ator, "pratica.registrar");
  const t = await db.query.turmas.findFirst({ where: eq(schema.turmas.id, turmaId) });
  if (!t) throw new Error("Turma não encontrada.");
  const { salvarArquivo } = await import("./documentos");
  const caminho = await salvarArquivo(`turma-${t.id}`, { nome: "lista.pdf", tipo: "application/pdf", bytes: await juntarEmPdf(arquivos) }, { limite: 15 * 1024 * 1024 });
  await db.update(schema.turmas).set({ listaAssinadaPath: caminho, listaAssinadaEm: new Date() }).where(eq(schema.turmas.id, turmaId));
  await auditar(ator, "turma.lista_assinada", "turma", turmaId);
}

export async function fichaTurma(turmaId: string) {
  return db.query.turmas.findFirst({
    where: eq(schema.turmas.id, turmaId),
    with: { curso: true, instrutor: true, obra: true, participacoes: { with: { matricula: { with: { colaborador: true, praticas: true } } } } },
  });
}

/** Lista de presença em PDF (A4 retrato), para imprimir e colher assinaturas. */
export async function pdfListaPresenca(turmaId: string) {
  const t = await fichaTurma(turmaId);
  if (!t) throw new Error("Turma não encontrada.");
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const azul = rgb(0.12, 0.2, 0.45), cinza = rgb(0.4, 0.4, 0.45);
  const nomes = [...t.participacoes].sort((a, b) => a.matricula.colaborador.nome.localeCompare(b.matricula.colaborador.nome));
  const porPagina = 18;
  const paginas = Math.max(1, Math.ceil(nomes.length / porPagina));
  // texto simples em WinAnsi: troca caracteres fora da fonte padrão
  const limpo = (s: string) => s.replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
  for (let pg = 0; pg < paginas; pg++) {
    const p = doc.addPage([595.28, 841.89]);
    let y = 800;
    p.drawText("LISTA DE PRESENÇA", { x: 40, y, size: 15, font: fb, color: azul }); y -= 18;
    p.drawText(limpo("Grupo Palla - Palla Construções"), { x: 40, y, size: 9, font: f, color: cinza }); y -= 22;
    const linha = (rotulo: string, valor: string) => { p.drawText(rotulo, { x: 40, y, size: 9, font: fb }); p.drawText(limpo(valor).slice(0, 95), { x: 130, y, size: 9, font: f }); y -= 14; };
    linha("Treinamento", `${t.curso.codigo} - ${t.curso.titulo} (versão ${t.cursoVersao})`);
    linha("Referência", t.curso.normaReferencia);
    linha("Data e horário", `${fmtDataHora(t.inicio)} a ${fmtDataHora(t.fim)}`);
    linha("Carga horária", t.curso.cargaHoraria ? `${t.curso.cargaHoraria} h${t.curso.cargaPratica ? ` (prática ${t.curso.cargaPratica} h)` : ""}` : "a definir");
    linha("Local", t.local);
    linha("Instrutor", t.instrutor ? `${t.instrutor.nome}${t.instrutor.qualificacao ? ` - ${t.instrutor.qualificacao}` : ""}` : "________________________________");
    y -= 8;
    const cols = [40, 64, 300, 370, 555];
    p.drawRectangle({ x: 40, y: y - 4, width: 515, height: 18, color: rgb(0.93, 0.94, 0.97) });
    ["Nº", "Nome", "CPF", "Assinatura"].forEach((h, i) => p.drawText(h, { x: cols[i] + 4, y: y + 1, size: 9, font: fb }));
    y -= 22;
    for (let i = 0; i < porPagina; i++) {
      const n = pg * porPagina + i;
      const part = nomes[n];
      p.drawLine({ start: { x: 40, y: y - 8 }, end: { x: 555, y: y - 8 }, thickness: 0.5, color: cinza });
      p.drawText(String(n + 1), { x: 44, y, size: 9, font: f });
      if (part) {
        p.drawText(limpo(part.matricula.colaborador.nome).slice(0, 44), { x: 68, y, size: 9, font: f });
        p.drawText(limpo(mascararCpf(part.matricula.colaborador.cpfFinal)), { x: 304, y, size: 9, font: f });
      }
      y -= 30;
    }
    y -= 6;
    p.drawText("Assinatura do instrutor: ________________________________   Data: ____/____/______", { x: 40, y, size: 9, font: f }); y -= 18;
    p.drawText(limpo(`Gerada em ${fmtData(new Date())} pelo Portal Grupo Palla. Depois de assinada, anexe a lista na turma (evidência). Página ${pg + 1} de ${paginas}.`), { x: 40, y, size: 7.5, font: f, color: cinza });
  }
  return Buffer.from(await doc.save());
}

export async function listarTurmas(filtro: { status?: string } = {}) {
  return db.query.turmas.findMany({
    where: filtro.status ? eq(schema.turmas.status, filtro.status) : undefined,
    with: { curso: true, instrutor: true, participacoes: true },
    orderBy: (t, { desc }) => desc(t.inicio), limit: 200,
  });
}
