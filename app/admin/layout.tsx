import Link from "next/link";
import { Marca } from "@/components/marca";
import { Icone } from "@/components/icones";
import { NOME_PERFIL, pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { sair } from "@/app/login/acoes";
import { NavLink } from "./nav-link";
import { InstalarApp } from "@/components/app-pwa";
import { GRUPOS } from "@/components/portal/menu";
import { Gaveta } from "@/components/portal/gaveta";

function iniciais(nome: string) {
  const p = nome.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const a = await exigirEquipe();
  const grupos = GRUPOS.map((g) => ({ ...g, itens: g.itens.filter((m) => pode(a, m.p) && (!m.soAdmin || a.perfil === "ADMIN")) })).filter((g) => g.itens.length);

  const barra = (
    <aside className="grade-tecnica flex h-full flex-col bg-palla-noite text-white">
      <div className="px-5 pb-4 pt-5">
        <Link href="/admin" className="block"><Marca branco className="h-9" /></Link>
        <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-white/45">Portal Grupo Palla</p>
      </div>
      <nav className="rolagem-fina flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {grupos.map((g) => (
          <div key={g.titulo}>
            <p className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">{g.titulo}</p>
            <div className="space-y-0.5">{g.itens.map((m) => <NavLink key={m.href} href={m.href} icone={m.icone}>{m.rotulo}</NavLink>)}</div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-palla-vermelho text-xs font-bold">{iniciais(a.nome)}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{a.nome}</p>
            <p className="truncate text-xs text-white/55">{NOME_PERFIL[a.perfil]}</p>
          </div>
        </div>
        <InstalarApp claro className="mt-3" />
        <div className="mt-3 flex gap-2">
          <Link href="/conta/senha" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/5 px-2 py-1.5 text-xs font-medium text-white/75 hover:bg-white/10 hover:text-white"><Icone nome="senha" className="h-3.5 w-3.5" />Senha</Link>
          <form action={sair} className="flex-1"><button className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/5 px-2 py-1.5 text-xs font-medium text-white/75 hover:bg-white/10 hover:text-white"><Icone nome="sair" className="h-3.5 w-3.5" />Sair</button></form>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh">{barra}</div>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-linha bg-white/85 px-4 py-2.5 backdrop-blur sm:px-6 lg:px-8">
          <Gaveta>{barra}</Gaveta>
          <Link href="/admin" className="lg:hidden"><Marca className="h-7" /></Link>
          {pode(a, "colaborador.ver") && (
            <form action="/admin/colaboradores" className="ml-auto hidden w-full max-w-sm sm:block lg:ml-0">
              <label className="flex items-center gap-2 rounded-lg border border-linha bg-fundo px-3 py-1.5 text-sm text-tinta-suave focus-within:border-palla-azul focus-within:bg-white">
                <Icone nome="busca" className="h-4 w-4" />
                <input name="busca" placeholder="Buscar colaborador pelo nome…" className="w-full bg-transparent text-tinta outline-none placeholder:text-tinta-suave/70" />
              </label>
            </form>
          )}
          <Link href="/verificar" target="_blank" className="ml-auto hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-palla-azul hover:bg-palla-azul-claro md:inline-flex">
            <Icone nome="verificar" className="h-4 w-4" />Verificar certificado
          </Link>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
