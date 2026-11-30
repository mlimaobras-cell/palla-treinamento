// Migração do sistema anterior (PALLA Certificados) para o portal unificado.
// Lê as visões legado_funcionarios e legado_certificados (criadas no mesmo banco, apontando para as
// tabelas do sistema anterior) e grava colaboradores e certificados no portal. Pode ser executada
// várias vezes: o que já foi importado é reconhecido pelo CPF (colaborador) e pelo código (certificado).
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { cifrarCpf, cpfValido, hashCpf, somenteDigitos } from "@/lib/cripto";
import { exigir, type Ator } from "@/lib/permissoes";
import { matricularPelaMatriz } from "./cadastro";

type FuncLegado = { id: string; nome: string; cpf: string | null; cargo: string | null; obra: string | null; ativo: boolean; cracha_token?: string | null };
type CertLegado = {
  id: string; codigo: string; status: string; issued_at: string | Date; issued_by_name: string | null; revoke_reason: string | null;
  participante: string | null; cpf: string | null; curso_codigo: string | null; curso_nome: string | null; carga: number | null;
  modalidade: string | null; inicio: string | null; fim: string | null; reciclagem: string | null; norma: string | null; empresa: string | null;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Cargo do sistema anterior → código da função na matriz de treinamentos do portal. */
export function funcaoDoCargo(cargo: string | null): string {
  const c = semAcento(cargo ?? "");
  if (c.includes("soldador")) return "SOLDADOR";
  if (c.includes("munck")) return "OP_MUNCK";
  if (c.includes("sinaleiro")) return "SINALEIRO";
  if (c.includes("encarregado")) return "ENCARREGADO";
  if (c.includes("supervisor")) return "SUPERVISOR";
  if (c.includes("gerente") || c.includes("engenheiro")) return "ENGENHEIRO";
  if (c.includes("tecnico de seguranca") || c === "tst") return "TST";
  if (c.includes("auxiliar") || c.includes("ajudante")) return "AJUDANTE";
  if (c.includes("montador")) return "MONTADOR";
  if (c.includes("guindaste")) return "OP_GUINDASTE";
  if (c.includes("plataforma") || c.includes("pemt")) return "OP_PEMT";
  return "ADMINISTRATIVO";
}

/** Nome da obra no sistema anterior → obra do portal (criada se ainda não existir). */
const OBRAS_LEGADO: Record<string, { codigo: string; nome: string } | null> = {
  "super jk": { codigo: "OBR-002", nome: "Super JK - Racional" },
  "femsa rs": { codigo: "OBR-003", nome: "FEMSA Porto Alegre (RS)" },
  "femsa porto alegre": { codigo: "OBR-003", nome: "FEMSA Porto Alegre (RS)" },
  "femsa maringa": { codigo: "OBR-004", nome: "FEMSA Maringá (PR)" },
};

async function obraDoLegado(nome: string | null, cache: Map<string, string | null>) {
  const chave = semAcento(nome ?? "");
  if (cache.has(chave)) return cache.get(chave)!;
  const alvo = OBRAS_LEGADO[chave];
  let id: string | null = null;
  if (alvo) {
    const porNome = await db.query.obras.findFirst({ where: eq(schema.obras.nome, alvo.nome) });
    const porCodigo = porNome ?? await db.query.obras.findFirst({ where: eq(schema.obras.codigo, alvo.codigo) });
    id = porCodigo?.id ?? (await db.insert(schema.obras).values(alvo).returning())[0].id;
  }
  cache.set(chave, id);
  return id;
}

async function funcaoPorCodigo(codigo: string, cache: Map<string, string>) {
  if (cache.has(codigo)) return cache.get(codigo)!;
  let f = await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, codigo) });
  if (!f && codigo === "OP_MUNCK") {
    [f] = await db.insert(schema.funcoes).values({ codigo, nome: "Operador de caminhão munck", descricao: "Motorista operador de guindauto (munck) — NR-11 e NR-12", ordem: 55 }).returning();
  }
  if (!f) f = await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "ADMINISTRATIVO") });
  if (!f) throw new Error(`Função ${codigo} não cadastrada.`);
  cache.set(codigo, f.id);
  return f.id;
}

export type ResumoMigracao = {
  colaboradoresNovos: string[]; colaboradoresExistentes: number; semCpfValido: string[]; crachasLegados: number;
  certificadosNovos: number; certificadosExistentes: number; certificadosSemColaborador: number;
};

