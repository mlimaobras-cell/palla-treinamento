import type { Permissao } from "@/lib/permissoes";

export type ItemMenu = { href: string; rotulo: string; icone: string; p: Permissao; soAdmin?: boolean };
export type GrupoMenu = { titulo: string; itens: ItemMenu[] };

/** Menu do portal, por área. Cada item só aparece para quem tem a permissão. */
export const GRUPOS: GrupoMenu[] = [
  { titulo: "Visão geral", itens: [
    { href: "/admin", rotulo: "Painel", icone: "painel", p: "painel.ver" },
    { href: "/admin/prazos", rotulo: "Prazos e alertas", icone: "prazos", p: "prazo.ver" },
    { href: "/admin/auditoria-obra", rotulo: "Pronto para auditoria", icone: "questionario", p: "painel.ver" },
  ] },
  { titulo: "Pessoas", itens: [
    { href: "/admin/colaboradores", rotulo: "Colaboradores", icone: "colaboradores", p: "colaborador.ver" },
    { href: "/admin/selecao", rotulo: "Seleção de candidatos", icone: "selecao", p: "selecao.ver" },
    { href: "/admin/admissoes", rotulo: "Admissões", icone: "admissao", p: "admissao.gerir" },
    { href: "/admin/obras", rotulo: "Obras e convites", icone: "obras", p: "obra.gerir" },
    { href: "/admin/organizacao", rotulo: "Unidades e equipes", icone: "unidade", p: "obra.gerir" },
    { href: "/admin/importar", rotulo: "Importar pastas", icone: "importar", p: "colaborador.cadastrar" },
    { href: "/admin/acessos", rotulo: "Acessos e avisos", icone: "acessos", p: "colaborador.ver" },
  ] },
  { titulo: "Treinamentos", itens: [
    { href: "/admin/matriz", rotulo: "Matriz de treinamentos", icone: "matriz", p: "curso.ver" },
    { href: "/admin/cursos", rotulo: "Cursos", icone: "cursos", p: "curso.ver" },
    { href: "/admin/videos", rotulo: "Vídeos", icone: "videos", p: "curso.ver" },
    { href: "/admin/turmas", rotulo: "Turmas", icone: "praticas", p: "turma.gerir" },
    { href: "/admin/praticas", rotulo: "Registro de práticas", icone: "praticas", p: "pratica.registrar" },
    { href: "/admin/resultados", rotulo: "Resultados das provas", icone: "resultados", p: "colaborador.ver" },
  ] },
  { titulo: "Certificação", itens: [
    { href: "/admin/emissao", rotulo: "Emitir certificados", icone: "certificados", p: "certificado.emitir_livre" },
    { href: "/admin/aprovacoes", rotulo: "Aprovações", icone: "aprovacoes", p: "capacitacao.aprovar" },
    { href: "/admin/certificados", rotulo: "Certificados", icone: "certificados", p: "colaborador.ver" },
  ] },
  { titulo: "Saúde e Segurança", itens: [
    { href: "/admin/documentos", rotulo: "Documentos da Palla", icone: "admissao", p: "documento.central" },
    { href: "/admin/sst", rotulo: "PGR, PCMSO e termos", icone: "sst", p: "sst.ver" },
    { href: "/admin/psicossocial", rotulo: "Riscos psicossociais", icone: "psicossocial", p: "sst.ver" },
  ] },
  { titulo: "Administração", itens: [
    { href: "/admin/mensagens", rotulo: "Modelos de mensagem", icone: "whatsapp", p: "mensagem.editar" },
    { href: "/admin/equipe", rotulo: "Equipe e perfis", icone: "equipe", p: "auditoria.ver", soAdmin: true },
    { href: "/admin/auditoria", rotulo: "Auditoria", icone: "auditoria", p: "auditoria.ver" },
  ] },
];
