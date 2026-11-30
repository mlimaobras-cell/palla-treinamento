// Importação das pastas de funcionários (ex.: "Pastinha Funcionários" das obras) para o portal.
// O navegador lê a pasta, classifica cada arquivo e envia em partes de até 3 MB (limite das funções do Netlify).
// O servidor junta as partes, guarda o arquivo e cria o documento como PENDENTE DE CONFERÊNCIA:
// validade, emitente e conclusão do ASO continuam sendo confirmados por uma pessoa.
import { and, asc, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { exigir, type Ator } from "@/lib/permissoes";
import { salvarArquivo } from "./documentos";

export const TAMANHO_PARTE = 3 * 1024 * 1024;
const LIMITE_ARQUIVO = 40 * 1024 * 1024;
const TIPOS = ["ASO", "CERTIFICADO_EXTERNO", "FICHA_EPI", "ADMISSIONAL", "OUTRO"] as const;
export type TipoImportado = (typeof TIPOS)[number];

export async function jaImportado(colaboradorId: string, hash: string) {
  return !!(await db.query.documentos.findFirst({
    where: and(eq(schema.documentos.colaboradorId, colaboradorId), eq(schema.documentos.hashArquivo, hash)),
    columns: { id: true },
  }));
}

export async function receberParte(ator: Ator, envioId: string, indice: number, bytes: Buffer) {
  exigir(ator, "colaborador.cadastrar");
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(envioId)) throw new Error("Envio inválido.");
  if (bytes.length > TAMANHO_PARTE + 1024) throw new Error("Parte grande demais.");
  await db.insert(schema.envioPartes).values({ envioId, indice, bytes }).onConflictDoNothing();
  // limpeza de envios abandonados há mais de um dia
  await db.delete(schema.envioPartes).where(lt(schema.envioPartes.criadoEm, new Date(Date.now() - 864e5)));
}

export async function concluirEnvio(ator: Ator, d: {
  envioId: string; partes: number; colaboradorId: string; tipo: string; descricao: string;
  caminhoOriginal: string; hash: string; nomeArquivo: string; mime: string; emitidoEm?: Date | null; validoAte?: Date | null;
}) {
  exigir(ator, "colaborador.cadastrar");
  if (!TIPOS.includes(d.tipo as TipoImportado)) throw new Error("Tipo de documento inválido.");
  if (d.tipo === "ADMISSIONAL") exigir(ator, "admissao.gerir");
  const colab = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, d.colaboradorId), columns: { id: true } });
  if (!colab) throw new Error("Colaborador não encontrado.");
  const limpar = () => db.delete(schema.envioPartes).where(eq(schema.envioPartes.envioId, d.envioId));
  if (await jaImportado(d.colaboradorId, d.hash)) { await limpar(); return { duplicado: true as const }; }

  const partes = await db.query.envioPartes.findMany({ where: eq(schema.envioPartes.envioId, d.envioId), orderBy: asc(schema.envioPartes.indice) });
  if (partes.length !== d.partes) throw new Error(`Recebidas ${partes.length} de ${d.partes} partes. Tente de novo.`);
  const bytes = Buffer.concat(partes.map((p) => p.bytes));
  const caminho = await salvarArquivo(d.colaboradorId, { nome: d.nomeArquivo, tipo: d.mime, bytes }, { limite: LIMITE_ARQUIVO });
  const [doc] = await db.insert(schema.documentos).values({
    colaboradorId: d.colaboradorId,
    tipo: d.tipo as TipoImportado,
    descricao: d.descricao.slice(0, 200),
    arquivoPath: caminho,
    arquivoNome: d.nomeArquivo.slice(0, 200),
    emitidoEm: d.emitidoEm ?? null,
    validoAte: d.validoAte ?? null,
    emitente: "Importado da pasta do funcionário",
    caminhoOriginal: d.caminhoOriginal.slice(0, 500),
    hashArquivo: d.hash,
  }).returning();
  await limpar();
  await auditar(ator, "documento.importado_pasta", "documento", doc.id, { colaboradorId: d.colaboradorId, tipo: d.tipo, origem: d.caminhoOriginal });
  return { duplicado: false as const, id: doc.id };
}
