import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Aviso, TituloPagina } from "@/components/ui";
import { exigirEquipe } from "@/lib/sessao";
import { pode } from "@/lib/permissoes";
import { registroCompleto } from "@/lib/servicos/parceiros";
import { FormEmissao, type CursoOpcao, type ColaboradorOpcao } from "./formulario";

export const metadata = { title: "Emissão de certificados" };

export default async function Emissao() {
  const a = await exigirEquipe("certificado.emitir_livre");
  const [colabs, cursos, instrutores, contratantes, matriculas] = await Promise.all([
    db.query.colaboradores.findMany({ orderBy: asc(schema.colaboradores.nome), with: { funcao: true, obra: { with: { contratante: true } } } }),
    db.query.cursos.findMany({ where: eq(schema.cursos.ativo, true), orderBy: [asc(schema.cursos.ordem), asc(schema.cursos.codigo)], with: { questoes: { columns: { id: true, ativa: true } } } }),
    db.query.signatarios.findMany({ where: and(eq(schema.signatarios.tipo, "INSTRUTOR"), eq(schema.signatarios.ativo, true)), orderBy: asc(schema.signatarios.nome) }),
    db.query.contratantes.findMany({ orderBy: asc(schema.contratantes.nome) }),
    db.query.matriculas.findMany({ columns: { id: true, colaboradorId: true, cursoId: true } }),
  ]);
  const certs = matriculas.length
    ? await db.query.certificados.findMany({
      where: and(inArray(schema.certificados.matriculaId, matriculas.map((m) => m.id)), eq(schema.certificados.status, "VALIDO"), eq(schema.certificados.tipo, "INTEGRAL")),
      columns: { matriculaId: true, numero: true, validoAte: true },
    })
    : [];
  const porMatricula = new Map(matriculas.map((m) => [m.id, m]));

  const colaboradores: ColaboradorOpcao[] = colabs.map((c) => ({
    id: c.id, nome: c.nome, funcao: c.cargo || c.funcao?.nome || "",
    obra: c.obra ? `${c.obra.codigo} · ${c.obra.nome}` : "", contratante: c.obra?.contratante?.nome ?? "",
    certificados: Object.fromEntries(certs
      .filter((x) => porMatricula.get(x.matriculaId)?.colaboradorId === c.id)
      .map((x) => [porMatricula.get(x.matriculaId)!.cursoId, { numero: x.numero, validoAte: x.validoAte?.toISOString().slice(0, 10) ?? null }])),
  }));
  const opcoesCursos: CursoOpcao[] = cursos.map((c) => ({
    id: c.id, codigo: c.codigo, titulo: c.titulo, norma: c.normaReferencia, carga: c.cargaHoraria,
    questoes: c.questoes.filter((q) => q.ativa).length,
  }));

  return (
    <>
      <TituloPagina
        titulo="Emissão de certificados"
        subtitulo="Escolha o colaborador, marque os cursos e o instrutor e gere tudo de uma vez: certificados, avaliação para impressão, carta de anuência à contratante e certificado de proficiência do instrutor. Para treinamento dado fora do Portal: o certificado só sai com o registro do que foi dado e o comprovante anexado."
      />
      {instrutores.length === 0 && (
        <div className="mb-5">
          <Aviso tom="alerta">
            Nenhum instrutor cadastrado.{" "}
            {pode(a, "sst.editar")
              ? <>Cadastre em <Link href="/admin/sst/responsaveis" className="font-semibold underline">Quem assina</Link>, escolhendo &quot;Instrutor de treinamentos&quot;.</>
              : "Peça ao administrador ou à SST para cadastrar."}
          </Aviso>
        </div>
      )}
      <FormEmissao
        colaboradores={colaboradores}
        cursos={opcoesCursos}
        instrutores={instrutores.map((i) => ({ id: i.id, nome: i.nome, detalhe: [i.qualificacao, i.cargo, registroCompleto(i)].filter(Boolean).join(" · ") }))}
        contratantes={contratantes.map((c) => c.nome)}
        podeCadastrarInstrutor={pode(a, "sst.editar")}
      />
    </>
  );
}
