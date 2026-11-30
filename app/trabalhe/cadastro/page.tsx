import Link from "next/link";
import { CabecalhoPublico } from "@/components/marca";
import { Formulario } from "@/components/formulario";
import { Campo, Entrada } from "@/components/ui";
import { CampoSenha } from "@/components/campo-senha";
import { cadastrarCandidatoAcao } from "./acoes";

export const metadata = { title: "Cadastro de candidato" };

export default function CadastroCandidato() {
  return (
    <>
      <CabecalhoPublico />
      <main className="mx-auto max-w-md px-4 py-8">
        <h1 className="titulo text-2xl font-semibold text-palla-azul-escuro">Cadastro de candidato</h1>
        <p className="mt-1 text-sm text-tinta-suave">Depois do cadastro você escolhe a função e responde às perguntas. Para entrar de novo, use o CPF e a senha.</p>
        <div className="mt-6 rounded-2xl border border-linha bg-white p-5 shadow-cartao">
          <Formulario acao={cadastrarCandidatoAcao} rotulo="Criar cadastro">
            <Campo rotulo="Nome completo"><Entrada name="nome" autoComplete="name" required /></Campo>
            <Campo rotulo="CPF"><Entrada name="cpf" inputMode="numeric" autoComplete="off" placeholder="Só números" required /></Campo>
            <Campo rotulo="WhatsApp (com DDD)"><Entrada name="telefone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" required /></Campo>
            <Campo rotulo="E-mail (opcional)" ajuda="Sem e-mail, você entra só com o CPF."><Entrada name="email" type="email" autoComplete="email" /></Campo>
            <Campo rotulo="Crie uma senha" ajuda="Mínimo de 8 caracteres."><CampoSenha name="senha" autoComplete="new-password" required /></Campo>
            <Campo rotulo="Repita a senha"><CampoSenha name="confirma" autoComplete="new-password" required /></Campo>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="aceite" className="mt-1" required />
              <span>Li o <Link href="/aviso-privacidade-candidatos" target="_blank" className="font-medium text-palla-azul underline">aviso de privacidade</Link> e concordo com o uso dos meus dados para esta seleção.</span>
            </label>
          </Formulario>
        </div>
        <p className="mt-4 text-sm text-tinta-suave">Já se cadastrou? <Link href="/login?voltar=/candidato" className="font-medium text-palla-azul hover:underline">Entrar</Link></p>
      </main>
    </>
  );
}
