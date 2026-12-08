'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, Download, Loader2, Pencil, PieChart, Plus, RefreshCw, SlidersHorizontal, Upload, Wallet, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import protocols from '../../config/protocols.json';
import { usePortfolioView, type PositionView } from '../../hooks/usePortfolioView';
import { allocation, concentration } from '../../lib/portfolio/portfolio';
import { computeCyclePortfolioState } from '../../lib/portfolio/cycle-engine';
import { projectLegacyPositionsIntoCycle } from '../../lib/portfolio/cycle-bridge';
import { chainFa, KIND_LABEL, STATUS_FA } from '../../lib/portfolio/labels';
import { fmtDays } from '../../lib/portfolio/analysis';
import { formatAgo, formatDate, formatDateTime, formatNumber, formatPercent, formatToken } from '../../lib/utils/formatting';
import { maturedSummary, type MaturedSummary, type TokenSum } from '../../lib/portfolio/matured';
import type { PositionKind } from '../../types/position';
import type { ProtocolId } from '../../types/protocol';
import type { PositionStatus } from '../../lib/portfolio/valuation';
import { Num } from '../ui/num';
import { EarnSection } from './EarnSection';
import { CycleOperationForm } from './CycleForms';
import { CycleWorkspace } from './CycleWorkspace';
import { EditPositionModal } from './EditPositionModal';
import { MaturitySettlementModal } from './MaturitySettlementModal';
import { AlertList, btn, Chip, MarketIdentity, Panel, Pnl, QualityBadge, ShareBars, SnapshotChart, StatusBadge, SxPage, Usd } from './parts';

interface Filters {
  protocol: ProtocolId | 'all';
  chain: string;
  asset: string;
  kind: PositionKind | 'all';
  status: PositionStatus | 'all';
}

const ALL: Filters = { protocol: 'all', chain: 'all', asset: 'all', kind: 'all', status: 'all' };

function Select<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs text-sx-muted min-w-0">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="px-2.5 text-[15px]">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A figure in the hero band's secondary row — Kashi elevated mini-tile. */
function Figure({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 h-full flex flex-col justify-between gap-1.5 rounded-xl border border-sx-border/75 bg-sx-raised/45 px-3.5 py-3 transition-colors hover:border-sx-border">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-[11px] sm:text-xs text-sx-muted leading-4">{label}</span>
        <span className="text-[15px] font-semibold text-sx-text leading-snug break-words">{children}</span>
      </div>
      {hint && <span className="text-[11px] text-sx-faint leading-4">{hint}</span>}
    </div>
  );
}

type SortKey = 'value' | 'pnl' | 'pnlPct' | 'exit' | 'days';

const SORTERS: Record<SortKey, (x: PositionView) => number> = {
  value: (x) => x.v.netValueUsd,
  pnl: (x) => x.v.pnlUsd,
  pnlPct: (x) => x.v.pnlPct,
  exit: (x) => x.v.exit.proceedsUsd,
  days: (x) => (x.v.status === 'closed' ? Infinity : x.v.daysLeft),
};

function sortViews(views: PositionView[], key: SortKey, dir: 1 | -1): PositionView[] {
  const f = SORTERS[key];
  // Unknown values (no price) always sink to the bottom.
  return [...views].sort((a, b) => {
    const x = f(a);
    const y = f(b);
    if (!Number.isFinite(x) && !Number.isFinite(y)) return 0;
    if (!Number.isFinite(x)) return 1;
    if (!Number.isFinite(y)) return -1;
    return (x - y) * dir;
  });
}

/**
 * All positions side by side: one row each, the same columns for every row so
 * many positions stay comparable. On narrow screens the table scrolls sideways
 * while the position column stays pinned.
 */
