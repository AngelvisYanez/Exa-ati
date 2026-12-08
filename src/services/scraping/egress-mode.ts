/** Plan de egress hacia el portal SRI (IP Ecuador). */

export type EgressPlan = {
  useScrapeless: boolean;
  useProxy: boolean;
  preferLocalBrowser: boolean;
};

/**
 * Scrapeless (browser remoto + IP EC) es el camino principal cuando hay API key.
 * Si Scrapeless ya falló en este job, se usa el pool local de proxies EC.
 * Conexión directa: ni Scrapeless ni pool.
 */
export function resolveEgressPlan(input: {
  directConnection: boolean;
  scrapelessConfigured: boolean;
  scrapelessFailed?: boolean;
}): EgressPlan {
  if (input.directConnection) {
    return { useScrapeless: false, useProxy: false, preferLocalBrowser: false };
  }
  if (input.scrapelessConfigured && !input.scrapelessFailed) {
    return { useScrapeless: true, useProxy: false, preferLocalBrowser: false };
  }
  return { useScrapeless: false, useProxy: true, preferLocalBrowser: true };
}

/** Errores de credenciales no deben rotar a otro egress. */
export function isSriCredentialError(message: string): boolean {
  return /credenciales proporcionadas|contraseña|clave incorrecta|usuario o clave/i.test(
    message,
  );
}

/**
 * Tras fallo de Scrapeless (init/login/sesión), conviene caer al pool EC
 * en lugar de agotar hops remotos o quedar en directo.
 */
export function shouldFallbackScrapelessToProxy(input: {
  useScrapeless: boolean;
  directConnection: boolean;
  message: string;
}): boolean {
  if (!input.useScrapeless || input.directConnection) return false;
  if (isSriCredentialError(input.message)) return false;
  return true;
}
