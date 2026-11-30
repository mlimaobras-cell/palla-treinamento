# Etapa 1 — Base unificada, perfis, organização e seleção de candidatos

Status: implementada e testada; migração aplicada no banco de produção em 30/11/2026 (com autorização). Código aguardando aprovação do PR para publicar.

## O que entrou

| Área | Entregas |
|---|---|
| Login único | Entrada por **e-mail ou CPF** + senha. Colaborador ou candidato sem e-mail entra só com o CPF. Cada perfil cai na sua tela inicial (equipe → /admin, colaborador → /colaborador, candidato → /candidato). |
| Perfis | Novos: **Direção** (leitura de painéis, prazos, auditoria e seleção) e **Candidato** (só a própria candidatura). Matriz em `lib/permissoes.ts`, checada no servidor. |
| Organização | **Unidades**, **obras** (cidade, UF, unidade, situação, início/fim), **equipes** com líder e **alocações** com histórico (cada troca de obra/função fecha a alocação anterior e abre outra). |
| Escopo da liderança | Gestor de obra vê as obras que gerencia, as equipes que lidera, as alocações em que é líder e as obras **autorizadas temporariamente** (com validade, motivo, quem autorizou; pode ser revogada). |
| Pessoa única | Tabela `pessoas` (CPF guardado só como hash) liga colaborador, usuário e candidato à mesma pessoa. |
| Migração dos apps antigos | Crachá antigo (QR impresso) continua abrindo o crachá novo; modelos de documento do App Admissão importáveis na tela "Importar pastas" (ficam "a validar"). Numeração de certificados continua a série antiga. |
| Candidatura | Página pública `/trabalhe`, cadastro com CPF + senha simples e aceite do aviso de privacidade (versão gravada), formulário que salva rascunho e continua depois, envio, desistência, histórico. |
| Questionários versionados | Um questionário por função, com versões (rascunho → publicada → arquivada). Candidatura fica presa à versão que respondeu. Exemplos para Montador, Soldador, Ajudante, Encarregado, Operador de PEMT e Sinaleiro marcados **"(exemplo – revisar)"**. |
| Painel de seleção (RH) | Lista com filtros (função, cidade, situação, nota), ficha com respostas e nota de apoio, botão WhatsApp (wa.me), decisão com motivo obrigatório e histórico. Abrir a ficha fica registrado na auditoria. |
| Segurança | RLS ligada em todas as tabelas; só o papel do servidor (`palla_treinamento`) tem política. Chave service_role continua só no servidor. |

## Situações da candidatura

```
RASCUNHO ──(candidato envia)──▶ ENVIADA ──▶ EM_AVALIACAO ──▶ APROVADA
    │                              │              ├────────▶ REPROVADA
    │                              │              └────────▶ BANCO_TALENTOS
    └──────(candidato desiste)─────┴──────────────────────▶ DESISTENTE
```
Aprovar, reprovar e banco de talentos exigem motivo. Toda mudança vira evento no histórico.

## Como testar (local)

```
npm run db:migrate && npm run db:seed
npm run test:etapa1   # 47 verificações
npm run test:fluxo    # 69 (regressão)
npm run test:sst      # 59 (regressão)
npm run lint && npm run build
```
Usuários fictícios do seed: `admin@palla.teste`, `rh@palla.teste`, `direcao@palla.teste` (senha `Palla@2026`, só local).

## Produção

Script único: `db/producao/etapa-1.sql` (migrações 0012 e 0013 adaptadas ao schema `treinamento`, mais a atualização da visão `legado_funcionarios` com o token do crachá e a nova visão `legado_adm_modelos`). Não há variável de ambiente nova.

## Pendências e validações externas

- Aviso de privacidade dos candidatos: texto provisório, **pendente de revisão jurídica**.
- Questionários de exemplo: **revisar com RH/SST** antes de usar de verdade.
- Retenção de dados de candidatos: configurável depois; nada é apagado automaticamente no piloto.
- Não migrados (dados de teste): 17 PDFs de evidência antigos, instrutores/signatários antigos e candidatos do App Admissão.
