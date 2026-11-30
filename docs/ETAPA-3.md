# Etapa 3 — Matriz, turmas, cronograma e portal do funcionário

Status: implementada e testada no ambiente local. **Não publicada e sem migração em produção** (aguardando autorização).

## O que entrou

| Área | Entregas |
|---|---|
| Cadastro de treinamentos | Novos campos: versão, carga prática, quando é exigido (antes de começar na obra / antes da atividade / pode ser depois), atividades que libera, pré-requisitos (códigos de curso) e fonte normativa com data da consulta (gravada ao salvar). Exemplo novo: **NR34-TQ — Segurança para trabalhos a quente (referência NR-34)**, pendente de validação SST. |
| Matriz em 3 níveis | Tela *Matriz de treinamentos*: linha "Todos os funcionários" na matriz padrão; na matriz da obra, linha "Todos os alocados na obra" (ex.: NR-34 exigida pela contratante) e linhas por função. Precedência: todos → função → obra (todas as funções) → obra + função. |
| Cronograma | Gerado na contratação a partir da data de registro (só uma vez). Respeita pré-requisitos, 8 h por dia (08–12 e 13–17), sem sábados, domingos e feriados nacionais; curso presencial de até 8 h fica num dia só. Tela *Colaborador → Cronograma*: data prevista, turma, presença, conclusão, prática e aprovação separadas; avisos de sobreposição, do que não fica pronto antes do **início previsto na obra** e do que está sem data. |
| Ajuste manual | Reagendar exige motivo e **bloqueia sobreposição**; cada mudança fica no histórico (de → para, motivo, quem). |
| Mudança da data de registro | "Ver impacto" lista o que muda de data; concluídos e itens em turma ficam como estão (evidências preservadas). Aplicar exige motivo e registra os reagendamentos. |
| Turmas | Menu *Turmas*: curso + versão, data/horário, local, instrutor, obra, vagas e instruções. Incluir participantes bloqueia choque de horário; a data da turma vira a data prevista. **Lista de presença em PDF** para assinatura, upload da lista assinada (foto ou PDF), presença e nota a partir do início da turma. Mensagem de WhatsApp para os participantes. |
| Prática antes do certificado | Presença não valida prática: o certificado continua exigindo o registro prático **APTO** feito por profissional autorizado (*Registro de práticas*). |
| Portal do funcionário | "Minha agenda de treinamentos" com data, local, instrutor e instruções da turma, além dos cursos, avaliações e certificados que já existiam. Acesso enviado pelo WhatsApp (botão na ficha: cria a conta pelo CPF, gera o link de senha de 48 h e prepara a mensagem). |

## Como testar (local)

```
npm run test:etapa3   # 35 verificações
npm run test:etapa1 && npm run test:etapa2 && npm run test:fluxo && npm run test:sst   # 47, 56, 69, 59
npm run lint && npm run build
```

## Produção (pendente de autorização)

Script único: `db/producao/etapa-3.sql` (0017 e 0018 adaptadas ao schema `treinamento` + o curso de exemplo NR34-TQ). Não muda nenhum dado existente: só acrescenta tabelas, colunas e o curso de exemplo. As matrículas atuais ficam sem data prevista até alguém clicar em "Sugerir datas".

## Fonte normativa consultada (30/11/2026)

- NR-34, item 34.5 (trabalho a quente) e Anexo I, item 4 — *Curso Básico de Segurança para Trabalhos a Quente*, carga mínima de 8 h (4 h módulo geral + 4 h por modalidade), na redação da Portaria MTE nº 1.897/2013 (gov.br). A NR-34 foi revisada em 2022 e é a norma da **indústria naval**: na Palla entra como exigência da contratante. **SST precisa conferir o texto vigente, a carga e a periodicidade** antes de usar.

## Pendências e evoluções

- **SST validar:** NR34-TQ (carga, periodicidade, aplicabilidade), etapa exigida e pré-requisitos dos demais cursos (hoje todos "antes de começar na obra").
- **Evoluções registradas:** calendário por obra e disponibilidade de recursos práticos (PTA, guindaste, instrutor); feriados estaduais/municipais; uma função remover um curso exigido no nível "todos" (hoje só acrescenta ou muda a classificação).
