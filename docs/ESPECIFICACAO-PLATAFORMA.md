# PROMPT — Plataforma Única Grupo Palla (v2)

> Como usar: salve este texto no repositório como `docs/ESPECIFICACAO-PLATAFORMA.md` e cole no agente apenas o bloco "PROMPT DE EXECUÇÃO" (no final), indicando a etapa. Assim o agente consulta a especificação completa em toda sessão, sem depender de um prompt gigante colado no chat.

---

## 0. PAPEL, CONTEXTO E REGRAS DE TRABALHO

Atue como arquiteto de software e desenvolvedor sênior no projeto existente do Grupo Palla.

**Contexto do negócio**
- A Palla Construções (CNPJ 92.525.393/0001-75) faz montagem de estruturas metálicas em obras de clientes industriais, com 20 a 50 funcionários, a maioria em campo e acessando pelo celular, muitas vezes com sinal fraco.
- O Grupo Palla inclui outras empresas, como a Palla Soluções Metálicas. O sistema precisa aceitar mais de uma empresa, mas os certificados são emitidos em nome da Palla Construções, a menos que se configure outra coisa.
- Clientes como a Coca-Cola FEMSA fazem auditorias de SST. A plataforma precisa responder rápido a perguntas como "este funcionário está apto para esta atividade nesta obra?", com evidências.

**Situação atual**
- Hoje existem apps separados: Painel Grupo Palla (palla-treinamento), Palla Certificados, Verificar Certificado e Palla Construções Admissão. Já foi decidido que o **Painel (palla-treinamento) é a base oficial**: ele absorve os outros apps e passa a ter **um único login** e visual renovado.
- Stack definida: React + TypeScript + Tailwind CSS, Supabase (Postgres, Auth, Storage) e Netlify (hospedagem e funções), com código no GitHub.
- Há certificados emitidos e em uso nas obras. Esses dados e os links/QR de verificação já distribuídos precisam continuar funcionando.
- Há pastas de funcionários no notebook do RH que vão ser importadas.

**Regras de trabalho (valem para todas as etapas)**
1. Trabalhe **uma etapa por vez**. Ao fim de cada etapa, pare e apresente o relatório (item 9). Só avance com minha aprovação.
2. Peça aprovação antes de qualquer alteração destrutiva, migração no banco de produção, mudança de política de acesso em produção ou publicação em produção. Teste em ambiente local, branch do Supabase ou deploy de preview da Netlify.
3. Reaproveite o que existe. Não crie um segundo módulo para algo que já existe: unifique.
4. Segurança no servidor: toda permissão é aplicada no banco (RLS do Supabase) e no Storage. Esconder um botão na interface não conta como controle de acesso. A chave `service_role` só pode ser usada em funções de servidor, nunca no front-end.
5. Use apenas dados fictícios em testes, previews, seeds e prints.
6. Não exponha segredos. Documente as variáveis de ambiente em `.env.example` e em `docs/`.
7. Proporcionalidade: a empresa é pequena. Prefira soluções simples e configuráveis a motores complexos. Quando uma exigência deste documento for cara de implementar, proponha uma versão simples para a etapa atual e registre a versão completa como evolução.
8. Exigências normativas (NRs, validades, cargas horárias): os cadastros de exemplo ficam marcados como **"pendente de validação SST"**. Quando citar uma NR, confira o texto oficial vigente e registre a fonte e a data da consulta. Não invente requisitos.

---

## 1. DIAGNÓSTICO (ETAPA 0 — sem alterar código)

- Leia AGENTS.md, CLAUDE.md, README e a estrutura do repositório. Identifique framework, rotas, autenticação, tabelas, políticas RLS, buckets, funções (Netlify/Supabase), configuração da Netlify e fluxo de deploy.
- Mapeie os apps legados (Certificados, Verificar Certificado, Admissão): onde estão, quais dados têm e quais URLs públicas estão em uso, sobretudo links e QR codes de verificação de certificados já impressos.
- Entregue:
  1. Inventário do que existe, com tabelas, telas e permissões.
  2. Lacunas em relação a esta especificação.
  3. **Proposta de modelo de dados** (item 2), com o que se reaproveita e o que se cria.
  4. Plano de migração dos dados legados e de importação das pastas do notebook.
  5. Riscos e decisões que dependem de mim (item 10).
  6. Ordem de implementação confirmada.
