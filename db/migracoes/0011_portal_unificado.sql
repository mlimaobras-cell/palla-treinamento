CREATE TABLE "certificados_legado" (
	"id" text PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"colaborador_id" text,
	"participante" text NOT NULL,
	"curso_codigo" text,
	"curso_nome" text NOT NULL,
	"carga_horaria" real,
	"modalidade" text,
	"data_inicio" text,
	"data_conclusao" text,
	"proxima_reciclagem" text,
	"status" text NOT NULL,
	"emitido_em" timestamp with time zone NOT NULL,
	"emitido_por" text,
	"motivo_status" text,
	"norma_referencia" text,
	"empresa" text,
	"importado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certificados_legado_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "envio_partes" (
	"envio_id" text NOT NULL,
	"indice" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "colaboradores" ADD COLUMN "cargo" text;--> statement-breakpoint
ALTER TABLE "colaboradores" ADD COLUMN "origem" text DEFAULT 'CONVITE' NOT NULL;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "caminho_original" text;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "hash_arquivo" text;--> statement-breakpoint
ALTER TABLE "certificados_legado" ADD CONSTRAINT "certificados_legado_colaborador_id_colaboradores_id_fk" FOREIGN KEY ("colaborador_id") REFERENCES "public"."colaboradores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "envio_parte_unica" ON "envio_partes" USING btree ("envio_id","indice");--> statement-breakpoint
CREATE INDEX "documento_colab_hash" ON "documentos" USING btree ("colaborador_id","hash_arquivo");