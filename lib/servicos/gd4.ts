// Exportação de colaboradores para apoiar o cadastro no GD4 (Autodoc). As colunas ficam em lib/gd4-modelo.ts.
// Regra: só sai "Sim", "Não", "N/A" ou "Vencido" quando há registro no Portal que sustente a resposta; o resto fica em branco.
import { and, eq, isNull, type SQL } from "drizzle-orm";
import writeExcelFile, { type Feature, type FileContent, type Row, type SheetData } from "write-excel-file/universal-single-thread";
import { getCellAddress, insertElementMarkupAccordingToOrderOfSiblings } from "write-excel-file/utility";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { decifrarCpf } from "@/lib/cripto";
import { DADOS_GD4, DOCUMENTOS_GD4, RESPOSTAS_GD4, type ChaveDadoGd4, type DocumentoGd4, type RespostaGd4 } from "@/lib/gd4-modelo";
import { exigir, type Ator } from "@/lib/permissoes";
import { modelosVigentes } from "./admissao";
import { situacaoMatricula } from "./aptidao";
import { matrizEfetiva } from "./cadastro";

export type FiltrosGd4 = { obraId?: string | null; incluirAfastados?: boolean; /** só para os testes */ incluirFicticios?: boolean };
export type LinhaGd4 = {
  colaboradorId: string;
  dados: Record<ChaveDadoGd4, string | Date | null>;
  documentos: (RespostaGd4 | null)[]; // mesma ordem de DOCUMENTOS_GD4
  observacoes: string;
};

async function buscar(f: FiltrosGd4) {
  const cond: SQL[] = [isNull(schema.colaboradores.desligadoEm)];
  if (f.obraId) cond.push(eq(schema.colaboradores.obraId, f.obraId));
  if (!f.incluirAfastados) cond.push(isNull(schema.colaboradores.afastadoDesde));
  if (!f.incluirFicticios) cond.push(eq(schema.colaboradores.dadoFicticio, false));
  return db.query.colaboradores.findMany({
    where: and(...cond),
    with: {
      funcao: true, obra: { with: { gestor: true } },
      pessoa: { with: { candidaturas: { columns: { uf: true, criadoEm: true } } } },
      alocacoes: { where: isNull(schema.alocacoes.fim), with: { lider: true } },
      documentos: { with: { itemAdmissional: true } },
      matriculas: { with: { curso: true } },
      assinaturas: { where: isNull(schema.assinaturasTermo.invalidadoEm), with: { modelo: true } },
      certificadosLegado: true,
    },
    orderBy: (c, { asc }) => asc(c.nome),
  });
}
type Colab = Awaited<ReturnType<typeof buscar>>[number];
type Doc = Colab["documentos"][number];

/** Só o dia do calendário de Brasília, à meia-noite UTC: é assim que o Excel recebe data sem hora. */
function dia(d: Date | null) {
  return d ? new Date(`${d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}T00:00:00Z`) : null;
}
const formatarCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

/** "Obra/01 - JOÃO/4 - Certificados/x.pdf" → "Obra/01 - JOÃO" (a pasta que contém as subpastas numeradas). */
export function pastaDoFuncionario(caminho: string | null): string | null {
  const partes = (caminho ?? "").split("/");
  const i = partes.findIndex((p, k) => k > 0 && k < partes.length - 1 && /^\s*\d\s*-/.test(p));
  return i > 0 ? partes.slice(0, i).join("/") : null;
}

const citaNr = (texto: string | null, nr: number) => new RegExp(`\\bNR[\\s.-]*0*${nr}(?!\\d)`, "i").test(texto ?? "");

type Indicio = "VALIDO" | "VENCIDO" | "EM_CONFERENCIA" | "REJEITADO" | "VERIFICAR";

function indicioDoDocumento(d: Doc, hoje: Date): Indicio {
  if (d.status === "REJEITADO") return "REJEITADO";
  if (d.status === "PENDENTE_CONFERENCIA") return "EM_CONFERENCIA";
  if (d.tipo === "ASO" && d.asoResultado === "INAPTO") return "VERIFICAR";
  return d.validoAte && d.validoAte < hoje ? "VENCIDO" : "VALIDO";
}