export function PositionTable({ views, onEdit, onSettle }: { views: PositionView[]; onEdit?: (x: PositionView) => void; onSettle?: (x: PositionView) => void }) {
  const router = useRouter();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'value', dir: -1 });
  const rows = sortViews(views, sort.key, sort.dir);
  const Th = ({ k, children }: { k?: SortKey; children: ReactNode }) => {
    const active = k && sort.key === k;
    return (
      <th scope="col" className="px-4 py-3 font-normal text-right whitespace-nowrap" aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
        {k ? (
          <button type="button" onClick={() => setSort({ key: k, dir: active ? (sort.dir === 1 ? -1 : 1) : -1 })} className={`tap inline-flex items-center gap-1 min-h-10 hover:text-sx-text transition-colors ${active ? 'text-sx-text font-semibold' : ''}`}>
            {children}
            {active ? sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : <ArrowUpDown size={12} className="opacity-40" />}
          </button>
        ) : (
          children
        )}
      </th>
    );
  };
  return (
    <>
    <PositionCards rows={rows} onEdit={onEdit} onSettle={onSettle} />
    <div className="hidden md:block sx-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className="text-xs text-sx-muted border-b border-sx-border bg-sx-raised/40">
              <th scope="col" className="sticky right-0 z-10 bg-sx-raised px-4 py-3 font-normal text-right min-w-[16rem]">پوزیشن</th>
              <Th>وضعیت</Th>
              <Th k="value">ارزش خالص</Th>
              <Th k="pnl">سود و زیان</Th>
              <Th k="exit">خروج اکنون</Th>
              <Th k="days">تا سررسید</Th>
              <Th>داده</Th>
              <th scope="col" className={onEdit ? 'w-28' : 'w-8'} aria-label="عملیات" />
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const { p, v } = x;
              const isCycle = p.id.startsWith('cycle-mkt-');
              const missingUnits = v.status !== 'closed' && (!Number.isFinite(v.ledger.units) || v.ledger.units <= 0);
              const href = `/portfolio/${encodeURIComponent(p.id)}`;
              const warn = x.alerts.filter((a) => a.level === 'danger' || a.level === 'warning').length;
              return (
                <tr key={p.id} onClick={() => (isCycle && onEdit ? onEdit(x) : router.push(href))} className="group border-b border-sx-border last:border-b-0 cursor-pointer hover:bg-sx-raised/50 transition-colors">
                  <td className="sticky right-0 z-10 bg-sx-surface group-hover:bg-sx-raised px-4 py-3.5 transition-colors">
                    {isCycle && onEdit ? (
                      <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(x); }} className="block w-full text-right py-1 min-h-11">
                        <MarketIdentity p={p} size={32} />
                      </button>
                    ) : (
                      <Link href={href} onClick={(e) => e.stopPropagation()} className="block py-1 min-h-11">
                        <MarketIdentity p={p} size={32} />
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge s={v.status} />
                      {missingUnits && <Chip tone="warning">بدون مقدار توکن</Chip>}
                      {warn > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs text-sx-orange">
                          <AlertTriangle size={11} /> <Num>{formatNumber(warn, 0)}</Num> هشدار
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-[15px]">
                    <Usd x={v.netValueUsd} />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <Pnl usd={v.pnlUsd} pct={v.pnlPct} size="sm" word={false} />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex flex-col gap-0.5">
                      <Usd x={v.exit.proceedsUsd} />
                      {v.exit.quality === 'estimate' && <span className="text-xs text-sx-orange">تخمینی</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">{v.status === 'closed' ? <span className="text-sx-muted">بسته شده</span> : fmtDays(v.daysLeft)}</td>
                  <td className="px-4 py-3.5 whitespace-nowrap">{v.status === 'closed' ? <span className="text-sx-faint">—</span> : <QualityBadge q={v.tokenPrice.quality} />}</td>
                  <td className="pl-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      {onSettle && v.matured && v.status !== 'closed' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSettle(x);
                          }}
                          className={`${btn.secondary} !min-h-8 !px-2.5 !text-xs`}
                        >
                          تسویه
                        </button>
                      )}
                      {onEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(x);
                          }}
                          className={`${btn.ghost} !min-h-8 !px-2.5 !text-xs`}
                          aria-label={`ویرایش ${p.marketName}`}
                        >
                          <Pencil size={13} aria-hidden /> ویرایش
                        </button>
                      )}
                      {!isCycle && <ChevronLeft size={16} className="text-sx-faint group-hover:text-sx-accent transition-colors" aria-hidden />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
    </>
  );
}

