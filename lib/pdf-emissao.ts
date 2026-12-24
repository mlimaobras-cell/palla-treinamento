// Documentos da emissão livre: avaliação para impressão, carta de anuência à contratante
// e certificado de proficiência do instrutor. Mesmo visual do certificado (pdf-lib, fontes padrão).
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { Alternativa } from "@/db/schema";
import { fmtData } from "@/lib/formato";
import { AZUL, CINZA, LINHA, NAVY, TEXTO, VERMELHO, paragrafo, quebrar, texto } from "@/lib/pdf";

export type InstrutorDoc = { nome: string; formacao: string; qualificacao: string | null; registro: string | null };
type Empresa = { nome: string; cnpj: string | null };
type Responsavel = { nome: string; cargo: string } | null;
export type LinhaCurso = { titulo: string; norma: string; carga: number | null; numero: string | null; validoAte: Date | null; periodo: [Date, Date] | null };

const BRANCO = rgb(1, 1, 1);
const A4 = { w: 595.28, h: 841.89 };
const M = 50;

async function base(titulo: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(titulo);
  pdf.setCreator("Portal Grupo Palla");
  const f = {
    normal: await pdf.embedFont(StandardFonts.Helvetica),
    negrito: await pdf.embedFont(StandardFonts.HelveticaBold),
    italico: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };
  const logo = await pdf.embedPng(readFileSync(path.join(process.cwd(), "public", "logo-palla.png")));
  return { pdf, f, logo };
}
type Fontes = Awaited<ReturnType<typeof base>>["f"];
type Logo = Awaited<ReturnType<typeof base>>["logo"];

function cabecalho(p: PDFPage, f: Fontes, logo: Logo, empresa: Empresa, direita?: string) {
  const lw = 120, lh = (lw / logo.width) * logo.height;
  p.drawImage(logo, { x: M, y: A4.h - 40 - lh, width: lw, height: lh });
  texto(p, empresa.nome, A4.w - M, A4.h - 52, f.negrito, 9.5, NAVY, "dir");
  if (empresa.cnpj) texto(p, `CNPJ ${empresa.cnpj}`, A4.w - M, A4.h - 64, f.normal, 8.5, CINZA, "dir");
  if (direita) texto(p, direita, A4.w - M, A4.h - 76, f.normal, 8.5, CINZA, "dir");
  p.drawLine({ start: { x: M, y: A4.h - 92 }, end: { x: A4.w - M, y: A4.h - 92 }, thickness: 1.6, color: AZUL });
  return A4.h - 118;
}

function assinaturas(p: PDFPage, f: Fontes, y: number, blocos: { nome: string; l1: string; l2?: string }[], x0 = M, largura = A4.w - 2 * M) {
  const lb = largura / blocos.length;
  blocos.forEach((b, i) => {
    const cx = x0 + lb * i + lb / 2;
    p.drawLine({ start: { x: cx - lb / 2 + 15, y }, end: { x: cx + lb / 2 - 15, y }, thickness: 0.7, color: NAVY });
    texto(p, b.nome || " ", cx, y - 13, f.negrito, 9, NAVY, "centro");
    texto(p, b.l1, cx, y - 24, f.normal, 8, CINZA, "centro");
    if (b.l2) texto(p, b.l2, cx, y - 34, f.normal, 7.5, CINZA, "centro");
  });
}

const horas = (h: number | null) => (h == null ? "—" : `${String(h).replace(".", ",")} h`);

// ---------------------------------------------------------------- Avaliação

