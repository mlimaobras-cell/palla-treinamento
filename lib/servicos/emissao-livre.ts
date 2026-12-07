// Emissão livre: a equipe escolhe o colaborador, os cursos e o instrutor e emite na hora,
// sem exigir aulas, prova on-line, prática registrada ou aprovação prévia.
// Tudo fica registrado (número, código de verificação, hash e auditoria) como nas emissões normais.
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DadosCertificado } from "@/db/schema";
import { auditar } from "@/lib/auditoria";
import { codigoAleatorio, mascararCpf, sha256 } from "@/lib/cripto";
import { somarMeses } from "@/lib/formato";
import { exigir, type Ator } from "@/lib/permissoes";
import { gerarPdfCertificado } from "@/lib/pdf";
import { gerarPdfAnuencia, gerarPdfAvaliacao, gerarPdfProficiencia, type InstrutorDoc } from "@/lib/pdf-emissao";
import { proximoNumero } from "./certificacao";
import { registroCompleto } from "./parceiros";

export const DOCUMENTOS_LOTE = {
  certificado: "Certificado",
  avaliacao: "Avaliação para impressão",
  gabarito: "Gabarito da avaliação (uso do instrutor)",
  anuencia: "Carta de anuência à contratante",
  proficiencia: "Certificado de proficiência do instrutor",
} as const;
export type DocLote = keyof typeof DOCUMENTOS_LOTE;

export type PedidoEmissao = {
  colaboradorId: string;
  cursoIds: string[];
  instrutorId: string | null;
  dataInicio: Date;
  dataConclusao: Date;
  local: string;
  nota: number | null;
  emitirCertificados: boolean;
};

async function codigoUnico() {
  for (;;) {
    const c = codigoAleatorio(10);
    const existe = await db.query.certificados.findFirst({ where: eq(schema.certificados.codigoVerificacao, c) });
    if (!existe) return c;
  }
}

export async function instrutor(id: string | null | undefined): Promise<(InstrutorDoc & { id: string }) | null> {
  if (!id) return null;
  const s = await db.query.signatarios.findFirst({ where: eq(schema.signatarios.id, id) });
  if (!s) return null;
  return { id: s.id, nome: s.nome, formacao: s.qualificacao, qualificacao: s.cargo, registro: registroCompleto(s) || null };
}

/** Responsável pela organização (assina a carta de anuência e a proficiência). */
async function responsavelOrganizacao() {
  const s = await db.query.signatarios.findFirst({
    where: and(eq(schema.signatarios.tipo, "RESPONSAVEL_ORGANIZACAO"), eq(schema.signatarios.ativo, true)),
  });
  return s ? { nome: s.nome, cargo: s.cargo ?? s.qualificacao } : null;
}

/**
 * Emite um certificado integral para cada curso escolhido. Se o colaborador ainda não tem matrícula no curso,
 * ela é criada já como CAPACITADO. Um certificado válido anterior do mesmo curso passa a SUBSTITUÍDO.
 * Devolve os ids dos certificados emitidos, na ordem dos cursos.
 */
