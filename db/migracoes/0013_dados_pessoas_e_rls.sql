-- Etapa 1 — carga inicial do novo modelo e bloqueio de acesso externo ao banco.
-- Idempotente: pode rodar de novo sem duplicar.

-- 1) Uma pessoa por CPF a partir dos colaboradores existentes (o colaborador passa a ser o vínculo)
INSERT INTO pessoas (id, nome, cpf_cifrado, cpf_hash, cpf_final, telefone, email, data_nascimento, criado_em)
SELECT gen_random_uuid()::text, c.nome, c.cpf_cifrado, c.cpf_hash, c.cpf_final, c.telefone, c.email, c.data_nascimento, c.criado_em
FROM colaboradores c
WHERE NOT EXISTS (SELECT 1 FROM pessoas p WHERE p.cpf_hash = c.cpf_hash);
--> statement-breakpoint
UPDATE colaboradores c SET pessoa_id = p.id FROM pessoas p WHERE p.cpf_hash = c.cpf_hash AND c.pessoa_id IS NULL;
--> statement-breakpoint
UPDATE usuarios u SET pessoa_id = c.pessoa_id FROM colaboradores c WHERE u.colaborador_id = c.id AND u.pessoa_id IS NULL;
--> statement-breakpoint

-- 2) Alocação vigente a partir da obra atual de cada colaborador
INSERT INTO alocacoes (id, colaborador_id, obra_id, funcao_id, inicio, motivo, criado_em)
SELECT gen_random_uuid()::text, c.id, c.obra_id, c.funcao_id, coalesce(c.data_admissao, c.criado_em), 'Carga inicial (obra atual)', now()
FROM colaboradores c
WHERE c.obra_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM alocacoes a WHERE a.colaborador_id = c.id);
--> statement-breakpoint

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
