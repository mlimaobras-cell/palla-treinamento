import Link from "next/link";
import { Formulario } from "@/components/formulario";
import { InstalarApp } from "@/components/app-pwa";
import { Marca } from "@/components/marca";
import { Icone } from "@/components/icones";
import { Campo, Entrada } from "@/components/ui";
import { entrar } from "./acoes";
import { CampoSenha } from "@/components/campo-senha";

export const metadata = { title: "Entrar" };

const MODULOS = [
  { icone: "colaboradores", t: "Admissão e cadastro", d: "Link de cadastro, dossiê e documentos" },
  { icone: "cursos", t: "Treinamentos", d: "Matriz por função e obra, aulas e turmas" },
  { icone: "certificados", t: "Certificados", d: "Emissão, validade e verificação por QR" },
  { icone: "sst", t: "Saúde e Segurança", d: "PGR, PCMSO, ASO e liberação para obra" },
];

export default async function Login({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  const { voltar } = await searchParams;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <aside className="grade-tecnica relative hidden overflow-hidden bg-palla-noite p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Marca branco className="h-12 self-start" />
        <div className="relative z-10">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-white/50">Grupo Palla</p>
          <h1 className="mt-3 max-w-lg text-[44px] font-bold leading-[1.05]">Portal de Pessoas, Treinamento e Certificação</h1>
          <p className="mt-4 max-w-md text-white/70">Um único acesso para admitir, capacitar, certificar e liberar as equipes de montagem de estruturas metálicas.</p>
          <ul className="mt-10 grid max-w-xl grid-cols-2 gap-3">
            {MODULOS.map((m) => (
              <li key={m.t} className="rounded-xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur">
                <Icone nome={m.icone} className="h-5 w-5 text-palla-vermelho" />
                <p className="mt-2 text-sm font-semibold">{m.t}</p>
                <p className="mt-0.5 text-xs text-white/55">{m.d}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/40">Palla Construções · CNPJ 92.525.393/0001-75</p>
        <div className="pointer-events-none absolute -right-32 top-24 h-[28rem] w-[28rem] rotate-12 rounded-[3rem] border-[36px] border-palla-azul/25" aria-hidden />
        <div className="absolute bottom-0 left-0 h-1.5 w-56 bg-palla-vermelho" aria-hidden />
      </aside>
      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Marca className="h-10" /><p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-tinta-suave">Portal Grupo Palla</p></div>
          <h2 className="titulo text-3xl font-semibold text-palla-azul-escuro">Entrar</h2>
          <p className="mt-1 text-sm text-tinta-suave">Equipe, instrutores e colaboradores usam o mesmo acesso.</p>
          <div className="mt-7 rounded-2xl border border-linha bg-white p-6 shadow-cartao">
            <Formulario acao={entrar} rotulo="Entrar">
              <input type="hidden" name="voltar" value={voltar ?? ""} />
              <Campo rotulo="E-mail ou CPF" ajuda="Quem não tem e-mail entra com o CPF (só números)."><Entrada name="email" type="text" autoComplete="username" required /></Campo>
              <Campo rotulo="Senha"><CampoSenha name="senha" autoComplete="current-password" required /></Campo>
            </Formulario>
            <p className="mt-3 text-sm"><Link className="font-medium text-palla-azul hover:underline" href="/esqueci-senha">Esqueci minha senha</Link></p>
          </div>
          <InstalarApp className="mt-4" />
          <p className="mt-6 text-sm text-tinta-suave">Primeiro acesso? Use o link de cadastro que você recebeu do RH.</p>
          <p className="mt-2 text-sm text-tinta-suave">Quer trabalhar na Palla? <Link className="font-medium text-palla-azul hover:underline" href="/trabalhe">Cadastre sua candidatura</Link>.</p>
          <Link className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-palla-azul hover:underline" href="/verificar"><Icone nome="verificar" className="h-4 w-4" />Verificar a autenticidade de um certificado</Link>
        </div>
      </section>
    </main>
  );
}
