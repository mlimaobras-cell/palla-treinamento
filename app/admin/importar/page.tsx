import { count } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Icone } from "@/components/icones";
import { Aviso, Cartao, TituloPagina } from "@/components/ui";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { legadoDisponivel } from "@/lib/servicos/legado";
import { acaoMigrarLegado, acaoModelosAdmissao } from "./acoes";
import { Importador } from "./importador";

export const metadata = { title: "Importar pastas e sistemas" };

export default async function Importar() {
  const a = await exigirEquipe("colaborador.cadastrar");
  const [colaboradores, legado, [{ n: jaMigrados }]] = await Promise.all([
    db.query.colaboradores.findMany({ columns: { id: true, nome: true }, orderBy: (c, { asc }) => asc(c.nome) }),
    legadoDisponivel(),
    db.select({ n: count() }).from(schema.certificadosLegado),
  ]);
  const storage = !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  return (
    <>
      <TituloPagina titulo="Importar pastas e sistemas" subtitulo="Traga para o portal o que já existe: o cadastro do Palla Certificados e as pastas dos funcionários." />

      <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-5">
        <Cartao titulo={<span className="flex items-center gap-2"><Icone nome="legado" className="h-4 w-4 text-palla-azul" />1. Palla Certificados</span>}>
          {legado ? (
            <>
              <p className="text-sm text-tinta-suave">O sistema anterior tem <b className="text-tinta">{legado.funcionarios} colaboradores</b> e <b className="text-tinta">{legado.certificados} certificados emitidos</b>. A importação cria o cadastro de cada colaborador (CPF cifrado, função pela matriz e obra), matricula nos treinamentos da função e guarda os certificados antigos, que continuam verificáveis pelo código PALLA-AAAA-NNNNNN.</p>
              {jaMigrados > 0 && <div className="mt-3"><Aviso tom="sucesso">{jaMigrados} certificado(s) do sistema anterior já estão no portal. Rodar de novo só traz o que for novo.</Aviso></div>}
              <div className="mt-4"><Formulario acao={acaoMigrarLegado} rotulo={jaMigrados ? "Atualizar importação" : "Importar agora"}><span /></Formulario></div>
            </>
          ) : <Aviso tom="alerta">A ligação com o banco do Palla Certificados não está disponível neste ambiente.</Aviso>}
        </Cartao>

        {pode(a, "admissao.gerir") && (
          <Cartao titulo={<span className="flex items-center gap-2"><Icone nome="legado" className="h-4 w-4 text-palla-azul" />3. App Admissão (modelos de documento)</span>}>
            <p className="text-sm text-tinta-suave">Traz do app Admissão antigo os tipos de documento que o portal ainda não pede (ex.: certidão, cartão de vacina, CREA). Entram como &quot;a validar&quot; para o RH revisar em SST → itens de admissão. Os candidatos de teste do app antigo não são migrados.</p>
            <div className="mt-4"><Formulario acao={acaoModelosAdmissao} rotulo="Trazer modelos"><span /></Formulario></div>
          </Cartao>
        )}
        </div>
        <Cartao titulo={<span className="flex items-center gap-2"><Icone nome="importar" className="h-4 w-4 text-palla-azul" />2. Pastas dos funcionários</span>}>
          {!storage && <div className="mb-4"><Aviso tom="alerta">Os arquivos estão sendo guardados no banco de dados, que tem 500 MB no plano gratuito. Para importar pastas grandes, configure o armazenamento de arquivos (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no Netlify).</Aviso></div>}
          <Importador colaboradores={colaboradores} podePessoal={pode(a, "admissao.gerir")} />
        </Cartao>
      </div>
    </>
  );
}
