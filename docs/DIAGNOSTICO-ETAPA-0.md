# Diagnóstico — Etapa 0 da Plataforma Única Grupo Palla

Data: 30/11/2026 · Base: `main@1e00ba0` (Portal Grupo Palla publicado em 29/11/2026) · Nenhum código alterado.

**Resumo.** O Painel (palla-treinamento) já cobre boa parte da especificação: login único, 7 perfis, matriz por função e obra, matrícula automática, provas, práticas, aprovação, certificado com QR, verificação pública (inclusive códigos antigos), documentos com conferência, PGR/PCMSO e auditoria. As maiores lacunas são: candidatura e seleção, WhatsApp com registro de envio, separação pessoa × vínculo × alocação, módulo único de documentos com revisões e escopo, alertas agendados por e-mail, portal da liderança por alocação e o modelo de segurança (RLS). Há 9 decisões para você (seção 6), 3 delas novas e urgentes.

---

## 1. Inventário do que existe

### 1.1 Tecnologia e publicação

| Item | Como está |
|---|---|
| Aplicação | Next.js 15 (App Router) + React 19 + TypeScript + Tailwind 4, um único projeto |
| Banco | Postgres do Supabase (projeto `palla-certificados`, sa-east-1), schema `treinamento`, acessado pelo servidor via Drizzle ORM com o papel `palla_treinamento` (pooler) |
| Login | Próprio: tabela `usuarios`, senha bcrypt, cookie de sessão JWT (`palla_sessao`, 10 h). Não usa Supabase Auth |
| Permissões | Mapa perfil → permissões em `lib/permissoes.ts`; cada ação de servidor chama `exigir()`. O middleware só confere se há sessão |
| RLS | Desligado nas 46 tabelas do schema `treinamento`. O schema não está exposto à API pública (anon/authenticated sem USAGE — conferido em 30/11) |
| Arquivos | Novos: Supabase Storage, bucket privado `documentos` (208 objetos, 326 MB). Antigos: bytea na tabela `arquivos` (`ARMAZENAMENTO=banco`) |
| Hospedagem | Netlify `palla-treinamento`, ligado ao GitHub (`main` publica; PR gera deploy preview). Runtime Next.js: 1 função de servidor + middleware de borda |
| Build | `SEED_PRODUCAO=1 npx tsx db/seed.ts && npm run build` — o seed do catálogo roda a cada publicação |
| Migrações | SQL em `db/migracoes/0000…0011`, geradas pelo drizzle-kit; em produção aplicadas manualmente no schema `treinamento` |
| Testes | `test:fluxo` (69), `test:sst` (59), `test:telas`, `test:avisos`, `test:videoaula` — contra Postgres local. Sem script de lint |
| AGENTS.md / CLAUDE.md | Não existem no repositório |

### 1.2 Tabelas (46, schema `treinamento`)

| Área | Tabelas |
|---|---|
| Acesso | usuarios, redefinicoes_senha, inscricoes_push, auditoria |
| Organização | empresas, contratantes, obras, funcoes |
| Pessoas e admissão | colaboradores, convites, itens_admissionais, documentos, arquivos, envio_partes |
| Treinamento | cursos, capitulos, aulas, questoes, matriz_funcao, matriculas, progresso_aulas, tentativas, anotacoes, registros_praticos |
| Certificação e acesso | certificados, certificados_legado, autorizacoes, liberacoes |
| SST | pgrs, ghes, riscos_inventario, acoes_plano, ambientes_biblioteca, perigos_biblioteca, pcmsos, exames_pcmso, modelos_termo, assinaturas_termo, parceiros, signatarios, prazos |
| Psicossocial | relatos, escutas, dds, presencas_dds, indicadores_mensais |

### 1.3 Telas

