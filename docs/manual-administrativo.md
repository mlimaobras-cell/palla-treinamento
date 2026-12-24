# Manual administrativo

Para RH, Segurança do Trabalho, instrutores, responsável técnico e gestores de obra.

## Perfis

| Perfil | O que faz |
|---|---|
| Administrador geral | Tudo, inclusive usuários e configurações |
| Recursos Humanos | Cadastra obras, gera links de cadastro, registra documentos, altera função e obra |
| Segurança do Trabalho | Matriz, cursos, conferência de documentos, autorizações, reavaliação e liberação de acesso |
| Instrutor | Registra atividades práticas e turmas presenciais |
| Responsável técnico | Aprova conteúdos, aprova capacitações, emite, reemite e cancela certificados |
| Gestor de obra | Vê a equipe da própria obra e libera o acesso, quando designado |

## 1. Cadastrar uma obra

**Obras e convites → Nova obra.** Informe código, nome, contratante, gestor, documentos extras exigidos pelo cliente e regras específicas da obra para a integração.

## 2. Convidar um futuro colaborador

**Obras e convites → Gerar link de cadastro.** Escolha função, obra e empresa. Copie o link e envie por WhatsApp ou e-mail. O link vale pelo número de dias escolhido e só pode ser usado uma vez.

Quando a pessoa se cadastra, a plataforma matricula automaticamente os cursos obrigatórios, internos e recomendados da função na obra.

## 3. Ajustar a matriz

**Matriz por função.** A grade mostra O (obrigatório), I (interno), R (recomendado) e C (condicional). Clique na função para editar.

- **Matriz padrão** vale para todas as obras.
- **Ajustes da obra** prevalecem sobre o padrão naquela obra.
- Cursos **condicionais** só entram na trilha quando a SST inclui, na ficha do colaborador, com a atividade que justifica.
- Depois de mudar a matriz, use **Reaplicar matriz** na ficha do colaborador para criar as novas matrículas.

## 4. Atividades práticas e turmas presenciais (instrutor)

**Atividades práticas.** A lista mostra quem está "Pendente de prática" e quem tem curso presencial (como NR-35).

1. Escolha o participante e o curso.
2. Informe data, duração, local, equipamento e o conteúdo executado.
3. Em curso presencial, informe também a nota da avaliação aplicada.
   Para a NR-35, imprima a prova em **Cursos › NR-35 › Banco de questões › Imprimir prova** (há uma versão com gabarito comentado). O roteiro da turma de 8 h e a ficha prática estão no Caderno do Instrutor NR-35.
4. Marque Apto ou Não apto e anexe evidências (lista de presença assinada, fotos).

O sistema recusa registro com data futura, carga menor que a do curso presencial e prática antes da teoria aprovada.

## 5. Aprovar capacitações (responsável técnico)

**Aprovações.** Cada cartão traz o checklist: conteúdo aprovado, carga horária definida, aulas concluídas, avaliação aprovada, prática registrada e instrutor qualificado. Só com todos os itens em verde aparece o botão **Aprovar e emitir certificado**. A aprovação fica registrada com o seu login.

## 6. Aprovar conteúdos (responsável técnico)

**Cursos → abrir o curso.** Revise o plano de ensino, as aulas e o banco de questões. Valide carga horária e reciclagem no texto oficial da norma (**Validar parâmetros legais**). O botão **Aprovar conteúdo** só funciona sem parâmetros "a validar". O projeto pedagógico vence em 2 anos (NR-1, Anexo II, 3.3).

## 7. Documentos e autorizações (SST)

Na ficha do colaborador:

- **Documentos:** abra o arquivo (o acesso fica registrado), confira e informe validade e aptidões do ASO.
- **Autorizações formais:** conceda depois da capacitação integral e do ASO conferido. A autorização é separada do certificado e pode ser revogada.

## 8. Liberação de acesso à obra

O semáforo é calculado automaticamente:

- **Verde:** tudo conferido. Ainda assim, só libera com **Aprovar acesso à obra**.
- **Amarelo:** há algo aguardando conclusão ou conferência.
- **Vermelho:** falta requisito ou algo venceu.

Se um colaborador já liberado ficar amarelo ou vermelho (certificado vencido, ASO vencido), o painel mostra um alerta para revisão.

## 9. Certificados

**Certificados.** Baixe o PDF, filtre por obra, função, curso e período. Em **Retificar**:

- **Reemitir** gera novo número; o anterior fica "Substituído" e a verificação pública aponta para o novo.
- **Cancelar** invalida o certificado e devolve a matrícula para aprovação.

## 9.1 Emitir certificados (treinamento dado fora do Portal)

Menu **Certificação → Emitir certificados** (administrador, SST e responsável técnico). Serve para treinamento que já foi dado fora do Portal. Não pede aulas nem prova on-line, mas **o certificado só sai com o registro do treinamento realmente dado e o comprovante anexado**.

**Antes do treinamento:** se precisar, desmarque "Certificado", marque "Avaliação para impressão" (e "Gabarito") e imprima a prova já com o nome. Isso não emite certificado.

**Depois do treinamento:**

1. Escolha o colaborador.
2. Marque os cursos (a lista avisa quando ele já tem certificado válido; emitir de novo deixa o anterior como "Substituído").
3. Registre o treinamento dado:
   - instrutor que ministrou, início, conclusão, local e como foi dado (presencial, semipresencial ou a distância);
   - carga horária dada em cada curso;
   - nota, se houve avaliação (opcional);
   - comprovante: **lista de presença assinada** ou **avaliação assinada**, em foto ou PDF (até 4 MB no total).
4. Marque os documentos: certificado de cada curso, avaliação para impressão, gabarito, carta de anuência à contratante e certificado de proficiência do instrutor.
5. Clique em **Emitir e gerar documentos**: abre a tela com o PDF completo e um botão para cada documento.

O sistema recusa: conclusão com data futura, carga menor que a do curso, horas que não cabem no período, nota abaixo da mínima do curso e emissão sem instrutor, local ou comprovante.

**Onde fica o registro:** o comprovante vai para **Documentos** na ficha do colaborador, como "A conferir". O próprio colaborador não o vê, porque a lista de presença traz dados de outras pessoas. A auditoria guarda datas, carga, local, instrutor e o código (hash) do arquivo.

**Carta de anuência:** só inclui curso com certificado válido, emitido agora ou antes. O instrutor só é citado quando consta em todos os certificados da carta.

**Instrutores** são cadastrados em **PGR, PCMSO e termos → Quem assina**, com "Assina como: Instrutor de treinamentos" (qualificação = formação; cargo = qualificação como instrutor; registro opcional). A carta de anuência e a proficiência saem com a assinatura do **Responsável pela organização** cadastrado no mesmo lugar.

## 10. Reprovação

Após o número máximo de tentativas, o curso fica "Reprovado". A SST ou o responsável técnico libera nova avaliação na ficha do colaborador, informando o reforço realizado.

## 11. Afastamentos

Na ficha do colaborador, registre **Afastado desde**. Retorno após mais de 180 dias gera pendência de treinamento eventual (NR-1, 1.7.1.2.3).

## 12. Auditoria

**Auditoria** lista login, cadastro, matrículas, avaliações, práticas, emissões, cancelamentos, conferências, liberações e acessos a documentos.
