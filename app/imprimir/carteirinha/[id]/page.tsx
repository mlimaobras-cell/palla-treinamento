/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { BotaoImprimir } from "@/components/botao-imprimir";
import { auditar } from "@/lib/auditoria";
import { fmtData } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { situacaoPublica, urlCracha } from "@/lib/servicos/cracha";
import { atorVeObra } from "@/lib/servicos/escopo";
import { FotoCracha } from "../../cracha/[id]/foto";

export const metadata = { title: "Carteirinha de treinamentos" };

/**
 * Carteirinha de treinamentos (CR80 horizontal, 85,6 × 54 mm), frente e verso, para imprimir ou salvar em PDF.
 * Mostra só o necessário: nome, função, matrícula e os treinamentos válidos com validade. Sem CPF, sem dados de saúde.
 * O QR abre a mesma página pública do crachá (sempre atualizada).
 */
export default async function Carteirinha({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await exigirEquipe("colaborador.ver");
  const s = await situacaoPublica(id).catch(() => null);
  if (!s || !(await atorVeObra(a, s.colaborador.obraId))) notFound();
  const c = s.colaborador;
  const extra = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, id), with: { funcao: true, empresa: true } });
  const qr = await QRCode.toDataURL(urlCracha(id), { margin: 1, width: 500, errorCorrectionLevel: "M", color: { dark: "#1C2552" } });
  await auditar(a, "CARTEIRINHA_GERADA", "colaborador", id);
  const validos = s.treinamentos.filter((t) => !t.vencido);
  return (
    <div className="mx-auto max-w-[820px] bg-white p-8 text-tinta print:p-0">
      <style>{`
        @page { size: A4; margin: 15mm }
        @media print { html, body { background: #fff !important } .nao-imprimir { display: none } }
        .cartao { width: 85.6mm; height: 54mm; border-radius: 3mm; overflow: hidden; position: relative; outline: 0.2mm dashed #9aa1b8; outline-offset: 1.5mm;
          -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .foto-cracha { background: #eef0f6 center/cover no-repeat; }
      `}</style>
      <div className="nao-imprimir mb-6 rounded-lg border border-linha bg-slate-50 p-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link href={`/admin/colaboradores/${id}`} className="text-sm font-medium text-palla-azul">← {c.nome}</Link>
          <BotaoImprimir />
        </div>
        <FotoCracha />
        <p className="text-xs text-tinta-suave">Para PDF: Imprimir → "Salvar como PDF". Tamanho real (100%). Mostra só treinamentos válidos; o QR confere a situação atualizada.</p>
      </div>
      <div className="flex flex-col items-center gap-[10mm]">
        <div className="cartao flex bg-white shadow-sm print:shadow-none">
          <div className="flex w-[30mm] flex-col items-center bg-palla-azul-escuro px-[3mm] py-[3mm]">
            <img src="/logo-palla-branco.png" alt="Palla" className="h-[6mm] w-auto" />
            <div className="foto-cracha mt-[3mm] h-[30mm] w-[23mm] rounded-[1.5mm] ring-1 ring-white/40" />
          </div>
          <div className="flex flex-1 flex-col px-[3.5mm] py-[3mm]">
            <p className="text-[6.5pt] font-semibold uppercase tracking-[0.14em] text-palla-vermelho">Carteirinha de treinamentos</p>
            <p className="mt-[1.5mm] text-[10pt] font-bold leading-tight text-palla-azul-escuro">{c.nome}</p>
            <p className="mt-[1mm] text-[7.5pt] text-tinta-suave">{extra?.funcao.nome}</p>
            {c.matriculaRh && <p className="text-[7pt] text-tinta-suave">Matrícula {c.matriculaRh}</p>}
            <div className="mt-auto flex items-end justify-between">
              <p className="text-[6pt] leading-snug text-tinta-suave">{extra?.empresa.nome ?? "Palla Construções"}<br />Emitida em {fmtData(new Date())}</p>
              <img src={qr} alt="QR de verificação" className="h-[19mm] w-[19mm]" />
            </div>
          </div>
        </div>
        <div className="cartao flex flex-col bg-white px-[3.5mm] py-[3mm] shadow-sm print:shadow-none">
          <p className="text-[6.5pt] font-semibold uppercase tracking-[0.12em] text-palla-azul-escuro">Treinamentos válidos</p>
          <table className="mt-[1mm] w-full text-[6.3pt] leading-tight">
            <tbody>
              {validos.slice(0, 11).map((t) => <tr key={t.numero}><td className="pr-[1mm] font-semibold">{t.codigoCurso}</td><td className="truncate">{t.curso.slice(0, 38)}</td><td className="whitespace-nowrap pl-[1mm] text-right">{t.validoAte ? fmtData(t.validoAte) : "s/ prazo"}</td></tr>)}
            </tbody>
          </table>
          {validos.length > 11 && <p className="text-[6pt] text-tinta-suave">+{validos.length - 11} no QR</p>}
          {validos.length === 0 && <p className="mt-[2mm] text-[7pt] text-tinta-suave">Nenhum treinamento válido no momento.</p>}
          <p className="mt-auto text-[5.8pt] leading-snug text-tinta-suave">A situação oficial é a da verificação pelo QR. Uso pessoal e intransferível.</p>
        </div>
      </div>
    </div>
  );
}