- **Pare aqui e aguarde aprovação.**

---

## 2. MODELO DE DADOS DE REFERÊNCIA

Ajuste à estrutura existente, mantendo estes conceitos:

- **Organização:** empresa → unidade → obra (com cliente, cidade, status, datas). Equipe opcional.
- **Pessoa:** um cadastro único por CPF. A mesma pessoa pode ser candidata e depois funcionária. **Candidatura** e **Funcionário (vínculo)** são registros ligados à pessoa. A recontratação cria um novo vínculo sem duplicar a pessoa.
- **Alocação:** funcionário ↔ obra/equipe, com data de início e de fim, função e líder responsável. O acesso da liderança é calculado pelas alocações **vigentes**, e o histórico de transferências fica preservado.
- **Função** e **Atividade** (por exemplo, trabalho em altura, operação de PTA, içamento, trabalho a quente).
- **Treinamento** (com código e versão) → **Turma/Sessão** (data, local, instrutor) → **Participação** (presença, nota, prática validada) → **Certificado**.
- **Matriz de treinamento** em três níveis: **todos os funcionários**, **por função** e **por obra**. Por exemplo, NR-34 por função (soldador) e por obra (todos alocados na FEMSA RS).
- **Documento** (módulo único, item 7): categoria, escopo (empresa, unidade, obra ou funcionário), versões, arquivos, status e datas. Certificados assinados, documentos admissionais, ASO, PGR e PCMSO são categorias desse mesmo módulo.
- **Mensagem:** modelos e envios (link criado → WhatsApp aberto → envio confirmado).
- **Alerta:** regra, janela, responsável e situação.
- **Auditoria:** quem, o quê, quando, de onde (registros imutáveis).
- **Perfis e escopos:** papel + escopo (empresa, obra, categoria documental) + ações permitidas.

**Máquinas de estado** (documente cada uma e use os mesmos nomes na interface):
- Candidatura: rascunho → enviada → em avaliação → aprovada para admissão | reprovada | banco de talentos | desistente.
- Admissão: link enviado → documentos em envio → em conferência → exame agendado → apto/inapto → contratado | cancelada.
- Item documental: pendente → recebido → em análise → aprovado | correção solicitada.
- Certificado: emitido → aguardando assinatura → assinado em conferência → validado → vencido | substituído | cancelado.
- Documento com revisão: rascunho → em revisão → vigente → obsoleto.

---

## 3. PORTAL DO CANDIDATO — "Trabalhe na Palla" (ETAPA 1)

- Página pública, pensada para celular, com identidade visual do Grupo Palla.
- Acesso para retomar a candidatura: use o método decidido no item 10. Padrão sugerido: link mágico por e-mail, com o RH podendo reenviar um link individual pelo WhatsApp. O WhatsApp é o canal operacional de comunicação.
- **LGPD:** antes do envio, mostre um aviso de privacidade e registre o aceite (versão do texto, data e hora). Na candidatura, peça só o necessário à seleção: nome, telefone, cidade, função pretendida, experiência, disponibilidade e qualificações. Nada de documentos pessoais nessa fase.
- Salvar rascunho, consultar o andamento e ver o histórico de mudanças de situação.
- **Questionários** editáveis e versionados por função, configurados pelo RH sem mexer no código (perguntas, opções, peso, critérios eliminatórios). Comece com exemplos para montador, soldador, ajudante, encarregado, operador de PTA e sinaleiro/rigger, marcados como "exemplo – revisar".
- Registre a versão do questionário que cada candidato respondeu. A nota automática é só apoio: a decisão é do RH e fica registrada com o nome do responsável.
- **Painel de seleção do RH:** lista com filtros (função, cidade, situação, nota) e ficha do candidato com respostas, histórico e ações.
- Retenção: candidatos não contratados ficam no banco de talentos por um prazo configurável e depois são anonimizados ou excluídos.

**Aceite da etapa 1:** um candidato fictício se cadastra pelo celular, salva rascunho, retoma, envia e responde ao questionário v1. O RH altera o questionário para a v2 e a candidatura antiga continua mostrando a v1. Um candidato não consegue abrir a candidatura de outro (teste via API, não só pela tela).

---

## 4. ADMISSÃO E WHATSAPP (ETAPA 2)

