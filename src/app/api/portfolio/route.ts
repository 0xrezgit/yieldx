import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, schema } from '../../../lib/db';
import { parseBackup } from '../../../lib/portfolio/portfolio';
import type { PortfolioFile } from '../../../types/position';

export const runtime = 'nodejs';

const DEFAULT_PROFILE_ID = 'default';

function unavailable() {
  return NextResponse.json({ error: 'Database unavailable', message: 'DATABASE_URL is not configured.' }, { status: 503 });
}

async function ensureTable(db: NonNullable<ReturnType<typeof getDb>>) {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS portfolio_state (
      id text PRIMARY KEY,
      data jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

export async function GET() {
  const db = getDb();
  if (!db) return unavailable();
  try {
    await ensureTable(db);
    const [row] = await db.select().from(schema.portfolioState).where(eq(schema.portfolioState.id, DEFAULT_PROFILE_ID));
    if (!row) {
      return NextResponse.json({ empty: true, data: null });
    }
    return NextResponse.json({ empty: false, data: row.data, updatedAt: row.updatedAt });
  } catch (error) {
    console.error('GET /api/portfolio failed', error);
    return NextResponse.json({ error: 'Database request failed' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const db = getDb();
  if (!db) return unavailable();
  try {
    const raw = await request.text();
    const parsed = parseBackup(raw);
    if (!parsed) {
      return NextResponse.json({ error: 'Invalid portfolio payload' }, { status: 400 });
    }
    const payload: PortfolioFile = { ...parsed, version: 3, exportedAt: parsed.exportedAt || new Date().toISOString() };
    await ensureTable(db);
    const now = new Date();
    const [row] = await db
      .insert(schema.portfolioState)
      .values({ id: DEFAULT_PROFILE_ID, data: payload, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.portfolioState.id,
        set: { data: payload, updatedAt: now },
      })
      .returning();
    return NextResponse.json({ ok: true, updatedAt: row.updatedAt });
  } catch (error) {
    console.error('PUT /api/portfolio failed', error);
    return NextResponse.json({ error: 'Database request failed' }, { status: 500 });
  }
}
