import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockGetDb = vi.fn();

vi.mock('../../src/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/lib/db')>();
  return {
    ...actual,
    getDb: () => mockGetDb(),
  };
});

import { GET, PUT } from '../../src/app/api/portfolio/route';

describe('/api/portfolio route', () => {
  beforeEach(() => {
    mockGetDb.mockReset();
  });

  it('returns 503 when DATABASE_URL is not configured', async () => {
    mockGetDb.mockReturnValue(null);
    const res = await GET();
    expect(res.status).toBe(503);
  });

  it('returns empty: true when no portfolio_state row exists yet', async () => {
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(undefined),
      select: () => ({ from: () => ({ where: async () => [] }) }),
    });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ empty: true, data: null });
  });

  it('returns stored portfolio_state row on GET', async () => {
    const sample = { version: 3, exportedAt: '2026-01-01T00:00:00.000Z', positions: [], history: [] };
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(undefined),
      select: () => ({ from: () => ({ where: async () => [{ id: 'default', data: sample, updatedAt: '2026-01-01T00:00:00.000Z' }] }) }),
    });
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.empty).toBe(false);
    expect(json.data.version).toBe(3);
  });

  it('rejects invalid payload on PUT', async () => {
    mockGetDb.mockReturnValue({ execute: vi.fn() });
    const req = new Request('http://localhost/api/portfolio', { method: 'PUT', body: '{"bad":true}' });
    const res = await PUT(req);
    expect(res.status).toBe(400);
  });

  it('upserts valid v3 portfolio payload on PUT', async () => {
    const sample = { version: 3, exportedAt: '2026-01-01T00:00:00.000Z', positions: [], history: [] };
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(undefined),
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: () => ({
            returning: async () => [{ id: 'default', data: sample, updatedAt: '2026-01-01T00:00:00.000Z' }],
          }),
        }),
      }),
    });
    const req = new Request('http://localhost/api/portfolio', { method: 'PUT', body: JSON.stringify(sample) });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
  });
});