- **Equipe (/admin):** Painel, Prazos, Colaboradores (+ ficha, matrícula), Obras e admissão, Importar pastas, Acessos e avisos, Matriz, Cursos, Vídeos, Turmas e práticas, Resultados, Aprovações, Certificados, SST (PGR, PCMSO, termos, biblioteca, responsáveis), Psicossocial, Equipe e perfis, Auditoria.
- **Colaborador (/colaborador):** trilha, aulas, provas, documentos, termos, relato confidencial.
- **Públicas:** login, convite (cadastro), esqueci/redefinir senha, verificar certificado, crachá, aviso de privacidade.
- **Impressão:** certificado, crachá, ficha, programação, prova, PGR, PCMSO, termo.

### 1.4 Perfis e permissões atuais

| Perfil | Pode |
|---|---|
| ADMIN | Tudo |
| RH | Colaboradores, cadastro, obras, convites, documentos, admissão, relatos |
| SST | Matriz, cursos, documentos, conferência, autorizações, liberação, PGR/PCMSO, prazos |
| INSTRUTOR | Registrar práticas |
| RESPONSAVEL_TECNICO | Aprovar capacitação, emitir/cancelar certificado, validar cursos |
| GESTOR_OBRA | Ver equipe da obra que gere, aprovar liberação |
| COLABORADOR | Só a própria área |

### 1.5 Dados em produção (30/11/2026)

3 usuários · 25 colaboradores · 2 obras · 13 funções · 31 cursos · 158 linhas de matriz · 386 matrículas · 0 certificados novos · 14 certificados legados · 210 documentos (208 importados das pastas) · 38 convites · 0 PGR · 0 PCMSO · 410 registros de auditoria. Banco: 19 MB de 500 MB.

---

## 2. Apps legados

| App | Onde está | Dados | URLs públicas em uso | Situação |
|---|---|---|---|---|
| **Palla Certificados** | palla-certificados.netlify.app (Vite + React, Supabase Auth, schema `public`); código só em zip no OneDrive | employees 25, records 50, certificates 14, courses 20, plans, instructors, signatories, audit_log 373; bucket `evidencias` com 17 arquivos | `/verificar/:code` (RPC `verify_certificate`) e `/cracha/:token` (RPC `verify_badge`) — impressos em certificados e crachás | Colaboradores e certificados já migrados (29/11). Faltam evidências, tokens de crachá, instrutores e signatários |
| **Verificar Certificado** | Não é um app separado: é a rota `/verificar` do Palla Certificados | — | Mesma acima | O portal já verifica os códigos antigos em `/verificar/:codigo` |
| **Palla Construções Admissão** | palla-admissao.netlify.app (protegido por login de equipe do Netlify). **Código-fonte não encontrado** (nem GitHub nem notebook) | `adm_candidatos` 2 (1 de teste), `adm_documentos` 30, `adm_doc_modelos` 19; bucket `admissao` 1 arquivo; funções `adm_criar_candidato`, `adm_atualiza_status` | Links de candidato com token (`adm_candidatos.token`, 30 dias) | Sem migração. Os 19 modelos de checklist são reaproveitáveis |

---

## 3. Lacunas em relação à especificação

