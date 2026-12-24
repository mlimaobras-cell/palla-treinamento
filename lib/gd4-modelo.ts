// Modelo da planilha de apoio ao cadastro no GD4 (Autodoc).
// É AQUI que se muda a planilha: para incluir, tirar, renomear ou reordenar um documento, edite DOCUMENTOS_GD4.
// A lista de documentos é provisória, até a Palla confirmar o que o GD4 exige.

export const RESPOSTAS_GD4 = ["Sim", "Não", "N/A", "Vencido"] as const;
export type RespostaGd4 = (typeof RESPOSTAS_GD4)[number];

/** Onde o Portal procura a comprovação do documento. Sem nenhuma fonte, a coluna sai em branco para preencher à mão. */
export type FontesGd4 = {
  /** tipo do documento na ficha do colaborador */
  tipoDocumento?: "ASO" | "FICHA_EPI";
  /** código do item na lista de documentos de admissão */
  itemAdmissional?: string;
  /** código do termo assinado pelo colaborador no Portal */
  termo?: string;
  /** número da NR: treinamentos do Portal (cursos abaixo), certificados externos e certificados do sistema anterior */
  nr?: number;
  /** códigos dos cursos do Portal que atendem à NR */
  cursos?: string[];
  /** texto da descrição de documentos avulsos (ex.: os importados das pastas) */
  descricao?: RegExp;
};
export type DocumentoGd4 = { titulo: string; fontes: FontesGd4 };

export const DOCUMENTOS_GD4: DocumentoGd4[] = [
  { titulo: "ASO", fontes: { tipoDocumento: "ASO" } },
  { titulo: "Ficha de registro", fontes: { itemAdmissional: "REGISTRO" } },
  { titulo: "Ordem de serviço", fontes: { termo: "OS-RISCOS", descricao: /ordem de servi[çc]o/i } },
  { titulo: "Ficha de EPI", fontes: { tipoDocumento: "FICHA_EPI" } },
  { titulo: "NR-06", fontes: { nr: 6, cursos: ["NR06-EPI"] } },
  { titulo: "NR-18", fontes: { nr: 18, cursos: ["NR18-BAS"] } },
  { titulo: "NR-35", fontes: { nr: 35, cursos: ["NR35-ALT"] } },
  { titulo: "NR-10", fontes: { nr: 10 } }, // o Portal não tem curso de NR-10: só certificados externos ou do sistema anterior
  { titulo: "Outros documentos", fontes: {} },
];

/** Dados do colaborador, na ordem do modelo. `origem` aparece na aba "Leia-me" da planilha. */
export const DADOS_GD4 = [
  { chave: "nome", titulo: "Nome", largura: 34, origem: "Cadastro do colaborador." },
  { chave: "cpf", titulo: "CPF", largura: 16, origem: "Cadastro do colaborador." },
  { chave: "nascimento", titulo: "Data de nascimento", largura: 14, origem: "Cadastro do colaborador, quando informada." },
  { chave: "funcao", titulo: "Função", largura: 26, origem: "Cargo do registro; sem ele, a função do Portal." },
  { chave: "obra", titulo: "Obra", largura: 30, origem: "Obra atual do colaborador." },
  { chave: "responsavel", titulo: "Responsável", largura: 26, origem: "Líder da alocação atual; sem ele, o gestor da obra." },
  { chave: "admissao", titulo: "Data de admissão", largura: 14, origem: "Data de registro, quando informada." },
  { chave: "estado", titulo: "Estado de residência", largura: 13, origem: "Só existe para quem se candidatou pelo Portal (UF informada na candidatura)." },
  { chave: "cracha", titulo: "Nº do crachá", largura: 13, origem: "O Portal não guarda: o crachá tem QR Code, sem número. Preencher à mão." },
  { chave: "pasta", titulo: "Pasta dos documentos", largura: 34, origem: "Só existe para quem teve a pasta importada para o Portal." },
] as const;
export type ChaveDadoGd4 = (typeof DADOS_GD4)[number]["chave"];
