/** Envio em partes (retomável) pelo link de admissão. O mesmo tamanho é usado no navegador. */
export const TAMANHO_PARTE = 512 * 1024;
export const chaveEnvio = (admissaoId: string, envio: string) => `adm:${admissaoId}:${envio}`;
