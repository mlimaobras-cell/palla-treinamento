// Controle de permissões por perfil. Toda ação no servidor chama exigir().
export type Perfil =
  | "ADMIN" | "RH" | "SST" | "INSTRUTOR" | "RESPONSAVEL_TECNICO" | "GESTOR_OBRA" | "COLABORADOR" | "DIRECAO" | "CANDIDATO";

export type Ator = {
  id: string;
  nome: string;
  perfil: Perfil;
  colaboradorId: string | null;
  pessoaId?: string | null;
  /** Obras que a liderança pode ver (gestor, líder de equipe ou alocação, escopo autorizado). null = todas. */
  obrasPermitidas?: string[] | null;
};

export type Permissao =
  | "painel.ver"
  | "colaborador.ver"
  | "colaborador.cadastrar"
  | "obra.gerir"
  | "convite.criar"
  | "matriz.editar"
  | "curso.ver"
  | "curso.editar"
  | "pratica.registrar"
  | "capacitacao.aprovar"
  | "certificado.cancelar"
  | "documento.ver"
  | "documento.conferir"
  | "autorizacao.conceder"
  | "liberacao.aprovar"
  | "auditoria.ver"
  | "sst.ver"          // ver PGR, PCMSO, prazos e dossiê
  | "sst.editar"       // montar PGR, registrar PCMSO, aprovar modelos de termo
  | "admissao.gerir"   // dossiê admissional e documentos pessoais sensíveis
  | "prazo.ver"
  | "relato.tratar" // canal de relato confidencial (assédio, conflitos, sobrecarga)
  | "selecao.ver"        // painel de seleção e ficha do candidato
  | "selecao.decidir"    // mudar a situação da candidatura
  | "questionario.editar" // questionários de seleção (novas versões)
  | "escopo.gerir"       // ampliar o escopo da liderança
  | "mensagem.editar"    // modelos de mensagem do WhatsApp
  | "turma.gerir"        // turmas, cronograma e reagendamentos
  | "documento.central"  // abrir a Central de Documentos (o que aparece depende da categoria e do escopo)
  | "documento.gerir"   // cadastrar documentos e revisões, aprovar revisões
  | "certificado.emitir_livre"; // emissão direta: certificados, avaliação impressa, carta de anuência e proficiência do instrutor

const MAPA: Record<Perfil, Permissao[]> = {
  ADMIN: [
    "painel.ver", "colaborador.ver", "colaborador.cadastrar", "obra.gerir", "convite.criar",
    "matriz.editar", "curso.ver", "curso.editar", "certificado.cancelar", "documento.ver",
    "documento.conferir", "autorizacao.conceder", "liberacao.aprovar", "auditoria.ver",
    "sst.ver", "sst.editar", "admissao.gerir", "prazo.ver", "relato.tratar",
    "selecao.ver", "selecao.decidir", "questionario.editar", "escopo.gerir", "mensagem.editar", "turma.gerir", "documento.central", "documento.gerir", "certificado.emitir_livre"],
  RH: ["painel.ver", "colaborador.ver", "colaborador.cadastrar", "obra.gerir", "convite.criar", "curso.ver", "documento.ver",
    "sst.ver", "admissao.gerir", "prazo.ver", "relato.tratar", "selecao.ver", "selecao.decidir", "questionario.editar", "mensagem.editar", "turma.gerir", "documento.central", "documento.gerir"],
  SST: [
    "painel.ver", "colaborador.ver", "convite.criar", "matriz.editar", "curso.ver", "curso.editar",
    "documento.ver", "documento.conferir", "autorizacao.conceder", "liberacao.aprovar", "auditoria.ver",
    "sst.ver", "sst.editar", "prazo.ver", "turma.gerir", "documento.central", "documento.gerir", "certificado.emitir_livre"],
  INSTRUTOR: ["painel.ver", "colaborador.ver", "curso.ver", "pratica.registrar", "documento.central"],
  RESPONSAVEL_TECNICO: [
    "painel.ver", "colaborador.ver", "curso.ver", "curso.editar", "capacitacao.aprovar",
    "certificado.cancelar", "documento.ver", "auditoria.ver", "sst.ver", "prazo.ver", "turma.gerir", "documento.central", "certificado.emitir_livre"],
  GESTOR_OBRA: ["painel.ver", "colaborador.ver", "curso.ver", "liberacao.aprovar", "sst.ver", "prazo.ver", "documento.central"],
  COLABORADOR: [],
  // Direção: vê toda a Palla, sem editar e sem abrir documentos médicos ou relatos confidenciais
  DIRECAO: ["painel.ver", "colaborador.ver", "curso.ver", "sst.ver", "prazo.ver", "auditoria.ver", "selecao.ver", "documento.central"],
  CANDIDATO: [],
};

export function pode(ator: Pick<Ator, "perfil"> | null | undefined, p: Permissao): boolean {
  return !!ator && MAPA[ator.perfil].includes(p);
}

export class ErroPermissao extends Error {
  constructor(p: string) {
    super(`Sem permissão para: ${p}`);
  }
}

export function exigir(ator: Ator | null | undefined, p: Permissao): asserts ator is Ator {
  if (!pode(ator, p)) throw new ErroPermissao(p);
}

export const NOME_PERFIL: Record<Perfil, string> = {
  ADMIN: "Administrador geral",
  RH: "Recursos Humanos",
  SST: "Segurança do Trabalho",
  INSTRUTOR: "Instrutor",
  RESPONSAVEL_TECNICO: "Responsável técnico",
  GESTOR_OBRA: "Gestor de obra",
  COLABORADOR: "Colaborador",
  DIRECAO: "Direção",
  CANDIDATO: "Candidato",
};

/** A liderança só enxerga colaboradores das obras permitidas. Os demais perfis da equipe veem todas. */
export function veObra(ator: Pick<Ator, "obrasPermitidas">, obraId: string | null | undefined) {
  if (ator.obrasPermitidas == null) return true;
  return !!obraId && ator.obrasPermitidas.includes(obraId);
}
