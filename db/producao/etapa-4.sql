-- ETAPA 4 — script para o banco de PRODUÇÃO (schema treinamento).
-- Aplicado em produção em 30/11/2026 com autorização do responsável (migração etapa_4_documentos_alertas).
-- Conteúdo: 0019 (Central de Documentos no mesmo módulo de documentos, via assinada do certificado, alertas, configurações)
-- e 0020 (9 categorias iniciais, janelas de alerta 30/15/7/0, 2 modelos de mensagem, índices e RLS).
SET search_path TO treinamento;

-- ===== 0019_etapa4_documentos_alertas =====
ALTER TYPE "treinamento"."tipo_documento" ADD VALUE 'CENTRAL';
ALTER TYPE "treinamento"."tipo_documento" ADD VALUE 'CERTIFICADO_ASSINADO';
CREATE TABLE "alertas" (
	"id" text PRIMARY KEY NOT NULL,
	"chave" text NOT NULL,
	"janela" integer NOT NULL,
	"tipo" text NOT NULL,
	"titulo" text NOT NULL,
	"vence_em" timestamp with time zone NOT NULL,
	"colaborador_id" text,
	"obra_id" text,
	"href" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"email_enviado_em" timestamp with time zone,
	"email_para" text,
	"resolvido_em" timestamp with time zone,
	"resolvido_por_nome" text
);

CREATE TABLE "configuracoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por_nome" text
);

CREATE TABLE "documento_categorias" (
	"id" text PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"sensivel" boolean DEFAULT false NOT NULL,
	"perfis" jsonb NOT NULL,
	"aprovador_diferente" boolean DEFAULT true NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "documento_categorias_codigo_unique" UNIQUE("codigo")
);

