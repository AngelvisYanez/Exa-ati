import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/sri-api/db', () => ({
  db: {
    queryOne: vi.fn(),
    query: vi.fn(),
    queryAll: vi.fn(),
  },
}));

import { db } from '../src/services/sri-api/db';
import {
  authenticateConnector,
  connectorTenantEnabled,
  getConnectorStatus,
  issueConnectorKey,
  localPresence,
} from '../src/services/scraping/local-connector';

const tenant = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const key = 'local-connector-test-key-1234567890abcdef';
const original = process.env.SRI_LOCAL_CONNECTOR_KEYS;
const queryOne = vi.mocked(db.queryOne);
const query = vi.mocked(db.query);

afterEach(() => {
  if (original === undefined) delete process.env.SRI_LOCAL_CONNECTOR_KEYS;
  else process.env.SRI_LOCAL_CONNECTOR_KEYS = original;
  localPresence(tenant, false);
  vi.clearAllMocks();
});

describe('autenticación del conector SRI', () => {
  it('solo habilita al tenant con clave suficientemente larga (env)', async () => {
    process.env.SRI_LOCAL_CONNECTOR_KEYS = `${tenant}=${key}`;
    await expect(connectorTenantEnabled(tenant)).resolves.toBe(true);
    await expect(connectorTenantEnabled('33333333-3333-4333-8333-333333333333')).resolves.toBe(false);
    await expect(authenticateConnector(new Request('https://example.com', {
      headers: { 'x-sri-connector-key': key },
    }))).resolves.toBe(tenant);
  });

  it('rechaza claves equivocadas y configuración débil (env)', async () => {
    process.env.SRI_LOCAL_CONNECTOR_KEYS = `${tenant}=short`;
    await expect(connectorTenantEnabled(tenant)).resolves.toBe(false);
    await expect(authenticateConnector(new Request('https://example.com', {
      headers: { 'x-sri-connector-key': 'short' },
    }))).resolves.toBeNull();
    process.env.SRI_LOCAL_CONNECTOR_KEYS = `${tenant}=${key}`;
    queryOne.mockResolvedValueOnce(null);
    await expect(authenticateConnector(new Request('https://example.com', {
      headers: { 'x-sri-connector-key': `${key}x` },
    }))).resolves.toBeNull();
  });

  it('habilita el tenant cuando hay key registrada en BD', async () => {
    delete process.env.SRI_LOCAL_CONNECTOR_KEYS;
    queryOne.mockResolvedValueOnce({ sri_connector_key_hash: 'hash' });
    await expect(connectorTenantEnabled(tenant)).resolves.toBe(true);
  });

  it('emite y rota la key del conector en tenant_settings', async () => {
    queryOne.mockResolvedValueOnce({ id: 1 });
    query.mockResolvedValueOnce({ rowCount: 1 } as never);
    const issued = await issueConnectorKey(tenant, userId);
    expect(issued).toHaveLength(64);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE tenant_settings'),
      expect.arrayContaining([issued.slice(0, 12), expect.any(String), userId, tenant]),
    );
  });

  it('reporta online/offline/unconfigured según presencia y registro', async () => {
    delete process.env.SRI_LOCAL_CONNECTOR_KEYS;
    queryOne.mockResolvedValueOnce(null);
    await expect(getConnectorStatus(tenant)).resolves.toEqual({
      status: 'unconfigured',
      online: false,
      registered: false,
    });

    queryOne.mockResolvedValueOnce({ sri_connector_key_hash: 'hash' });
    await expect(getConnectorStatus(tenant)).resolves.toEqual({
      status: 'offline',
      online: false,
      registered: true,
    });

    localPresence(tenant, true);
    await expect(getConnectorStatus(tenant)).resolves.toEqual({
      status: 'online',
      online: true,
      registered: true,
    });
  });
});
