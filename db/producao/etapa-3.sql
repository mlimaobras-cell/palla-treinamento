-- ETAPA 3 — script para o banco de PRODUÇÃO (schema treinamento).
-- Aplicado em produção em 30/11/2026 com autorização do responsável (migração etapa_3_treinamentos).
-- Conteúdo: 0017 (turmas, participações, reagendamentos, matriz em 3 níveis, campos de curso e datas previstas),
-- 0018 (RLS e 2 modelos de mensagem) e o curso de exemplo NR34-TQ (pendente de validação SST).
SET search_path TO treinamento;

-- ===== 0017_etapa3_turmas_cronograma =====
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

ALTER TABLE "matriz_funcao" ALTER COLUMN "funcao_id" DROP NOT NULL;
ALTER TABLE "colaboradores" ADD COLUMN "inicio_obra_previsto" timestamp with time zone;
ALTER TABLE "cursos" ADD COLUMN "versao" integer DEFAULT 1 NOT NULL;
ALTER TABLE "cursos" ADD COLUMN "carga_pratica" real;
ALTER TABLE "cursos" ADD COLUMN "etapa_exigida" text DEFAULT 'ANTES_DO_INICIO' NOT NULL;
ALTER TABLE "cursos" ADD COLUMN "atividades_libera" text;
ALTER TABLE "cursos" ADD COLUMN "pre_requisitos_cursos" jsonb;
ALTER TABLE "cursos" ADD COLUMN "referencia_fonte" text;
ALTER TABLE "cursos" ADD COLUMN "referencia_consultada_em" timestamp with time zone;
ALTER TABLE "matriculas" ADD COLUMN "previsto_inicio" timestamp with time zone;
ALTER TABLE "matriculas" ADD COLUMN "previsto_fim" timestamp with time zone;
ALTER TABLE "participacoes" ADD CONSTRAINT "participacoes_turma_id_turmas_id_fk" FOREIGN KEY ("turma_id") REFERENCES "treinamento"."turmas"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "participacoes" ADD CONSTRAINT "participacoes_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "treinamento"."matriculas"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "reagendamentos" ADD CONSTRAINT "reagendamentos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "treinamento"."matriculas"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_curso_id_cursos_id_fk" FOREIGN KEY ("curso_id") REFERENCES "treinamento"."cursos"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_instrutor_id_usuarios_id_fk" FOREIGN KEY ("instrutor_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "treinamento"."obras"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "turmas" ADD CONSTRAINT "turmas_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "treinamento"."usuarios"("id") ON DELETE no action ON UPDATE no action;
CREATE UNIQUE INDEX "participacao_unica" ON "participacoes" USING btree ("turma_id","matricula_id");
CREATE INDEX "turma_inicio" ON "turmas" USING btree ("inicio");

-- ===== 0018_etapa3_rls_e_mensagens =====
-- Etapa 3 — bloqueio de acesso externo nas tabelas novas e modelos de mensagem do portal do funcionário. Idempotente.
INSERT INTO mensagem_modelos (id, codigo, titulo, texto) VALUES
 (gen_random_uuid()::text, 'ACESSO_PORTAL', 'Funcionário: acesso ao portal',
  E'Olá, {{nome}}! Este é o seu acesso ao portal da Palla, onde ficam os seus treinamentos, datas e certificados.\nAbra o link para criar sua senha (vale 48 horas). Depois, entre com seu CPF e a senha.\n{{link}}'),
 (gen_random_uuid()::text, 'TREINAMENTO_AGENDADO', 'Funcionário: treinamento presencial agendado',
  E'Olá, {{nome}}. Seu treinamento {{curso}} está marcado para {{data}}, em {{local}}.\nVeja as instruções no portal: {{link}}')
ON CONFLICT (codigo) DO NOTHING;

DO $$
DECLARE t text;
DECLARE papel_app text := 'palla_treinamento';
BEGIN
  FOREACH t IN ARRAY ARRAY['turmas','participacoes','reagendamentos'] LOOP
    EXECUTE format('ALTER TABLE treinamento.%I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON treinamento.%I TO %I', t, papel_app);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'treinamento' AND tablename = t AND policyname = 'app_servidor') THEN
        EXECUTE format('CREATE POLICY app_servidor ON treinamento.%I FOR ALL TO %I USING (true) WITH CHECK (true)', t, papel_app);
      END IF;
    END IF;
  END LOOP;
END $$;

-- ===== curso de exemplo NR34-TQ (sem responsável técnico; conteúdo em rascunho) =====
INSERT INTO cursos SELECT * FROM json_populate_record(null::cursos, ($j${"id":"49bdb014-83fb-4ba3-8759-04e0dacfffe1","codigo":"NR34-TQ","titulo":"Segurança para trabalhos a quente (referência NR-34)","tipo":"LEGAL","norma_referencia":"NR-34, item 34.5 e Anexo I, item 4 (Curso Básico de Segurança para Trabalhos a Quente)","norma_versao":"Anexo I incluído pela Portaria MTE nº 1.897/2013; NR-34 revisada em 2022 — conferir o texto vigente","objetivo":"Capacitar para soldagem, goivagem, esmerilhamento e corte com controle das fontes de ignição.","publico_alvo":"Soldadores e demais trabalhadores que executam trabalho a quente, quando a obra ou a contratante exigir.","pre_requisitos":"NR18-BAS concluído.","conteudo_programatico":"Módulo geral: estudo do item 34.5 e identificação de perigos e análise de riscos\nPermissão de trabalho a quente, inspeção da área e vigia de incêndio\nMódulo específico (solda): riscos e formas de prevenção\nPrevenção e combate a princípios de incêndio","carga_horaria":8,"carga_origem":"A_VALIDAR","validade_meses":null,"validade_origem":"A_VALIDAR","validade_observacao":"Periodicidade a definir pela SST conforme o texto vigente e a exigência da contratante.","modalidade":"PRESENCIAL","exige_pratica":true,"pratica_descricao":"Módulo específico com prática supervisionada.","exige_autorizacao":null,"exige_aptidao_aso":null,"requisitos_instrutor":null,"nota_minima":70,"max_tentativas":3,"tempo_minimo_aula_pct":80,"observacao_legal":"Pendente de validação SST. Carga de 8 h (4 h geral + 4 h por modalidade) segundo o Anexo I, item 4, na redação da Portaria MTE nº 1.897/2013.","status_conteudo":"RASCUNHO","projeto_pedagogico_valido_ate":null,"ativo":true,"ordem":16,"responsavel_tecnico_id":"4e03ba48-4f68-4eb2-a595-42efb4e55da2","exige_diagnostica":false,"versao":1,"carga_pratica":4,"etapa_exigida":"ANTES_DA_ATIVIDADE","atividades_libera":"Trabalho a quente (solda, corte, esmerilhamento)","pre_requisitos_cursos":["NR18-BAS"],"referencia_fonte":"gov.br/trabalho-e-emprego — Portaria MTE nº 1.897/2013 (altera a NR-34) e NR-34 atualizada 2022","referencia_consultada_em":"2026-11-30T09:00:00-03:00"}$j$::jsonb || jsonb_build_object('id', gen_random_uuid()::text, 'responsavel_tecnico_id', null, 'ordem', (SELECT coalesce(max(ordem),0)+1 FROM cursos)))::json) ON CONFLICT (codigo) DO NOTHING;
