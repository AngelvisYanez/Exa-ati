import { describe, expect, it } from 'vitest';
import {
  isSriCredentialError,
  resolveEgressPlan,
  shouldFallbackScrapelessToProxy,
} from '@/services/scraping/egress-mode';

describe('resolveEgressPlan', () => {
  it('usa directo sin Scrapeless ni pool', () => {
    expect(
      resolveEgressPlan({ directConnection: true, scrapelessConfigured: true }),
    ).toEqual({
      useScrapeless: false,
      useProxy: false,
      preferLocalBrowser: false,
    });
  });

  it('prioriza Scrapeless cuando hay API key', () => {
    expect(
      resolveEgressPlan({ directConnection: false, scrapelessConfigured: true }),
    ).toEqual({
      useScrapeless: true,
      useProxy: false,
      preferLocalBrowser: false,
    });
  });

  it('tras fallo de Scrapeless cae al pool EC local', () => {
    expect(
      resolveEgressPlan({
        directConnection: false,
        scrapelessConfigured: true,
        scrapelessFailed: true,
      }),
    ).toEqual({
      useScrapeless: false,
      useProxy: true,
      preferLocalBrowser: true,
    });
  });

  it('sin Scrapeless usa pool EC', () => {
    expect(
      resolveEgressPlan({ directConnection: false, scrapelessConfigured: false }),
    ).toEqual({
      useScrapeless: false,
      useProxy: true,
      preferLocalBrowser: true,
    });
  });
});

describe('shouldFallbackScrapelessToProxy', () => {
  it('permite fallback en fallo de login/sesión Scrapeless', () => {
    expect(
      shouldFallbackScrapelessToProxy({
        useScrapeless: true,
        directConnection: false,
        message:
          'No se pudo iniciar sesión en el portal del SRI (login falló sin excepción; captcha, sesión cerrada o portal bloqueó la IP del servidor).',
      }),
    ).toBe(true);
  });

  it('no hace fallback con credenciales inválidas', () => {
    expect(
      shouldFallbackScrapelessToProxy({
        useScrapeless: true,
        directConnection: false,
        message: 'Las credenciales proporcionadas son incorrectas',
      }),
    ).toBe(false);
    expect(isSriCredentialError('clave incorrecta')).toBe(true);
  });

  it('no hace fallback si ya está en pool o directo', () => {
    expect(
      shouldFallbackScrapelessToProxy({
        useScrapeless: false,
        directConnection: false,
        message: 'timeout',
      }),
    ).toBe(false);
    expect(
      shouldFallbackScrapelessToProxy({
        useScrapeless: true,
        directConnection: true,
        message: 'timeout',
      }),
    ).toBe(false);
  });
});