export async function gerarPdfAvaliacao(d: {
  curso: { codigo: string; titulo: string; norma: string; notaMinima: number };
  questoes: { enunciado: string; alternativas: Alternativa[]; correta: string; comentario: string; codigo: string | null }[];
  participante: { nome: string; cpf: string; funcao: string };
  instrutor: string; data: Date | null; local: string; empresa: Empresa;
  folhaQuestoes: boolean; gabarito: boolean;
}): Promise<Buffer> {
  const { pdf, f, logo } = await base(`Avaliação ${d.curso.codigo}`);
  const qs = [...d.questoes].sort((a, b) => (a.codigo && b.codigo ? a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }) : 0));

  if (d.folhaQuestoes) {
    let p = pdf.addPage([A4.w, A4.h]);
    let y = cabecalho(p, f, logo, d.empresa, d.curso.codigo);
    texto(p, "AVALIAÇÃO ESCRITA", A4.w / 2, y, f.negrito, 14, NAVY, "centro");
    y = paragrafo(p, d.curso.titulo, M, y - 17, A4.w - 2 * M, f.negrito, 10.5, 13, AZUL, true);
    texto(p, `${d.curso.norma} · nota mínima ${d.curso.notaMinima}%`, A4.w / 2, y - 2, f.normal, 8.5, CINZA, "centro");
    y -= 20;
    const campos: [string, string, string, string][] = [
      ["Nome", d.participante.nome, "CPF", d.participante.cpf],
      ["Função", d.participante.funcao, "Data", d.data ? fmtData(d.data) : ""],
      ["Instrutor", d.instrutor, "Local", d.local],
    ];
    const ch = 20, c1 = 62, c2 = (A4.w - 2 * M) * 0.62, c3 = 48;
    for (const [r1, v1, r2, v2] of campos) {
      p.drawRectangle({ x: M, y: y - ch, width: A4.w - 2 * M, height: ch, borderColor: LINHA, borderWidth: 0.7 });
      p.drawLine({ start: { x: M + c1, y }, end: { x: M + c1, y: y - ch }, thickness: 0.7, color: LINHA });
      p.drawLine({ start: { x: M + c2, y }, end: { x: M + c2, y: y - ch }, thickness: 0.7, color: LINHA });
      p.drawLine({ start: { x: M + c2 + c3, y }, end: { x: M + c2 + c3, y: y - ch }, thickness: 0.7, color: LINHA });
      texto(p, r1.toUpperCase(), M + 5, y - 13.5, f.negrito, 7.5, CINZA);
      texto(p, quebrar(v1, f.normal, 9, c2 - c1 - 10)[0] ?? "", M + c1 + 5, y - 13.5, f.normal, 9, TEXTO);
      texto(p, r2.toUpperCase(), M + c2 + 5, y - 13.5, f.negrito, 7.5, CINZA);
      texto(p, quebrar(v2, f.normal, 9, A4.w - 2 * M - c2 - c3 - 10)[0] ?? "", M + c2 + c3 + 5, y - 13.5, f.normal, 9, TEXTO);
      y -= ch;
    }
    y -= 16;
    texto(p, "Marque uma alternativa por questão. Resposta rasurada é considerada errada.", M, y, f.italico, 8.5, CINZA);
    y -= 20;

    const largura = A4.w - 2 * M;
    qs.forEach((q, i) => {
      const enun = quebrar(`${i + 1}. ${q.enunciado}`, f.negrito, 9.5, largura);
      const alts = q.alternativas.map((a) => quebrar(`(   ) ${a.id}) ${a.texto}`, f.normal, 9, largura - 14));
      const altura = enun.length * 12 + alts.reduce((s, l) => s + l.length * 11.5, 0) + 12;
      if (y - altura < 90) { p = pdf.addPage([A4.w, A4.h]); y = A4.h - 60; }
      enun.forEach((l) => { texto(p, l, M, y, f.negrito, 9.5, TEXTO); y -= 12; });
      for (const ls of alts) ls.forEach((l, k) => { texto(p, l, M + 14 + (k ? 22 : 0), y, f.normal, 9, TEXTO); y -= 11.5; });
      y -= 12;
    });
    if (y < 110) { p = pdf.addPage([A4.w, A4.h]); y = A4.h - 80; }
    assinaturas(p, f, Math.min(y - 30, 120), [{ nome: "", l1: "Acertos" }, { nome: "", l1: "Nota (%)" }, { nome: "", l1: "Assinatura do participante" }, { nome: "", l1: "Assinatura do instrutor" }]);
  }

  if (d.gabarito) {
    let p = pdf.addPage([A4.w, A4.h]);
    let y = cabecalho(p, f, logo, d.empresa, d.curso.codigo);
    texto(p, "GABARITO COMENTADO — USO DO INSTRUTOR", M, y, f.negrito, 12.5, NAVY);
    texto(p, d.curso.titulo, M, y - 15, f.normal, 9, CINZA);
    p.drawRectangle({ x: M, y: y - 23, width: 60, height: 2, color: VERMELHO });
    y -= 42;
    qs.forEach((q, i) => {
      const linhas = quebrar(q.comentario || "", f.normal, 8.5, A4.w - 2 * M - 80);
      const altura = Math.max(1, linhas.length) * 10.5 + 8;
      if (y - altura < 60) { p = pdf.addPage([A4.w, A4.h]); y = A4.h - 60; }
      texto(p, `${i + 1}${q.codigo ? ` (${q.codigo})` : ""}`, M, y, f.normal, 8.5, CINZA);
      texto(p, q.correta, M + 52, y, f.negrito, 9.5, NAVY);
      linhas.forEach((l, k) => texto(p, l, M + 80, y - k * 10.5, f.normal, 8.5, TEXTO));
      y -= altura;
      p.drawLine({ start: { x: M, y: y + 4 }, end: { x: A4.w - M, y: y + 4 }, thickness: 0.4, color: LINHA });
    });
  }
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

