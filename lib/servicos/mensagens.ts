// Mensagens por WhatsApp — mecanismo único, reaproveitado em todo o sistema (seleção, admissão e, depois, treinamentos).
// Versão atual: o sistema monta o texto a partir de um modelo, abre o WhatsApp (wa.me) com a mensagem pronta e o
// responsável confirma que enviou. O histórico separa: link criado → WhatsApp aberto → envio confirmado.
// Integração futura (WhatsApp Business API): basta outro `ProvedorWhatsapp` que envie de fato e devolva o status do provedor.
// Regra: a mensagem NUNCA leva dado pessoal sensível nem documento — só o link para o portal protegido.
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { exigir, type Ator, type Permissao } from "@/lib/permissoes";

/** Variáveis aceitas nos modelos. */
export const VARIAVEIS = ["nome", "funcao", "link", "prazo", "data", "clinica", "endereco", "obra", "curso", "local"] as const;
export type Variaveis = Partial<Record<(typeof VARIAVEIS)[number], string>>;

/** Quem pode preparar/confirmar mensagens em cada contexto. */
const PERMISSAO_CONTEXTO: Record<string, Permissao> = { ADMISSAO: "admissao.gerir", CANDIDATURA: "selecao.decidir", COLABORADOR: "colaborador.cadastrar", TURMA: "turma.gerir" };

export interface ProvedorWhatsapp {
  nome: string;
  /** true quando o provedor envia sozinho (API oficial); false quando a pessoa precisa enviar e confirmar. */
  enviaSozinho: boolean;
  /** Endereço que abre a conversa com a mensagem pronta (wa.me), quando aplicável. */
  urlAbrir(telefone: string, texto: string): string | null;
}

export const waMe: ProvedorWhatsapp = {
  nome: "WA_ME",
  enviaSozinho: false,
  urlAbrir: (telefone, texto) => `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`,
};
export const provedorAtual = (): ProvedorWhatsapp => waMe;

/** Normaliza para o formato internacional do Brasil, só dígitos: 55 + DDD + número (10 ou 11 dígitos). */
export function normalizarTelefone(bruto: string | null | undefined): string | null {
  let d = String(bruto ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 12 || d.length === 13) { if (!d.startsWith("55")) return null; d = d.slice(2); }
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length !== 10 && d.length !== 11) return null;
  if (d.length === 11 && d[2] !== "9") return null;
  return `55${d}`;
}

/** "JOÃO DA SILVA" → "João" (para a saudação; só o primeiro nome vai na mensagem). */
export const primeiroNomeDe = (nome: string) => { const p = nome.trim().split(/\s+/)[0] ?? ""; return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); };

export function aplicarModelo(texto: string, vars: Variaveis) {
  return texto.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (vars as Record<string, string | undefined>)[k] ?? "");
}

export function validarModelo(texto: string) {
  const usadas = [...texto.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);
  const invalidas = usadas.filter((v) => !(VARIAVEIS as readonly string[]).includes(v));
  if (invalidas.length) throw new Error(`Variável desconhecida: ${invalidas.map((v) => `{{${v}}}`).join(", ")}. Use: ${VARIAVEIS.map((v) => `{{${v}}}`).join(", ")}.`);
  if (/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(texto)) throw new Error("O modelo não pode conter CPF ou outro dado pessoal.");
  if (texto.trim().length < 10) throw new Error("Escreva o texto da mensagem.");
}

export const listarModelos = () => db.query.mensagemModelos.findMany({ orderBy: (m, { asc }) => asc(m.codigo) });

export async function salvarModelo(ator: Ator, id: string, dados: { titulo: string; texto: string; ativo: boolean }) {
  exigir(ator, "mensagem.editar");
  validarModelo(dados.texto);
  if (!dados.titulo.trim()) throw new Error("Informe o título.");
  await db.update(schema.mensagemModelos).set({ titulo: dados.titulo.trim(), texto: dados.texto.trim(), ativo: dados.ativo, atualizadoEm: new Date(), atualizadoPorNome: ator.nome })
    .where(eq(schema.mensagemModelos.id, id));
  await auditar(ator, "mensagem.modelo_alterado", "mensagem_modelo", id, { titulo: dados.titulo });
}