export async function emitirLivre(ator: Ator, p: PedidoEmissao): Promise<string[]> {
  exigir(ator, "certificado.emitir_livre");
  if (!p.cursoIds.length) throw new Error("Selecione pelo menos um curso.");
  if (!p.emitirCertificados) return [];
  if (!p.local.trim()) throw new Error("Informe o local de realização.");
  if (+p.dataConclusao < +p.dataInicio) throw new Error("A data de conclusão é anterior à de início.");
  if (p.nota != null && (p.nota < 0 || p.nota > 100)) throw new Error("A nota vai de 0 a 100.");

  const col = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, p.colaboradorId) });
  if (!col) throw new Error("Colaborador não encontrado.");
  const cursos = await db.query.cursos.findMany({ where: inArray(schema.cursos.id, p.cursoIds), with: { responsavelTecnico: true } });
  if (cursos.length !== new Set(p.cursoIds).size) throw new Error("Curso não encontrado.");
  const inst = await instrutor(p.instrutorId);
  if (p.instrutorId && !inst) throw new Error("Instrutor não encontrado.");

  const agora = new Date();
  const ids: string[] = [];
  for (const cursoId of p.cursoIds) {
    const c = cursos.find((x) => x.id === cursoId)!;
    const validoAte = c.validadeMeses ? somarMeses(c.validadeReferencia === "EMISSAO" ? agora : p.dataConclusao, c.validadeMeses) : null;

    let m = await db.query.matriculas.findFirst({
      where: and(eq(schema.matriculas.colaboradorId, col.id), eq(schema.matriculas.cursoId, c.id), ne(schema.matriculas.status, "CANCELADA")),
      orderBy: desc(schema.matriculas.matriculadoEm),
    });
    if (m) {
      [m] = await db.update(schema.matriculas).set({
        status: "CAPACITADO", iniciadoEm: m.iniciadoEm ?? p.dataInicio, concluidoEm: p.dataConclusao, validoAte,
      }).where(eq(schema.matriculas.id, m.id)).returning();
    } else {
      [m] = await db.insert(schema.matriculas).values({
        colaboradorId: col.id, cursoId: c.id, classificacao: "INTERNO", status: "CAPACITADO",
        iniciadoEm: p.dataInicio, concluidoEm: p.dataConclusao, validoAte, observacao: "Criada pela emissão livre de certificados",
      }).returning();
    }

    const rt = c.responsavelTecnico
      ? { nome: c.responsavelTecnico.nome, qualificacao: c.responsavelTecnico.qualificacao, registro: c.responsavelTecnico.registroProfissional }
      : ator.perfil === "RESPONSAVEL_TECNICO"
        ? await db.query.usuarios.findFirst({ where: eq(schema.usuarios.id, ator.id) }).then((u) => u ? { nome: u.nome, qualificacao: u.qualificacao, registro: u.registroProfissional } : null)
        : null;
    const dados: DadosCertificado = {
      colaboradorNome: col.nome,
      cpfMascarado: mascararCpf(col.cpfFinal),
      cursoCodigo: c.codigo,
      cursoTitulo: c.titulo,
      cursoVersao: c.versao,
      tipoCurso: c.tipo,
      cargaHoraria: c.cargaHoraria,
      cargaOrigem: c.cargaOrigem,
      modalidade: c.modalidade,
      normaReferencia: c.normaReferencia,
      normaVersao: c.normaVersao,
      conteudoProgramatico: c.conteudoProgramatico.split("\n").map((s) => s.trim()).filter(Boolean),
      local: p.local.trim(),
      instrutores: inst ? [{ nome: inst.nome, qualificacao: [inst.formacao, inst.qualificacao].filter(Boolean).join(" · ") || null, registro: inst.registro }] : [],
      responsavelTecnico: rt,
      empresa: { nome: process.env.EMPRESA_NOME ?? "Palla Construções", cnpj: process.env.EMPRESA_CNPJ || null },
      praticaPendente: false,
      notaAvaliacao: p.nota,
      validadeObservacao: c.validadeObservacao,
      emissaoLivre: true,
    };

    const anteriores = await db.query.certificados.findMany({
      where: and(eq(schema.certificados.matriculaId, m.id), eq(schema.certificados.tipo, "INTEGRAL"), eq(schema.certificados.status, "VALIDO")),
    });
    const numero = await proximoNumero("PALLA");
    const codigo = await codigoUnico();
    const pdf = await gerarPdfCertificado({
      numero, codigoVerificacao: codigo, tipo: "INTEGRAL", emitidoEm: agora, dataInicio: p.dataInicio, dataConclusao: p.dataConclusao,
      validoAte, local: dados.local, aprovadoPorNome: ator.nome, aprovadoEm: agora, cienciaTrabalhadorEm: null,
    }, dados);
    const [cert] = await db.insert(schema.certificados).values({
      numero, codigoVerificacao: codigo, matriculaId: m.id, tipo: "INTEGRAL", emitidoEm: agora,
      dataInicio: p.dataInicio, dataConclusao: p.dataConclusao, validoAte, local: dados.local,
      aprovadoPorId: ator.id, aprovadoEm: agora, dadosSnapshot: dados, hashSha256: sha256(pdf),
      substituiId: anteriores[0]?.id ?? null, motivoStatus: anteriores.length ? "Nova emissão pela emissão livre" : null,
    }).returning();
    for (const ant of anteriores) {
      await db.update(schema.certificados).set({ status: "SUBSTITUIDO", motivoStatus: `Substituído por ${numero} (emissão livre)`, alteradoEm: agora })
        .where(eq(schema.certificados.id, ant.id));
    }
    await auditar(ator, "certificado.emitido_livre", "certificado", cert.id, {
      numero, matriculaId: m.id, cursoId: c.id, colaboradorId: col.id, instrutorId: inst?.id ?? null, substitui: anteriores.map((a) => a.numero),
    });
    ids.push(cert.id);
  }
  return ids;
}

export type PedidoLote = {
  colaboradorId: string;
  cursoIds: string[];
  certificadoIds: string[];
  instrutorId: string | null;
  docs: DocLote[];
  destinatario: string;
  obra: string;
  dataInicio: Date | null;
  dataConclusao: Date | null;
  local: string;
};

