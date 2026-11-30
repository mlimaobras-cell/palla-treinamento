// ETAPA 2 — WhatsApp, admissão, ASO e contratação. Só dados FICTÍCIOS.
// Uso: npm run test:etapa2   (com o servidor local rodando em BASE_URL, testa também o link e o envio em partes pela API)
import "../db/carregar-env";
import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db, encerrarDb, schema } from "../db";
import type { Ator, Perfil } from "../lib/permissoes";
import { podeAbrirDocumento } from "../lib/servicos/admissao";
import {
  aceitarAviso, agendarExame, aptoParaFuncao, cancelarAdmissao, checklistAdmissao, conferirDocumentoAdmissao, contratar, criarAdmissao,
  emitirLink, enviarDocumentoAdmissao, linkAtivo, registrarAso, revogarLink, validarToken,
} from "../lib/servicos/admissoes";
import { matrizEfetiva } from "../lib/servicos/cadastro";
import { lerArquivo } from "../lib/servicos/documentos";
import { abrirMensagem, confirmarEnvio, normalizarTelefone, prepararMensagem, validarModelo } from "../lib/servicos/mensagens";
import { cadastrarCandidato, decidirCandidatura } from "../lib/servicos/selecao";
import { TAMANHO_PARTE } from "../lib/envio-partes";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const resultados: { ok: boolean }[] = [];
function checar(cenario: string, cond: boolean, detalhe = "") {
  resultados.push({ ok: cond });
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
  if (!u) throw new Error(`Rode o seed antes: ${email}`);
  return { id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId, pessoaId: u.pessoaId };
}
// foto fictícia (JPEG 1x1) e um PDF de 1 página, gerados aqui
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmaKKK8g/RAooooAKKKKACiiigAooooAKKKKAP/9k=", "base64");
async function pdfFicticio() { const d = await PDFDocument.create(); d.addPage(); return Buffer.from(await d.save()); }
// foto maior que uma parte, para testar o envio em várias partes (o servidor só junta; não decodifica no envio)
// JPEG válido com segmentos de comentário (FFFE) para passar de uma parte
async function jpegGrande() {
  const com = () => { const b = Buffer.alloc(65535 + 2, 0x20); b[0] = 0xff; b[1] = 0xfe; b.writeUInt16BE(65535, 2); return b; };
  const n = Math.ceil((TAMANHO_PARTE + 1000) / 65535);
  return Buffer.concat([JPEG.subarray(0, 2), ...Array.from({ length: n }, com), JPEG.subarray(2)]);
}

async function limpar() {
  const pessoas = await db.query.pessoas.findMany({ where: like(schema.pessoas.nome, "ADMISSAO TESTE%") });
  const pids = pessoas.map((p) => p.id);
  if (!pids.length) return;
  const adms = await db.query.admissoes.findMany({ where: inArray(schema.admissoes.pessoaId, pids) });
  const aids = adms.map((a) => a.id);
  const colabs = await db.query.colaboradores.findMany({ where: inArray(schema.colaboradores.pessoaId, pids) });
  const cids = colabs.map((c) => c.id);
  const cands = await db.query.candidaturas.findMany({ where: inArray(schema.candidaturas.pessoaId, pids) });
  const ctx = [...aids, ...cands.map((c) => c.id)];
  if (ctx.length) await db.delete(schema.mensagens).where(inArray(schema.mensagens.contextoId, ctx));
  for (const a of aids) await db.delete(schema.envioPartes).where(like(schema.envioPartes.envioId, `adm:${a}:%`));
  if (aids.length) {
    await db.delete(schema.documentos).where(inArray(schema.documentos.admissaoId, aids));
    await db.delete(schema.admissaoEventos).where(inArray(schema.admissaoEventos.admissaoId, aids));
    await db.delete(schema.examesAdmissionais).where(inArray(schema.examesAdmissionais.admissaoId, aids));
    await db.delete(schema.admissaoLinks).where(inArray(schema.admissaoLinks.admissaoId, aids));
    await db.update(schema.admissoes).set({ colaboradorId: null }).where(inArray(schema.admissoes.id, aids));
  }
  if (cids.length) {
    await db.delete(schema.matriculas).where(inArray(schema.matriculas.colaboradorId, cids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.colaboradorId, cids));
    await db.delete(schema.documentos).where(inArray(schema.documentos.colaboradorId, cids));
  }
  await db.delete(schema.usuarios).where(inArray(schema.usuarios.pessoaId, pids));
  if (cids.length) await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, cids));
  if (aids.length) await db.delete(schema.admissoes).where(inArray(schema.admissoes.id, aids));
  if (cands.length) {
    await db.delete(schema.candidaturaEventos).where(inArray(schema.candidaturaEventos.candidaturaId, cands.map((c) => c.id)));
    await db.delete(schema.candidaturas).where(inArray(schema.candidaturas.id, cands.map((c) => c.id)));
  }
  await db.delete(schema.pessoas).where(inArray(schema.pessoas.id, pids));
}

