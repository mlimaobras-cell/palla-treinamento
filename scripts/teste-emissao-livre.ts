// EMISSÃO LIVRE — emissão direta de certificados, avaliação impressa, carta de anuência e proficiência do instrutor.
// Só dados FICTÍCIOS. Uso: npm run test:emissao   (grava os PDFs de exemplo em SAIDA_PDF, se informado)
import "../db/carregar-env";
import { writeFileSync } from "node:fs";
import { and, eq, inArray, like } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db, encerrarDb, schema } from "../db";
import { cifrarCpf, hashCpf } from "../lib/cripto";
import type { Ator, Perfil } from "../lib/permissoes";
import { podeAbrirDocumento } from "../lib/servicos/admissao";
import { reemitirCertificado, verificarPublico } from "../lib/servicos/certificacao";
import { certificadosParaCarta, emitirLivre, pdfDoLote, type PedidoEmissao } from "../lib/servicos/emissao-livre";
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
  // sem aulas feitas: o fluxo normal bloquearia; a emissão livre aceita, desde que haja o registro do treinamento dado
  const alvo = [...comProva.map((c) => c.id), ...(semProva ? [semProva.id] : [])];

  const instId = await salvarSignatario(sst, { nome: "Instrutor Fictício da Silva", tipo: "INSTRUTOR", qualificacao: "Técnico em Segurança do Trabalho", cargo: "Instrutor de trabalho em altura", registro: "" });
  checar("Instrutor cadastrado sem registro profissional", !!instId);

  // registro do treinamento realmente dado (fora do Portal)
  const lista = await PDFDocument.create(); lista.addPage([300, 300]);
  const parte = { tipo: "application/pdf", bytes: Buffer.from(await lista.save()) };
  const ini = new Date("2026-12-01T12:00:00"), fim = new Date("2026-12-10T12:00:00");
  const cursosAlvo = alvo.map((id) => cursos.find((c) => c.id === id)!);
  const cargas = Object.fromEntries(cursosAlvo.map((c) => [c.id, (c.cargaHoraria ?? 4) + 1]));
  const pedido: PedidoEmissao = {
    colaboradorId: col.id, cursoIds: alvo, instrutorId: instId, dataInicio: ini, dataConclusao: fim, local: "Obra de teste — São Paulo/SP",
    nota: 90, modalidade: "PRESENCIAL", cargas, comprovante: { tipo: "LISTA_PRESENCA", partes: [parte] }, emitirCertificados: true,
  };
  const comCarga = cursosAlvo.find((c) => c.cargaHoraria)!;
  const amanha = new Date(Date.now() + 36 * 3600_000);

  await negado("RH não emite (sem a permissão)", () => emitirLivre(rh, pedido));
  await negado("Instrutor (usuário) não emite", () => emitirLivre(instrutorUsuario, pedido));
  await negado("Sem comprovante é recusado", () => emitirLivre(admin, { ...pedido, comprovante: null }));
  await negado("Comprovante sem arquivo é recusado", () => emitirLivre(admin, { ...pedido, comprovante: { tipo: "LISTA_PRESENCA", partes: [] } }));
  await negado("Tipo de comprovante desconhecido é recusado", () => emitirLivre(admin, { ...pedido, comprovante: { tipo: "FOTO", partes: [parte] } }));
  await negado("Arquivo que não é foto nem PDF é recusado", () => emitirLivre(admin, { ...pedido, comprovante: { tipo: "LISTA_PRESENCA", partes: [{ tipo: "text/plain", bytes: Buffer.from("x") }] } }));
  await negado("Sem instrutor é recusado", () => emitirLivre(admin, { ...pedido, instrutorId: null }));
  await negado("Sem local é recusado", () => emitirLivre(admin, { ...pedido, local: "  " }));
  await negado("Sem carga horária é recusado", () => emitirLivre(admin, { ...pedido, cargas: {} }));
  await negado("Carga menor que a do curso é recusada", () => emitirLivre(admin, { ...pedido, cargas: { ...cargas, [comCarga.id]: comCarga.cargaHoraria! / 2 } }));
  await negado("Horas que não cabem no período são recusadas", () => emitirLivre(admin, { ...pedido, cargas: { ...cargas, [comCarga.id]: 500 } }));
  await negado("Nota abaixo da mínima é recusada", () => emitirLivre(admin, { ...pedido, nota: 10 }));
  await negado("Conclusão futura é recusada", () => emitirLivre(admin, { ...pedido, dataConclusao: amanha }));
  await negado("Conclusão antes do início é recusada", () => emitirLivre(admin, { ...pedido, dataInicio: fim, dataConclusao: ini }));
  await negado("Carta de anuência sem certificado é recusada", () => certificadosParaCarta(col.id, alvo));
  const docsAntes = await db.query.documentos.findMany({ where: eq(schema.documentos.colaboradorId, col.id) });
  const matsAntes = await db.query.matriculas.findMany({ where: eq(schema.matriculas.colaboradorId, col.id) });
  checar("Emissão recusada não deixa matrícula nem documento", docsAntes.length === 0 && matsAntes.length === 0);

  const ids = await emitirLivre(admin, pedido);
  checar("Com o registro completo, um certificado por curso", ids.length === alvo.length, `${ids.length} emitidos`);
  const certs = await db.query.certificados.findMany({ where: inArray(schema.certificados.id, ids), with: { matricula: true } });
  checar("Matrículas criadas já como CAPACITADO", certs.every((c) => c.matricula.status === "CAPACITADO" && c.matricula.colaboradorId === col.id));
  checar("Instrutor escolhido vai para o certificado", certs.every((c) => c.dadosSnapshot.instrutores[0]?.nome === "Instrutor Fictício da Silva"));
  checar("Marcado como emissão livre e com a nota", certs.every((c) => c.dadosSnapshot.emissaoLivre === true && c.dadosSnapshot.notaAvaliacao === 90));
  checar("Numeração na série PALLA-AAAA-NNNNNN sem repetir", new Set(certs.map((c) => c.numero)).size === certs.length && certs.every((c) => /^PALLA-\d{4}-\d{6}$/.test(c.numero)));
  const v = await verificarPublico(certs[0].codigoVerificacao);
  checar("Verificação pública encontra o certificado", v?.c.status === "VALIDO");
  const aud = await db.query.auditoria.findMany({ where: and(eq(schema.auditoria.acao, "certificado.emitido_livre"), inArray(schema.auditoria.entidadeId, ids)) });
  checar("Cada emissão registrada na auditoria", aud.length === ids.length);
  const reg = certs[0].dadosSnapshot.registroTreinamento;
  const doc = reg && await db.query.documentos.findFirst({ where: eq(schema.documentos.id, reg.comprovanteDocumentoId) });
  checar("Comprovante arquivado na ficha, a conferir", doc?.colaboradorId === col.id && !!doc.arquivoPath && doc.status === "PENDENTE_CONFERENCIA" && doc.enviadoPorId === admin.id);
  type Registro = { dataInicio: string; dataConclusao: string; cargaHoraria: number; local: string; instrutor: { nome: string }; comprovante: { tipo: string; documentoId: string; hash: string } };
  checar("Auditoria guarda data, carga, local, instrutor e comprovante", aud.every((x) => {
    const d = x.detalhes as { cursoId: string; registro: Registro };
    return d.registro.dataInicio === "2026-12-01" && d.registro.dataConclusao === "2026-12-10" && d.registro.cargaHoraria === cargas[d.cursoId] && d.registro.local === pedido.local
      && d.registro.instrutor.nome === "Instrutor Fictício da Silva" && d.registro.comprovante.documentoId === doc?.id && d.registro.comprovante.hash === doc?.hashArquivo;
  }));
  checar("Certificado traz a carga realmente dada", certs.every((c) => c.dadosSnapshot.cargaHoraria === cargas[c.matricula.cursoId]));
  const proprio: Ator = { id: "x", nome: col.nome, perfil: "COLABORADOR", colaboradorId: col.id };
  checar("Colaborador não abre o comprovante (dados de terceiros); a equipe abre", !(await podeAbrirDocumento(proprio, doc!.id)).ok && (await podeAbrirDocumento(sst, doc!.id)).ok);

  // nova emissão do mesmo curso: substitui a anterior
  const [novo] = await emitirLivre(admin, { ...pedido, cursoIds: [alvo[0]], nota: null, comprovante: { tipo: "AVALIACAO_ASSINADA", partes: [parte] } });
  const anterior = await db.query.certificados.findFirst({ where: eq(schema.certificados.id, ids[0]) });
  const n = await db.query.certificados.findFirst({ where: eq(schema.certificados.id, novo) });
  checar("Emitir de novo substitui o anterior", anterior?.status === "SUBSTITUIDO" && n?.substituiId === ids[0]);
  const re = await reemitirCertificado({ ...admin, perfil: "RESPONSAVEL_TECNICO" }, novo, "Correção de teste");
  checar("Reemissão mantém instrutor, carga e comprovante", re.dadosSnapshot.instrutores[0]?.nome === "Instrutor Fictício da Silva" && re.dadosSnapshot.cargaHoraria === cargas[alvo[0]] && !!re.dadosSnapshot.registroTreinamento && !!re.dadosSnapshot.emissaoLivre);

  // documentos
  const lote = { colaboradorId: col.id, cursoIds: alvo, certificadoIds: ids, instrutorId: instId, destinatario: "Contratante Fictícia S.A.", obra: "OBRA-TESTE · Galpão", dataInicio: ini, dataConclusao: fim, local: "Obra de teste" };
  const p = lerParametros(new URLSearchParams(montarParametros({ ...lote, docs: ["certificado", "avaliacao", "gabarito", "anuencia", "proficiencia"] })));
  checar("Parâmetros do lote vão e voltam pela URL", p.cursoIds.join() === alvo.join() && p.docs.length === 5 && p.dataConclusao?.toISOString().slice(0, 10) === "2026-12-10");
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
  await negado("Carta com curso sem certificado válido é recusada", async () => {
    const fora = cursos.find((c) => !alvo.includes(c.id))!;
    await pdfDoLote(admin, { ...lote, cursoIds: [...alvo, fora.id], docs: ["anuencia"] });
  });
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