**Mecanismo de WhatsApp (reutilizável em todo o sistema)**
- Primeira versão: botão que abre o `wa.me` com o número normalizado (+55) e a mensagem pronta. O responsável confirma no próprio sistema que enviou.
- Diferencie no histórico: link criado, WhatsApp aberto e envio confirmado. Deixe uma interface preparada para uma integração oficial futura (WhatsApp Business API) usar os status do provedor.
- Modelos de mensagem editáveis, com variáveis (nome, função, link, prazo).
- **Nenhum dado pessoal ou documento vai na mensagem**, só o link para o portal protegido.

**Link de admissão**
- Token individual, aleatório e de uso exclusivo, com prazo configurável, possibilidade de revogar e reemitir, e validação no servidor a cada acesso. Link vencido ou revogado mostra uma página clara com orientação para contatar o RH.

**Documentos admissionais**
- Checklist configurável por tipo de contratação e função. Ponto de partida, a validar pelo RH: documento de identificação, CPF, comprovante de endereço, dados para registro e comprovantes profissionais da função.
- Envio de PDF ou fotos pelo celular. **Converta as fotos em PDF** (várias fotos viram um documento), comprima imagens grandes e permita retomar o envio se a conexão cair.
- Status por item, com responsável, data, motivo da devolução e histórico de versões. A correção solicitada gera uma mensagem de WhatsApp a partir de um modelo.

**Exame admissional**
- Registro de clínica, data, horário e situação. Resumo administrativo para o agendamento.
- Guarde **apenas o ASO** (apto/inapto e data). Laudos e exames complementares não entram no sistema. O ASO fica em categoria restrita (RH e SST). A liderança vê apenas "apto para a função: sim/não".

**Contratação**
- O RH confirma a data efetiva de registro, a matrícula, a função, a obra e a liderança. Isso cria (ou vincula) **um único** vínculo de funcionário e a alocação inicial, e dispara a geração do cronograma **uma única vez**, mesmo com clique duplo ou reenvio (operação idempotente).
- O histórico da seleção fica ligado ao funcionário.

**Aceite da etapa 2:** fluxo completo com candidato fictício até "contratado"; link vencido, revogado e reemitido; correção de documento; foto convertida em PDF; contratação confirmada duas vezes gerando um único funcionário e um único cronograma; liderança sem acesso ao ASO.

---

## 5. TREINAMENTOS E PORTAL DO FUNCIONÁRIO (ETAPA 3)

**Cadastro de treinamentos**
- Código, versão, conteúdo programático, carga horária teórica e prática, modalidade, pré-requisitos, regra de avaliação, instrutor e responsável técnico, periodicidade, validade, etapa em que é exigido e atividades que libera.
- Exemplos iniciais (pendentes de validação SST): integração Palla, integração por obra/cliente, NR-06, NR-12 (PTA), NR-18, NR-34, NR-35, operador de PTA, operador de mini-grua e sinaleiro/rigger.
- Regras e referências normativas versionadas, com fonte e data da consulta.

**Matriz e cronograma**
- Matriz em três níveis (todos, função, obra), editável por SST/treinamentos.
- O cronograma é gerado a partir da data de registro e da matriz aplicável, respeitando pré-requisitos, carga horária diária, jornada e feriados cadastrados.
- **Versão desta etapa:** o sistema sugere as datas, sinaliza sobreposição e o que não fica pronto antes do início da atividade, e o RH/SST ajusta manualmente. Calendário por obra e disponibilidade de recursos práticos (PTA, guindaste, instrutor) ficam como evolução, salvo decisão contrária.
- Reagendamento com motivo. Se a data de registro mudar, mostre o impacto no que está pendente e preserve as evidências do que já foi concluído.
- Diferencie: data prevista, presença, conclusão, aprovação e validação da prática. Nos cursos com prática obrigatória, exija o registro da prática por profissional autorizado antes de emitir o certificado.
- Lista de presença da turma em PDF, para assinatura, e upload da lista assinada como evidência.

**Portal do funcionário**
- Acesso enviado pelo WhatsApp. O funcionário vê os treinamentos atribuídos, prazos, materiais, avaliações, instruções para a parte presencial e os próprios certificados e carteirinhas.
- **Não é uma plataforma de EAD:** materiais e avaliações simples bastam. O foco é controle, evidência e emissão.

