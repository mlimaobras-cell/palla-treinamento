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
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO %I', t, papel_app);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = current_schema() AND tablename = t AND policyname = 'app_servidor') THEN
        EXECUTE format('CREATE POLICY app_servidor ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', t, papel_app);
      END IF;
    END IF;
  END LOOP;
END $$;