// ---------------------------------------------------------------- Tabela de cursos (carta e proficiência)

function tabelaCursos(p: PDFPage, f: Fontes, y: number, cursos: LinhaCurso[], comCertificado: boolean, x0 = M, largura = A4.w - 2 * M) {
  const cols = comCertificado
    ? [{ t: "TREINAMENTO", w: 0.33 }, { t: "FUNDAMENTO", w: 0.18 }, { t: "CARGA", w: 0.07 }, { t: "PERÍODO", w: 0.14 }, { t: "CERTIFICADO", w: 0.17 }, { t: "VALIDADE", w: 0.11 }]
    : [{ t: "TREINAMENTO", w: 0.6 }, { t: "FUNDAMENTO", w: 0.28 }, { t: "CARGA", w: 0.12 }];
  const ws = cols.map((c) => c.w * largura);
  p.drawRectangle({ x: x0, y: y - 5, width: largura, height: 17, color: NAVY });
  let x = x0;
  cols.forEach((c, i) => { texto(p, c.t, x + 4, y, f.negrito, 7, BRANCO); x += ws[i]; });
  y -= 18;
  for (const c of cursos) {
    const valores = comCertificado
      ? [c.titulo, c.norma, horas(c.carga), c.periodo ? `${fmtData(c.periodo[0])} a ${fmtData(c.periodo[1])}` : "—", c.numero ?? "—", c.validoAte ? fmtData(c.validoAte) : "—"]
      : [c.titulo, c.norma, horas(c.carga)];
    const quebras = valores.map((v, i) => quebrar(v, f.normal, 7.5, ws[i] - 8));
    const n = Math.max(...quebras.map((q) => q.length));
    x = x0;
    quebras.forEach((ls, i) => { ls.forEach((l, k) => texto(p, l, x + 4, y - k * 9.5, f.normal, 7.5, TEXTO)); x += ws[i]; });
    const base = y - (n - 1) * 9.5 - 5;
    p.drawLine({ start: { x: x0, y: base }, end: { x: x0 + largura, y: base }, thickness: 0.4, color: LINHA });
    y = base - 11;
  }
  return y;
}

// ---------------------------------------------------------------- Carta de anuência