**Aceite da etapa 3:** funcionário fictício (soldador alocado na FEMSA RS) recebe a matriz correta (todos + soldador + obra, incluindo NR-34); sobreposição é bloqueada; curso com prática pendente não emite certificado; mudança da data de registro mostra o impacto.

---

## 6. CERTIFICADOS, CARTEIRINHAS E VENCIMENTOS (ETAPA 4)

- Certificado em PDF com a identidade do Grupo Palla, emitido em nome da Palla Construções: número único sequencial, funcionário (nome e CPF parcialmente mascarado), curso e versão, carga horária, modalidade, datas efetivas, local, conteúdo programático, instrutor e responsável técnico com qualificação, campos de assinatura e validade. Confira no texto vigente da NR-1 e das NRs específicas os itens obrigatórios do certificado e registre a fonte.
- **QR code e página pública de verificação:** confirma autenticidade, situação (válido, vencido, cancelado) e validade, sem expor dados pessoais além do necessário. **Mantenha funcionando as URLs de verificação dos certificados legados.**
- Fluxo de assinatura: gerar → imprimir ou enviar → anexar o PDF assinado → conferência → validado. Original, versões, datas e responsáveis ficam preservados. Deixe preparado para assinatura eletrônica futura.
- Reemissão e cancelamento com motivo e auditoria. O certificado substituído continua consultável como "substituído".
- Regras de validade por treinamento ou tipo de documento, com a data de referência do cálculo configurável (conclusão, emissão etc.).
- **Alertas:** janelas configuráveis (sugestão: 30, 15 e 7 dias antes e no dia do vencimento), sem duplicar alertas na mesma janela. Rotina diária agendada (Netlify Scheduled Functions ou pg_cron), alertas no painel e por e-mail ao responsável, e atalho para avisar pelo WhatsApp.
- Renovação: o histórico fica e a nova versão vira a vigente.
- Carteirinha de treinamentos e crachá funcional em PDF, com foto, QR de verificação e só as informações adequadas a cada finalidade (o crachá não mostra dados sensíveis).

---

## 7. CENTRAL DE DOCUMENTOS DA PALLA E DE SST (ETAPA 4)

> **Princípio:** este é o **mesmo módulo de documentos** usado na admissão e nos certificados. Não crie um segundo sistema de arquivos.

- Menu "Documentos da Palla": cadastrar, enviar, visualizar e baixar, no computador e no celular.
- Categorias iniciais: PGR, PCMSO e outros documentos de SST (por exemplo, APR, PT, plano de rigging, ART, laudos de equipamentos, manuais). O administrador pode criar categorias e definir, para cada uma, a sensibilidade e os perfis com acesso.
- Escopo de cada documento: empresa, unidade, obra ou funcionário. PGR e PCMSO aparecem na empresa, unidade ou obra a que se aplicam. Documentos individuais aparecem na ficha do funcionário, conforme as permissões.
- Campos: título, categoria, escopo, setor responsável, data de emissão, revisão, situação, próxima revisão e vencimento (**campos distintos**), observações, PDF principal e anexos complementares.
- Ações por perfil: Adicionar, Visualizar, Baixar, Enviar nova revisão, Aprovar revisão, Anexar versão assinada e Registrar conferência.
- Revisões: as versões anteriores ficam preservadas. A vigente continua disponível enquanto a nova está em revisão. Depois da aprovação, a nova fica destacada como vigente e a anterior passa a obsoleta, com registro de quem alterou, quem aprovou e quando. A aprovação deve ser feita por pessoa diferente de quem enviou, quando configurado.
- Integração com os alertas (item 6), com pendências por obra e por responsável.
- Liderança: aba "Documentos da Obra" com os documentos **vigentes** que o perfil pode consultar. A permissão vale também na abertura e no download (URL assinada de curta duração, gerada no servidor a cada acesso). Documentos médicos individuais ficam fora dessa aba.
- Compartilhamento pelo WhatsApp: link interno para o documento ou para a área da obra. Ao abrir, o sistema exige login e confere acesso à obra e à categoria. **Não use links públicos permanentes do Storage.**
- Downloads e visualizações de categorias sensíveis ficam registrados na auditoria.