ALTER TABLE "certificados" ADD COLUMN "assinatura_situacao" text DEFAULT 'AGUARDANDO_ASSINATURA' NOT NULL;
ALTER TABLE "certificados" ADD COLUMN "assinado_documento_id" text;
ALTER TABLE "certificados" ADD COLUMN "assinatura_conferida_por_id" text;
ALTER TABLE "certificados" ADD COLUMN "assinatura_conferida_em" timestamp with time zone;
ALTER TABLE "certificados" ADD COLUMN "assinatura_motivo" text;
ALTER TABLE "cursos" ADD COLUMN "validade_referencia" text DEFAULT 'CONCLUSAO' NOT NULL;
ALTER TABLE "documentos" ADD COLUMN "categoria_id" text;
ALTER TABLE "documentos" ADD COLUMN "escopo" text;
ALTER TABLE "documentos" ADD COLUMN "empresa_id" text;
ALTER TABLE "documentos" ADD COLUMN "unidade_id" text;
ALTER TABLE "documentos" ADD COLUMN "obra_id" text;
ALTER TABLE "documentos" ADD COLUMN "titulo" text;
ALTER TABLE "documentos" ADD COLUMN "setor" text;
ALTER TABLE "documentos" ADD COLUMN "revisao" text;
ALTER TABLE "documentos" ADD COLUMN "situacao_revisao" text;
ALTER TABLE "documentos" ADD COLUMN "proxima_revisao" timestamp with time zone;
ALTER TABLE "documentos" ADD COLUMN "serie_id" text;
ALTER TABLE "documentos" ADD COLUMN "anexo_de_id" text;
ALTER TABLE "documentos" ADD COLUMN "papel_anexo" text;
ALTER TABLE "documentos" ADD COLUMN "enviado_por_id" text;
ALTER TABLE "documentos" ADD COLUMN "aprovado_por_id" text;
ALTER TABLE "documentos" ADD COLUMN "aprovado_em" timestamp with time zone;
CREATE UNIQUE INDEX "alerta_unico" ON "alertas" USING btree ("chave","janela","vence_em");
ALTER TABLE "certificados" ADD CONSTRAINT "certificados_assinatura_conferida_por_id_usuarios_id_fk" FOREIGN KEY ("assinatura_conferida_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;

-- ===== 0020_etapa4_categorias_rls =====
-- Etapa 4 — categorias iniciais da Central de Documentos, janelas de alerta, modelos de mensagem e RLS. Idempotente.
INSERT INTO documento_categorias (id, codigo, nome, sensivel, perfis, aprovador_diferente, ordem) VALUES
 (gen_random_uuid()::text, 'PGR', 'PGR — Programa de Gerenciamento de Riscos', false, '["ADMIN","RH","SST","RESPONSAVEL_TECNICO","GESTOR_OBRA","DIRECAO"]', true, 1),
 (gen_random_uuid()::text, 'PCMSO', 'PCMSO — Programa de Controle Médico de Saúde Ocupacional', false, '["ADMIN","RH","SST","RESPONSAVEL_TECNICO","GESTOR_OBRA","DIRECAO"]', true, 2),
 (gen_random_uuid()::text, 'APR', 'APR — Análise Preliminar de Riscos', false, '["ADMIN","RH","SST","RESPONSAVEL_TECNICO","INSTRUTOR","GESTOR_OBRA","DIRECAO"]', false, 3),
 (gen_random_uuid()::text, 'PT', 'PT — Permissão de Trabalho', false, '["ADMIN","SST","RESPONSAVEL_TECNICO","INSTRUTOR","GESTOR_OBRA","DIRECAO"]', false, 4),
 (gen_random_uuid()::text, 'PLANO_RIGGING', 'Plano de rigging / içamento', false, '["ADMIN","SST","RESPONSAVEL_TECNICO","INSTRUTOR","GESTOR_OBRA","DIRECAO"]', true, 5),
 (gen_random_uuid()::text, 'ART', 'ART — Anotação de Responsabilidade Técnica', false, '["ADMIN","SST","RESPONSAVEL_TECNICO","GESTOR_OBRA","DIRECAO"]', false, 6),
 (gen_random_uuid()::text, 'LAUDO_EQUIPAMENTO', 'Laudos de equipamentos', false, '["ADMIN","SST","RESPONSAVEL_TECNICO","INSTRUTOR","GESTOR_OBRA","DIRECAO"]', false, 7),
 (gen_random_uuid()::text, 'MANUAL', 'Manuais de equipamentos', false, '["ADMIN","RH","SST","RESPONSAVEL_TECNICO","INSTRUTOR","GESTOR_OBRA","DIRECAO"]', false, 8),
 (gen_random_uuid()::text, 'OUTROS_SST', 'Outros documentos de SST', false, '["ADMIN","SST","RESPONSAVEL_TECNICO","DIRECAO"]', false, 9)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO configuracoes (chave, valor) VALUES ('alertas.janelas', '[30, 15, 7, 0]') ON CONFLICT (chave) DO NOTHING;

INSERT INTO mensagem_modelos (id, codigo, titulo, texto) VALUES
 (gen_random_uuid()::text, 'AVISO_VENCIMENTO', 'Funcionário: algo vai vencer',
  E'Olá, {{nome}}. {{curso}} vence em {{data}}. O RH/SST vai combinar a renovação com você. Acompanhe no portal: {{link}}'),
 (gen_random_uuid()::text, 'DOCUMENTO_COMPARTILHADO', 'Documento da obra (link interno)',
  E'Olá, {{nome}}. Segue o documento {{curso}} da obra {{obra}}. Abra pelo portal (precisa entrar com seu login): {{link}}')
ON CONFLICT (codigo) DO NOTHING;

CREATE INDEX IF NOT EXISTS documento_serie ON documentos (serie_id);
CREATE INDEX IF NOT EXISTS documento_obra ON documentos (obra_id);

DO $$
DECLARE t text;
DECLARE papel_app text := 'palla_treinamento';
BEGIN
  FOREACH t IN ARRAY ARRAY['documento_categorias','alertas','configuracoes'] LOOP
    EXECUTE format('ALTER TABLE treinamento.%I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON treinamento.%I TO %I', t, papel_app);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'treinamento' AND tablename = t AND policyname = 'app_servidor') THEN
        EXECUTE format('CREATE POLICY app_servidor ON treinamento.%I FOR ALL TO %I USING (true) WITH CHECK (true)', t, papel_app);
      END IF;
    END IF;
  END LOOP;
END $$;

