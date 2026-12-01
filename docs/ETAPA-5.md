# Etapa 5 — Importação das pastas do notebook, evoluções registradas e teste final

## 1. Conferência das pastas × plataforma

**Origem:** `OneDrive\ARQUIVO\01_EMPRESAS\PALLA CONSTRUCOES\Obras\Super JK - Racional\Postagem de Funcionários - Racional\- Pastinha Funcionários`
(25 pastinhas "NN - NOME", subpastas 1 a 8). Conferido em 30/11/2026 contra a produção (`treinamento.documentos.hash_arquivo`).

**Método:** `scripts/conferir-pastas.py` classifica cada arquivo com as mesmas regras do importador
(`app/admin/importar/importador.tsx`), calcula o SHA-256 e procura o hash na plataforma. Nada é enviado nem alterado.
A planilha de conferência (resumo por funcionário e uma linha por arquivo) fica num artefato Sheets.

| Situação | Arquivos |
| --- | ---: |
| Já na plataforma (hash igual) | 209 (correspondem aos 208 documentos importados; um arquivo aparece em duas subpastas) |
| **Falta importar: certificados / OS / anuências / avaliações** (subpasta 4) | **113** |
| **Falta importar: exames / ASO** (subpasta 5) | **4** |
| Documentos pessoais e de contratação (subpastas 1 e 3) — desligados por padrão no importador | 467 (+1 duplicado na própria pasta) |
| Ignorados — Word e outros formatos (modelos, rascunhos) | 306 |
| Ignorados — subpasta 2, modelos para imprimir | 197 |
| Ignorados — subpasta 6, ponto e holerite | 117 |
| Ignorados — subpasta 7, atestados (saúde, fora do escopo) | 18 |
| Ignorados — fora das categorias | 29 |
| Ignorados — pastas "antigos/superados" | 7 |
| **Total** | **1.468** |

- **Nenhum documento da plataforma ficou sem arquivo correspondente** nas pastas (0 de 208).
- Dos 117 que faltam, 116 já estavam nas pastas antes da importação de 30/11 (22:28–22:47); só 1 é posterior.
  A plataforma não guarda por que esses arquivos não foram enviados naquela rodada (seleção na tela ou envio interrompido).
- **ALESSANDRO ALEX DE OLIVEIRA** tem pasta, mas não está cadastrado na plataforma (só tem documentos pessoais e ignorados).
- **ANTONIO FRANCISCO SILVA DOS SANTOS** (4 certificados) e **SEBASTIAO BATISTA DO NASCIMENTO FILHO** (1) estão cadastrados e ainda sem nenhum documento.
- **Mario Sergio Barbosa Lima** está cadastrado sem pasta (4 documentos lançados à mão, sem hash).

**Como completar (escrita em produção — depende de autorização):** rodar de novo *Admin → Importar pastas* com a mesma
pasta. O importador envia os arquivos selecionados e o servidor descarta pelo hash os 208 que já existem para o
funcionário (aparecem como "duplicado"); só os 117 que faltam viram documentos novos. Os documentos pessoais
continuam desligados, a não ser que o RH marque a opção. Tudo entra como "pendente de conferência".

## 2. Teste final de ponta a ponta

`npm run test:final` (`scripts/teste-final.ts`, dados fictícios, apaga o que cria): candidato → seleção → admissão
pelo link → ASO → contratação → cronograma → turma presencial NR-35 com presença, lista assinada e prática →
certificado → via assinada validada → quadro do encarregado da obra → verificação pública (`/verificar/<código>`).
Casos negativos: link vencido e revogado, outro candidato abrindo o cadastro, encarregado de outra obra (serviço e
API 403), sobreposição de horários, prática pendente, instrutor aprovando, quem anexou conferindo a própria via,
contratação repetida (simultânea e reenviada), renovação sem duplicar e revisão de PGR (vigente visível durante a
revisão, aprovação por outra pessoa, anterior obsoleta). **35/35.**

## 3. Correção feita nesta etapa

- Relato anônimo (canal psicossocial): o dia guardado era o de UTC; entre 21h e 24h de Brasília o relato caía no dia
  (e, na virada, no mês) seguinte e saía do painel do mês. Agora guarda o dia de Brasília, mantendo o horário fixo
  (sem hora real) que protege o anonimato. O teste do módulo SST também passou a usar o mês de Brasília.

## 4. Evoluções registradas (consolidado das etapas 1 a 5)

**Seleção e admissão**
- Retenção configurável de candidatos não contratados (no piloto nada é apagado automaticamente).
- "Em análise" como passo separado de "recebido"; dados para registro em formulário (hoje são documento).
- Retomar envio de fotos depois de fechar o navegador (hoje retoma com a página aberta).
- Recontratação com vínculo novo (hoje vincula ao cadastro existente pelo CPF).
- API oficial do WhatsApp (hoje wa.me, sem custo).

**Treinamento e cronograma**
- Calendário por obra e disponibilidade de recursos práticos (PTA, guindaste, instrutor).
- Feriados estaduais e municipais (hoje só nacionais).
- Função que remove um curso exigido no nível "todos" (hoje só acrescenta ou muda a classificação).

**Certificados e documentos**
- Assinatura eletrônica (gov.br) no lugar da via manuscrita escaneada.
- Carteirinha com foto guardada no cadastro.
- PGR/PCMSO estruturados no módulo SST gerando o PDF que a Central guarda como versão vigente.

**Importação**
- Guardar cada rodada do importador (quem, quando, selecionados, enviados, falhas) para a conferência não depender de
  comparar hashes depois.
- Importar também as pastas de outras obras com o mesmo padrão e um "modo conferência" na própria tela.

## 5. Pendências que dependem de terceiros ou de autorização

- Autorizar a importação dos 117 arquivos que faltam (ou fazê-la pela tela) e decidir sobre os documentos pessoais.
- Cadastrar ALESSANDRO ALEX DE OLIVEIRA, se ele segue na equipe.
- `ROTINA_SECRET` no Netlify (alertas diários) e, opcionalmente, `RESEND_API_KEY` / `EMAIL_REMETENTE`.
- Criar o administrador MarioSergio@Palla.ind.br em *Equipe e perfis*.
- Validação SST da NR34-TQ; revisão do RH dos questionários e modelos de mensagem; revisão jurídica do aviso de privacidade.
- PR #2 (corrige-munck) continua aberto.

Não há migração de banco nesta etapa.
