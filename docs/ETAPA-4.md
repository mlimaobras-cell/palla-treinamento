# Etapa 4 — Certificados, Central de Documentos, alertas, carteirinha e portal da liderança

Status: implementada e testada no ambiente local. **Não publicada e sem migração em produção** (aguardando autorização).

## O que entrou

| Área | Entregas |
|---|---|
| Certificado | Já tinha número sequencial, QR, verificação pública (inclusive códigos antigos), cancelamento e reemissão com motivo. Agora: **versão do treinamento** no PDF; bloco de assinaturas para **assinatura manuscrita** (trabalhador, instrutor, responsável técnico); **validade contada a partir da conclusão ou da emissão** (configurável por curso). |
| Via assinada | Emitir → imprimir → colher assinaturas → **anexar a via assinada** (foto ou PDF) → **conferência por outra pessoa** → validado (ou devolvido com motivo). Cada via é uma versão no módulo de documentos. A verificação pública mostra "assinada e conferida em …". Preparado para assinatura eletrônica futura. |
| Renovação | Botão "Renovar" no treinamento vencido ou a vencer (60 dias): nova matrícula; o certificado anterior fica no histórico e continua valendo até a nova conclusão. |
| Central de Documentos | Menu *Documentos da Palla* — o **mesmo módulo** de documentos (tipo CENTRAL). Categorias iniciais: PGR, PCMSO, APR, PT, plano de rigging, ART, laudos, manuais, outros de SST. O administrador cria categorias e define perfis com acesso, sensibilidade e se a aprovação exige outra pessoa. Escopo: empresa, unidade, obra ou funcionário. Campos: título, categoria, escopo, setor, emissão, revisão, situação, **próxima revisão e vencimento (distintos)**, observações, PDF principal e anexos. |
| Revisões | Nova revisão entra "em revisão" com a vigente ainda disponível; aprovada, vira vigente e a anterior fica obsoleta (quem enviou, quem aprovou, quando). Devolução com motivo. Anexo complementar, versão assinada e registro de conferência. |
| Acesso | Checado no servidor na lista, no link compartilhado e no download: categoria (perfil) + escopo (obras da liderança) + situação (liderança só vê a **vigente** das suas obras). Download por **URL assinada de 60 s** gerada a cada acesso (Supabase Storage). Compartilhar no WhatsApp manda só o link interno, que exige login. Toda abertura fica na auditoria. |
| Alertas | Janelas configuráveis (padrão 30, 15, 7 dias e no dia), **um alerta por prazo e janela, sem duplicar**. Fontes: treinamentos, ASO, documentos, Central (vencimento e próxima revisão), PGR/PCMSO, experiência, prazos manuais. Painel em *Prazos e alertas* com "Resolvido" e "Avisar no WhatsApp"; resumo por e-mail aos responsáveis (administração, RH, SST e gestor da obra). Rotina diária: função agendada do Netlify (06:10). |
| Carteirinha | *Colaborador → Carteirinha de treinamentos*: cartão CR80 horizontal com foto (escolhida na hora, não fica salva), nome, função, matrícula, treinamentos válidos e QR da verificação. Sem CPF e sem dados de saúde. Salva em PDF pela impressão. |
| Liderança | *Colaboradores*: filtros por nome **ou matrícula**, situação cadastral e treinamentos vencidos / a vencer. Ficha: **aptidão por atividade** (atende / pendente / vencido, com o que falta). *Pronto para auditoria*: quadro por obra dos funcionários alocados × requisitos da matriz, com link para cada certificado, **exportável em PDF e planilha (CSV)**. |

## Fonte normativa consultada (30/11/2026)

- NR-1, item 1.7.1.1 — o certificado deve conter nome e assinatura do trabalhador, conteúdo programático, carga horária, data, local, nome e qualificação dos instrutores e assinatura do responsável técnico. Texto vigente em gov.br (NR-01 atualizada 2025). O PDF atende aos itens; as assinaturas são manuscritas (decisão do responsável).

## Como testar (local)

```
npm run test:etapa4   # 37 verificações
npm run test:etapa1 && npm run test:etapa2 && npm run test:etapa3 && npm run test:fluxo && npm run test:sst   # 47, 56, 35, 69, 59
npm run lint && npm run build
```

## Produção (pendente de autorização)

- Script único: `db/producao/etapa-4.sql` (0019 e 0020). Só acrescenta tabelas, colunas e categorias; os certificados existentes ficam "aguardando assinatura".
- **Configuração externa (Netlify):** `ROTINA_SECRET` (obrigatória para a rotina diária). Opcional: `RESEND_API_KEY` e `EMAIL_REMETENTE` para os e-mails; sem elas os alertas ficam só no painel.
- Primeiro administrador da especificação: **MarioSergio@Palla.ind.br** — hoje o administrador em produção é outro e-mail; criar pela tela *Equipe e perfis* (o sistema não grava senha por script).

## Evoluções registradas

- Assinatura eletrônica (gov.br) no lugar da manuscrita.
- Carteirinha com foto guardada no cadastro (hoje a foto é escolhida na hora da impressão, como no crachá).
- PGR/PCMSO estruturados (módulo SST) e PDF na Central convivem: o estruturado gera o documento; a Central guarda a versão assinada/vigente.