export async function gerarPdfAnuencia(d: {
  destinatario: string; obra: string;
  colaborador: { nome: string; cpf: string; funcao: string };
  cursos: LinhaCurso[]; instrutor: InstrutorDoc | null; empresa: Empresa; responsavel: Responsavel; data: Date;
}): Promise<Buffer> {
  const { pdf, f, logo } = await base(`Carta de anuência — ${d.colaborador.nome}`);
  const p = pdf.addPage([A4.w, A4.h]);
  let y = cabecalho(p, f, logo, d.empresa);
  texto(p, fmtData(d.data), A4.w - M, y, f.normal, 9.5, TEXTO, "dir");
  y -= 26;
  texto(p, "À", M, y, f.normal, 10, TEXTO);
  texto(p, d.destinatario || "_______________________________________________", M, y - 14, f.negrito, 10.5, NAVY);
  if (d.obra) texto(p, `Ref.: ${d.obra}`, M, y - 28, f.normal, 9.5, TEXTO);
  y -= d.obra ? 56 : 42;
  texto(p, "CARTA DE ANUÊNCIA", A4.w / 2, y, f.negrito, 14, NAVY, "centro");
  p.drawRectangle({ x: A4.w / 2 - 30, y: y - 8, width: 60, height: 2, color: VERMELHO });
  y -= 30;

  const inst = d.instrutor
    ? `${d.instrutor.nome}${d.instrutor.formacao ? `, ${d.instrutor.formacao}` : ""}${d.instrutor.registro ? `, ${d.instrutor.registro}` : ""}`
    : null;
  const pars = [
    `Prezados, a ${d.empresa.nome}${d.empresa.cnpj ? `, inscrita no CNPJ ${d.empresa.cnpj}` : ""}, declara para os devidos fins que o(a) colaborador(a) ${d.colaborador.nome.toUpperCase()}, CPF ${d.colaborador.cpf}${d.colaborador.funcao ? `, na função de ${d.colaborador.funcao}` : ""}, integra o seu quadro e foi capacitado(a) nos treinamentos relacionados abaixo${inst ? `, ministrados pelo instrutor ${inst}` : ""}, com aproveitamento satisfatório.`,
    "Os treinamentos foram realizados conforme as Normas Regulamentadoras aplicáveis e os respectivos certificados seguem anexos, podendo ter a autenticidade conferida pelo QR Code ou pelo código de verificação impresso em cada um.",
  ];
  for (const t of pars) y = paragrafo(p, t, M, y, A4.w - 2 * M, f.normal, 10, 14.5, TEXTO) - 8;
  y -= 4;
  y = tabelaCursos(p, f, y, d.cursos, true) - 16;
  const fim = [
    `Diante disso, a ${d.empresa.nome} manifesta sua anuência para que o(a) colaborador(a) execute as atividades correspondentes aos treinamentos acima nas dependências e frentes de serviço dessa contratante, assumindo a responsabilidade pelas informações prestadas e comprometendo-se a manter as capacitações dentro da validade.`,
    "Permanecemos à disposição para quaisquer esclarecimentos.",
  ];
  for (const t of fim) y = paragrafo(p, t, M, y, A4.w - 2 * M, f.normal, 10, 14.5, TEXTO) - 8;
  texto(p, "Atenciosamente,", M, y - 6, f.normal, 10, TEXTO);
  assinaturas(p, f, Math.min(y - 70, 140), [{ nome: d.responsavel?.nome ?? "", l1: d.responsavel?.cargo ?? "Responsável legal", l2: d.empresa.nome }], A4.w / 2 - 130, 260);
  texto(p, "Documento gerado pelo Portal Grupo Palla. Vale com assinatura do responsável pela empresa.", M, 40, f.italico, 7.5, CINZA);
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

// ---------------------------------------------------------------- Proficiência do instrutor

export async function gerarPdfProficiencia(d: {
  instrutor: InstrutorDoc; cursos: LinhaCurso[]; empresa: Empresa; responsavel: Responsavel; data: Date;
}): Promise<Buffer> {
  const { pdf, f, logo } = await base(`Proficiência do instrutor — ${d.instrutor.nome}`);
  const W = A4.h, H = A4.w;
  const p = pdf.addPage([W, H]);
  p.drawRectangle({ x: 16, y: 16, width: W - 32, height: H - 32, borderColor: AZUL, borderWidth: 2.2 });
  p.drawRectangle({ x: 24, y: 24, width: W - 48, height: H - 48, borderColor: AZUL, borderWidth: 0.6 });
  p.drawRectangle({ x: 24, y: H - 30, width: 160, height: 6, color: VERMELHO });
  const wm = 430, wmh = (wm / logo.width) * logo.height;
  p.drawImage(logo, { x: W / 2 - wm / 2, y: H / 2 - wmh / 2 - 20, width: wm, height: wmh, opacity: 0.05 });
  const lw = 150, lh = (lw / logo.width) * logo.height;
  p.drawImage(logo, { x: 52, y: H - 52 - lh, width: lw, height: lh });
  texto(p, "GRUPO PALLA", W - 52, H - 62, f.negrito, 11, NAVY, "dir");
  texto(p, "Treinamento e Integração", W - 52, H - 76, f.normal, 9.5, CINZA, "dir");

  texto(p, "CERTIFICADO DE PROFICIÊNCIA DO INSTRUTOR", W / 2, 448, f.negrito, 23, NAVY, "centro");
  p.drawRectangle({ x: W / 2 - 40, y: 438, width: 80, height: 2, color: VERMELHO });
  texto(p, `A ${d.empresa.nome}${d.empresa.cnpj ? `, CNPJ ${d.empresa.cnpj},` : ""} certifica que`, W / 2, 412, f.normal, 11.5, TEXTO, "centro");
  texto(p, d.instrutor.nome.toUpperCase(), W / 2, 384, f.negrito, 21, NAVY, "centro");
  const sub = [d.instrutor.formacao, d.instrutor.qualificacao, d.instrutor.registro].filter(Boolean).join(" · ");
  if (sub) texto(p, sub, W / 2, 366, f.normal, 9.5, CINZA, "centro");
  let y = paragrafo(p,
    "possui comprovada proficiência técnica e didática nos assuntos abaixo, estando habilitado(a) a ministrar os respectivos treinamentos aos trabalhadores da empresa, conforme exigido pelas Normas Regulamentadoras de que a capacitação seja conduzida por instrutor com proficiência no assunto, sob a responsabilidade de profissional qualificado.",
    110, 340, W - 220, f.normal, 11, 15.5, TEXTO, true) - 10;
  y = tabelaCursos(p, f, y, d.cursos, false, 110, W - 220);

  const ya = Math.min(y - 40, 130);
  assinaturas(p, f, ya, [
    { nome: d.responsavel?.nome ?? "", l1: d.responsavel?.cargo ?? "Responsável pela empresa", l2: d.empresa.nome },
    { nome: d.instrutor.nome, l1: "Instrutor", l2: d.instrutor.registro ?? "" },
  ], 140, W - 280);
  texto(p, `Emitido em ${fmtData(d.data)} · Documento gerado pelo Portal Grupo Palla; vale com as assinaturas.`, 52, 44, f.italico, 7.5, CINZA);
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

