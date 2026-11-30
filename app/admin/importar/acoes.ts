"use server";
import { executar } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { importarPallaCertificados } from "@/lib/servicos/legado";

export async function acaoMigrarLegado() {
  return executar(async () => {
    const a = await exigirEquipe("colaborador.cadastrar");
    const r = await importarPallaCertificados(a);
    const partes = [
      `${r.colaboradoresNovos.length} colaborador(es) trazido(s)`,
      `${r.colaboradoresExistentes} já estavam no portal`,
      `${r.certificadosNovos} certificado(s) importado(s)`,
      r.certificadosExistentes ? `${r.certificadosExistentes} já importados antes` : "",
      r.semCpfValido.length ? `sem CPF válido: ${r.semCpfValido.join(", ")}` : "",
    ].filter(Boolean);
    return `Concluído: ${partes.join(" · ")}.`;
  }, ["/admin"]);
}