| Especificação | Hoje | Lacuna |
|---|---|---|
| Empresa → unidade → obra, equipe | empresas, contratantes, obras (sem cidade, status, datas) | Unidade, equipe, campos da obra |
| Pessoa única por CPF, candidatura e vínculo separados | `colaboradores` = pessoa + vínculo | Separar pessoa e vínculo; recontratação |
| Alocação com início/fim e histórico | Só `obraId` atual no colaborador | Tabela de alocações; liderança por alocação vigente |
| Atividade (altura, PTA, içamento, quente) e aptidão por atividade | `autorizacoes` por tipo de atividade | Requisitos por atividade e indicador atende/pendente/vencido |
| Matriz em 3 níveis (todos, função, obra) | Função + ajuste por obra | Nível "todos" |
| Turma/sessão → participação | `registros_praticos` por pessoa | Turma com vários participantes e lista de presença em PDF |
| Cronograma com sobreposição e reagendamento | Programação em PDF (8 h/dia, feriados nacionais) | Datas previstas gravadas, sobreposição, impacto de mudança de data |
| Candidatura, questionários versionados, painel de seleção | Não existe | Tudo (Etapa 1) |
| WhatsApp com modelos e registro de envio | Links copiados à mão (convite, nova senha) | Modelos, `wa.me`, estados criado/aberto/confirmado |
| Admissão: token revogável, foto → PDF, retomada, status por item | Convite com prazo; dossiê admissional com itens configuráveis | Revogar/reemitir, conversão de fotos, versões por item, exame agendado |
| Contratação idempotente | Cadastro pelo convite já cria o colaborador | Etapa explícita de contratação e geração única do cronograma |
| Documento único com escopo, categorias, revisões, URL assinada | `documentos` (só colaborador) + PGR/PCMSO à parte; arquivos servidos pelo servidor | Escopo empresa/unidade/obra, categorias configuráveis, versões, aprovação por outra pessoa, URL assinada curta |
| Certificado com fluxo de assinatura | Emitido já válido | Aguardando assinatura → assinado em conferência → validado; CPF mascarado; carteirinha |
| Alertas 30/15/7/0 dias, rotina diária, e-mail | Prazos no painel e notificação push | Regras, rotina agendada, e-mail, sem duplicar |
| Perfis: candidato, direção, escopo por obra e categoria | 7 perfis fixos; escopo só para gestor de obra | Direção, escopos com validade, categoria documental |
| RLS em todas as tabelas e testes por perfil | Controle no servidor; RLS desligado | Ver decisão 7 |
| Visão "pronto para auditoria" por obra | Painel e filtros | Quadro alocados × requisitos, exportável |

---

## 4. Proposta de modelo de dados

**Princípio:** reaproveitar as tabelas atuais e acrescentar colunas e tabelas novas; nada é apagado.

| Conceito | Reaproveita | Cria ou altera |
|---|---|---|
| Organização | empresas, contratantes, obras | **unidades**, **equipes**; obras + unidade, cidade, status, início, fim |
| Pessoa | — | **pessoas** (cpf cifrado + hash único, nome, telefone, e-mail). Migração: 1 pessoa por colaborador |
| Vínculo | colaboradores (vira o vínculo) | colaboradores + `pessoa_id`, matrícula, data de registro, data de desligamento |
| Candidatura | — | **candidaturas**, **questionarios**, **questionario_versoes**, **perguntas**, **respostas**, **candidatura_eventos** |
| Admissão | convites, itens_admissionais, documentos | convites + revogação/reemissão e ligação à candidatura; **exames_admissionais** (clínica, data, situação) |
| Alocação | — | **alocacoes** (vínculo, obra, equipe, função, líder, início, fim). `obraId` atual passa a ser a alocação vigente |
| Atividade | autorizacoes | **atividades**, **atividade_requisitos** (curso, autorização, aptidão no ASO) |
| Matriz | matriz_funcao | + linha com `funcao_id` nulo = nível "todos" |
| Turma | registros_praticos, matriculas | **turmas** (curso, versão, data, local, instrutor), **participacoes** (presença, nota, prática) |
| Cronograma | programacao (cálculo) | matriculas + `previsto_inicio`, `previsto_fim`, **reagendamentos** |
| Documento | documentos, arquivos, pgrs, pcmsos | **categorias_documento** (sensibilidade, perfis); documentos + escopo (empresa/unidade/obra/vínculo), categoria, situação, próxima revisão; **documento_versoes** (arquivo, quem enviou, quem aprovou). PGR/PCMSO publicados viram documentos |
| Certificado | certificados, certificados_legado | + situação de assinatura, arquivo assinado, conferência; **carteirinhas** geradas sob demanda |
| Mensagem | — | **mensagem_modelos**, **mensagem_envios** (criado, aberto, confirmado; pronto para provedor futuro) |
| Alerta | prazos | **alerta_regras** (janelas), **alertas** (único por item + janela) |
| Auditoria | auditoria | + origem (IP) e gatilho que impede UPDATE/DELETE |
| Perfis | usuarios, perfil | + perfis DIRECAO e CANDIDATO; **usuario_escopos** (obra/categoria, validade, quem autorizou) |

**Máquinas de estado** (nomes da especificação, ligados ao que existe):

