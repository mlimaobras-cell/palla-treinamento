CREATE TABLE "participacoes" (
	"id" text PRIMARY KEY NOT NULL,
	"turma_id" text NOT NULL,
	"matricula_id" text NOT NULL,
	"presenca" text,
	"nota" integer,
	"registrado_por_nome" text,
	"registrado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reagendamentos" (
	"id" text PRIMARY KEY NOT NULL,
	"matricula_id" text NOT NULL,
	"de_inicio" timestamp with time zone,
	"de_fim" timestamp with time zone,
	"para_inicio" timestamp with time zone,
	"para_fim" timestamp with time zone,
	"motivo" text NOT NULL,
	"por_nome" text NOT NULL,
	"por_usuario_id" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "turmas" (
	"id" text PRIMARY KEY NOT NULL,
	"curso_id" text NOT NULL,
	"curso_versao" integer DEFAULT 1 NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"local" text NOT NULL,
	"instrutor_id" text,
	"obra_id" text,
	"vagas" integer,
	"instrucoes" text,
	"status" text DEFAULT 'PLANEJADA' NOT NULL,
	"lista_assinada_path" text,
	"lista_assinada_em" timestamp with time zone,
	"criado_por_id" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matriz_funcao" ALTER COLUMN "funcao_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "colaboradores" ADD COLUMN "inicio_obra_previsto" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "versao" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "carga_pratica" real;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "etapa_exigida" text DEFAULT 'ANTES_DO_INICIO' NOT NULL;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "atividades_libera" text;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "pre_requisitos_cursos" jsonb;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "referencia_fonte" text;--> statement-breakpoint
ALTER TABLE "cursos" ADD COLUMN "referencia_consultada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matriculas" ADD COLUMN "previsto_inicio" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matriculas" ADD COLUMN "previsto_fim" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "participacoes" ADD CONSTRAINT "participacoes_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "public"."turmas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participacoes" ADD CONSTRAINT "participacoes_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reagendamentos" ADD CONSTRAINT "reagendamentos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_curso_id_cursos_id_fk" FOREIGN KEY ("curso_id") REFERENCES "public"."cursos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_instrutor_id_usuarios_id_fk" FOREIGN KEY ("instrutor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "participacao_unica" ON "participacoes" USING btree ("turma_id","matricula_id");--> statement-breakpoint
CREATE INDEX "turma_inicio" ON "turmas" USING btree ("inicio");