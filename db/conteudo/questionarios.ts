// Questionários de EXEMPLO para a seleção. Marcados "exemplo – revisar": o RH ajusta perguntas, pesos e
// critérios eliminatórios pela tela (Seleção → Questionários) e publica uma nova versão.
import type { Pergunta } from "../schema";

type Op = [texto: string, pontos: number, elimina?: boolean];
let seq = 0;
const p = (texto: string, tipo: Pergunta["tipo"], opcoes: Op[] = [], peso = 1, obrigatoria = true): Pergunta => {
  const id = `p${++seq}`;
  return { id, texto, tipo, obrigatoria, peso, opcoes: opcoes.map(([t, pontos, elimina], i) => ({ id: `${id}o${i + 1}`, texto: t, pontos, elimina: !!elimina })) };
};
const reset = () => { seq = 0; };

const anosExperiencia = (oque: string) => p(`Quanto tempo de experiência você tem ${oque}?`, "UNICA", [
  ["Nenhuma", 0], ["Menos de 1 ano", 1], ["De 1 a 3 anos", 2], ["De 3 a 5 anos", 3], ["Mais de 5 anos", 4],
], 2);
const disponibilidadeViagem = () => p("Tem disponibilidade para trabalhar em obras fora da sua cidade (alojamento)?", "SIM_NAO", [["Sim", 2], ["Não", 0]]);
const altura = () => p("Já trabalhou em altura (acima de 2 m) usando cinto e talabarte?", "SIM_NAO", [["Sim", 2], ["Não", 0]]);
const nrs = () => p("Quais destes treinamentos você já fez (com certificado)?", "MULTIPLA", [
  ["NR-35 Trabalho em altura", 1], ["NR-18 Construção", 1], ["NR-12 Máquinas", 1], ["NR-06 EPI", 1], ["Nenhum", 0],
], 1, false);
const conte = (oque: string) => p(`Conte rapidamente ${oque}.`, "TEXTO", [], 1, false);

function montar(): { codigo: string; titulo: string; perguntas: Pergunta[] }[] {
  const lista: { codigo: string; titulo: string; perguntas: Pergunta[] }[] = [];
  reset();
  lista.push({ codigo: "MONTADOR", titulo: "Montador de estruturas metálicas", perguntas: [
    anosExperiencia("em montagem de estruturas metálicas"),
    p("Sabe ler projeto de montagem (planta, cortes, marcação das peças)?", "UNICA", [["Sim, leio sozinho", 3], ["Com ajuda", 1], ["Não", 0]], 2),
    p("Já trabalhou com aperto de parafusos com torquímetro ou chave de impacto?", "SIM_NAO", [["Sim", 2], ["Não", 0]]),
    altura(), nrs(), disponibilidadeViagem(), conte("as últimas obras em que trabalhou e o que fazia"),
  ] });
  reset();
  lista.push({ codigo: "SOLDADOR", titulo: "Soldador", perguntas: [
    anosExperiencia("como soldador"),
    p("Quais processos de soldagem você domina?", "MULTIPLA", [["Eletrodo revestido (SMAW)", 2], ["MIG/MAG (GMAW)", 2], ["Arame tubular (FCAW)", 2], ["TIG (GTAW)", 1]], 2),
    p("Tem qualificação de soldador (certificado ou RQS) válida?", "UNICA", [["Sim, válida", 3], ["Já tive, vencida", 1], ["Não", 0]], 2),
    p("Em quais posições você solda?", "MULTIPLA", [["Plana", 1], ["Horizontal", 1], ["Vertical", 1], ["Sobrecabeça", 1]]),
    altura(), disponibilidadeViagem(), conte("as obras e os tipos de peça que já soldou"),
  ] });
  reset();
  lista.push({ codigo: "AJUDANTE", titulo: "Ajudante de montagem", perguntas: [
    anosExperiencia("em obra"),
    p("Já trabalhou com estrutura metálica ou construção civil?", "UNICA", [["Estrutura metálica", 3], ["Construção civil", 2], ["Nunca", 0]], 2),
    p("Tem medo de altura?", "SIM_NAO", [["Não", 2], ["Sim", 0]]),
    altura(), disponibilidadeViagem(), conte("por que quer trabalhar na montagem"),
  ] });
  reset();
  lista.push({ codigo: "ENCARREGADO", titulo: "Encarregado de montagem", perguntas: [
    anosExperiencia("liderando equipe de montagem"),
    p("Quantas pessoas você já liderou ao mesmo tempo?", "UNICA", [["Até 5", 1], ["De 6 a 15", 2], ["Mais de 15", 3]], 2),
    p("Já preparou ou acompanhou plano de rigging / plano de içamento?", "SIM_NAO", [["Sim", 2], ["Não", 0]], 2),
    p("Sabe preencher APR, PT e diário de obra?", "UNICA", [["Sim, todos", 3], ["Alguns", 1], ["Não", 0]], 2),
    nrs(), disponibilidadeViagem(), conte("uma situação de segurança que você resolveu na obra"),
  ] });
  reset();
  lista.push({ codigo: "OP_PEMT", titulo: "Operador de PTA (plataforma elevatória)", perguntas: [
    anosExperiencia("operando PTA"),
    p("Quais plataformas você já operou?", "MULTIPLA", [["Tesoura", 1], ["Articulada", 2], ["Telescópica", 2], ["Aranha", 2]], 2),
    p("Tem certificado de operador de PTA (NR-18 / NR-12) válido?", "UNICA", [["Sim, válido", 3], ["Vencido", 1], ["Não", 0]], 2),
    p("Faz o checklist de pré-uso antes de operar?", "SIM_NAO", [["Sim, sempre", 2], ["Não", 0, true]], 2),
    altura(), disponibilidadeViagem(),
  ] });
  reset();
  lista.push({ codigo: "SINALEIRO", titulo: "Sinaleiro / rigger", perguntas: [
    anosExperiencia("como sinaleiro ou amarrador de cargas"),
    p("Tem certificado de sinaleiro / amarrador de cargas?", "UNICA", [["Sim, válido", 3], ["Vencido", 1], ["Não", 0]], 2),
    p("Sabe calcular a carga em lingas conforme o ângulo?", "UNICA", [["Sim", 3], ["Mais ou menos", 1], ["Não", 0]], 2),
    p("Com quais equipamentos já trabalhou?", "MULTIPLA", [["Guindaste", 2], ["Munck", 2], ["Guindaste aranha", 2], ["Talha / pórtico", 1]]),
    altura(), disponibilidadeViagem(),
  ] });
  return lista;
}

export const questionariosExemplo = montar();
