ALTER TYPE "public"."tipo_documento" ADD VALUE 'CENTRAL';--> statement-breakpoint
ALTER TYPE "public"."tipo_documento" ADD VALUE 'CERTIFICADO_ASSINADO';--> statement-breakpoint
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
--> statement-breakpoint
CREATE TABLE "configuracoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por_nome" text
);
--> statement-breakpoint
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
--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "assinatura_situacao" text DEFAULT 'AGUARDANDO_ASSINATURA' NOT NULL;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "assinado_documento_id" text;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "assinatura_conferida_por_id" text;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "assinatura_conferida_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "assinatura_motivo" text;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "validade_referencia" text DEFAULT 'CONCLUSAO' NOT NULL;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "categoria_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "escopo" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "empresa_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "unidade_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "obra_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "titulo" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "setor" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "revisao" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "situacao_revisao" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "proxima_revisao" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "serie_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "anexo_de_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "papel_anexo" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "enviado_por_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "aprovado_por_id" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "aprovado_em" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "alerta_unico" ON "alertas" USING btree ("chave","janela","vence_em");--> statement-breakpoint
ALTER TABLE "certificados" ADD CONSTRAINT "certificados_assinatura_conferida_por_id_usuarios_id_fk" FOREIGN KEY ("assinatura_conferida_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;