/** Cria a mensagem (situação "link criado") a partir de um modelo. Quem chama já verificou o contexto. */
export async function prepararMensagem(ator: Ator, d: {
  modelo: string; contextoTipo: keyof typeof PERMISSAO_CONTEXTO; contextoId: string; telefone: string | null | undefined; nome: string; vars: Variaveis;
}) {
  exigir(ator, PERMISSAO_CONTEXTO[d.contextoTipo]);
  const tel = normalizarTelefone(d.telefone);
  if (!tel) throw new Error("Telefone ausente ou inválido. Corrija o celular (com DDD) antes de enviar pelo WhatsApp.");
  const m = await db.query.mensagemModelos.findFirst({ where: eq(schema.mensagemModelos.codigo, d.modelo) });
  if (!m || !m.ativo) throw new Error("Modelo de mensagem não encontrado ou desativado.");
  const primeiroNome = primeiroNomeDe(d.nome);
  const texto = aplicarModelo(m.texto, { nome: primeiroNome, ...d.vars });
  const [msg] = await db.insert(schema.mensagens).values({
    modeloCodigo: m.codigo, provedor: provedorAtual().nome, telefone: tel, destinatarioNome: d.nome, texto,
    contextoTipo: d.contextoTipo, contextoId: d.contextoId, criadoPorId: ator.id, criadoPorNome: ator.nome,
  }).returning();
  await auditar(ator, "mensagem.criada", "mensagem", msg.id, { modelo: m.codigo, contexto: `${d.contextoTipo}:${d.contextoId}` });
  return msg;
}

async function mensagemDoAtor(ator: Ator, id: string) {
  const m = await db.query.mensagens.findFirst({ where: eq(schema.mensagens.id, id) });
  if (!m) throw new Error("Mensagem não encontrada.");
  exigir(ator, PERMISSAO_CONTEXTO[m.contextoTipo] ?? "admissao.gerir");
  return m;
}

/** "WhatsApp aberto": registra e devolve o endereço do wa.me. */
export async function abrirMensagem(ator: Ator, id: string) {
  const m = await mensagemDoAtor(ator, id);
  if (m.status === "CRIADA") await db.update(schema.mensagens).set({ status: "ABERTA", abertaEm: new Date() }).where(eq(schema.mensagens.id, id));
  const url = provedorAtual().urlAbrir(m.telefone, m.texto);
  if (!url) throw new Error("Este provedor não abre conversa manual.");
  return url;
}

/** "Envio confirmado" pelo responsável (no wa.me não há retorno automático). */
export async function confirmarEnvio(ator: Ator, id: string) {
  const m = await mensagemDoAtor(ator, id);
  if (m.status === "CONFIRMADA") return;
  await db.update(schema.mensagens).set({ status: "CONFIRMADA", confirmadaEm: new Date(), confirmadaPorNome: ator.nome, abertaEm: m.abertaEm ?? new Date() })
    .where(eq(schema.mensagens.id, id));
  await auditar(ator, "mensagem.confirmada", "mensagem", id, { contexto: `${m.contextoTipo}:${m.contextoId}` });
}

/** Ponto de entrada para a API oficial no futuro: o provedor informa o status (enviada, entregue, lida, falhou). */
export async function registrarStatusProvedor(provedorId: string, status: string) {
  const falhou = /fail|erro|falh/i.test(status);
  await db.update(schema.mensagens).set({ provedorStatus: status, ...(falhou ? { status: "FALHOU" as const } : { status: "CONFIRMADA" as const, confirmadaEm: new Date(), confirmadaPorNome: "provedor" }) })
    .where(eq(schema.mensagens.provedorId, provedorId));
}

export const mensagensDoContexto = (contextoTipo: string, contextoId: string) =>
  db.query.mensagens.findMany({ where: and(eq(schema.mensagens.contextoTipo, contextoTipo), eq(schema.mensagens.contextoId, contextoId)), orderBy: desc(schema.mensagens.criadoEm) });

export const SITUACAO_MENSAGEM: Record<string, { rotulo: string; cor: string }> = {
  CRIADA: { rotulo: "Link criado", cor: "cinza" },
  ABERTA: { rotulo: "WhatsApp aberto", cor: "amarelo" },
  CONFIRMADA: { rotulo: "Envio confirmado", cor: "verde" },
  FALHOU: { rotulo: "Falhou", cor: "vermelho" },
};
