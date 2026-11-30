CREATE TYPE "public"."status_admissao" AS ENUM('LINK_ENVIADO', 'DOCUMENTOS_EM_ENVIO', 'EM_CONFERENCIA', 'EXAME_AGENDADO', 'APTO', 'INAPTO', 'CONTRATADO', 'CANCELADA');--> statement-breakpoint
CREATE TYPE "public"."status_mensagem" AS ENUM('CRIADA', 'ABERTA', 'CONFIRMADA', 'FALHOU');--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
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
--> statement-breakpoint
ALTER TABLE "documentos" ALTER COLUMN "colaborador_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "colaboradores" ADD COLUMN "admissao_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "admissao_id" text;--> statement-breakpoint
ALTER TABLE "itens_admissionais" ADD COLUMN "tipos_contratacao" jsonb;--> statement-breakpoint
ALTER TABLE "admissao_eventos" ADD CONSTRAINT "admissao_eventos_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "public"."admissoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissao_links" ADD CONSTRAINT "admissao_links_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "public"."admissoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissao_links" ADD CONSTRAINT "admissao_links_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_candidatura_id_candidaturas_id_fk" FOREIGN KEY ("candidatura_id") REFERENCES "public"."candidaturas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_funcao_id_funcoes_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "public"."funcoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_colaborador_id_colaboradores_id_fk" FOREIGN KEY ("colaborador_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_lider_id_usuarios_id_fk" FOREIGN KEY ("lider_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_contratada_por_id_usuarios_id_fk" FOREIGN KEY ("contratada_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admissoes" ADD CONSTRAINT "admissoes_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exames_admissionais" ADD CONSTRAINT "exames_admissionais_admissao_id_admissoes_id_fk" FOREIGN KEY ("admissao_id") REFERENCES "public"."admissoes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exames_admissionais" ADD CONSTRAINT "exames_admissionais_registrado_por_id_usuarios_id_fk" FOREIGN KEY ("registrado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admissao_status" ON "admissoes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "mensagem_contexto" ON "mensagens" USING btree ("contexto_tipo","contexto_id");--> statement-breakpoint
ALTER TABLE "colaboradores" ADD CONSTRAINT "colaboradores_admissao_id_unique" UNIQUE("admissao_id");