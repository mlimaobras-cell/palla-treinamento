// Envio de e-mail (alertas). Provedor configurável por variável de ambiente; sem configuração, nada é enviado
// e o alerta continua no painel. Hoje: Resend (RESEND_API_KEY + EMAIL_REMETENTE, ex.: "Portal Palla <alertas@palla.ind.br>").
export type ResultadoEmail = { enviado: boolean; motivo?: string };

export function emailConfigurado() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_REMETENTE;
}

export async function enviarEmail(para: string[], assunto: string, texto: string): Promise<ResultadoEmail> {
  if (!para.length) return { enviado: false, motivo: "sem destinatário" };
  if (!emailConfigurado()) return { enviado: false, motivo: "e-mail não configurado (RESEND_API_KEY e EMAIL_REMETENTE)" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_REMETENTE, to: para, subject: assunto, text: texto }),
    });
    return r.ok ? { enviado: true } : { enviado: false, motivo: `provedor respondeu ${r.status}` };
  } catch (e) {
    return { enviado: false, motivo: (e as Error).message };
  }
}