**Aceite da Central:** cadastrar PGR e PCMSO fictícios pela interface; publicar uma nova revisão de um deles (a vigente continua visível durante a revisão); aprovar; conferir histórico e alertas; o encarregado autorizado vê a versão vigente da sua obra; o encarregado de outra obra recebe negação, inclusive ao abrir o link compartilhado e ao tentar baixar o arquivo direto pela API.

---

## 8. PORTAL DA LIDERANÇA E PERFIS (ETAPA 4)

- Acesso autenticado. A direção vê toda a Palla. Líderes e encarregados veem, por padrão, os funcionários com **alocação vigente** nas suas obras ou equipes. A ampliação de escopo é feita por autorização administrativa registrada, com data de validade.
- Lista com filtros: nome, matrícula, obra, função, situação cadastral e treinamentos vencidos ou a vencer.
- Ficha do funcionário: documentos operacionais autorizados, certificados assinados, histórico de treinamentos, carteirinhas, crachá e **indicador de aptidão por atividade** (atende / pendente / vencido, com a lista do que falta).
- Visão "pronto para auditoria" por obra: quadro de funcionários alocados × requisitos da matriz, exportável em PDF ou planilha, com acesso aos certificados.
- Perfis mínimos: candidato, funcionário, RH, SST/treinamentos, instrutor, líder/encarregado, direção e administrador. Controle por perfil, obra, categoria documental e ação.
- O primeiro administrador é MarioSergio@Palla.ind.br.

---

## 9. IMPLEMENTAÇÃO, TESTES E RELATÓRIO

- Migrações SQL versionadas, compatíveis com os dados existentes e reversíveis quando possível.
- Storage privado e URLs assinadas de curta duração geradas no servidor.
- Auditoria de acesso a documentos sensíveis, alterações de permissão, validações, emissões, reemissões e cancelamentos.
- **Testes automatizados das políticas RLS** para cada perfil (permitido e negado), além dos testes de fluxo.
- Build, lint e testes rodando antes de cada entrega. Deploy de preview para eu validar no celular.
- **Relatório ao fim de cada etapa:** o que foi implementado; como testar (passo a passo e link do preview); resultado dos testes; o que depende de configuração externa, validação do RH/SST ou da minha aprovação; migrações pendentes para produção; documentação atualizada.

**Etapas**
- 0. Diagnóstico e plano (sem alterar código).
- 1. Base unificada: login único, perfis, organização (empresa, unidade, obra), migração dos apps legados, candidatura, questionários e painel de seleção.
- 2. WhatsApp, admissão, ASO e contratação.
- 3. Matriz de treinamento, turmas, cronograma e portal do funcionário.
- 4. Certificados e verificação, Central de Documentos, alertas, carteirinhas e portal da liderança.
- 5. Importação das pastas do notebook (com relatório de conferência) e evoluções registradas.

**Teste final de ponta a ponta:** candidato fictício → seleção → admissão → contratação → cronograma → treinamento com prática → certificado → PDF assinado validado → consulta pelo encarregado da obra → verificação pública pelo QR. Inclui os casos negativos: link vencido ou revogado, candidato abrindo outro cadastro, líder abrindo outra obra, sobreposição de horários, prática pendente, contratação repetida, renovação documental e revisão de PGR.

---

## 10. DECISÕES QUE DEPENDEM DE MIM

Liste estas decisões no diagnóstico com recomendação e prós e contras, e não decida sozinho:
1. Método de acesso de candidatos e funcionários sem e-mail: link mágico por e-mail, código por SMS/WhatsApp (custo de provedor) ou link individual enviado pelo RH.
2. Prazo de retenção de candidatos não contratados.
3. Quem é o responsável técnico pelos treinamentos e quem assina os certificados.
4. Assinatura: física escaneada agora e eletrônica (por exemplo, gov.br) depois?
5. Nível de automação do cronograma nesta fase.
6. Se e quando contratar a API oficial do WhatsApp.

---

## PROMPT DE EXECUÇÃO (cole no agente)

```
Leia docs/ESPECIFICACAO-PLATAFORMA.md por completo, além de AGENTS.md, CLAUDE.md e README.
Execute somente a ETAPA [0 | 1 | 2 | 3 | 4 | 5] da especificação, seguindo as regras de trabalho do item 0.
Ao terminar, rode build e testes, entregue o relatório do item 9 e pare para minha aprovação.
Não publique em produção nem aplique migrações em produção sem minha autorização explícita.
```