export async function legadoDisponivel() {
  try {
    const r = await db.execute(sql`select (select count(*) from legado_funcionarios)::int as funcionarios, (select count(*) from legado_certificados)::int as certificados`);
    return r.rows[0] as { funcionarios: number; certificados: number };
  } catch {
    return null;
  }
}

export async function importarPallaCertificados(ator: Ator): Promise<ResumoMigracao> {
  exigir(ator, "colaborador.cadastrar");
  const funcs = (await db.execute(sql`select * from legado_funcionarios order by nome`)).rows as FuncLegado[];
  const certs = (await db.execute(sql`select * from legado_certificados order by codigo`)).rows as CertLegado[];
  const empresa = await db.query.empresas.findFirst({ where: eq(schema.empresas.propria, true) });
  if (!empresa) throw new Error("Cadastre a empresa própria antes de importar.");

  const r: ResumoMigracao = { colaboradoresNovos: [], colaboradoresExistentes: 0, semCpfValido: [], crachasLegados: 0, certificadosNovos: 0, certificadosExistentes: 0, certificadosSemColaborador: 0 };
  const cacheObra = new Map<string, string | null>();
  const cacheFuncao = new Map<string, string>();
  const porCpf = new Map<string, string>(); // hash do CPF → id do colaborador no portal

  for (const f of funcs) {
    const cpf = somenteDigitos(f.cpf ?? "");
    if (!cpfValido(cpf)) { r.semCpfValido.push(f.nome); continue; }
    const h = hashCpf(cpf);
    const existente = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, h) });
    if (existente) {
      porCpf.set(h, existente.id);
      if (!existente.cargo && f.cargo) await db.update(schema.colaboradores).set({ cargo: f.cargo }).where(eq(schema.colaboradores.id, existente.id));
      if (f.cracha_token && !existente.crachaLegadoToken) {
        await db.update(schema.colaboradores).set({ crachaLegadoToken: f.cracha_token }).where(eq(schema.colaboradores.id, existente.id));
        r.crachasLegados++;
      }
      r.colaboradoresExistentes++;
      continue;
    }
    const [novo] = await db.insert(schema.colaboradores).values({
      nome: f.nome.trim().toUpperCase(),
      cpfCifrado: cifrarCpf(cpf),
      cpfHash: h,
      cpfFinal: cpf.slice(-2),
      empresaId: empresa.id,
      funcaoId: await funcaoPorCodigo(funcaoDoCargo(f.cargo), cacheFuncao),
      obraId: await obraDoLegado(f.obra, cacheObra),
      cargo: f.cargo?.trim() || null,
      origem: "PALLA_CERTIFICADOS",
      crachaLegadoToken: f.cracha_token || null,
      afastadoDesde: f.ativo ? null : new Date(),
    }).returning();
    porCpf.set(h, novo.id);
    if (f.cracha_token) r.crachasLegados++;
    await matricularPelaMatriz(novo.id, ator);
    r.colaboradoresNovos.push(novo.nome);
  }

  for (const c of certs) {
    const ja = await db.query.certificadosLegado.findFirst({ where: eq(schema.certificadosLegado.codigo, c.codigo) });
    if (ja) { r.certificadosExistentes++; continue; }
    const cpf = somenteDigitos(c.cpf ?? "");
    let colaboradorId = cpf.length === 11 ? porCpf.get(hashCpf(cpf)) ?? null : null;
    if (!colaboradorId && cpf.length === 11) {
      colaboradorId = (await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, hashCpf(cpf)) }))?.id ?? null;
    }
    if (!colaboradorId) r.certificadosSemColaborador++;
    await db.insert(schema.certificadosLegado).values({
      id: c.id,
      codigo: c.codigo,
      colaboradorId,
      participante: (c.participante ?? "").trim(),
      cursoCodigo: c.curso_codigo,
      cursoNome: c.curso_nome ?? "Treinamento",
      cargaHoraria: c.carga,
      modalidade: c.modalidade,
      dataInicio: c.inicio || null,
      dataConclusao: c.fim || null,
      proximaReciclagem: c.reciclagem || null,
      status: c.status,
      emitidoEm: new Date(c.issued_at),
      emitidoPor: c.issued_by_name,
      motivoStatus: c.revoke_reason || null,
      normaReferencia: c.norma,
      empresa: c.empresa,
    });
    r.certificadosNovos++;
  }

  await auditar(ator, "legado.importar_palla_certificados", "sistema", null, {
    colaboradoresNovos: r.colaboradoresNovos.length, certificadosNovos: r.certificadosNovos, semCpf: r.semCpfValido.length,
  });
  return r;
}