async function servidorNoAr() {
  try { await fetch(`${BASE}/login`, { redirect: "manual" }); return true; } catch { return false; }
}

async function main() {
  await limpar();
  const [admin, rh, sst, rt, gestor, direcao] = await Promise.all(["admin", "rh", "sst", "rt", "gestor", "direcao"].map((p) => ator(`${p}@palla.teste`)));
  const soldador = await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "SOLDADOR") });
  const obra = await db.query.obras.findFirst({ where: eq(schema.obras.ativa, true) });
  if (!soldador || !obra) throw new Error("Seed incompleto (função SOLDADOR ou obra).");
  const api = await servidorNoAr();

  console.log("\n— 1. Banco: tabelas novas com RLS");
  const novas = ["admissoes", "admissao_links", "admissao_eventos", "exames_admissionais", "mensagem_modelos", "mensagens"];
  const rls = (await db.execute(sql`select tablename, rowsecurity from pg_tables where schemaname = current_schema() and tablename in (${sql.join(novas.map((t) => sql`${t}`), sql`, `)})`)).rows as { tablename: string; rowsecurity: boolean }[];
  checar("RLS ligado nas 6 tabelas novas", rls.length === 6 && rls.every((r) => r.rowsecurity));
  await db.execute(sql`do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon_teste') then create role anon_teste nologin; end if; end $$`);
  await db.execute(sql.raw("grant usage on schema public to anon_teste; grant select on admissoes, admissao_links, mensagens to anon_teste"));
  const vistos = await db.transaction(async (tx) => {
    await tx.execute(sql`set local role anon_teste`);
    return (await tx.execute(sql`select (select count(*) from admissao_links)::int + (select count(*) from mensagens)::int + (select count(*) from admissoes)::int as n`)).rows[0] as { n: number };
  });
  checar("Acesso externo não lê links, admissões nem mensagens", vistos.n === 0);
  await db.execute(sql`revoke all on all tables in schema public from anon_teste`);

  console.log("\n— 2. WhatsApp: telefone, modelo e estados");
  checar("Normaliza celular para +55", normalizarTelefone("(51) 99999-8888") === "5551999998888" && normalizarTelefone("+55 51 99999-8888") === "5551999998888");
  checar("Recusa telefone inválido", normalizarTelefone("9999-8888") === null && normalizarTelefone("") === null);
  await negado("Modelo com variável desconhecida é recusado", async () => validarModelo("Olá {{nome}}, seu CPF {{cpf}}"));
  await negado("Modelo com CPF escrito é recusado", async () => validarModelo("Olá {{nome}}, confirme 123.456.789-09 no link {{link}}"));

  console.log("\n— 3. Candidato aprovado → admissão com link individual");
  const cpf = cpfFicticio();
  const cand = await cadastrarCandidato({ nome: "ADMISSAO TESTE SOLDADOR", cpf, telefone: "51999998888", senha: "senha-teste-1", confirma: "senha-teste-1", aceite: true });
  await db.update(schema.candidaturas).set({ status: "ENVIADA", funcaoId: soldador.id, enviadaEm: new Date() }).where(eq(schema.candidaturas.id, cand.cand.id));
  await decidirCandidatura(rh, cand.cand.id, "EM_AVALIACAO", "");
  await decidirCandidatura(rh, cand.cand.id, "APROVADA", "Entrevista ok (teste)");
  await negado("Gestor de obra não inicia admissão", () => criarAdmissao(gestor, { candidaturaId: cand.cand.id, obraId: obra.id }));
  await negado("Direção não inicia admissão", () => criarAdmissao(direcao, { candidaturaId: cand.cand.id, obraId: obra.id }));
  const r1 = await criarAdmissao(rh, { candidaturaId: cand.cand.id, obraId: obra.id, tipoContratacao: "EXPERIENCIA", validadeDias: 7 });
  const adm = r1.admissao;
  const token1 = r1.url!.split("/").pop()!;
  checar("Admissão criada a partir da candidatura, com link", adm.status === "LINK_ENVIADO" && !!r1.url);
  const r1b = await criarAdmissao(rh, { candidaturaId: cand.cand.id, obraId: obra.id });
  checar("Iniciar de novo a mesma candidatura não duplica a admissão", r1b.existente && r1b.admissao.id === adm.id);
  const linkDb = await db.query.admissaoLinks.findFirst({ where: eq(schema.admissaoLinks.admissaoId, adm.id) });
  checar("Banco guarda só o hash do token (não o token)", !!linkDb && linkDb.tokenHash !== token1 && !JSON.stringify(linkDb).includes(token1));
  checar("Token válido abre a admissão", (await validarToken(token1)).ok);

  const msg = await prepararMensagem(rh, { modelo: "ADMISSAO_LINK", contextoTipo: "ADMISSAO", contextoId: adm.id, telefone: "51999998888", nome: "ADMISSAO TESTE SOLDADOR", vars: { funcao: soldador.nome, link: r1.url!, prazo: "01/01/2099" } });
  checar("Mensagem criada em 'link criado', sem CPF no texto", msg.status === "CRIADA" && !msg.texto.includes(cpf) && msg.texto.includes(r1.url!));
  const url = await abrirMensagem(rh, msg.id);
  const m2 = await db.query.mensagens.findFirst({ where: eq(schema.mensagens.id, msg.id) });
  checar("Abrir marca 'WhatsApp aberto' e gera wa.me com +55", m2?.status === "ABERTA" && url.startsWith("https://wa.me/5551999998888?text="));
  await negado("Gestor não abre mensagem de admissão", () => abrirMensagem(gestor, msg.id));
  await confirmarEnvio(rh, msg.id);
  const m3 = await db.query.mensagens.findFirst({ where: eq(schema.mensagens.id, msg.id) });
  checar("Confirmar marca 'envio confirmado' com o responsável", m3?.status === "CONFIRMADA" && m3.confirmadaPorNome === rh.nome && !!m3.abertaEm);

  console.log("\n— 4. Link vencido, revogado e reemitido");
  await db.update(schema.admissaoLinks).set({ expiraEm: new Date(Date.now() - 60_000) }).where(eq(schema.admissaoLinks.id, linkDb!.id));
  const venc = await validarToken(token1);
  checar("Link vencido é recusado", !venc.ok && venc.motivo === "VENCIDO");
  if (api) {
    const html = await (await fetch(`${BASE}/admissao/${token1}`)).text();
    checar("Página do link vencido orienta a falar com o RH", html.includes("Este link venceu") && html.includes("RH"));
  }
  await db.update(schema.admissaoLinks).set({ expiraEm: new Date(Date.now() + 864e5) }).where(eq(schema.admissaoLinks.id, linkDb!.id));
  await negado("Revogar exige motivo", () => revogarLink(rh, linkDb!.id, " "));
  await revogarLink(rh, linkDb!.id, "Enviado para o número errado (teste)");
  const rev = await validarToken(token1);
  checar("Link revogado é recusado", !rev.ok && rev.motivo === "REVOGADO");
  const novo = await emitirLink(rh, adm.id, 5);
  const token2 = novo.token;
  checar("Link reemitido funciona", (await validarToken(token2)).ok);
  const novo3 = await emitirLink(rh, adm.id, 5);
  checar("Reemitir de novo cancela o link anterior", !(await validarToken(token2)).ok && (await validarToken(novo3.token)).ok);
  const token = novo3.token;
  const ativo = await linkAtivo(adm.id);
  checar("Link ativo pode ser remontado para nova mensagem", ativo?.url.endsWith(token) === true);

  console.log("\n— 5. Documentos pelo celular: fotos viram PDF, envio retomável");
  const c0 = await checklistAdmissao(adm.id);
  const obrig = c0.linhas.filter((l) => l.item.obrigatorio);
  checar("Checklist por função/contratação (só itens do candidato)", obrig.length >= 3 && c0.linhas.every((l) => l.item.quemEnvia === "COLABORADOR"), `${obrig.length} obrigatórios`);
  const itemId = obrig[0].item.id;
  await negado("Sem aceite do aviso de privacidade não envia", () => enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, itemId, [{ tipo: "image/jpeg", bytes: JPEG }], "f.jpg"));
  await aceitarAviso(adm.id);
  let docFoto: string | null = null;
  if (api) {
    const grande = await jpegGrande();
    const n = Math.ceil(grande.length / TAMANHO_PARTE);
    const envio = crypto.randomUUID();
    const base = `${BASE}/api/admissao/${token}/partes?envio=${envio}`;
    // conexão "cai" depois da 1ª parte
    await fetch(`${base}&indice=0`, { method: "POST", body: grande.subarray(0, TAMANHO_PARTE) });
    const meio = await fetch(`${BASE}/api/admissao/${token}/concluir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, arquivos: [{ envio, partes: n, tipo: "image/jpeg", nome: "frente.jpg" }] }) });
    checar("Envio incompleto não é aceito (pede para continuar)", meio.status === 409);
    const ja = (await (await fetch(base)).json()).recebidas as number[];
    checar("Servidor informa as partes já recebidas", ja.length === 1 && ja[0] === 0);
    for (let i = 0; i < n; i++) if (!ja.includes(i)) await fetch(`${base}&indice=${i}`, { method: "POST", body: grande.subarray(i * TAMANHO_PARTE, (i + 1) * TAMANHO_PARTE) });
    const envio2 = crypto.randomUUID();
    await fetch(`${BASE}/api/admissao/${token}/partes?envio=${envio2}&indice=0`, { method: "POST", body: JPEG });
    const fim = await fetch(`${BASE}/api/admissao/${token}/concluir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, arquivos: [{ envio, partes: n, tipo: "image/jpeg", nome: "frente.jpg" }, { envio: envio2, partes: 1, tipo: "image/jpeg", nome: "verso.jpg" }] }) });
    const j = await fim.json();
    checar("Retomado e concluído pela API", fim.ok, j.erro ?? "");
    docFoto = j.documentoId ?? null;
    const outro = await fetch(`${BASE}/api/admissao/${token1}/partes?envio=${envio}`);
    checar("Link revogado não consulta o envio", outro.status === 403);
  } else {
    console.log(`(API não testada: servidor local fora do ar em ${BASE})`);
    docFoto = (await enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, itemId, [{ tipo: "image/jpeg", bytes: JPEG }, { tipo: "image/jpeg", bytes: JPEG }], "frente.jpg, verso.jpg")).id;
  }
  const d1 = docFoto ? await db.query.documentos.findFirst({ where: eq(schema.documentos.id, docFoto) }) : null;
  const pdf = d1?.arquivoPath ? await PDFDocument.load(await lerArquivo(d1.arquivoPath)) : null;
  checar("Duas fotos viraram um PDF de 2 páginas", pdf?.getPageCount() === 2 && d1?.arquivoPath?.endsWith(".pdf") === true);
  const st1 = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, adm.id) });
  checar("Primeiro envio muda para 'documentos em envio'", st1?.status === "DOCUMENTOS_EM_ENVIO");

  console.log("\n— 6. Correção de documento");
  await negado("Correção sem motivo é recusada", () => conferirDocumentoAdmissao(rh, d1!.id, false, ""));
  await conferirDocumentoAdmissao(rh, d1!.id, false, "Foto do verso cortada (teste)");
  const c1 = await checklistAdmissao(adm.id);
  const l1 = c1.linhas.find((l) => l.item.id === itemId)!;
  checar("Item fica em 'correção solicitada' com o motivo", l1.situacao === "CORRECAO" && l1.atual?.observacao?.includes("cortada") === true);
  const pdfDoc = await pdfFicticio();
  await enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, itemId, [{ tipo: "application/pdf", bytes: pdfDoc }], "documento.pdf");
  const c2 = await checklistAdmissao(adm.id);
  const l2 = c2.linhas.find((l) => l.item.id === itemId)!;
  checar("Reenvio vira versão 2 e volta para análise; versão 1 fica no histórico", l2.versoes.length === 2 && l2.situacao === "RECEBIDO");
  for (const l of obrig.slice(1)) await enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, l.item.id, [{ tipo: "image/jpeg", bytes: JPEG }], "foto.jpg");
  const st2 = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, adm.id) });
  checar("Todos os obrigatórios enviados → 'em conferência'", st2?.status === "EM_CONFERENCIA");
  const c3 = await checklistAdmissao(adm.id);
  for (const l of c3.linhas.filter((x) => x.situacao === "RECEBIDO")) await conferirDocumentoAdmissao(rh, l.atual!.id, true);
  checar("RH aprova todos", (await checklistAdmissao(adm.id)).aprovados === obrig.length);
  await negado("Candidato não reenvia documento já aprovado", () => enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, itemId, [{ tipo: "image/jpeg", bytes: JPEG }], "x.jpg"));

  console.log("\n— 7. Exame admissional e ASO restrito");
  const dados = { dataRegistro: new Date(), matriculaRh: "T-0001", funcaoId: soldador.id, obraId: obra.id };
  await negado("Não contrata antes do ASO apto", () => contratar(rh, adm.id, dados));
  const ex = await agendarExame(rh, adm.id, { clinica: "Clínica Fictícia", endereco: "Rua Teste, 1", dataHora: new Date(Date.now() + 2 * 864e5) });
  checar("Exame agendado", (await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, adm.id) }))?.status === "EXAME_AGENDADO");
  await negado("Gestor de obra não registra ASO", () => registrarAso(gestor, ex.id, { resultado: "APTO", emitidoEm: new Date() }));
  const aso = await registrarAso(sst, ex.id, { resultado: "APTO", emitidoEm: new Date(), arquivo: { tipo: "image/jpeg", bytes: JPEG } });
  checar("SST registra o ASO (apto)", (await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, adm.id) }))?.status === "APTO");
  const pode_ = async (a: Ator) => (await podeAbrirDocumento(a, aso.id)).ok;
  checar("ASO: RH e SST abrem; gestor, RT e direção não", (await pode_(rh)) && (await pode_(sst)) && (await pode_(admin)) && !(await pode_(gestor)) && !(await pode_(rt)) && !(await pode_(direcao)));
  if (api) {
    const { SignJWT } = await import("jose");
    const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
    const tk = await new SignJWT({ sub: gestor.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo);
    const r = await fetch(`${BASE}/api/documentos/${aso.id}`, { headers: { cookie: `palla_sessao=${tk}` }, redirect: "manual" });
    checar("API nega o arquivo do ASO ao gestor (403)", r.status === 403, String(r.status));
  }

  console.log("\n— 8. Contratação idempotente");
  const [ca, cb] = await Promise.all([contratar(rh, adm.id, dados), contratar(rh, adm.id, dados)]);
  const cc = await contratar(rh, adm.id, dados);
  const vinculos = await db.query.colaboradores.findMany({ where: eq(schema.colaboradores.cpfHash, (await db.query.pessoas.findFirst({ where: eq(schema.pessoas.id, adm.pessoaId) }))!.cpfHash!) });
  checar("Duplo clique simultâneo + reenvio geram um único funcionário", ca.colaboradorId === cb.colaboradorId && cb.colaboradorId === cc.colaboradorId && vinculos.length === 1 && [ca, cb, cc].filter((x) => x.novo).length === 1);
  const colabId = ca.colaboradorId;
  const mats = await db.query.matriculas.findMany({ where: eq(schema.matriculas.colaboradorId, colabId) });
  const matriz = (await matrizEfetiva(soldador.id, obra.id)).filter((l) => l.classificacao !== "CONDICIONAL");
  const porCurso = new Set(mats.map((m) => m.cursoId));
  checar("Cronograma gerado uma única vez (sem matrícula duplicada)", mats.length === matriz.length && porCurso.size === mats.length && [ca, cb, cc].filter((x) => x.cronogramaGerado).length === 1, `${mats.length} matrículas`);
  const aloc = await db.query.alocacoes.findMany({ where: and(eq(schema.alocacoes.colaboradorId, colabId), isNull(schema.alocacoes.fim)) });
  checar("Uma alocação inicial vigente na obra", aloc.length === 1 && aloc[0].obraId === obra.id);
  const docsColab = await db.query.documentos.findMany({ where: eq(schema.documentos.colaboradorId, colabId) });
  checar("Documentos e ASO passam para o dossiê do funcionário (com versões)", docsColab.length >= obrig.length + 2 && docsColab.some((d) => d.tipo === "ASO"));
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.pessoaId, adm.pessoaId) });
  checar("Conta do candidato vira conta de colaborador (mesmo CPF e senha)", u?.perfil === "COLABORADOR" && u.colaboradorId === colabId);
  const evc = await db.query.candidaturaEventos.findMany({ where: eq(schema.candidaturaEventos.candidaturaId, cand.cand.id) });
  checar("Histórico da seleção ligado ao funcionário", evc.some((e) => e.para === "CONTRATADO") && (await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colabId) }))?.admissaoId === adm.id);
  checar("Liderança vê só 'apto para a função: sim'", (await aptoParaFuncao(colabId)) === true);
  const fim = await validarToken(token);
  checar("Link deixa de valer após a contratação", !fim.ok);

  console.log("\n— 9. Cadastro direto e cancelamento");
  await negado("Cadastro direto com CPF inválido é recusado", () => criarAdmissao(rh, { nome: "ADMISSAO TESTE DIRETO", cpf: "11111111111", telefone: "51988887777", funcaoId: soldador.id }));
  const cpfD = cpfFicticio();
  const rd = await criarAdmissao(rh, { nome: "ADMISSAO TESTE DIRETO", cpf: cpfD, telefone: "51988887777", funcaoId: soldador.id, obraId: obra.id });
  const tkd = rd.url!.split("/").pop()!;
  checar("Cadastro direto (sem candidatura) cria pessoa e link", rd.admissao.status === "LINK_ENVIADO" && (await validarToken(tkd)).ok);
  await negado("Não abre segunda admissão para a mesma pessoa", () => criarAdmissao(rh, { nome: "ADMISSAO TESTE DIRETO", cpf: cpfD, telefone: "51988887777", funcaoId: soldador.id }));
  await negado("Cancelamento exige motivo", () => cancelarAdmissao(rh, rd.admissao.id, ""));
  await cancelarAdmissao(rh, rd.admissao.id, "Candidato desistiu (teste)");
  const vc = await validarToken(tkd);
  checar("Admissão cancelada: link não abre mais", !vc.ok);

  await limpar();
  const falhas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
  await encerrarDb();
  process.exit(falhas ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await limpar().catch(() => null); await encerrarDb(); process.exit(1); });
