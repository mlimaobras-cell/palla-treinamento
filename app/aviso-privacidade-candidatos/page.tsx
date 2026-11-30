import { CabecalhoPublico } from "@/components/marca";
import { VERSAO_AVISO_CANDIDATOS } from "@/lib/servicos/selecao";

export const metadata = { title: "Aviso de privacidade — candidatos" };

/** Texto-base para revisão do jurídico (pendente de validação). */
export default function AvisoCandidatos() {
  return (
    <>
      <CabecalhoPublico />
      <main className="mx-auto max-w-2xl px-4 py-8 text-[15px] leading-relaxed">
        <h1 className="titulo text-2xl font-semibold text-palla-azul-escuro">Aviso de privacidade — candidatos</h1>
        <p className="mt-1 text-sm text-tinta-suave">Versão {VERSAO_AVISO_CANDIDATOS} · texto-base pendente de revisão jurídica</p>
        <div className="mt-6 space-y-4">
          <p><strong>Quem trata os dados:</strong> Palla Construções Ltda. (CNPJ 92.525.393/0001-75), empresa do Grupo Palla.</p>
          <p><strong>Para quê:</strong> avaliar sua candidatura e entrar em contato sobre o processo seletivo. A base legal é o procedimento preliminar a um possível contrato de trabalho, a seu pedido (LGPD, art. 7º, V).</p>
          <p><strong>Quais dados:</strong> nome, CPF (para identificar você e evitar cadastro duplicado), telefone, e-mail (se informado), cidade, função pretendida, experiência, disponibilidade, qualificações e as respostas ao questionário. Nesta fase não pedimos documentos pessoais, dados de saúde ou outros dados sensíveis.</p>
          <p><strong>Quem vê:</strong> só a equipe de RH e a direção da Palla, pelo portal com login. O CPF fica cifrado no banco de dados.</p>
          <p><strong>Decisão:</strong> o questionário gera uma nota de apoio, mas a decisão é sempre de uma pessoa do RH e fica registrada.</p>
          <p><strong>Por quanto tempo:</strong> se você não for contratado, seus dados podem ficar no banco de talentos pelo prazo definido pela empresa e depois são anonimizados ou excluídos.</p>
          <p><strong>Seus direitos:</strong> confirmar, acessar, corrigir e pedir a exclusão dos seus dados, além de desistir da candidatura pelo próprio portal. Fale com o RH da Palla.</p>
        </div>
      </main>
    </>
  );
}
