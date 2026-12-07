// EMISSÃO LIVRE — emissão direta de certificados, avaliação impressa, carta de anuência e proficiência do instrutor.
// Só dados FICTÍCIOS. Uso: npm run test:emissao   (grava os PDFs de exemplo em SAIDA_PDF, se informado)
import "../db/carregar-env";
import { writeFileSync } from "node:fs";
import { and, eq, inArray, like } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db, encerrarDb, schema } from "../db";
import { cifrarCpf, hashCpf } from "../lib/cripto";
import type { Ator, Perfil } from "../lib/permissoes";
import { verificarPublico } from "../lib/servicos/certificacao";
import { emitirLivre, pdfDoLote } from "../lib/servicos/emissao-livre";
import { salvarSignatario } from "../lib/servicos/parceiros";
import { lerParametros, montarParametros } from "../lib/emissao-parametros";

const resultados: boolean[] = [];
function checar(cenario: string, cond: boolean, detalhe = "") {
  resultados.push(cond);
  console.log(`${cond ? "✔" : "✘"} ${cenario}${detalhe ? ` — ${detalhe}` : ""}`);
}
async function negado(cenario: string, fn: () => Promise<unknown>) {
  try { await fn(); checar(cenario, false, "deveria ter sido negado"); } catch (e) { checar(cenario, true, (e as Error).message); }
}
function cpfFicticio() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (b: number[]) => { const r = (b.reduce((a, d, i) => a + d * (b.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(n); return [...n, d1, dv([...n, d1])].join("");
}
async function ator(email: string): Promise<Ator> {
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, email) });
  if (!u) throw new Error(`Rode o seed: ${email}`);
  return { id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId };
}
async function apagar(colIds: string[]) {
  const ms = await db.query.matriculas.findMany({ where: inArray(schema.matriculas.colaboradorId, colIds) });
  if (ms.length) await db.delete(schema.certificados).where(inArray(schema.certificados.matriculaId, ms.map((m) => m.id)));
  await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, colIds));
}
const paginas = async (b: Buffer) => (await PDFDocument.load(new Uint8Array(b))).getPageCount();