/** Phones: one compact card per position — what it is, its value and result, how long is left. */
function PositionCards({ rows, onEdit, onSettle }: { rows: PositionView[]; onEdit?: (x: PositionView) => void; onSettle?: (x: PositionView) => void }) {
  return (
    <ul className="md:hidden flex flex-col gap-2">
      {rows.map((x) => {
        const { p, v, alerts } = x;
        const isCycle = p.id.startsWith('cycle-mkt-');
        const missingUnits = v.status !== 'closed' && (!Number.isFinite(v.ledger.units) || v.ledger.units <= 0);
        const warn = alerts.filter((a) => a.level === 'danger' || a.level === 'warning').length;
        const content = (
          <>
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0 flex-1">
                <MarketIdentity p={p} size={32} />
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <StatusBadge s={v.status} />
                {missingUnits && <Chip tone="warning">بدون مقدار توکن</Chip>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-sx-border/60 bg-sx-raised/35 p-3 text-sm">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] text-sx-faint">ارزش خالص</span>
                <span className="font-medium"><Usd x={v.netValueUsd} /></span>
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] text-sx-faint">تا سررسید</span>
                <span className="font-medium">{v.status === 'closed' ? 'بسته شده' : fmtDays(v.daysLeft)}</span>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-2 border-t border-sx-border/50 pt-2 min-w-0">
                <span className="text-[11px] text-sx-faint shrink-0">سود و زیان</span>
                <Pnl usd={v.pnlUsd} pct={v.pnlPct} size="sm" word={false} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-sx-border/60 pt-2.5">
              {warn > 0 ? (
                <span className="inline-flex items-center gap-1 text-xs text-sx-orange">
                  <AlertTriangle size={11} aria-hidden /> <Num>{formatNumber(warn, 0)}</Num> هشدار
                </span>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-1.5">
                {onSettle && v.matured && v.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onSettle(x);
                    }}
                    className={`${btn.secondary} !min-h-8 !px-2.5 !text-xs`}
                  >
                    تسویه
                  </button>
                )}
                {onEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onEdit(x);
                    }}
                    className={`${btn.ghost} !min-h-8 !px-2.5 !text-xs`}
                  >
                    <Pencil size={13} aria-hidden /> ویرایش
                  </button>
                )}
              </div>
            </div>
          </>
        );
        return (
          <li key={p.id}>
            {isCycle && onEdit ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => onEdit(x)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onEdit(x);
                  }
                }}
                className="sx-card p-4 flex flex-col gap-3 hover:bg-sx-raised/50 active:scale-[0.99] transition cursor-pointer"
              >
                {content}
              </div>
            ) : (
              <Link href={`/portfolio/${encodeURIComponent(p.id)}`} className="sx-card p-4 flex flex-col gap-3 hover:bg-sx-raised/50 active:scale-[0.99] transition">
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Tokens({ list }: { list: TokenSum[] }) {
  if (!list.length) return <span className="text-sx-faint">—</span>;
  return (
    <span className="flex flex-col gap-0.5">
      {list.map((t) => (
        <span key={t.token} className="whitespace-nowrap">
          <Num>{formatToken(t.amount, t.token, 4)}</Num>
          {t.usd !== null && (
            <span className="text-xs text-sx-faint">
              {' '}
              (<Usd x={t.usd} digits={2} />)
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

function Out({ m, asset }: { m: MaturedSummary; asset: string }) {
  if (!m.estimated) return <Tokens list={m.received} />;
  return (
    <span className="flex flex-col gap-0.5">
      {m.received.length > 0 && <Tokens list={m.received} />}
      <span className="whitespace-nowrap">
        ≈ <Num>{formatToken(m.estimateUnits ?? 0, asset || 'واحد دارایی', 4)}</Num>
      </span>
      <span className="text-xs text-sx-orange">تخمینی{m.estimateUsd !== null && Number.isFinite(m.estimateUsd) ? <> · <Usd x={m.estimateUsd} /></> : null}</span>
    </span>
  );
}

/** P&L, or why it is unknown (no invented prices). */
const MaturedPnl = ({ m, asset, drop }: { m: MaturedSummary; asset: string; drop?: number | null }) =>
  Number.isFinite(m.pnlUsd) ? (
    <span className="flex flex-col gap-0.5">
      <Pnl usd={m.pnlUsd} pct={m.pnlPct} size="sm" />
      {drop !== undefined && (
        <span className="text-xs text-sx-muted flex flex-wrap items-center gap-x-1.5">
          <span>ایردراپ {drop === null ? '—' : <Usd x={drop} />}</span>
          <span aria-hidden>·</span>
          <span>کل {drop === null ? '—' : <Usd x={m.pnlUsd + drop} />}</span>
        </span>
      )}
    </span>
  ) : (
    <span className="text-sx-faint text-sm" title={`قیمت دلاری ${asset || 'دارایی پایه'} در دسترس نیست`}>
      — <span className="text-xs">بدون قیمت</span>
    </span>
  );

/** This position's airdrop result (its share), undefined when it has none recorded. */
const airdropOf = (x: PositionView): number | null | undefined => {
  const got = x.airdrops.filter((a) => a.summary.received > 0 || a.summary.stage === 'none');
  if (!got.length) return undefined;
  return got.some((a) => a.summary.totalUsd === null) ? null : got.reduce((s, a) => s + (a.summary.totalUsd as number) * a.share, 0);
};

const exitDate = (m: MaturedSummary) =>
  m.exitedAt ? (
    formatDateTime(m.exitedAt)
  ) : (
    <span className="flex flex-col">
      <span>{formatDate(m.maturity)}</span>
      <span className="text-xs text-sx-orange">خروج ثبت نشده</span>
    </span>
  );

/**
 * Positions past their maturity date, in short: entry and exit dates, what was paid
 * in, what came out, and the P&L. Only recorded events count; an exit that isn't
 * recorded yet is shown as an estimate and labelled.
 */
export function MaturedSection({ views, onSettle }: { views: PositionView[]; onSettle?: (x: PositionView) => void }) {
  const rows = views
    .filter((x) => x.v.matured)
    .map((x) => ({ x, m: maturedSummary(x.p, x.v) }))
    .sort((a, b) => b.m.maturity.localeCompare(a.m.maturity));
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-3 min-w-0" aria-labelledby="matured-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 id="matured-h" className="text-lg font-semibold">
            سررسیدشده
          </h2>
          <span className="inline-flex items-center rounded-full border border-sx-border bg-sx-raised/60 px-2.5 py-0.5 text-xs text-sx-muted">
            <Num>{formatNumber(rows.length, 0)}</Num>
          </span>
        </div>
      </div>

      {/* Desktop */}
      <div className="hidden md:block sx-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[58rem] text-sm">
            <caption className="sr-only">خلاصه‌ی پوزیشن‌های سررسیدشده</caption>
            <thead>
              <tr className="text-xs text-sx-muted border-b border-sx-border bg-sx-raised/40">
                {['پوزیشن', 'تاریخ ورود', 'تاریخ خروج', 'ارز ورودی', 'مقدار خروجی', 'سود و زیان', ...(onSettle ? ['عملیات'] : [])].map((h) => (
                  <th key={h} scope="col" className="px-3 py-3 font-normal text-right whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ x, m }) => (
                <tr key={m.id} className="border-b border-sx-border last:border-b-0 align-top hover:bg-sx-raised/35 transition-colors">
                  <td className="px-3 py-3">
                    <Link href={`/portfolio/${encodeURIComponent(x.p.id)}`} className="block">
                      <MarketIdentity p={x.p} size={32} />
                    </Link>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{m.enteredAt ? formatDateTime(m.enteredAt) : '—'}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{exitDate(m)}</td>
                  <td className="px-3 py-3">
                    <Tokens list={m.paid} />
                  </td>
                  <td className="px-3 py-3">
                    <Out m={m} asset={x.p.assetSymbol} />
                  </td>
                  <td className="px-3 py-3 max-w-[14rem]">
                    <MaturedPnl m={m} asset={x.p.assetSymbol} drop={airdropOf(x)} />
                  </td>
                  {onSettle && (
                    <td className="px-3 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSettle(x)}
                        className={`${m.estimated ? btn.secondary : btn.ghost} !min-h-9 !px-3 !text-xs whitespace-nowrap`}
                      >
                        {m.estimated ? 'ثبت تسویه سررسید و پاداش' : 'ویرایش تسویه'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile */}
      <ul className="md:hidden flex flex-col gap-3">
        {rows.map(({ x, m }) => (
          <li key={m.id} className="sx-card p-4 flex flex-col gap-3">
            <Link href={`/portfolio/${encodeURIComponent(x.p.id)}`} className="block">
              <MarketIdentity p={x.p} size={32} />
            </Link>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-sx-muted">تاریخ ورود</dt>
                <dd>{m.enteredAt ? formatDateTime(m.enteredAt) : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-sx-muted">تاریخ خروج</dt>
                <dd>{exitDate(m)}</dd>
              </div>
              <div>
                <dt className="text-xs text-sx-muted">ارز ورودی</dt>
                <dd>
                  <Tokens list={m.paid} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sx-muted">مقدار خروجی</dt>
                <dd>
                  <Out m={m} asset={x.p.assetSymbol} />
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-sx-muted">سود و زیان</dt>
                <dd>
                  <MaturedPnl m={m} asset={x.p.assetSymbol} drop={airdropOf(x)} />
                </dd>
              </div>
            </dl>
            {onSettle && (
              <button type="button" onClick={() => onSettle(x)} className={m.estimated ? btn.secondary : btn.ghost}>
                {m.estimated ? 'ثبت تسویه سررسید و پاداش' : 'ویرایش تسویه'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Portfolio() {
  const { positions, views, totals, airdropTotals, history, save, remove, refresh, refreshing, updatedAt, exportFile, importFile, earn, saveEarn, removeEarn, cycleData, saveCycleData } = usePortfolioView();
  const [f, setF] = useState<Filters>(ALL);
  const [message, setMessage] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [settlingView, setSettlingView] = useState<PositionView | null>(null);
  const [editingView, setEditingView] = useState<PositionView | null>(null);
  const [showOpModal, setShowOpModal] = useState(false);
  const [opInitialKind, setOpInitialKind] = useState<'buy_market' | 'points'>('buy_market');
  const fileRef = useRef<HTMLInputElement>(null);

  const mergedCycleState = useMemo(
    () => projectLegacyPositionsIntoCycle(positions ?? [], cycleData),
    [positions, cycleData],
  );
  const liveMarketPrices = useMemo(() => {
    const map: Record<string, { priceUsd: number; at: string; source: 'market' | 'manual' }> = {};
    for (const x of views) {
      if (x.v.tokenPrice.quality === 'missing' || x.v.assetUsd.quality === 'missing') continue;
      const px = x.v.tokenPrice.value * x.v.assetUsd.value;
      if (!Number.isFinite(px)) continue;
      const entry = {
        priceUsd: px,
        at: updatedAt ? new Date(updatedAt).toISOString() : new Date().toISOString(),
        source: (x.v.tokenPrice.quality === 'manual' ? 'manual' : 'market') as 'market' | 'manual',
      };
      map[x.p.id] = entry;
      if (x.p.id.startsWith('cycle-mkt-')) {
        map[x.p.id.replace(/^cycle-mkt-/, '')] = entry;
      } else {
        map[`legacy-mkt-${x.p.id}`] = entry;
      }
      if (x.p.marketId) {
        map[x.p.marketId] = entry;
        map[`${x.p.protocol}:${x.p.marketId}`] = entry;
      }
    }
    return map;
  }, [views, updatedAt]);
  const computedCycle = useMemo(
    () => computeCyclePortfolioState(mergedCycleState, liveMarketPrices),
    [mergedCycleState, liveMarketPrices],
  );

  const options = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
    return {
      protocols: uniq(views.map((x) => x.p.protocol)) as ProtocolId[],
      chains: uniq(views.map((x) => x.p.chain)),
      assets: uniq(views.map((x) => x.p.assetSymbol || x.p.marketName)),
    };
  }, [views]);

  const shown = views.filter(
    (x) =>
      (f.protocol === 'all' || x.p.protocol === f.protocol) &&
      (f.chain === 'all' || x.p.chain === f.chain) &&
      (f.asset === 'all' || (x.p.assetSymbol || x.p.marketName) === f.asset) &&
      (f.kind === 'all' || x.p.kind === f.kind) &&
      (f.status === 'all' || x.v.status === f.status),
  );

  const byChain = allocation(views, (x) => x.p.chain);
  const byProtocol = allocation(views, (x) => x.p.protocol);
  const byAsset = allocation(views, (x) => x.p.assetSymbol || x.p.marketName);
  const hhi = concentration(byAsset);
  const alerts = views.flatMap((x) => x.alerts.filter((a) => a.level !== 'info').map((a) => ({ ...a, text: `${KIND_LABEL[x.p.kind]} ${x.p.marketName}: ${a.text}` })));
  const open = views.filter((x) => x.v.status !== 'closed').length;

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportFile(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yieldx-portfolio-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const doImport = async (file: File) => {
    const n = importFile(await file.text());
    setMessage(n === null ? 'فایل پشتیبان معتبر نیست.' : `${formatNumber(n, 0)} پوزیشن بازیابی شد.`);
  };

  const activeFilterCount = Object.values(f).filter((v) => v !== 'all').length;

  if (positions === null) {
    return (
      <SxPage>
        <div className="flex items-center justify-between gap-3 animate-pulse">
          <div className="flex flex-col gap-2">
            <div className="h-7 w-36 rounded-lg bg-sx-raised/70" />
            <div className="h-5 w-28 rounded-full bg-sx-raised/50" />
          </div>
          <div className="h-11 w-36 rounded-xl bg-sx-raised/70" />
        </div>
        <div className="spotlight p-5 md:p-7 flex flex-col gap-5 animate-pulse">
          <div className="flex justify-between items-end gap-4">
            <div className="h-10 w-44 rounded-lg bg-sx-raised/70" />
            <div className="h-8 w-36 rounded-lg bg-sx-raised/60" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 border-t border-sx-border pt-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-16 rounded-xl bg-sx-raised/60" />
            ))}
          </div>
        </div>
        <div className="sx-card p-5 flex flex-col gap-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-sx-raised/50" />
          ))}
        </div>
      </SxPage>
    );
  }

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept="application/json,.json"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) doImport(file);
        e.target.value = '';
      }}
    />
  );

  return (
    <SxPage>
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-1.5">
          <h1 className="page-title">پرتفوی من</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sx-border bg-sx-surface/80 px-2.5 py-0.5 text-xs text-sx-muted w-fit">
            {refreshing ? <Loader2 size={12} className="animate-spin text-sx-accent" aria-hidden /> : <span className={`size-1.5 rounded-full ${updatedAt ? 'bg-sx-green' : 'bg-sx-faint'}`} aria-hidden />}
            {updatedAt ? <>به‌روز {formatAgo(updatedAt)}</> : views.length ? 'در حال دریافت قیمت‌ها' : 'بدون پوزیشن'}
          </span>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-sx-border bg-sx-surface/75 p-0.5">
            <button type="button" onClick={refresh} disabled={refreshing} className={`${btn.ghost} !min-h-9 !px-2.5`} aria-label="تازه‌سازی" title="تازه‌سازی قیمت‌ها">
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden />
            </button>
            <button type="button" onClick={doExport} disabled={!views.length} className={`${btn.ghost} !min-h-9 !px-2.5`} aria-label="دریافت فایل پشتیبان" title="پشتیبان">
              <Download size={15} aria-hidden />
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={`${btn.ghost} !min-h-9 !px-2.5`} aria-label="بازیابی از فایل" title="بازیابی">
              <Upload size={15} aria-hidden />
            </button>
          </div>
          {fileInput}
          <button type="button" onClick={() => setShowOpModal(true)} className={`${btn.primary} flex-1 sm:flex-initial`}>
            <Plus size={16} aria-hidden /> ثبت عملیات
          </button>
        </div>
        {message && <p className="w-full text-sm text-sx-blue" role="status">{message}</p>}
      </header>

      {views.length === 0 ? (
        <section className="sx-hero px-6 py-12 flex flex-col items-center gap-4 text-center">
          <span className="grid place-items-center size-14 rounded-full bg-sx-accent/15 text-sx-accent">
            <Wallet size={26} aria-hidden />
          </span>
          <h2 className="text-xl font-semibold">هنوز پوزیشنی ثبت نشده</h2>
          <button type="button" onClick={() => setShowOpModal(true)} className={btn.primary}>
            <Plus size={16} aria-hidden /> ثبت عملیات
          </button>
        </section>
      ) : (
        <>
          <section className="spotlight p-5 md:p-7 flex flex-col gap-5" aria-label="خلاصه">
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-sx-muted">ارزش خالص فعلی</span>
                <span className="hero-num">
                  <Usd x={totals.netValueUsd} />
                </span>
                {totals.unpriced > 0 && <span className="text-xs text-sx-orange">{formatNumber(totals.unpriced, 0)} پوزیشن بدون قیمت</span>}
              </div>
              <div className="flex flex-col items-start gap-1">
                <span className="text-xs text-sx-muted">سود و زیان خالص کل</span>
                <Pnl usd={totals.pnlUsd} pct={totals.pnlPct} size="lg" />
                <span className="text-[11px] text-sx-faint">ارزش فعلی + پاداش‌های دریافتی − اصل سرمایه ورودی و کارمزد</span>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3 border-t border-sx-border pt-5">
              {(() => {
                const reinvestedUsd = computedCycle.activeEvents.reduce((s, e) => {
                  if (e.type === 'reinvest_market') return s + (e.usdValueAtTime ?? 0);
                  const lotAmt = (e.sourceAllocations ?? [])
                    .filter((a) => a.sourceType === 'lot')
                    .reduce((acc, a) => acc + (a.usdValueAtUse ?? 0), 0);
                  return s + lotAmt;
                }, 0);
                const externalCapital =
                  computedCycle.activeEvents.length > 0 && computedCycle.summary.totalNewCapitalUsd > 0
                    ? computedCycle.summary.totalNewCapitalUsd
                    : totals.investedUsd;
                const reinvestedHint =
                  reinvestedUsd > 0.01 ? (
                    <>چرخش مجدد از پاداش: <Usd x={reinvestedUsd} /></>
                  ) : (
                    'سرمایه خارج از پرتفوی'
                  );
                const recoveryPct =
                  externalCapital > 0 && totals.incomeUsd > 0 ? (totals.incomeUsd / externalCapital) * 100 : null;
                const incomeHint =
                  recoveryPct !== null ? (
                    <>معادل <Num>{formatPercent(recoveryPct, 0)}</Num> از اصل سرمایه</> 
                  ) : undefined;
                return (
                  <>
                    <Figure label="اصل سرمایه ورودی" hint={reinvestedHint}>
                      <Usd x={externalCapital} />
                    </Figure>
                    <Figure label="پاداش و درآمد Claim شده" hint={incomeHint}>
                      <Usd x={totals.incomeUsd} />
                    </Figure>
                  </>
                );
              })()}
              <Figure label="تحقق‌یافته">
                <Pnl usd={totals.realizedUsd} size="sm" word={false} />
              </Figure>
              <Figure label="تحقق‌نیافته">
                <Pnl usd={totals.unrealizedUsd} size="sm" word={false} />
              </Figure>
              <Figure label="کارمزد و بهره">
                <Usd x={totals.feesUsd} />
              </Figure>
              <Figure label="بدهی">
                <Usd x={totals.debtUsd} />
              </Figure>
            </div>
            {airdropTotals.programs > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-sx-border pt-4">
                <Figure label="ایردراپ" hint={airdropTotals.unknown ? `${formatNumber(airdropTotals.unknown, 0)} بدون قیمت` : undefined}>
                  <Pnl usd={airdropTotals.usd} size="sm" word={false} />
                </Figure>
                <Figure label="کل با ایردراپ">
                  <Pnl usd={totals.pnlUsd + airdropTotals.usd} size="sm" />
                </Figure>
              </div>
            )}
          </section>

          {alerts.length > 0 && (
            <section className="flex flex-col gap-2" aria-labelledby="pf-alerts">
              <h2 id="pf-alerts" className="text-sm font-semibold text-sx-muted">
                هشدارها
              </h2>
              <AlertList alerts={alerts} />
            </section>
          )}

          <section className="flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-medium">پوزیشن‌ها</h2>
                <span className="inline-flex items-center rounded-full border border-sx-border bg-sx-raised/60 px-2.5 py-0.5 text-xs text-sx-muted">
                  <Num>{formatNumber(open, 0)}</Num> باز · <Num>{formatNumber(views.length, 0)}</Num> کل
                </span>
              </div>
              {views.length > 3 && (
                <div className="flex items-center gap-1.5">
                  {activeFilterCount > 0 && (
                    <button type="button" onClick={() => setF(ALL)} className={`${btn.ghost} !text-xs text-sx-accent`}>
                      پاک کردن فیلترها (<Num>{formatNumber(activeFilterCount, 0)}</Num>)
                    </button>
                  )}
                  <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} className={btn.ghost}>
                    <SlidersHorizontal size={15} aria-hidden /> فیلتر
                  </button>
                </div>
              )}
            </div>
            {showFilters && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 rounded-xl border border-sx-border bg-sx-raised/35 p-3">
                <Select label="پلتفرم" value={f.protocol} onChange={(protocol) => setF({ ...f, protocol })} options={[{ value: 'all', label: 'همه' }, ...options.protocols.map((p) => ({ value: p, label: protocols[p].name }))]} />
                <Select label="شبکه" value={f.chain} onChange={(chain) => setF({ ...f, chain })} options={[{ value: 'all', label: 'همه' }, ...options.chains.map((c) => ({ value: c, label: chainFa(c) }))]} />
                <Select label="دارایی" value={f.asset} onChange={(asset) => setF({ ...f, asset })} options={[{ value: 'all', label: 'همه' }, ...options.assets.map((a) => ({ value: a, label: a }))]} />
                <Select label="استراتژی" value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[{ value: 'all', label: 'همه' }, { value: 'pt', label: 'PT' }, { value: 'yt', label: 'YT' }, { value: 'loop', label: 'PT Loop' }]} />
                <Select label="وضعیت" value={f.status} onChange={(status) => setF({ ...f, status })} options={[{ value: 'all', label: 'همه' }, ...(['open', 'matured', 'closed'] as const).map((s) => ({ value: s, label: STATUS_FA[s] }))]} />
              </div>
            )}
            {shown.length ? <PositionTable views={shown} onEdit={setEditingView} onSettle={setSettlingView} /> : <p className="sx-card text-sm text-sx-muted text-center py-10">پوزیشنی با این فیلترها نیست.</p>}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <Panel title="عملکرد" icon={<PieChart size={17} />}>
              <SnapshotChart label="ارزش خالص" points={history.map((h) => ({ t: new Date(h.at).getTime(), y: h.netValueUsd }))} />
            </Panel>
            <Panel title="تخصیص">
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2.5">
                  <h3 className="text-xs text-sx-muted">شبکه</h3>
                  <ShareBars slices={byChain} name={chainFa} />
                </div>
                <div className="flex flex-col gap-2.5">
                  <h3 className="text-xs text-sx-muted">پروتکل</h3>
                  <ShareBars slices={byProtocol} name={(k) => <span dir="ltr">{protocols[k as ProtocolId]?.name ?? k}</span>} />
                </div>
                <div className="flex flex-col gap-2.5">
                  <h3 className="text-xs text-sx-muted">دارایی</h3>
                  <ShareBars slices={byAsset} name={(k) => <span dir="ltr">{k}</span>} />
                </div>
              </div>
              {byAsset.length > 0 && byAsset[0].share >= 50 && (
                <p className={`text-sm ${hhi > 5000 ? 'text-sx-orange' : 'text-sx-muted'}`}>
                  تمرکز بالا: <Num>{formatPercent(byAsset[0].share, 0)}</Num> در <bdi dir="ltr">{byAsset[0].key}</bdi>
                </p>
              )}
            </Panel>
          </div>
        </>
      )}

      <MaturedSection views={views} onSettle={setSettlingView} />

      <CycleWorkspace
        cycleData={cycleData}
        saveCycleData={saveCycleData}
        livePrices={liveMarketPrices}
        positions={positions ?? []}
        views={views}
        onSavePosition={save}
        onRemovePosition={remove}
        onOpenOperations={(kind) => {
          setOpInitialKind(kind === 'points' ? 'points' : 'buy_market');
          setShowOpModal(true);
        }}
      />

      {showOpModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ثبت عملیات"
          onClick={() => setShowOpModal(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[92dvh] sm:max-h-[88dvh] overflow-hidden rounded-t-2xl sm:rounded-2xl border border-sx-border bg-sx-surface sx-pop flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-6 pt-3 pb-3 border-b border-sx-border bg-sx-surface flex flex-col gap-2.5">
              <div className="mx-auto h-1 w-10 rounded-full bg-sx-border-strong sm:hidden" aria-hidden />
              <header className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-sx-text">ثبت عملیات</h2>
                <button type="button" onClick={() => setShowOpModal(false)} className={`${btn.ghost} !min-h-10 !px-2.5`} aria-label="بستن">
                  <X size={18} />
                </button>
              </header>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6">
              <CycleOperationForm
                state={mergedCycleState}
                heldAssets={computedCycle.heldAssets}
                onSaveState={saveCycleData}
                initialOp={opInitialKind}
                onDone={() => setShowOpModal(false)}
              />
            </div>
          </div>
        </div>
      )}

      {editingView && (
        <EditPositionModal
          view={editingView}
          cycleData={mergedCycleState}
          onSavePosition={save}
          onRemovePosition={remove}
          onSaveCycleData={saveCycleData}
          onClose={() => setEditingView(null)}
        />
      )}

      {settlingView && (
        <MaturitySettlementModal
          view={settlingView}
          onSavePosition={save}
          onSaveCycleData={saveCycleData}
          onClose={() => setSettlingView(null)}
        />
      )}

      <EarnSection earn={earn} saveEarn={saveEarn} removeEarn={removeEarn} />

      <footer className="border-t border-sx-border pt-4 text-xs text-sx-faint">
        داده‌ها در همین مرورگر ذخیره می‌شوند؛ پشتیبان بگیرید.
      </footer>
    </SxPage>
  );
}