/** Junta num único PDF os documentos escolhidos, na ordem: por curso (certificado, avaliação, gabarito), depois carta e proficiência. */
export async function pdfDoLote(ator: Ator, p: PedidoLote): Promise<Buffer> {
  exigir(ator, "certificado.emitir_livre");
  const { PDFDocument } = await import("pdf-lib");
  const { pdfDoCertificado } = await import("./certificacao");
  const col = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, p.colaboradorId), with: { funcao: true, obra: { with: { contratante: true } } } });
  if (!col) throw new Error("Colaborador não encontrado.");
  const cursos = p.cursoIds.length
    ? await db.query.cursos.findMany({ where: inArray(schema.cursos.id, p.cursoIds), with: { questoes: true } })
    : [];
  const ordenados = p.cursoIds.map((id) => cursos.find((c) => c.id === id)).filter((c): c is (typeof cursos)[number] => !!c);
  const certs = p.certificadoIds.length
    ? await db.query.certificados.findMany({ where: inArray(schema.certificados.id, p.certificadoIds), with: { matricula: true } })
    : [];
  if (certs.some((c) => c.matricula.colaboradorId !== col.id)) throw new Error("Certificado de outro colaborador.");
  const inst = await instrutor(p.instrutorId);
  const quer = (d: DocLote) => p.docs.includes(d);
  if (!p.docs.length) throw new Error("Escolha pelo menos um documento.");
  if ((quer("proficiencia")) && !inst) throw new Error("Escolha o instrutor para gerar o certificado de proficiência.");

  const saida = await PDFDocument.create();
  saida.setTitle(`Documentos de treinamento — ${col.nome}`);
  saida.setProducer("Portal Grupo Palla");
  const anexar = async (bytes: Buffer) => {
    const origem = await PDFDocument.load(new Uint8Array(bytes));
    for (const pg of await saida.copyPages(origem, origem.getPageIndices())) saida.addPage(pg);
  };
  const empresa = { nome: process.env.EMPRESA_NOME ?? "Palla Construções", cnpj: process.env.EMPRESA_CNPJ || null };
  const dataTxt = p.dataConclusao ?? new Date();

  for (const c of ordenados) {
    const cert = certs.find((x) => x.matricula.cursoId === c.id);
    if (quer("certificado") && cert) await anexar((await pdfDoCertificado(cert.id)).pdf);
    const questoes = c.questoes.filter((q) => q.ativa && !q.diagnostica);
    const banco = questoes.length ? questoes : c.questoes.filter((q) => q.ativa);
    if ((quer("avaliacao") || quer("gabarito")) && banco.length) {
      await anexar(await gerarPdfAvaliacao({
        curso: { codigo: c.codigo, titulo: c.titulo, norma: c.normaReferencia, notaMinima: c.notaMinima },
        questoes: banco,
        participante: { nome: col.nome, cpf: mascararCpf(col.cpfFinal), funcao: col.cargo || col.funcao?.nome || "" },
        instrutor: inst?.nome ?? "", data: p.dataConclusao, local: p.local, empresa,
        folhaQuestoes: quer("avaliacao"), gabarito: quer("gabarito"),
      }));
    }
  }

  const linhas = ordenados.map((c) => {
    const cert = certs.find((x) => x.matricula.cursoId === c.id);
    return {
      titulo: `${c.codigo} · ${c.titulo}`, norma: c.normaReferencia, carga: c.cargaHoraria,
      numero: cert?.numero ?? null, validoAte: cert?.validoAte ?? null,
      periodo: cert ? [cert.dataInicio, cert.dataConclusao] as [Date, Date] : p.dataInicio && p.dataConclusao ? [p.dataInicio, p.dataConclusao] as [Date, Date] : null,
    };
  });
  const resp = await responsavelOrganizacao();
  if (quer("anuencia")) {
    if (!linhas.length) throw new Error("Selecione os cursos para a carta de anuência.");
    await anexar(await gerarPdfAnuencia({
      destinatario: p.destinatario || col.obra?.contratante?.nome || "", obra: p.obra || (col.obra ? `${col.obra.codigo} · ${col.obra.nome}` : ""),
      colaborador: { nome: col.nome, cpf: mascararCpf(col.cpfFinal), funcao: col.cargo || col.funcao?.nome || "" },
      cursos: linhas, instrutor: inst, empresa, responsavel: resp, data: dataTxt,
    }));
  }
  if (quer("proficiencia") && inst) {
    if (!linhas.length) throw new Error("Selecione os cursos que o instrutor ministrou.");
    await anexar(await gerarPdfProficiencia({ instrutor: inst, cursos: linhas, empresa, responsavel: resp, data: dataTxt }));
  }
  if (saida.getPageCount() === 0) throw new Error("Nenhum documento a gerar (os cursos escolhidos não têm avaliação cadastrada ou não houve certificado emitido).");
  await auditar(ator, "emissao_livre.impressao", "colaborador", col.id, { docs: p.docs, cursos: p.cursoIds, certificados: p.certificadoIds, instrutorId: inst?.id ?? null });
  return Buffer.from(await saida.save());
}