/** Junta tudo o que o Portal tem sobre um documento do modelo. */
function indicios(c: Colab, { fontes: f }: DocumentoGd4, termos: Map<string, number>, hoje: Date): Indicio[] {
  const r: Indicio[] = [];
  if (f.tipoDocumento) {
    const docs = c.documentos.filter((d) => d.tipo === f.tipoDocumento)
      .sort((a, b) => +(b.emitidoEm ?? b.enviadoEm) - +(a.emitidoEm ?? a.enviadoEm));
    // vale o conferido mais recente: um ASO antigo não cobre o resultado do novo
    const atual = docs.find((d) => d.status === "CONFERIDO");
    r.push(...docs.filter((d) => d.status !== "CONFERIDO" || d === atual).map((d) => indicioDoDocumento(d, hoje)));
  }
  if (f.itemAdmissional) r.push(...c.documentos.filter((d) => d.itemAdmissional?.codigo === f.itemAdmissional).map((d) => indicioDoDocumento(d, hoje)));
  if (f.descricao) r.push(...c.documentos.filter((d) => d.tipo === "OUTRO" && f.descricao!.test(d.descricao)).map((d) => indicioDoDocumento(d, hoje)));
  if (f.termo) {
    const assinadas = c.assinaturas.filter((a) => a.modelo.codigo === f.termo);
    // versão nova do termo ainda sem assinatura: o Portal também a trata como pendente
    if (assinadas.length) r.push(assinadas.some((a) => a.modelo.versao === termos.get(f.termo!)) ? "VALIDO" : "VERIFICAR");
  }
  if (f.cursos) {
    for (const m of c.matriculas.filter((x) => f.cursos!.includes(x.curso.codigo))) {
      const s = situacaoMatricula(m, hoje);
      if (s !== "PENDENTE") r.push(s === "ATENDE" ? "VALIDO" : "VENCIDO");
    }
  }
  if (f.nr) {
    r.push(...c.documentos.filter((d) => d.tipo === "CERTIFICADO_EXTERNO" && citaNr(d.descricao, f.nr!)).map((d) => indicioDoDocumento(d, hoje)));
    for (const l of c.certificadosLegado.filter((x) => x.status === "EMITIDO" && (citaNr(x.cursoCodigo, f.nr!) || citaNr(x.cursoNome, f.nr!)))) {
      r.push(l.proximaReciclagem && new Date(`${l.proximaReciclagem}T23:59:59-03:00`) < hoje ? "VENCIDO" : "VALIDO");
    }
  }
  return r;
}

/** Resposta da coluna e, quando ela não basta, o aviso que vai para "Observações". */
export function responder(l: Indicio[], naoExigido = false): { resposta: RespostaGd4 | null; aviso?: string } {
  if (l.includes("VALIDO")) return { resposta: "Sim" };
  if (l.includes("VERIFICAR")) return { resposta: null, aviso: "verificar na ficha do Portal" };
  if (l.includes("EM_CONFERENCIA")) return { resposta: null, aviso: "enviado, aguardando conferência no Portal" };
  if (l.includes("VENCIDO")) return { resposta: "Vencido" };
  if (l.includes("REJEITADO")) return { resposta: "Não", aviso: "recusado na conferência do Portal" };
  return { resposta: naoExigido ? "N/A" : null };
}

export async function linhasGd4(ator: Ator, f: FiltrosGd4 = {}, hoje = new Date()): Promise<LinhaGd4[]> {
  exigir(ator, "admissao.gerir");
  const [colabs, cursosAtivos, modelos] = await Promise.all([
    buscar(f), db.query.cursos.findMany({ where: eq(schema.cursos.ativo, true), columns: { codigo: true } }), modelosVigentes(),
  ]);
  const termos = new Map(modelos.map((x) => [x.codigo, x.versao]));
  const ativos = new Set(cursosAtivos.map((c) => c.codigo));
  const matrizes = new Map<string, Set<string>>();
  for (const c of colabs) {
    const k = `${c.funcaoId}|${c.obraId}`;
    if (!matrizes.has(k)) matrizes.set(k, new Set((await matrizEfetiva(c.funcaoId, c.obraId)).map((l) => l.curso.codigo)));
  }
  return colabs.map((c) => {
    const matriz = matrizes.get(`${c.funcaoId}|${c.obraId}`)!;
    const avisos: string[] = [];
    const documentos = DOCUMENTOS_GD4.map((d) => {
      // N/A só com base na matriz: o curso existe no Portal e a matriz da função, já montada, não o pede
      const cursos = d.fontes.cursos ?? [];
      const naoExigido = cursos.length > 0 && matriz.size > 0 && cursos.every((k) => ativos.has(k) && !matriz.has(k));
      const { resposta, aviso } = responder(indicios(c, d, termos, hoje), naoExigido);
      if (aviso) avisos.push(`${d.titulo}: ${aviso}`);
      return resposta;
    });
    const candidatura = [...(c.pessoa?.candidaturas ?? [])].filter((x) => x.uf).sort((a, b) => +b.criadoEm - +a.criadoEm)[0];
    const alocacao = c.alocacoes.find((a) => a.obraId === c.obraId);
    return {
      colaboradorId: c.id,
      dados: {
        nome: c.nome,
        cpf: formatarCpf(decifrarCpf(c.cpfCifrado)),
        nascimento: dia(c.dataNascimento ?? c.pessoa?.dataNascimento ?? null),
        funcao: c.cargo || c.funcao.nome,
        obra: c.obra ? `${c.obra.codigo} · ${c.obra.nome}` : null,
        responsavel: alocacao?.lider?.nome ?? c.obra?.gestor?.nome ?? null,
        admissao: dia(c.dataAdmissao),
        estado: c.pessoa?.uf || candidatura?.uf || null,
        cracha: null,
        pasta: c.documentos.map((d) => pastaDoFuncionario(d.caminhoOriginal)).find(Boolean) ?? null,
      },
      documentos,
      observacoes: avisos.join("; "),
    };
  });
}