/** Verificação pública de certificado do sistema anterior (código PALLA-AAAA-NNNNNN, com ou sem hífens). */
export async function verificarLegado(codigo: string) {
  const d = codigo.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = d.match(/^([A-Z]+)(\d{4})(\d{6})$/);
  if (!m) return null;
  const formatado = `${m[1]}-${m[2]}-${m[3]}`;
  return (await db.query.certificadosLegado.findFirst({ where: eq(schema.certificadosLegado.codigo, formatado) })) ?? null;
}

export async function legadoDoColaborador(colaboradorId: string) {
  return db.query.certificadosLegado.findMany({
    where: eq(schema.certificadosLegado.colaboradorId, colaboradorId),
    orderBy: (c, { desc }) => desc(c.emitidoEm),
  });
}

export async function todosLegado() {
  return db.query.certificadosLegado.findMany({ orderBy: (c, { desc }) => desc(c.emitidoEm) });
}

/** Crachá impresso pelo sistema anterior (QR com /cracha/<token>). */
export async function colaboradorPorCrachaLegado(token: string) {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(token)) return null;
  return (await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.crachaLegadoToken, token), columns: { id: true } })) ?? null;
}

type ModeloAdm = { codigo: string; titulo: string; instrucoes: string | null; obrigatorio: boolean; funcoes: string[] | null };
const FUNCAO_ADM: Record<string, string> = { SOLDADOR: "SOLDADOR", SINALEIRO: "SINALEIRO", RIGGER: "SINALEIRO", TST: "TST", "TÉCNICO DE SEGURANÇA": "TST", "TECNICO DE SEGURANCA": "TST", ENGENHEIRO: "ENGENHEIRO" };
/** Itens do portal que já cobrem modelos do Admissão antigo (não duplicar). */
const EQUIVALENTE: Record<string, string> = { RG_CNH: "DOC-ID", CTPS: "CTPS", RESIDENCIA: "RESIDENCIA", TITULO: "TITULO", RESERVISTA: "RESERVISTA", ESCOLARIDADE: "ESCOLARIDADE", FOTO: "FOTO", BANCO: "BANCO", DEPENDENTES: "DEPENDENTES" };

/** Traz do app Admissão antigo os modelos de documento que o portal ainda não tem (origem "a validar"). */
export async function importarModelosAdmissao(ator: Ator) {
  exigir(ator, "admissao.gerir");
  let modelos: ModeloAdm[] = [];
  try { modelos = (await db.execute(sql`select codigo, titulo, instrucoes, obrigatorio, funcoes from legado_adm_modelos`)).rows as ModeloAdm[]; }
  catch { throw new Error("A ligação com o app Admissão antigo não está disponível neste ambiente."); }
  let novos = 0, existentes = 0;
  for (const m of modelos) {
    if (m.codigo === "ASO" || m.codigo === "CPF") { existentes++; continue; } // ASO é documento de SST; CPF já é coletado no cadastro
    const codigo = EQUIVALENTE[m.codigo] ?? `ADM-${m.codigo}`;
    if (await db.query.itensAdmissionais.findFirst({ where: eq(schema.itensAdmissionais.codigo, codigo) })) { existentes++; continue; }
    const funcoes = (m.funcoes ?? []).includes("TODAS") ? null : [...new Set((m.funcoes ?? []).map((f) => FUNCAO_ADM[f.toUpperCase()] ?? f.toUpperCase()))];
    await db.insert(schema.itensAdmissionais).values({
      codigo, nome: m.titulo, orientacao: m.instrucoes || null, base: "Modelo do app Admissão anterior — pendente de validação do RH",
      origem: "A_VALIDAR", obrigatorio: m.obrigatorio, funcoesCodigos: funcoes, ordem: 500 + novos,
    });
    novos++;
  }
  await auditar(ator, "legado.importar_modelos_admissao", "sistema", null, { novos, existentes });
  return { novos, existentes };
}
