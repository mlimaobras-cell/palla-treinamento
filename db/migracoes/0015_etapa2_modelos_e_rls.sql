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
