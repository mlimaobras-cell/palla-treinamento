-- ETAPA 1 — script para o banco de PRODUÇÃO (schema treinamento).
-- Aplicado em produção em 30/11/2026 com autorização do responsável (migração etapa_1_base_unificada).
-- Ordem: 0012 (estrutura) → 0013 (dados de pessoas, alocações e RLS) → visões legadas.
SET search_path TO treinamento;

-- ===== 0012_base_unificada =====
CREATE TYPE "treinamento"."status_candidatura" AS ENUM('RASCUNHO', 'ENVIADA', 'EM_AVALIACAO', 'APROVADA', 'REPROVADA', 'BANCO_TALENTOS', 'DESISTENTE');
CREATE TYPE "treinamento"."status_obra" AS ENUM('PLANEJADA', 'EM_ANDAMENTO', 'CONCLUIDA', 'SUSPENSA');
ALTER TYPE "treinamento"."perfil" ADD VALUE 'DIRECAO';
ALTER TYPE "treinamento"."perfil" ADD VALUE 'CANDIDATO';
CREATE TABLE "alocacoes" (
	"id" text PRIMARY KEY NOT NULL,
	"colaborador_id" text NOT NULL,
	"obra_id" text NOT NULL,
	"equipe_id" text,
	"funcao_id" text NOT NULL,
	"lider_id" text,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone,
	"motivo" text,
	"criado_por_id" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "candidatura_eventos" (
	"id" text PRIMARY KEY NOT NULL,
	"candidatura_id" text NOT NULL,
	"de" text,
	"para" text NOT NULL,
	"por_nome" text NOT NULL,
	"por_usuario_id" text,
	"motivo" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "candidaturas" (
	"id" text PRIMARY KEY NOT NULL,
	"pessoa_id" text NOT NULL,
	"funcao_id" text,
	"status" "status_candidatura" DEFAULT 'RASCUNHO' NOT NULL,
	"cidade" text,
	"uf" text,
	"experiencia" text,
	"disponibilidade" text,
	"qualificacoes" text,
	"questionario_versao_id" text,
	"respostas" jsonb,
	"nota" real,
	"eliminatoria" boolean DEFAULT false NOT NULL,
	"aviso_privacidade_versao" text,
	"aviso_aceito_em" timestamp with time zone,
	"enviada_em" timestamp with time zone,
	"origem" text DEFAULT 'PORTAL' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "equipes" (
	"id" text PRIMARY KEY NOT NULL,
	"obra_id" text NOT NULL,
	"nome" text NOT NULL,
	"lider_id" text,
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "pessoas" (
	"id" text PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"cpf_cifrado" text,
	"cpf_hash" text,
	"cpf_final" text,
	"telefone" text,
	"email" text,
	"cidade" text,
	"uf" text,
	"data_nascimento" timestamp with time zone,
	"anonimizada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pessoas_cpf_hash_unique" UNIQUE("cpf_hash")
);

CREATE TABLE "questionario_versoes" (
	"id" text PRIMARY KEY NOT NULL,
	"questionario_id" text NOT NULL,
	"numero" integer NOT NULL,
	"status" text DEFAULT 'RASCUNHO' NOT NULL,
	"instrucoes" text,
	"perguntas" jsonb NOT NULL,
	"publicada_em" timestamp with time zone,
	"publicada_por_nome" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "questionarios" (
	"id" text PRIMARY KEY NOT NULL,
	"funcao_id" text,
	"titulo" text NOT NULL,
	"exemplo" boolean DEFAULT false NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "unidades" (
	"id" text PRIMARY KEY NOT NULL,
	"empresa_id" text NOT NULL,
	"nome" text NOT NULL,
	"cidade" text,
	"uf" text,
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "usuario_escopos" (
	"id" text PRIMARY KEY NOT NULL,
	"usuario_id" text NOT NULL,
	"tipo" text NOT NULL,
	"referencia_id" text NOT NULL,
	"valido_ate" timestamp with time zone,
	"motivo" text NOT NULL,
	"autorizado_por_id" text NOT NULL,
	"revogado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "usuarios" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "colaboradores" ADD COLUMN "pessoa_id" text;
ALTER TABLE "colaboradores" ADD COLUMN "matricula_rh" text;
ALTER TABLE "colaboradores" ADD COLUMN "desligado_em" timestamp with time zone;
ALTER TABLE "colaboradores" ADD COLUMN "cracha_legado_token" text;
ALTER TABLE "obras" ADD COLUMN "unidade_id" text;
ALTER TABLE "obras" ADD COLUMN "cidade" text;
ALTER TABLE "obras" ADD COLUMN "uf" text;
ALTER TABLE "obras" ADD COLUMN "status" "status_obra" DEFAULT 'EM_ANDAMENTO' NOT NULL;
ALTER TABLE "obras" ADD COLUMN "inicio" timestamp with time zone;
ALTER TABLE "obras" ADD COLUMN "fim" timestamp with time zone;
ALTER TABLE "usuarios" ADD COLUMN "pessoa_id" text;
ALTER TABLE "alocacoes" ADD CONSTRAINT "alocacoes_colaborador_id_colaboradores_id_fk" FOREIGN KEY ("colaborador_id") REFERENCES "treinamento"."colaboradores"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "alocacoes" ADD CONSTRAINT "alocacoes_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "treinamento"."obras"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "alocacoes" ADD CONSTRAINT "alocacoes_equipe_id_equipes_id_fk" FOREIGN KEY ("equipe_id") REFERENCES "treinamento"."equipes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "alocacoes" ADD CONSTRAINT "alocacoes_funcao_id_funcoes_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "treinamento"."funcoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "alocacoes" ADD CONSTRAINT "alocacoes_lider_id_usuarios_id_fk" FOREIGN KEY ("lider_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "candidatura_eventos" ADD CONSTRAINT "candidatura_eventos_candidatura_id_candidaturas_id_fk" FOREIGN KEY ("candidatura_id") REFERENCES "treinamento"."candidaturas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "candidaturas" ADD CONSTRAINT "candidaturas_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "treinamento"."pessoas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "candidaturas" ADD CONSTRAINT "candidaturas_funcao_id_funcoes_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "treinamento"."funcoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "candidaturas" ADD CONSTRAINT "candidaturas_questionario_versao_id_questionario_versoes_id_fk" FOREIGN KEY ("questionario_versao_id") REFERENCES "treinamento"."questionario_versoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "equipes" ADD CONSTRAINT "equipes_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "treinamento"."obras"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "equipes" ADD CONSTRAINT "equipes_lider_id_usuarios_id_fk" FOREIGN KEY ("lider_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "questionario_versoes" ADD CONSTRAINT "questionario_versoes_questionario_id_questionarios_id_fk" FOREIGN KEY ("questionario_id") REFERENCES "treinamento"."questionarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "questionarios" ADD CONSTRAINT "questionarios_funcao_id_funcoes_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "treinamento"."funcoes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "unidades" ADD CONSTRAINT "unidades_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "treinamento"."empresas"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "usuario_escopos" ADD CONSTRAINT "usuario_escopos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "alocacao_colab" ON "alocacoes" USING btree ("colaborador_id");
CREATE INDEX "alocacao_obra" ON "alocacoes" USING btree ("obra_id");
CREATE INDEX "candidatura_pessoa" ON "candidaturas" USING btree ("pessoa_id");
CREATE INDEX "candidatura_status" ON "candidaturas" USING btree ("status");
CREATE UNIQUE INDEX "questionario_versao_num" ON "questionario_versoes" USING btree ("questionario_id","numero");
ALTER TABLE "colaboradores" ADD CONSTRAINT "colaboradores_cracha_legado_token_unique" UNIQUE("cracha_legado_token");
-- ===== 0013_dados_pessoas_e_rls =====
-- Etapa 1 — carga inicial do novo modelo e bloqueio de acesso externo ao banco.
-- Idempotente: pode rodar de novo sem duplicar.

-- 1) Uma pessoa por CPF a partir dos colaboradores existentes (o colaborador passa a ser o vínculo)
INSERT INTO pessoas (id, nome, cpf_cifrado, cpf_hash, cpf_final, telefone, email, data_nascimento, criado_em)
SELECT gen_random_uuid()::text, c.nome, c.cpf_cifrado, c.cpf_hash, c.cpf_final, c.telefone, c.email, c.data_nascimento, c.criado_em
FROM colaboradores c
WHERE NOT EXISTS (SELECT 1 FROM pessoas p WHERE p.cpf_hash = c.cpf_hash);

UPDATE colaboradores c SET pessoa_id = p.id FROM pessoas p WHERE p.cpf_hash = c.cpf_hash AND c.pessoa_id IS NULL;

UPDATE usuarios u SET pessoa_id = c.pessoa_id FROM colaboradores c WHERE u.colaborador_id = c.id AND u.pessoa_id IS NULL;


-- 2) Alocação vigente a partir da obra atual de cada colaborador
INSERT INTO alocacoes (id, colaborador_id, obra_id, funcao_id, inicio, motivo, criado_em)
SELECT gen_random_uuid()::text, c.id, c.obra_id, c.funcao_id, coalesce(c.data_admissao, c.criado_em), 'Carga inicial (obra atual)', now()
FROM colaboradores c
WHERE c.obra_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM alocacoes a WHERE a.colaborador_id = c.id);


-- 3) Row Level Security em todas as tabelas do schema da aplicação.
-- O navegador nunca fala com o banco: só o servidor, com o papel da aplicação. Sem política para anon/authenticated,
-- qualquer acesso pela API pública do Supabase é negado, mesmo que um GRANT seja dado por engano.
DO $$
DECLARE t record;
DECLARE papel_app text := 'palla_treinamento';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO %I', current_schema(), papel_app);
  END IF;
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app)
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = current_schema() AND tablename = t.tablename AND policyname = 'app_servidor') THEN
      EXECUTE format('CREATE POLICY app_servidor ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', t.tablename, papel_app);
    END IF;
  END LOOP;
END $$;

-- ===== Visões legadas =====
-- Crachá antigo: acrescenta o token do crachá (coluna nova no fim da visão).
CREATE OR REPLACE VIEW treinamento.legado_funcionarios AS
 SELECT id,
    (data ->> 'name') AS nome,
    (data ->> 'cpf') AS cpf,
    (data ->> 'jobTitle') AS cargo,
    (data ->> 'site') AS obra,
    COALESCE((data ->> 'active')::boolean, true) AS ativo,
    (data ->> 'badgeToken') AS cracha_token
   FROM public.employees e;

-- Modelos de documento do App Admissão (somente leitura).
CREATE OR REPLACE VIEW treinamento.legado_adm_modelos AS
 SELECT codigo, titulo, instrucoes, obrigatorio, funcoes, ordem
   FROM public.adm_doc_modelos
  WHERE COALESCE(ativo, true);

GRANT SELECT ON treinamento.legado_funcionarios, treinamento.legado_adm_modelos TO palla_treinamento;
