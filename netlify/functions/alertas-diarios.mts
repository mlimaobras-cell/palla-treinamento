// Rotina diária de alertas (Netlify Scheduled Function). Roda às 06:10 de Brasília (09:10 UTC) só no site publicado.
// Precisa das variáveis ROTINA_SECRET (a mesma do site) e URL (o Netlify já fornece).
export default async () => {
  const r = await fetch(`${process.env.URL}/api/rotinas/alertas`, { method: "POST", headers: { Authorization: `Bearer ${process.env.ROTINA_SECRET}` } });
  console.log("alertas diários:", r.status, await r.text());
};

export const config = { schedule: "10 9 * * *" };
