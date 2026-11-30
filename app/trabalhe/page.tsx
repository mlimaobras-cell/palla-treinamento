import Link from "next/link";
import { asc, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { Marca } from "@/components/marca";
import { Icone } from "@/components/icones";

export const metadata = { title: "Trabalhe na Palla" };
export const dynamic = "force-dynamic";

const PASSOS = [
  { t: "Cadastre-se", d: "Nome, CPF, WhatsApp e uma senha. Leva 2 minutos." },
  { t: "Conte sua experiência", d: "Escolha a função e responda a algumas perguntas. Dá para salvar e continuar depois." },
  { t: "Acompanhe", d: "Veja pelo celular em que etapa está a sua candidatura." },
];

/** Página pública de candidatura. Não pede documentos pessoais: só o necessário para a seleção (LGPD). */
export default async function Trabalhe() {
  const funcoes = await db.query.funcoes.findMany({ where: ne(schema.funcoes.codigo, "VISITANTE"), orderBy: asc(schema.funcoes.ordem) });
  return (
    <main className="min-h-dvh bg-fundo">
      <section className="grade-tecnica relative overflow-hidden bg-palla-noite px-4 pb-14 pt-6 text-white">
        <div className="mx-auto max-w-3xl">
          <Marca branco className="h-9" />
          <p className="mt-10 text-xs font-semibold uppercase tracking-[0.28em] text-white/55">Grupo Palla · Palla Construções</p>
          <h1 className="mt-2 text-4xl font-bold leading-tight sm:text-5xl">Trabalhe na Palla</h1>
          <p className="mt-3 max-w-xl text-white/75">Montagem de estruturas metálicas em obras industriais. Procuramos montadores, soldadores, ajudantes, encarregados, operadores e sinaleiros.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/trabalhe/cadastro" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-palla-vermelho px-6 text-base font-semibold text-white shadow-lg hover:brightness-110">Quero me candidatar</Link>
            <Link href="/login?voltar=/candidato" className="inline-flex min-h-12 items-center rounded-xl border border-white/25 px-6 text-base font-medium text-white hover:bg-white/10">Já tenho cadastro</Link>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 h-1.5 w-40 bg-palla-vermelho" aria-hidden />
      </section>
      <section className="mx-auto max-w-3xl px-4 py-10">
        <ol className="grid gap-3 sm:grid-cols-3">
          {PASSOS.map((p, i) => (
            <li key={p.t} className="rounded-2xl border border-linha bg-white p-4 shadow-cartao">
              <span className="titulo grid h-8 w-8 place-items-center rounded-lg bg-palla-azul-claro text-sm font-bold text-palla-azul">{i + 1}</span>
              <p className="mt-2 font-semibold text-palla-azul-escuro">{p.t}</p>
              <p className="mt-0.5 text-sm text-tinta-suave">{p.d}</p>
            </li>
          ))}
        </ol>
        <h2 className="titulo mt-10 text-xl font-semibold text-palla-azul-escuro">Funções</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {funcoes.map((f) => <li key={f.id} className="rounded-full border border-linha bg-white px-3 py-1.5 text-sm">{f.nome}</li>)}
        </ul>
        <p className="mt-10 flex items-start gap-2 text-xs text-tinta-suave"><Icone nome="sst" className="mt-0.5 h-4 w-4 shrink-0" />Nesta etapa não pedimos documentos pessoais. Seus dados são usados só para a seleção, como explica o <Link href="/aviso-privacidade-candidatos" className="underline">aviso de privacidade</Link>.</p>
      </section>
    </main>
  );
}
