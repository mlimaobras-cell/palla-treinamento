-- ETAPA 2 — script para o banco de PRODUÇÃO (schema treinamento).
-- Aplicado em produção em 30/11/2026 com autorização do responsável (migração etapa_2_admissao).
-- Conteúdo: 0014 (admissão, links, exames, mensagens), 0015 (modelos de mensagem + RLS), 0016 (aceite do aviso e token cifrado).
SET search_path TO treinamento;

-- ===== 0014_etapa2_admissao =====
CREATE TYPE "treinamento"."status_admissao" AS ENUM('LINK_ENVIADO', 'DOCUMENTOS_EM_ENVIO', 'EM_CONFERENCIA', 'EXAME_AGENDADO', 'APTO', 'INAPTO', 'CONTRATADO', 'CANCELADA');
CREATE TYPE "treinamento"."status_mensagem" AS ENUM('CRIADA', 'ABERTA', 'CONFIRMADA', 'FALHOU');
CREATE TABLE "admissao_eventos" (
	"id" text PRIMARY KEY NOT NULL,
	"admissao_id" text NOT NULL,
	"de" text,
	"para" text NOT NULL,
	"por_nome" text NOT NULL,
	"por_usuario_id" text,
	"motivo" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "admissao_links" (
	"id" text PRIMARY KEY NOT NULL,
	"admissao_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogado_em" timestamp with time zone,
	"motivo_revogacao" text,
	"ultimo_acesso_em" timestamp with time zone,
	"criado_por_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admissao_links_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "admissoes" (
	"id" text PRIMARY KEY NOT NULL,
	"pessoa_id" text NOT NULL,
	"candidatura_id" text,
	"empresa_id" text NOT NULL,
	"funcao_id" text NOT NULL,
	"obra_id" text,
	"tipo_contratacao" text DEFAULT 'CLT' NOT NULL,
	"status" "status_admissao" DEFAULT 'LINK_ENVIADO' NOT NULL,
	"colaborador_id" text,
	"data_registro" timestamp with time zone,
	"matricula_rh" text,
	"lider_id" text,
	"cronograma_gerado_em" timestamp with time zone,
	"contratada_por_id" text,
	"motivo_cancelamento" text,
	"criado_por_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admissoes_candidatura_id_unique" UNIQUE("candidatura_id"),
	CONSTRAINT "admissoes_colaborador_id_unique" UNIQUE("colaborador_id")
);

CREATE TABLE "exames_admissionais" (
	"id" text PRIMARY KEY NOT NULL,
	"admissao_id" text NOT NULL,
	"clinica" text NOT NULL,
	"endereco" text,
	"data_hora" timestamp with time zone NOT NULL,
	"situacao" text DEFAULT 'AGENDADO' NOT NULL,
	"resultado" "resultado_aso",
	"aso_emitido_em" timestamp with time zone,
	"aso_documento_id" text,
	"observacao" text,
	"registrado_por_id" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "mensagem_modelos" (
	"id" text PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por_nome" text,
	CONSTRAINT "mensagem_modelos_codigo_unique" UNIQUE("codigo")
);

CREATE TABLE "mensagens" (
	"id" text PRIMARY KEY NOT NULL,
	"modelo_codigo" text,
	"canal" text DEFAULT 'WHATSAPP' NOT NULL,
	"provedor" text DEFAULT 'WA_ME' NOT NULL,
	"telefone" text NOT NULL,
	"destinatario_nome" text NOT NULL,
	"texto" text NOT NULL,
	"contexto_tipo" text NOT NULL,
	"contexto_id" text NOT NULL,
	"status" "status_mensagem" DEFAULT 'CRIADA' NOT NULL,
	"provedor_id" text,
	"provedor_status" text,
	"criado_por_id" text,
	"criado_por_nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"aberta_em" timestamp with time zone,
	"confirmada_em" timestamp with time zone,
	"confirmada_por_nome" text
);

ALTER TABLE "documentos" ALTER COLUMN "colaborador_id" DROP NOT NULL;
ALTER TABLE "colaboradores" ADD COLUMN "admissao_id" text;
ALTER TABLE "documentos" ADD COLUMN "admissao_id" text;
ALTER TABLE "itens_admissionais" ADD COLUMN "tipos_contratacao" jsonb;
ALTER TABLE "admissao_eventos" ADD CONSTRAINT "admissao_eventos_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "treinamento"."admissoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissao_links" ADD CONSTRAINT "admissao_links_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "treinamento"."admissoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissao_links" ADD CONSTRAINT "admissao_links_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "treinamento"."pessoas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_candidatura_id_candidaturas_id_fk" FOREIGN KEY ("candidatura_id") REFERENCES "treinamento"."candidaturas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "treinamento"."empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_funcao_id_funcoes_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "treinamento"."funcoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "treinamento"."obras"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_colaborador_id_colaboradores_id_fk" FOREIGN KEY ("colaborador_id") REFERENCES "treinamento"."colaboradores"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_lider_id_usuarios_id_fk" FOREIGN KEY ("lider_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_contratada_por_id_usuarios_id_fk" FOREIGN KEY ("contratada_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "exames_admissionais" ADD CONSTRAINT "exames_admissionais_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "treinamento"."admissoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "exames_admissionais" ADD CONSTRAINT "exames_admissionais_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "admissao_status" ON "admissoes" USING btree ("status");
CREATE INDEX "mensagem_contexto" ON "mensagens" USING btree ("contexto_tipo","contexto_id");
ALTER TABLE "colaboradores" ADD CONSTRAINT "colaboradores_admissao_id_unique" UNIQUE("admissao_id");

-- ===== 0015_etapa2_modelos_e_rls =====
-- Etapa 2 — modelos de mensagem iniciais (editáveis pela tela) e bloqueio de acesso externo nas tabelas novas.
-- Idempotente. As mensagens não levam dados pessoais nem documentos: só o link para o portal protegido.
INSERT INTO mensagem_modelos (id, codigo, titulo, texto) VALUES
 (gen_random_uuid()::text, 'ADMISSAO_LINK', 'Admissão: link para enviar documentos',
  E'Olá, {{nome}}! Aqui é o RH da Palla Construções.\nPara seguir com a sua admissão como {{funcao}}, envie seus documentos pelo link abaixo. Pode ser foto pelo celular.\nO link vale até {{prazo}}.\n{{link}}'),
 (gen_random_uuid()::text, 'ADMISSAO_CORRECAO', 'Admissão: documento para corrigir',
  E'Olá, {{nome}}. Um documento da sua admissão precisa ser enviado de novo.\nAbra o link para ver qual é e o motivo:\n{{link}}'),
 (gen_random_uuid()::text, 'ADMISSAO_EXAME', 'Admissão: exame admissional agendado',
  E'Olá, {{nome}}. Seu exame admissional está marcado para {{data}}, na clínica {{clinica}} ({{endereco}}).\nLeve um documento com foto. Dúvidas, fale com o RH da Palla.'),
 (gen_random_uuid()::text, 'ADMISSAO_CONTRATADO', 'Admissão concluída',
  E'Olá, {{nome}}! Sua admissão como {{funcao}} foi concluída. Bem-vindo à Palla!\nOs seus treinamentos aparecem no portal: {{link}}'),
 (gen_random_uuid()::text, 'SELECAO_CONTATO', 'Seleção: primeiro contato com o candidato',
  E'Olá, {{nome}}! Aqui é o RH da Palla Construções, sobre a sua candidatura para {{funcao}}. Podemos conversar?')
ON CONFLICT (codigo) DO NOTHING;

DO $$
DECLARE t text;
DECLARE papel_app text := 'palla_treinamento';
BEGIN
  FOREACH t IN ARRAY ARRAY['admissoes','admissao_links','admissao_eventos','exames_admissionais','mensagem_modelos','mensagens'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO %I', t, papel_app);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = current_schema() AND tablename = t AND policyname = 'app_servidor') THEN
        EXECUTE format('CREATE POLICY app_servidor ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', t, papel_app);
      END IF;
    END IF;
  END LOOP;
END $$;


-- ===== 0016_admissao_aviso =====
ALTER TABLE "admissoes" ADD COLUMN "aviso_privacidade_versao" text;
ALTER TABLE "admissoes" ADD COLUMN "aviso_aceito_em" timestamp with time zone;
ALTER TABLE "admissao_links" ADD COLUMN "token_cifrado" text;
