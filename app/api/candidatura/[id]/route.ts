import { NextResponse } from "next/server";
import { obterAtor } from "@/lib/sessao";
import { candidaturaDoCandidato, SITUACAO } from "@/lib/servicos/selecao";

/** Situação da candidatura para o próprio candidato. Outra pessoa recebe 404, mesmo com o id certo. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await obterAtor();
  if (!a) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });
  const { id } = await params;
  try {
    const c = await candidaturaDoCandidato(a, id);
    return NextResponse.json({
      id: c.id, situacao: c.status, rotulo: SITUACAO[c.status].rotulo, funcao: c.funcao?.nome ?? null,
      versaoQuestionario: c.versao?.numero ?? null, enviadaEm: c.enviadaEm,
      historico: c.eventos.map((e) => ({ para: e.para, em: e.em })),
    });
  } catch {
    return NextResponse.json({ erro: "Candidatura não encontrada." }, { status: 404 });
  }
}
