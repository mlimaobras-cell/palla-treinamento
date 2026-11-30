# Etapa 2 — WhatsApp, admissão, ASO e contratação

Status: implementada e testada no ambiente local. **Não publicada e sem migração em produção** (aguardando autorização).

## O que entrou

| Área | Entregas |
|---|---|
| WhatsApp (mecanismo único) | Botão "Abrir no WhatsApp" (`wa.me`, número normalizado +55) com a mensagem pronta e botão "Já enviei". Histórico separa **link criado → WhatsApp aberto → envio confirmado**. Interface `ProvedorWhatsapp` pronta para a API oficial no futuro (`registrarStatusProvedor`). Usado na seleção (primeiro contato) e na admissão. |
| Modelos de mensagem | Tela *Administração → Modelos de mensagem*. Variáveis `{{nome}} {{funcao}} {{link}} {{prazo}} {{data}} {{clinica}} {{endereco}} {{obra}}`. O sistema recusa variável desconhecida e CPF escrito no texto. A mensagem leva só o primeiro nome e o link. |
| Link de admissão | Token aleatório individual; o banco guarda o **hash** (validação) e uma cópia **cifrada** (só para remontar o link nas mensagens). Prazo de 1 a 30 dias (padrão 7), revogar com motivo, reemitir (o anterior é cancelado). Validação no servidor a cada acesso. Link vencido, revogado ou de admissão encerrada mostra página clara para falar com o RH. |
| Documentos pelo celular | Página `/admissao/<link>`: aceite do aviso de privacidade, checklist por **função e tipo de contratação** (itens que o candidato envia), foto ou PDF. O celular reduz as fotos (lado maior 1600 px, JPEG 80%), envia em partes de 512 KB e, se a conexão cair, retoma só o que faltou. O servidor junta tudo num **único PDF**. Status por item: pendente → recebido/em análise → aprovado \| correção solicitada, com versões, responsável, data e motivo. A correção prepara a mensagem de WhatsApp. |
| Exame admissional | Clínica, endereço, data/hora e situação; mensagem de agendamento. Do resultado guarda-se **só o ASO** (apto/inapto, data, anexo opcional). |
| ASO restrito | Só RH e SST (e ADMIN) veem e abrem o ASO. Liderança, responsável técnico, instrutor e direção veem apenas **"apto para a função: sim/não"**. Regra aplicada no servidor (download nega com 403). |
| Contratação | RH confirma data de registro, matrícula, função, obra e liderança. Cria **ou vincula** um único funcionário (CPF único), move os documentos e o ASO para o dossiê, cria a alocação inicial, converte a conta do candidato em conta de colaborador (mesmo CPF e senha) e gera o cronograma (matrícula pela matriz) **uma única vez**. Trava de linha no banco + marca atômica: clique duplo, duas abas ou reenvio não duplicam nada. |
| Ligação com a seleção | Candidatura aprovada → botão "Iniciar admissão". Histórico da candidatura registra "Admissão iniciada" e "Contratado"; a ficha da admissão leva à candidatura. Admissão também pode ser aberta direto pelo RH (sem candidatura). |

## Situações da admissão

```
LINK_ENVIADO → DOCUMENTOS_EM_ENVIO → EM_CONFERENCIA → EXAME_AGENDADO → APTO → CONTRATADO
      ↑ correção solicitada ↲                              └→ INAPTO
qualquer situação aberta ───────────────────────────────────────────→ CANCELADA (links revogados)
```
As três primeiras mudam sozinhas conforme os envios e as conferências.

## Como testar (local)

```
npm run test:etapa2   # 56 verificações (com o servidor em http://localhost:3000 testa também link e envio em partes)
npm run test:etapa1 && npm run test:fluxo && npm run test:sst   # regressão: 47, 69, 59
npm run lint && npm run build
```
Passo a passo pela tela: *Seleção* → candidatura aprovada → **Iniciar admissão** → abrir no WhatsApp e "Já enviei" → no celular, abrir o link, aceitar o aviso e enviar fotos → *Admissões* → conferir (aprovar ou pedir correção) → agendar exame → registrar ASO → **Confirmar contratação**.

## Produção (pendente de autorização)

Script único: `db/producao/etapa-2.sql` (migrações 0014, 0015 e 0016 adaptadas ao schema `treinamento`: 6 tabelas novas com RLS, 5 modelos de mensagem, colunas novas em `documentos`, `colaboradores` e `itens_admissionais`). Nenhuma variável de ambiente nova; `APP_URL` precisa estar certo, porque é o endereço que vai no link.

## Pendências, validações e evoluções

- **RH validar:** o checklist de documentos (itens marcados por função e, agora, por tipo de contratação) e os textos dos 5 modelos de mensagem.
- **Jurídico:** o aviso de privacidade aceito no link (versão `2026-10`, a mesma do cadastro do colaborador).
- **Convite antigo** (*Obras e convites*): continua funcionando para cadastro direto do colaborador; o caminho recomendado para novas contratações passa a ser *Admissões*.
- **Evoluções registradas:** "em análise" como passo separado de "recebido"; dados para registro preenchidos em formulário (hoje são documento); retomar envio depois de fechar o navegador (hoje retoma enquanto a página está aberta); recontratação com vínculo novo (hoje vincula ao cadastro existente pelo CPF); API oficial do WhatsApp.