// ---------------------------------------------------------------- Planilha

const LINHAS_EXTRAS = 50; // a lista de escolha continua valendo em linhas acrescentadas à mão

/** Lista de escolha nas colunas de resposta. */
function listaDeEscolha(colunas: { de: number; ate: number; opcoes: readonly string[] }[], ultimaLinha: number): Feature<string | FileContent> {
  const regras = colunas.map(({ de, ate, opcoes }) =>
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${getCellAddress(1, de)}:${getCellAddress(ultimaLinha, ate)}"><formula1>"${opcoes.join(",")}"</formula1></dataValidation>`).join("");
  return { files: { transform: { "xl/worksheets/sheet{id}.xml": {
    transform: (xml, _opcoes, { sheetIndex }) => sheetIndex !== 0 ? xml
      : insertElementMarkupAccordingToOrderOfSiblings(xml, `<dataValidations count="${colunas.length}">${regras}</dataValidations>`, ORDEM_ELEMENTOS, "worksheet"),
  } } } };
}
const ORDEM_ELEMENTOS = ["sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData", "sheetProtection", "autoFilter", "mergeCells",
  "conditionalFormatting", "dataValidations", "hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "drawing"];

const cabecalho = (value: string) => ({ value, fontWeight: "bold" as const, textColor: "#FFFFFF", backgroundColor: "#1F3373", wrap: true, alignVertical: "center" as const });

export async function planilhaGd4(linhas: LinhaGd4[], geradoEm = new Date()): Promise<ArrayBuffer> {
  const n = DADOS_GD4.length, m = DOCUMENTOS_GD4.length;
  const corpo: Row[] = linhas.map((l) => [
    ...DADOS_GD4.map(({ chave }) => {
      const v = l.dados[chave];
      return v instanceof Date ? { value: v, type: Date, format: "dd/mm/yyyy" } : v ? { value: v, type: String } : null;
    }),
    ...l.documentos,
    l.observacoes ? { value: l.observacoes, wrap: true } : null,
    null, // Cadastrado no GD4?
  ]);
  const titulos = [...DADOS_GD4.map((d) => d.titulo), ...DOCUMENTOS_GD4.map((d) => d.titulo), "Observações", "Cadastrado no GD4?"];
  const leiaMe: SheetData = [
    [{ value: "Como ler esta planilha", fontWeight: "bold" }],
    [`Gerada pelo Portal Grupo Palla em ${geradoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}. Contém CPF: guarde e envie só a quem precisa.`],
    ["Célula em branco: o Portal não tem o registro. Não quer dizer que o documento não existe; confira e preencha."],
    [],
    [{ value: "Resposta", fontWeight: "bold" }, { value: "Significado", fontWeight: "bold" }],
    ["Sim", "Documento conferido e dentro da validade no Portal."],
    ["Vencido", "O registro do Portal passou da validade."],
    ["Não", "O documento foi enviado e recusado na conferência."],
    ["N/A", "A matriz de treinamentos não pede esse curso para a função."],
    [],
    [{ value: "Coluna", fontWeight: "bold" }, { value: "De onde vem", fontWeight: "bold" }],
    ...DADOS_GD4.map((d): Row => [d.titulo, d.origem]),
    ["Cadastrado no GD4?", "O Portal não guarda. Preencher à mão."],
  ];
  return writeExcelFile([
    { sheet: "Colaboradores", data: [titulos.map(cabecalho), ...corpo], stickyRowsCount: 1, stickyColumnsCount: 1,
      columns: [...DADOS_GD4.map((d) => ({ width: d.largura })), ...DOCUMENTOS_GD4.map(() => ({ width: 13 })), { width: 44 }, { width: 14 }] },
    { sheet: "Leia-me", data: leiaMe, columns: [{ width: 24 }, { width: 80 }] },
  ], { features: [listaDeEscolha([
    { de: n, ate: n + m - 1, opcoes: RESPOSTAS_GD4 },
    { de: n + m + 1, ate: n + m + 1, opcoes: ["Sim", "Não"] },
  ], linhas.length + LINHAS_EXTRAS)] }).toArrayBuffer();
}

/** Gera o arquivo e registra na auditoria quem exportou, de qual obra e quantas pessoas (sem CPF no registro). */
export async function exportarGd4(ator: Ator, f: FiltrosGd4 = {}) {
  exigir(ator, "admissao.gerir");
  const obra = f.obraId ? await db.query.obras.findFirst({ where: eq(schema.obras.id, f.obraId) }) : null;
  if (f.obraId && !obra) return null;
  const linhas = await linhasGd4(ator, f);
  const arquivo = await planilhaGd4(linhas);
  await auditar(ator, "colaboradores.exportados_gd4", obra ? "obra" : "colaborador", obra?.id ?? null, {
    obra: obra?.codigo ?? "todas", quantidade: linhas.length, incluiAfastados: !!f.incluirAfastados,
  });
  const nome = `gd4-colaboradores-${(obra?.codigo ?? "todas-as-obras").replace(/[^\w-]+/g, "-")}.xlsx`;
  return { arquivo, nome, quantidade: linhas.length };
}