| Entidade | Estados | Hoje |
|---|---|---|
| Candidatura | rascunho → enviada → em avaliação → aprovada para admissão \| reprovada \| banco de talentos \| desistente | Não existe |
| Admissão | link enviado → documentos em envio → em conferência → exame agendado → apto/inapto → contratado \| cancelada | Convite usado/não usado |
| Item documental | pendente → recebido → em análise → aprovado \| correção solicitada | PENDENTE_CONFERENCIA, CONFERIDO, REJEITADO |
| Certificado | emitido → aguardando assinatura → assinado em conferência → validado → vencido \| substituído \| cancelado | VALIDO, CANCELADO, SUBSTITUIDO |
| Documento com revisão | rascunho → em revisão → vigente → obsoleto | PGR/PCMSO: RASCUNHO, EM_REVISAO, APROVADO, SUBSTITUIDO |

---

## 5. Plano de migração e importação

1. **Palla Certificados** (feito em 29/11: 25 colaboradores, 14 certificados). Falta: copiar as 17 evidências do bucket `evidencias` para a matrícula/certificado legado; guardar os tokens de crachá e criar `/cracha/:token` no portal; importar instrutores e signatários para `signatarios`.
2. **Links impressos:** depois de validar no portal, trocar o site palla-certificados por redirecionamentos 301 (`/verificar/*` e `/cracha/*` → portal). Até lá, manter o site antigo no ar.
3. **Admissão:** importar os 19 modelos para `itens_admissionais`; o candidato real (1) vira pessoa + candidatura; o de teste é descartado; os 30 itens e o arquivo do bucket `admissao` vão para documentos. Depois, desligar o site.
4. **Pastas do notebook:** 208 arquivos (categorias 4 e 5) já importados como "a conferir". Etapa 5: relatório de conferência por colaborador, decisão sobre documentos pessoais e de contratação (categorias 1 e 3), 2 colaboradores sem arquivos (Sebastião, Antônio Francisco) e pastas de outras obras.
5. **Pessoa × vínculo:** migração automática 1 para 1 a partir dos 25 colaboradores, com alocação inicial na obra atual.

---

## 6. Riscos e decisões que dependem de você

### Riscos encontrados

1. **Numeração duplicada de certificados.** O portal numera os novos como `PALLA-AAAA-NNNNNN` a partir de 000001, a mesma série dos 14 legados. O primeiro certificado novo terá o mesmo número de um legado. Corrigir antes de emitir (decisão 8).
2. **Banco gratuito do Supabase:** projetos do plano gratuito podem ser pausados por inatividade, e não há backup automático acessível. Para um sistema de auditoria, é um risco operacional.
3. **Segredos visíveis no Netlify:** `DATABASE_URL`, chaves de CPF e de sessão estão gravadas como variáveis comuns. Recomendo marcar como secretas e trocar a senha do banco.
4. **Créditos do Netlify:** em outubro várias publicações foram puladas por falta de crédito.
5. **Código da Admissão perdido:** o site funciona, mas não pode ser alterado; a Etapa 2 o substitui.
6. **Seed no build:** cada publicação reaplica o catálogo de cursos em produção; edições feitas na tela podem ser sobrescritas se o seed tratar o mesmo código.
7. **Dados de teste em produção:** candidato "ZZTESTE" e três usuários do Mário (admin, colaborador, RT).

### Decisões (item 10 da especificação + 3 novas)

