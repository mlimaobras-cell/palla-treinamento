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
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel_app) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO %I', t, papel_app);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = current_schema() AND tablename = t AND policyname = 'app_servidor') THEN
        EXECUTE format('CREATE POLICY app_servidor ON %I FOR ALL TO %I USING (true) WITH CHECK (true)', t, papel_app);
      END IF;
    END IF;
  END LOOP;
END $$;
