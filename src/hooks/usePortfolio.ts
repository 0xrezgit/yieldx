'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortfolioFile, PortfolioSnapshot, Position } from '../types/position';
import { readLocal, STORAGE_KEYS, writeLocal } from '../lib/data/local-store';
import { mergeAirdrops, mergeBackup, mergeEarn, normalizePosition, parseBackup } from '../lib/portfolio/portfolio';
import { normalizeEarn } from '../lib/portfolio/earn';
import type { EarnPosition } from '../types/earn';
import { normalizeProgram } from '../lib/portfolio/airdrop';
import type { AirdropProgram } from '../types/airdrop';
import type { CapitalCycleState } from '../types/cycle';
import { emptyCycleState, mergeCycleState, normalizeCycleState } from '../lib/portfolio/cycle-storage';

interface Stored {
  positions: unknown[];
  history: PortfolioSnapshot[];
  airdrops?: unknown[];
  earn?: unknown[];
  cycleData?: unknown;
}

/**
 * The user's positions, kept in browser localStorage and automatically synced
 * with PostgreSQL (/api/portfolio) when DATABASE_URL is configured so MacBook
 * and iPhone stay in sync. Other tabs pick up changes through the storage event.
 */
export function usePortfolio() {
  const [positions, setPositions] = useState<Position[] | null>(null);
  const [history, setHistory] = useState<PortfolioSnapshot[]>([]);
  const [airdrops, setAirdrops] = useState<AirdropProgram[]>([]);
  const airdropRef = useRef<AirdropProgram[]>([]);
  const [earn, setEarn] = useState<EarnPosition[]>([]);
  const earnRef = useRef<EarnPosition[]>([]);
  const [cycleData, setCycleData] = useState<CapitalCycleState>(emptyCycleState);
  const cycleRef = useRef<CapitalCycleState>(emptyCycleState());
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const historyRef = useRef<PortfolioSnapshot[]>([]);
  // Latest list for back-to-back updates within one render (e.g. several snapshots at once).
  const ref = useRef<Position[]>([]);

  const pushRemote = useCallback((payload: PortfolioFile) => {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    setSyncStatus('syncing');
    fetch('/api/portfolio', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((res) => setSyncStatus(res.ok ? 'synced' : res.status === 503 ? 'local' : 'error'))
      .catch(() => setSyncStatus('error'));
  }, []);

  const load = useCallback(() => {
    const s = readLocal<Stored>(STORAGE_KEYS.portfolio, { positions: [], history: [] });
    ref.current = (s.positions ?? []).map(normalizePosition).filter((p): p is Position => p !== null);
    setPositions(ref.current);
    historyRef.current = Array.isArray(s.history) ? s.history : [];
    setHistory(historyRef.current);
    airdropRef.current = (s.airdrops ?? []).map(normalizeProgram).filter((a): a is AirdropProgram => a !== null);
    setAirdrops(airdropRef.current);
    earnRef.current = (s.earn ?? []).map(normalizeEarn).filter((p): p is EarnPosition => p !== null);
    setEarn(earnRef.current);
    cycleRef.current = normalizeCycleState(s.cycleData);
    setCycleData(cycleRef.current);
  }, []);

  useEffect(() => {
    load();
    const onStorage = (e: StorageEvent) => e.key === STORAGE_KEYS.portfolio && load();
    window.addEventListener('storage', onStorage);

    if (typeof fetch === 'function') {
      fetch('/api/portfolio')
        .then(async (res) => {
          if (!res.ok) return;
          const json = (await res.json()) as { empty?: boolean; data?: unknown };
          if (json.empty) {
            const hasLocal =
              ref.current.length > 0 ||
              earnRef.current.length > 0 ||
              airdropRef.current.length > 0 ||
              cycleRef.current.events.length > 0 ||
              cycleRef.current.projects.length > 0;
            if (hasLocal) {
              pushRemote({
                version: 3,
                exportedAt: new Date().toISOString(),
                positions: ref.current,
                history: historyRef.current,
                airdrops: airdropRef.current,
                earn: earnRef.current,
                cycleData: cycleRef.current,
              });
            } else {
              setSyncStatus('synced');
            }
            return;
          }
          if (json.data) {
            const parsed = parseBackup(JSON.stringify(json.data));
            if (parsed) {
              ref.current = parsed.positions;
              setPositions(parsed.positions);
              historyRef.current = parsed.history;
              setHistory(parsed.history);
              airdropRef.current = parsed.airdrops ?? [];
              setAirdrops(airdropRef.current);
              earnRef.current = parsed.earn ?? [];
              setEarn(earnRef.current);
              cycleRef.current = parsed.cycleData ?? emptyCycleState();
              setCycleData(cycleRef.current);
              writeLocal(STORAGE_KEYS.portfolio, {
                positions: ref.current,
                history: historyRef.current,
                airdrops: airdropRef.current,
                earn: earnRef.current,
                cycleData: cycleRef.current,
              });
              setSyncStatus('synced');
            }
          }
        })
        .catch(() => {});
    }

    return () => window.removeEventListener('storage', onStorage);
  }, [load, pushRemote]);

  const persist = useCallback(
    (next: Position[], nextHistory?: PortfolioSnapshot[], nextAirdrops?: AirdropProgram[], nextEarn?: EarnPosition[], nextCycle?: CapitalCycleState) => {
      ref.current = next;
      setPositions(next);
      if (nextHistory) {
        historyRef.current = nextHistory;
        setHistory(nextHistory);
      }
      if (nextAirdrops) {
        airdropRef.current = nextAirdrops;
        setAirdrops(nextAirdrops);
      }
      if (nextEarn) {
        earnRef.current = nextEarn;
        setEarn(nextEarn);
      }
      if (nextCycle) {
        cycleRef.current = nextCycle;
        setCycleData(nextCycle);
      }
      const current = readLocal<Stored>(STORAGE_KEYS.portfolio, { positions: [], history: [] });
      const resolvedHistory = nextHistory ?? current.history ?? [];
      writeLocal(STORAGE_KEYS.portfolio, {
        positions: next,
        history: resolvedHistory,
        airdrops: airdropRef.current,
        earn: earnRef.current,
        cycleData: cycleRef.current,
      });
      pushRemote({
        version: 3,
        exportedAt: new Date().toISOString(),
        positions: next,
        history: resolvedHistory,
        airdrops: airdropRef.current,
        earn: earnRef.current,
        cycleData: cycleRef.current,
      });
    },
    [pushRemote],
  );

  const saveCycleData = useCallback(
    (updater: CapitalCycleState | ((prev: CapitalCycleState) => CapitalCycleState)) => {
      const next = typeof updater === 'function' ? updater(cycleRef.current) : updater;
      persist(ref.current, undefined, undefined, undefined, next);
    },
    [persist],
  );

  /** Create or update a lending / vault / fixed / loop / LP / borrow position. */
  const saveEarn = useCallback(
    (p: EarnPosition) => {
      const list = earnRef.current;
      const stamped = { ...p, updatedAt: new Date().toISOString() };
      persist(ref.current, undefined, undefined, list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? stamped : x)) : [...list, stamped]);
    },
    [persist],
  );
  const removeEarn = useCallback((id: string) => persist(ref.current, undefined, undefined, earnRef.current.filter((p) => p.id !== id)), [persist]);

  /** Create or update an airdrop record (touches updatedAt). */
  const saveAirdrop = useCallback(
    (a: AirdropProgram) => {
      const list = airdropRef.current;
      const stamped = { ...a, updatedAt: new Date().toISOString() };
      persist(ref.current, undefined, list.some((x) => x.id === a.id) ? list.map((x) => (x.id === a.id ? stamped : x)) : [...list, stamped]);
    },
    [persist],
  );

  const removeAirdrop = useCallback((id: string) => persist(ref.current, undefined, airdropRef.current.filter((a) => a.id !== id)), [persist]);

  const save = useCallback(
    (p: Position, touch = true) => {
      const list = ref.current;
      const stamped = touch ? { ...p, updatedAt: new Date().toISOString() } : p;
      persist(list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? stamped : x)) : [...list, stamped]);
    },
    [persist],
  );

  // A deleted position is also unlinked from its airdrop records (the records stay).
  const remove = useCallback(
    (id: string) =>
      persist(
        ref.current.filter((p) => p.id !== id),
        undefined,
        airdropRef.current.map((a) => (a.positionIds.includes(id) ? { ...a, positionIds: a.positionIds.filter((x) => x !== id), shares: a.shares ? Object.fromEntries(Object.entries(a.shares).filter(([k]) => k !== id)) : null } : a)),
      ),
    [persist],
  );

  const setHistorySnapshots = useCallback(
    (h: PortfolioSnapshot[]) => {
      historyRef.current = h;
      setHistory(h);
      const current = readLocal<Stored>(STORAGE_KEYS.portfolio, { positions: [], history: [] });
      writeLocal(STORAGE_KEYS.portfolio, { ...current, history: h, airdrops: airdropRef.current, earn: earnRef.current, cycleData: cycleRef.current });
      pushRemote({
        version: 3,
        exportedAt: new Date().toISOString(),
        positions: ref.current,
        history: h,
        airdrops: airdropRef.current,
        earn: earnRef.current,
        cycleData: cycleRef.current,
      });
    },
    [pushRemote],
  );

  const exportFile = useCallback(
    (): PortfolioFile => ({ version: 3, exportedAt: new Date().toISOString(), positions: positions ?? [], history, airdrops, earn, cycleData }),
    [positions, history, airdrops, earn, cycleData],
  );

  /** Returns the number of positions imported, or null for an invalid file. */
  const importFile = useCallback(
    (text: string): number | null => {
      const file = parseBackup(text);
      if (!file) return null;
      const merged = mergeBackup(ref.current, file);
      const byAt = new Map([...history, ...file.history].map((h) => [h.at, h]));
      persist(
        merged,
        [...byAt.values()].sort((a, b) => a.at.localeCompare(b.at)),
        mergeAirdrops(airdropRef.current, file.airdrops),
        mergeEarn(earnRef.current, file.earn),
        mergeCycleState(cycleRef.current, file.cycleData),
      );
      return file.positions.length + (file.earn?.length ?? 0) + (file.cycleData?.markets.length ?? 0);
    },
    [history, persist],
  );

  return { positions, history, airdrops, earn, cycleData, syncStatus, saveCycleData, saveEarn, removeEarn, saveAirdrop, removeAirdrop, save, remove, setHistory: setHistorySnapshots, exportFile, importFile };
}