| # | Decisão | Recomendação | Prós | Contras |
|---|---|---|---|---|
| 1 | Acesso de quem não tem e-mail | Link individual com token enviado pelo RH por WhatsApp (prazo e revogação); link mágico por e-mail para quem tem | Sem custo; funciona com o fluxo atual de convite | Depende do RH reenviar; link encaminhado dá acesso até expirar |
| 2 | Retenção de candidatos não contratados | 12 meses no banco de talentos, depois anonimizar (validar com o jurídico) | Simples, alinhado à finalidade | Prazo é decisão jurídica |
| 3 | Responsável técnico e quem assina | Definir nomes e qualificação por tipo de curso | Certificado sai correto | — |
| 4 | Assinatura | Física escaneada agora (anexar PDF assinado + conferência); gov.br depois | Funciona já, sem custo | Etapa manual de digitalização |
| 5 | Automação do cronograma | Sugestão de datas + ajuste manual (padrão da especificação) | Rápido de entregar | Recursos práticos ficam fora |
| 6 | API oficial do WhatsApp | Não agora; usar `wa.me` com registro de envio | Sem custo e sem aprovação da Meta | Confirmação manual do envio |
| 7 | **Modelo de segurança (RLS)** | Manter o controle no servidor (o navegador nunca acessa o banco), ligar RLS "negar tudo" para anon/authenticated em todas as tabelas e criar testes automatizados de permissão por perfil nos serviços | Atende a intenção da regra 4 sem reescrever o login | Não é RLS por usuário; a alternativa (Supabase Auth + RLS por perfil) exige reescrever login e consultas |
| 8 | **Numeração de certificados** | Continuar a série legada (o próximo novo será PALLA-2026-000015) | Um único livro de números | — |
| 9 | **Plano do Supabase** | Avaliar o plano pago antes de usar em auditoria | Sem pausa, com backups | Custo mensal |

---

## 7. Ordem de implementação proposta

1. **Etapa 1 — Base:** correção da numeração e rotas legadas (`/cracha/:token`), pessoa × vínculo × alocação, unidade/equipe, perfis DIRECAO e escopos, RLS "negar tudo" + testes de permissão, candidatura, questionários versionados e painel de seleção.
2. **Etapa 2 —** WhatsApp, admissão (token revogável, foto → PDF), exame/ASO restrito, contratação idempotente; migração do app Admissão.
3. **Etapa 3 —** Matriz em 3 níveis, turmas e participações, cronograma com sobreposição, lista de presença, portal do funcionário.
4. **Etapa 4 —** Fluxo de assinatura do certificado, carteirinha, central única de documentos com revisões, alertas agendados e por e-mail, portal da liderança e visão de auditoria.
5. **Etapa 5 —** Relatório de conferência das pastas importadas, restante das pastas e evoluções registradas.

---

## 8. Relatório da etapa (item 9)

- **Implementado:** nenhum código. Salvos `docs/ESPECIFICACAO-PLATAFORMA.md` e este diagnóstico no ramo `etapa-0-diagnostico` (sem PR, sem publicação).
- **Como testar:** não se aplica (sem mudança de comportamento).
- **Testes (30/11, base main@1e00ba0, Postgres local):** `tsc` sem erros · `next build` ok · `test:fluxo` 69/69 · `test:sst` 59/59. Não há script de lint configurado (proposto na Etapa 1).
- **Depende de você:** as 9 decisões da seção 6 e a aprovação da ordem da seção 7.
- **Migrações pendentes para produção:** nenhuma nova. (A 0011 foi aplicada em 29/11 com sua autorização.)
- **Documentação:** especificação e diagnóstico em `docs/`.

---

## 9. Respostas às decisões (30/11/2026)

Sistema em fase piloto, só com testes.

| # | Decisão | Resposta |
|---|---|---|
| 1 | Acesso de candidatos | Login com CPF e senha simples |
| 2 | Retenção de candidatos | A avaliar; configurável, sem exclusão automática no piloto |
| 3 | Responsável técnico e instrutor | Mário, para teste; manter cadastro de novos instrutores e signatários |
| 4 | Assinatura | Manuscrita: certificado impresso, assinado e anexado escaneado |
| 5 | Automação do cronograma | Pendente (recomendação: sugestão automática + ajuste manual) |
| 6 | API do WhatsApp | Pendente (recomendação: botão que abre o WhatsApp, sem API paga) |
| 7 | Segurança | Aprovado: acesso só pela plataforma; criação de acesso por e-mail para pessoas autorizadas |
| 8 | Numeração | Aprovado: continuar a sequência |
| 9 | Plano do Supabase | Gratuito nos testes; avaliar o pago depois |