async function main() {
  const admin = await ator("admin@palla.teste");
  const rh = await ator("rh@palla.teste");
  const instrutorUsuario = await ator("instrutor@palla.teste");
  const sst = await ator("sst@palla.teste");

  const antigos = await db.query.colaboradores.findMany({ where: like(schema.colaboradores.nome, "EMISSAO LIVRE TESTE%") });
  if (antigos.length) await apagar(antigos.map((c) => c.id));

  const empresa = (await db.query.empresas.findFirst())!;
  const funcao = (await db.query.funcoes.findFirst())!;
  const cpf = cpfFicticio();
  const [col] = await db.insert(schema.colaboradores).values({ nome: "EMISSAO LIVRE TESTE MONTADOR", cpfCifrado: cifrarCpf(cpf), cpfHash: hashCpf(cpf), cpfFinal: cpf.slice(-2), empresaId: empresa.id, funcaoId: funcao.id, dadoFicticio: true }).returning();

  const cursos = await db.query.cursos.findMany({ with: { questoes: true } });
  const comProva = cursos.filter((c) => c.questoes.some((q) => q.ativa)).slice(0, 2);
  const semProva = cursos.find((c) => !c.questoes.length);
  checar("Há cursos com avaliação no catálogo de teste", comProva.length === 2);
  // curso sem conteúdo aprovado e sem aulas feitas: o fluxo normal bloquearia; a emissão livre não
  const alvo = [...comProva.map((c) => c.id), ...(semProva ? [semProva.id] : [])];

  const instId = await salvarSignatario(sst, { nome: "Instrutor Fictício da Silva", tipo: "INSTRUTOR", qualificacao: "Técnico em Segurança do Trabalho", cargo: "Instrutor de trabalho em altura", registro: "" });
  checar("Instrutor cadastrado sem registro profissional", !!instId);

  await negado("RH não emite (sem a permissão)", () => emitirLivre(rh, { colaboradorId: col.id, cursoIds: alvo, instrutorId: instId, dataInicio: new Date(), dataConclusao: new Date(), local: "Obra", nota: null, emitirCertificados: true }));
  await negado("Instrutor (usuário) não emite", () => emitirLivre(instrutorUsuario, { colaboradorId: col.id, cursoIds: alvo, instrutorId: instId, dataInicio: new Date(), dataConclusao: new Date(), local: "Obra", nota: null, emitirCertificados: true }));
  await negado("Conclusão antes do início é recusada", () => emitirLivre(admin, { colaboradorId: col.id, cursoIds: alvo, instrutorId: instId, dataInicio: new Date("2026-12-05T12:00:00"), dataConclusao: new Date("2026-12-01T12:00:00"), local: "Obra", nota: null, emitirCertificados: true }));

  const ini = new Date("2026-12-01T12:00:00"), fim = new Date("2026-12-02T12:00:00");
  const ids = await emitirLivre(admin, { colaboradorId: col.id, cursoIds: alvo, instrutorId: instId, dataInicio: ini, dataConclusao: fim, local: "Obra de teste — São Paulo/SP", nota: 90, emitirCertificados: true });
  checar("Um certificado por curso, sem exigir aulas, prova ou aprovação", ids.length === alvo.length, `${ids.length} emitidos`);
  const certs = await db.query.certificados.findMany({ where: inArray(schema.certificados.id, ids), with: { matricula: true } });
  checar("Matrículas criadas já como CAPACITADO", certs.every((c) => c.matricula.status === "CAPACITADO" && c.matricula.colaboradorId === col.id));
  checar("Instrutor escolhido vai para o certificado", certs.every((c) => c.dadosSnapshot.instrutores[0]?.nome === "Instrutor Fictício da Silva"));
  checar("Marcado como emissão livre e com a nota", certs.every((c) => c.dadosSnapshot.emissaoLivre === true && c.dadosSnapshot.notaAvaliacao === 90));
  checar("Numeração na série PALLA-AAAA-NNNNNN sem repetir", new Set(certs.map((c) => c.numero)).size === certs.length && certs.every((c) => /^PALLA-\d{4}-\d{6}$/.test(c.numero)));
  const v = await verificarPublico(certs[0].codigoVerificacao);
  checar("Verificação pública encontra o certificado", v?.c.status === "VALIDO");
  const aud = await db.query.auditoria.findMany({ where: and(eq(schema.auditoria.acao, "certificado.emitido_livre"), inArray(schema.auditoria.entidadeId, ids)) });
  checar("Cada emissão registrada na auditoria", aud.length === ids.length);

  // nova emissão do mesmo curso: substitui a anterior
  const [novo] = await emitirLivre(admin, { colaboradorId: col.id, cursoIds: [alvo[0]], instrutorId: null, dataInicio: ini, dataConclusao: fim, local: "Obra", nota: null, emitirCertificados: true });
  const anterior = await db.query.certificados.findFirst({ where: eq(schema.certificados.id, ids[0]) });
  const n = await db.query.certificados.findFirst({ where: eq(schema.certificados.id, novo) });
  checar("Emitir de novo substitui o anterior", anterior?.status === "SUBSTITUIDO" && n?.substituiId === ids[0]);
  checar("Sem instrutor também é aceito", n?.dadosSnapshot.instrutores.length === 0);

  // documentos
  const lote = { colaboradorId: col.id, cursoIds: alvo, certificadoIds: ids, instrutorId: instId, destinatario: "Contratante Fictícia S.A.", obra: "OBRA-TESTE · Galpão", dataInicio: ini, dataConclusao: fim, local: "Obra de teste" };
  const p = lerParametros(new URLSearchParams(montarParametros({ ...lote, docs: ["certificado", "avaliacao", "gabarito", "anuencia", "proficiencia"] })));
  checar("Parâmetros do lote vão e voltam pela URL", p.cursoIds.join() === alvo.join() && p.docs.length === 5 && p.dataConclusao?.toISOString().slice(0, 10) === "2026-12-02");
  const tudo = await pdfDoLote(admin, p);
  const so = async (docs: Parameters<typeof pdfDoLote>[1]["docs"]) => pdfDoLote(admin, { ...lote, docs });
  const cert = await so(["certificado"]);
  const aval = await so(["avaliacao"]);
  const gab = await so(["gabarito"]);
  const anu = await so(["anuencia"]);
  const prof = await so(["proficiencia"]);
  checar("Certificados: 2 páginas por curso", (await paginas(cert)) === 2 * ids.length, `${await paginas(cert)} páginas`);
  checar("Avaliação gerada para os cursos com questões", (await paginas(aval)) >= comProva.length);
  checar("Gabarito gerado", (await paginas(gab)) >= comProva.length);
  checar("Carta de anuência em 1 página", (await paginas(anu)) === 1);
  checar("Proficiência do instrutor em 1 página", (await paginas(prof)) === 1);
  checar("PDF completo junta tudo", (await paginas(tudo)) === (await paginas(cert)) + (await paginas(aval)) + (await paginas(gab)) + 2);
  await negado("Proficiência sem instrutor é recusada", () => pdfDoLote(admin, { ...lote, instrutorId: null, docs: ["proficiencia"] }));
  await negado("RH não gera o PDF do lote", () => pdfDoLote(rh, { ...lote, docs: ["anuencia"] }));
  const outro = (await db.query.colaboradores.findFirst({ where: (c, { ne }) => ne(c.id, col.id) }));
  if (outro) await negado("Certificado de outro colaborador não entra no lote", () => pdfDoLote(admin, { ...lote, colaboradorId: outro.id, docs: ["certificado"] }));

  if (process.env.SAIDA_PDF) {
    writeFileSync(`${process.env.SAIDA_PDF}/exemplo-emissao-completa.pdf`, tudo);
    console.log(`PDF de exemplo: ${process.env.SAIDA_PDF}/exemplo-emissao-completa.pdf`);
  }

  await apagar([col.id]);
  await db.delete(schema.signatarios).where(eq(schema.signatarios.id, instId));
  const falhas = resultados.filter((r) => !r).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações OK`);
  await encerrarDb();
  if (falhas) process.exit(1);
}
main().catch(async (e) => { console.error(e); await encerrarDb(); process.exit(1); });
