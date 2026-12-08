'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Award,
  Coins,
  Filter,
  GitBranch,
  History,
  Layers,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { CapitalCycleState, CycleMarket, FinancialEvent, PricingStatus } from '../../types/cycle';
import type { Position } from '../../types/position';
import type { PositionView } from '../../hooks/usePortfolioView';
import { computeCyclePortfolioState, type PortfolioFilters } from '../../lib/portfolio/cycle-engine';
import { computeYtPortfolioSummary, projectLegacyPositionsIntoCycle } from '../../lib/portfolio/cycle-bridge';
import {
  CYCLE_EVENT_FA,
  LOT_ORIGIN_FA,
  MARKET_STATUS_FA,
  MARKET_STATUS_TONE,
} from '../../lib/portfolio/cycle-storage';
import { fetchMarket, fetchMarketsShared } from '../../lib/data/market-data';
import { lookupRewardPrice } from '../../lib/portfolio/price-lookup';
import type { ProtocolId } from '../../types/protocol';
import { chainFa, protocolLogo } from '../../lib/portfolio/labels';
import { newId } from '../../lib/portfolio/portfolio';
import { tokenInfo } from '../../lib/portfolio/tokens';
import { formatDate, formatDateTime, formatNumber, formatToken } from '../../lib/utils/formatting';
import { LogoWithNetwork } from '../ui/asset-identity';
import { DateField, NumberField, SelectField } from '../ui/field';
import { Num } from '../ui/num';
import { TokenLogo } from '../ui/token-logo';
import { btn, Chip, Panel, Pnl, Segmented, Stat, StatGrid, Usd } from './parts';
import type { OperationKind } from './CycleForms';
import { INVESTMENT_GOALS } from './CyclePickers';
import { EditPositionModal } from './EditPositionModal';
import { MaturitySettlementModal } from './MaturitySettlementModal';

type Tab = 'overview' | 'projects' | 'timeline' | 'assets' | 'operations' | 'points';

interface Props {
  cycleData: CapitalCycleState;
  saveCycleData: (updater: CapitalCycleState | ((prev: CapitalCycleState) => CapitalCycleState)) => void;
  livePrices?: Record<string, { priceUsd: number; at: string; source: PricingStatus }>;
  positions?: Position[];
  views?: PositionView[];
  onSavePosition?: (p: Position) => void;
  onRemovePosition?: (id: string) => void;
  onOpenOperations?: (kind?: OperationKind) => void;
}

export function CycleWorkspace({
  cycleData,
  saveCycleData,
  livePrices = {},
  positions = [],
  views = [],
  onSavePosition,
  onRemovePosition,
  onOpenOperations,
}: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [filters, setFilters] = useState<PortfolioFilters>({
    projectId: 'all',
    cycleId: 'all',
    tokenSymbol: 'all',
    chain: 'all',
    marketId: 'all',
    fromDate: '',
    toDate: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<FinancialEvent | null>(null);
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [manualPriceVal, setManualPriceVal] = useState(NaN);
  const [editingMarketId, setEditingMarketId] = useState<string | null>(null);
  const [editingMarket, setEditingMarket] = useState<CycleMarket | null>(null);
  const [manualMarketPrice, setManualMarketPrice] = useState(NaN);
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);
  const [editPointsVal, setEditPointsVal] = useState(NaN);
  const [settlingView, setSettlingView] = useState<PositionView | null>(null);
  const [confirmDeleteMarketId, setConfirmDeleteMarketId] = useState<string | null>(null);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<'active' | 'all' | 'reversed'>('active');
  const [timelineDesc, setTimelineDesc] = useState(false);
  const [fetchedPrices, setFetchedPrices] = useState<Record<string, { priceUsd: number; at: string; source: PricingStatus }>>({});

  const mergedCycleData = useMemo(
    () => projectLegacyPositionsIntoCycle(positions, cycleData),
    [positions, cycleData],
  );

  const combinedPrices = useMemo(
    () => ({ ...fetchedPrices, ...livePrices }),
    [fetchedPrices, livePrices],
  );

  const computed = useMemo(
    () => computeCyclePortfolioState(mergedCycleData, combinedPrices, Date.now(), filters),
    [mergedCycleData, combinedPrices, filters],
  );

  const ytSummary = useMemo(
    () => computeYtPortfolioSummary(computed, views),
    [computed, views],
  );

  // Auto-fetch live prices for held assets in the cycle portfolio
  const heldKeySignature = computed.heldAssets.map((h) => h.assetKey).sort().join('|');
  useEffect(() => {
    if (!computed.heldAssets.length) return;
    const ctrl = new AbortController();
    Promise.all(
      computed.heldAssets.map(async (h) => {
        if (livePrices[h.assetKey] || mergedCycleData.manualAssetPrices[h.assetKey]) return null;
        const res = await lookupRewardPrice(
          { symbol: h.asset.symbol, chain: h.asset.chain, address: h.asset.address },
          ctrl.signal,
        );
        if (res.valid && res.priceUsd !== null) {
          return [
            h.assetKey,
            { priceUsd: res.priceUsd, at: res.updatedAt || new Date().toISOString(), source: 'market' as PricingStatus },
          ] as const;
        }
        return null;
      }),
    )
      .then((entries) => {
        if (ctrl.signal.aborted) return;
        const valid = entries.filter((x): x is readonly [string, { priceUsd: number; at: string; source: PricingStatus }] => x !== null);
        if (valid.length > 0) setFetchedPrices((prev) => ({ ...prev, ...Object.fromEntries(valid) }));
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by held asset keys
  }, [heldKeySignature]);

  // Auto-fetch live Pendle / DEX prices for open CycleMarkets (even if liveMarketId is missing)
  const liveMktSignature = mergedCycleData.markets
    .filter((m) => m.status === 'active')
    .map((m) => `${m.id}:${m.protocol ?? 'pendle'}:${m.liveMarketId ?? ''}:${m.tokenName}:${m.chain}:${m.maturityDate}:${m.assetType}`)
    .sort()
    .join('|');
  useEffect(() => {
    const targets = mergedCycleData.markets.filter(
      (m) =>
        m.status === 'active' &&
        !livePrices[m.id] &&
        !livePrices[`cycle-mkt-${m.id}`] &&
        !m.manualPriceUsd,
    );
    if (!targets.length) return;
    const ctrl = new AbortController();
    Promise.all(
      targets.map(async (m) => {
        const proto = (m.protocol || 'pendle').toLowerCase() as ProtocolId;
        if (m.liveMarketId) {
          try {
            const { market } = await fetchMarket(proto, m.liveMarketId, 0, ctrl.signal);
            const tokenPx = m.assetType.toUpperCase() === 'PT' ? market.ptPrice : market.ytPrice;
            const assetUsd = market.underlyingPrice ?? 1;
            if (Number.isFinite(tokenPx) && Number.isFinite(assetUsd)) {
              return [
                m.id,
                { priceUsd: tokenPx * assetUsd, at: new Date().toISOString(), source: 'market' as PricingStatus },
              ] as const;
            }
          } catch {
            // fallback to list lookup below
          }
        }
        try {
          const { markets } = await fetchMarketsShared(proto);
          const nameLower = m.name.trim().toLowerCase();
          const symLower = m.tokenName.trim().toLowerCase();
          const ch = m.chain.trim().toLowerCase();
          const targetMat = m.maturityDate ? new Date(m.maturityDate).getTime() : NaN;
          const candidates = markets.filter((item) => {
            const iName = item.name.trim().toLowerCase();
            const iSym = (item.asset?.symbol ?? '').trim().toLowerCase();
            const sMatch =
              (nameLower && iName === nameLower) ||
              (symLower && (iSym === symLower || iName === symLower || iName.includes(symLower)));
            const cMatch = !ch || item.chain.trim().toLowerCase() === ch;
            return sMatch && cMatch;
          });
          if (candidates.length > 0) {
            const best = Number.isFinite(targetMat)
              ? candidates.slice().sort(
                  (a, b) =>
                    Math.abs(new Date(a.maturity).getTime() - targetMat) -
                    Math.abs(new Date(b.maturity).getTime() - targetMat),
                )[0]
              : candidates[0];
            const { market } = await fetchMarket(proto, best.id, 0, ctrl.signal);
            const tokenPx = m.assetType.toUpperCase() === 'PT' ? market.ptPrice : market.ytPrice;
            const assetUsd = market.underlyingPrice ?? 1;
            if (Number.isFinite(tokenPx) && Number.isFinite(assetUsd)) {
              return [
                m.id,
                { priceUsd: tokenPx * assetUsd, at: new Date().toISOString(), source: 'market' as PricingStatus },
              ] as const;
            }
          }
        } catch {
          // ignore
        }
        return null;
      }),
    )
      .then((entries) => {
        if (ctrl.signal.aborted) return;
        const valid = entries.filter((x): x is readonly [string, { priceUsd: number; at: string; source: PricingStatus }] => x !== null);
        if (valid.length > 0) setFetchedPrices((prev) => ({ ...prev, ...Object.fromEntries(valid) }));
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by live market signature
  }, [liveMktSignature]);

  const filterOptions = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
    return {
      chains: uniq([...mergedCycleData.markets.map((m) => m.chain), ...computed.heldAssets.map((h) => h.asset.chain)]),
      tokens: uniq([...mergedCycleData.markets.map((m) => m.tokenName), ...computed.heldAssets.map((h) => h.asset.symbol)]),
    };
  }, [mergedCycleData.markets, computed.heldAssets]);

  const projectName = (id?: string | null) => mergedCycleData.projects.find((p) => p.id === id)?.name ?? '—';
  const marketName = (id?: string | null) => mergedCycleData.markets.find((m) => m.id === id)?.name ?? '—';
  const cycleName = (id?: string | null) => mergedCycleData.cycles.find((c) => c.id === id)?.name ?? '—';
  const goalLabel = (g?: string) => INVESTMENT_GOALS.find((x) => x.value === g)?.label;

  const reverseEvent = (ev: FinancialEvent) => {
    const rev: FinancialEvent = {
      id: newId(),
      at: new Date().toISOString(),
      type: 'reversal_adjustment',
      cycleId: ev.cycleId,
      projectId: ev.projectId,
      marketId: ev.marketId,
      usdValueAtTime: ev.usdValueAtTime,
      pricingStatus: ev.pricingStatus,
      fees: [],
      reversedEventId: ev.id,
      note: `برگشت رویداد ${CYCLE_EVENT_FA[ev.type]}`,
    };
    saveCycleData((prev) => ({ ...prev, events: [...prev.events, rev] }));
  };

  const { summary } = computed;

  return (
    <Panel
      title="چرخه سرمایه، بازارهای YT، پاداش‌ها و دارایی‌ها"
      icon={<GitBranch size={18} aria-hidden />}
      actions={
        <button type="button" onClick={() => setShowFilters((s) => !s)} className={btn.ghost}>
          <Filter size={15} aria-hidden /> فیلتر
        </button>
      }
    >
      {editingMarket && (
        <EditPositionModal
          market={editingMarket}
          cycleData={mergedCycleData}
          onSavePosition={onSavePosition}
          onRemovePosition={onRemovePosition}
          onSaveCycleData={saveCycleData}
          onClose={() => setEditingMarket(null)}
        />
      )}
      {settlingView && onSavePosition && (
        <MaturitySettlementModal
          view={settlingView}
          onSavePosition={onSavePosition}
          onSaveCycleData={saveCycleData}
          onClose={() => setSettlingView(null)}
        />
      )}

      <div className="-mx-1 px-1 overflow-x-auto strip pb-1">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          label="بخش‌های چرخه سرمایه"
          options={[
            { id: 'overview', label: <><Activity size={14} /> نمای کلی</> },
            {
              id: 'projects',
              label: (
                <>
                  <Layers size={14} /> پروژه‌ها و بازارها
                  {computed.marketReports.length > 0 && (
                    <span className="rounded-full bg-sx-raised px-1.5 py-0.5 text-[11px] text-sx-muted">
                      <Num>{formatNumber(computed.marketReports.length, 0)}</Num>
                    </span>
                  )}
                </>
              ),
            },
            { id: 'timeline', label: <><History size={14} /> مسیر سرمایه</> },
            {
              id: 'assets',
              label: (
                <>
                  <Coins size={14} /> دارایی‌ها
                  {computed.heldAssets.length > 0 && (
                    <span className="rounded-full bg-sx-accent/15 px-1.5 py-0.5 text-[11px] text-sx-accent">
                      <Num>{formatNumber(computed.heldAssets.length, 0)}</Num>
                    </span>
                  )}
                </>
              ),
            },
            { id: 'operations', label: <><ArrowLeftRight size={14} /> دفتر کل</> },
            {
              id: 'points',
              label: (
                <>
                  <Award size={14} /> پوینت‌ها
                  {mergedCycleData.pointsSeasons.length > 0 && (
                    <span className="rounded-full bg-sx-raised px-1.5 py-0.5 text-[11px] text-sx-muted">
                      <Num>{formatNumber(mergedCycleData.pointsSeasons.length, 0)}</Num>
                    </span>
                  )}
                </>
              ),
            },
          ]}
        />
      </div>

      {showFilters && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-sx-border bg-sx-raised/35 p-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <SelectField
              label="پروژه"
              value={filters.projectId ?? 'all'}
              onChange={(projectId) => setFilters((f) => ({ ...f, projectId }))}
              options={[{ value: 'all', label: 'همه' }, ...mergedCycleData.projects.map((p) => ({ value: p.id, label: p.name }))]}
            />
            <SelectField
              label="چرخه"
              value={filters.cycleId ?? 'all'}
              onChange={(cycleId) => setFilters((f) => ({ ...f, cycleId }))}
              options={[{ value: 'all', label: 'همه' }, ...mergedCycleData.cycles.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <SelectField
              label="بازار"
              value={filters.marketId ?? 'all'}
              onChange={(marketId) => setFilters((f) => ({ ...f, marketId }))}
              options={[{ value: 'all', label: 'همه' }, ...mergedCycleData.markets.map((m) => ({ value: m.id, label: m.name }))]}
            />
            <SelectField
              label="توکن"
              value={filters.tokenSymbol ?? 'all'}
              onChange={(tokenSymbol) => setFilters((f) => ({ ...f, tokenSymbol }))}
              options={[{ value: 'all', label: 'همه' }, ...filterOptions.tokens.map((t) => ({ value: t, label: t }))]}
            />
            <SelectField
              label="شبکه"
              value={filters.chain ?? 'all'}
              onChange={(chain) => setFilters((f) => ({ ...f, chain }))}
              options={[{ value: 'all', label: 'همه' }, ...filterOptions.chains.map((c) => ({ value: c, label: chainFa(c) }))]}
            />
            <DateField label="از تاریخ" value={filters.fromDate ?? ''} onChange={(fromDate) => setFilters((f) => ({ ...f, fromDate }))} />
          </div>
          {(filters.projectId !== 'all' || filters.cycleId !== 'all' || filters.marketId !== 'all' || filters.tokenSymbol !== 'all' || filters.chain !== 'all' || filters.fromDate) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setFilters({ projectId: 'all', cycleId: 'all', tokenSymbol: 'all', chain: 'all', marketId: 'all', fromDate: '', toDate: '' })
                }
                className={`${btn.ghost} !min-h-8 !text-xs text-sx-accent`}
              >
                پاک کردن فیلترها
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'overview' && (
        <div className="flex flex-col gap-5">
          {summary.isIncomplete && (
            <div className="rounded-xl border border-sx-orange/45 bg-sx-orange/10 px-4 py-2 text-xs text-sx-orange">
              <Num>{formatNumber(summary.unpricedCount, 0)}</Num> دارایی بدون قیمت؛ سود و زیان خالص ناقص است.
            </div>
          )}

          {/* Unified Kashi 4-column KPI summary */}
          <div className="flex flex-col gap-3 rounded-2xl border border-sx-accent/30 bg-gradient-to-b from-sx-accent/[0.06] to-sx-raised/25 p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-sx-text flex items-center gap-2">
                <Sparkles size={15} className="text-sx-accent shrink-0" aria-hidden />
                خلاصه عملکرد YT و چرخه سرمایه
              </h3>
              <div className="flex items-center gap-1.5 text-xs">
                <Chip tone="accent"><Num>{formatNumber(ytSummary.activeMarketsCount, 0)}</Num> فعال</Chip>
                {ytSummary.expiredMarketsCount > 0 && (
                  <Chip tone="warning"><Num>{formatNumber(ytSummary.expiredMarketsCount, 0)}</Num> سررسید / در انتظار Claim</Chip>
                )}
              </div>
            </div>
            <StatGrid cols={4}>
              <Stat label="پوزیشن‌های YT">
                <Num>{formatNumber(ytSummary.totalYtPositions, 0)}</Num>
              </Stat>
              <Stat label="ارزش YT فعال">
                {ytSummary.activeYtValueUsd === null ? '—' : <Usd x={ytSummary.activeYtValueUsd} />}
              </Stat>
              <Stat label="اصل سرمایه ورودی">
                <Usd x={summary.totalNewCapitalUsd > 0 ? summary.totalNewCapitalUsd : ytSummary.totalAllocatedCapitalUsd} />
              </Stat>
              <Stat label="سود و زیان خالص YT">
                {ytSummary.netPnlUsd === null ? 'ناقص' : <Pnl usd={ytSummary.netPnlUsd} pct={ytSummary.roiPct ?? NaN} size="sm" />}
              </Stat>
              <Stat label="پاداش‌های Claim شده">
                {ytSummary.claimedRewardsAtClaimUsd === null ? 'نامعلوم' : <Usd x={ytSummary.claimedRewardsAtClaimUsd} />}
              </Stat>
              <Stat label="دارایی‌های نگهداری‌شده">
                {summary.heldAssetsValueUsd === null ? '—' : <Usd x={summary.heldAssetsValueUsd} />}
              </Stat>
              <Stat label="کارمزدها و Gas">
                <Usd x={summary.totalFeesUsd} />
              </Stat>
              <Stat label="مجموع Points">
                <Num>{formatNumber(summary.totalPoints, 0)}</Num>
              </Stat>
            </StatGrid>
          </div>

          {computed.cycleReports.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-sx-border pt-4">
              <h3 className="text-sm font-medium text-sx-muted">وضعیت چرخه‌های سرمایه‌گذاری</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {computed.cycleReports.map((cr) => (
                  <div key={cr.cycle.id} className="rounded-xl border border-sx-border bg-sx-raised/30 p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sx-text">{cr.cycle.name}</span>
                      <Chip tone={cr.cycle.status === 'active' ? 'accent' : 'muted'}>
                        {cr.cycle.status === 'active' ? 'فعال' : cr.cycle.status === 'completed' ? 'تکمیل‌شده' : 'متوقف'}
                      </Chip>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-sx-muted block">سرمایه اولیه</span>
                        <Usd x={cr.initialExternalCapitalUsd} />
                      </div>
                      <div>
                        <span className="text-sx-muted block">دارایی فعلی</span>
                        {cr.currentAssetsValueUsd === null ? '—' : <Usd x={cr.currentAssetsValueUsd} />}
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-sx-muted block">سود و زیان چرخه</span>
                        {cr.netPnlUsd === null ? 'ناقص' : <Pnl usd={cr.netPnlUsd} pct={cr.roiPct} size="sm" word={false} />}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'projects' && (
        <div className="flex flex-col gap-5">
          {computed.projectReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-sx-border bg-sx-raised/20 py-10 px-4 flex flex-col items-center gap-2.5 text-center">
              <span className="grid place-items-center size-10 rounded-full bg-sx-accent/12 text-sx-accent">
                <Layers size={18} aria-hidden />
              </span>
              <p className="text-sm text-sx-muted">پروژه‌ای ثبت نشده؛ از «ثبت عملیات» شروع کنید.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {computed.projectReports.map((pr) => {
                const projMarkets = computed.marketReports.filter((mr) => mr.market.projectId === pr.project.id);
                let projPnl: number | null = 0;
                let projCost = 0;
                let projExternalCost = 0;
                for (const mr of projMarkets) {
                  const lv =
                    (mr.market.legacyPositionId ? views.find((v) => v.p.id === mr.market.legacyPositionId) : undefined) ??
                    views.find((v) => v.p.id === `cycle-mkt-${mr.market.id}`);
                  const mPnl = lv ? (Number.isFinite(lv.v.pnlUsd) ? lv.v.pnlUsd : null) : mr.netPnlUsd;
                  if (mPnl === null) projPnl = null;
                  else if (projPnl !== null) projPnl += mPnl;
                  projCost += lv && Number.isFinite(lv.v.investedUsd) ? Math.max(0, lv.v.investedUsd) : mr.initialCapitalUsd;
                  const mktEvs = computed.activeEvents.filter((e) => e.marketId === mr.market.id);
                  const extForMkt = mktEvs.reduce((s, e) => {
                    if (e.type !== 'buy_yt' && e.type !== 'rebuy_yt' && e.type !== 'reinvest_market') return s;
                    if (e.sourceAllocations && e.sourceAllocations.length > 0) {
                      return s + e.sourceAllocations.filter((a) => a.sourceType === 'external').reduce((a, x) => a + (x.usdValueAtUse ?? 0), 0);
                    }
                    return e.type === 'reinvest_market' ? s : s + (e.usdValueAtTime ?? 0);
                  }, 0);
                  projExternalCost += extForMkt > 0 ? extForMkt : (lv && Number.isFinite(lv.v.investedUsd) ? Math.max(0, lv.v.investedUsd) : mr.initialCapitalUsd);
                }
                const projRoi = projPnl !== null && projExternalCost > 0 ? (projPnl / projExternalCost) * 100 : (projPnl !== null && projCost > 0 ? (projPnl / projCost) * 100 : null);
                const isSelected = selectedProjectId === pr.project.id;
                return (
                  <button
                    key={pr.project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(isSelected ? null : pr.project.id)}
                    className={`text-right rounded-2xl border p-4 flex flex-col gap-3 transition-all ${
                      isSelected ? 'border-sx-accent bg-sx-accent/[0.06] ring-1 ring-sx-accent/30' : 'border-sx-border bg-sx-surface hover:bg-sx-raised/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TokenLogo src={protocolLogo(pr.project.protocol as ProtocolId)} name={pr.project.name} size={26} />
                        <div className="min-w-0">
                          <div className="font-semibold text-sx-text truncate">{pr.project.name}</div>
                          <div className="text-[11px] text-sx-muted">
                            <Num>{formatNumber(pr.marketsCount, 0)}</Num> بازار · <Num>{formatNumber(pr.totalPoints, 0)}</Num> پوینت
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {pr.activeMarketsCount > 0 && <Chip tone="accent"><Num>{formatNumber(pr.activeMarketsCount, 0)}</Num> فعال</Chip>}
                        {pr.expiredMarketsCount > 0 && <Chip tone="warning"><Num>{formatNumber(pr.expiredMarketsCount, 0)}</Num> سررسید</Chip>}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl border border-sx-border/70 bg-sx-raised/40 px-3 py-2">
                        <span className="text-sx-muted block mb-0.5">اصل سرمایه ورودی</span>
                        <span className="font-medium text-sx-text"><Usd x={projExternalCost} /></span>
                      </div>
                      <div className="rounded-xl border border-sx-border/70 bg-sx-raised/40 px-3 py-2">
                        <span className="text-sx-muted block mb-0.5">پاداش Claim شده</span>
                        <span className="font-medium text-sx-text">{pr.claimedRewardsUsd === null ? '—' : <Usd x={pr.claimedRewardsUsd} />}</span>
                      </div>
                      <div className="rounded-xl border border-sx-border/70 bg-sx-raised/40 px-3 py-2 col-span-2 sm:col-span-1">
                        <span className="text-sx-muted block mb-0.5">سود و زیان</span>
                        {projPnl === null ? 'ناقص' : <Pnl usd={projPnl} pct={projRoi ?? NaN} size="sm" word={false} />}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {computed.marketReports.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-sx-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-sx-text">
                  بازارهای YT و PT {selectedProjectId ? `— ${projectName(selectedProjectId)}` : ''}
                </h3>
                {selectedProjectId && (
                  <button
                    type="button"
                    onClick={() => setSelectedProjectId(null)}
                    className={`${btn.ghost} !min-h-8 !text-xs text-sx-accent`}
                  >
                    نمایش همه پروژه‌ها
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-3">
                {computed.marketReports
                  .filter((mr) => !selectedProjectId || mr.market.projectId === selectedProjectId)
                  .map((mr) => {
                    const linkedView =
                      (mr.market.legacyPositionId ? views.find((v) => v.p.id === mr.market.legacyPositionId) : undefined) ??
                      views.find((v) => v.p.id === `cycle-mkt-${mr.market.id}`);
                    const hasLiveApiPrice =
                      (linkedView && linkedView.v.tokenPrice.quality !== 'missing' && linkedView.v.tokenPrice.quality !== 'manual') ||
                      combinedPrices[mr.market.id]?.source === 'market' ||
                      combinedPrices[`cycle-mkt-${mr.market.id}`]?.source === 'market';
                    const isConfirmingDelete = confirmDeleteMarketId === mr.market.id;
                    const displayCost =
                      linkedView && Number.isFinite(linkedView.v.investedUsd)
                        ? Math.max(0, linkedView.v.investedUsd)
                        : mr.totalBuyCostUsd;
                    const displayUnits =
                      linkedView && linkedView.v.ledger.boughtUnits > 0
                        ? linkedView.v.ledger.boughtUnits
                        : mr.totalBoughtUnits;
                    return (
                      <div key={mr.market.id} className="rounded-2xl border border-sx-border bg-sx-surface p-4 flex flex-col gap-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <LogoWithNetwork icon={mr.market.icon} name={mr.market.name} chain={mr.market.chain} size={32} />
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-sx-text" dir="ltr">{mr.market.name}</span>
                                <Chip tone="muted">{mr.market.assetType}</Chip>
                                <Chip tone={MARKET_STATUS_TONE[mr.effectiveStatus]}>{MARKET_STATUS_FA[mr.effectiveStatus]}</Chip>
                              </div>
                              <div className="text-[11px] text-sx-muted flex flex-wrap items-center gap-x-2">
                                <span>{chainFa(mr.market.chain)}</span>
                                <span>·</span>
                                <span>سررسید: {formatDate(mr.market.maturityDate)}</span>
                                {mr.market.investmentGoal && (
                                  <>
                                    <span>·</span>
                                    <span className="text-sx-accent">{goalLabel(mr.market.investmentGoal)}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {mr.totalBoughtUnits <= 0 && mr.effectiveStatus !== 'closed' && (
                              <Chip tone="warning">مقدار توکن وارد نشده</Chip>
                            )}
                            {linkedView && (mr.effectiveStatus === 'expired' || mr.effectiveStatus === 'claim_pending') && (
                              <button
                                type="button"
                                className={`${btn.secondary} !min-h-8 !px-3 !text-xs`}
                                onClick={() => setSettlingView(linkedView)}
                              >
                                تسویه سررسید
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${btn.ghost} !min-h-8 !px-2.5 !text-xs`}
                              onClick={() => setEditingMarket(mr.market)}
                            >
                              <Pencil size={13} aria-hidden /> ویرایش
                            </button>
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1.5 rounded-lg border border-sx-red/40 bg-sx-red/10 px-2 py-1">
                                <button
                                  type="button"
                                  className="text-xs font-medium text-sx-red hover:underline"
                                  onClick={() => {
                                    if (mr.market.legacyPositionId && onRemovePosition) {
                                      onRemovePosition(mr.market.legacyPositionId);
                                    } else if (mr.market.id.startsWith('legacy-mkt-') && onRemovePosition) {
                                      onRemovePosition(mr.market.id.replace('legacy-mkt-', ''));
                                    }
                                    if (onRemovePosition) {
                                      onRemovePosition(`cycle-mkt-${mr.market.id}`);
                                    }
                                    saveCycleData((prev) => ({
                                      ...prev,
                                      markets: prev.markets.filter((m) => m.id !== mr.market.id),
                                      events: prev.events.filter((ev) => ev.marketId !== mr.market.id),
                                    }));
                                    setConfirmDeleteMarketId(null);
                                  }}
                                >
                                  تایید حذف
                                </button>
                                <span className="text-sx-muted text-[11px]">|</span>
                                <button
                                  type="button"
                                  className="text-xs text-sx-muted hover:text-sx-text"
                                  onClick={() => setConfirmDeleteMarketId(null)}
                                >
                                  انصراف
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className={`${btn.ghost} !min-h-8 !px-2.5 !text-xs text-sx-red/85 hover:text-sx-red hover:bg-sx-red/10`}
                                onClick={() => setConfirmDeleteMarketId(mr.market.id)}
                                title="حذف بازار"
                              >
                                <Trash2 size={13} aria-hidden /> حذف
                              </button>
                            )}
                          </div>
                        </div>

                        {editingMarketId === mr.market.id && (
                          <div className="flex flex-wrap items-end gap-2 bg-sx-raised/40 p-3 rounded-lg">
                            <NumberField persian label="قیمت فعلی هر واحد بازار" value={manualMarketPrice} onChange={setManualMarketPrice} suffix="دلار" />
                            <button
                              type="button"
                              className={btn.primary}
                              onClick={() => {
                                saveCycleData((prev) => ({
                                  ...prev,
                                  markets: prev.markets.map((m) =>
                                    m.id === mr.market.id
                                      ? { ...m, manualPriceUsd: Number.isFinite(manualMarketPrice) ? manualMarketPrice : null, manualPriceAt: new Date().toISOString() }
                                      : m,
                                  ),
                                }));
                                setEditingMarketId(null);
                              }}
                            >
                              ذخیره قیمت
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                          <div className="rounded-xl border border-sx-border/70 bg-sx-raised/35 px-3 py-2">
                            <span className="text-sx-muted block mb-0.5">مقدار توکن</span>
                            <span className="font-medium text-sx-text"><Num>{formatNumber(displayUnits, 4)}</Num></span>
                          </div>
                          <div className="rounded-xl border border-sx-border/70 bg-sx-raised/35 px-3 py-2">
                            <span className="text-sx-muted block mb-0.5">هزینه خرید</span>
                            <span className="font-medium text-sx-text"><Usd x={displayCost} /></span>
                          </div>
                          <div className="rounded-xl border border-sx-border/70 bg-sx-raised/35 px-3 py-2">
                            <span className="text-sx-muted block mb-0.5">پاداش Claim شده</span>
                            <span className="font-medium text-sx-text">
                              {mr.claimedRewardsUsd === null ? 'نامعلوم' : <Usd x={mr.claimedRewardsUsd} />}
                            </span>
                          </div>
                          <div className="rounded-xl border border-sx-border/70 bg-sx-raised/35 px-3 py-2">
                            <span className="text-sx-muted block mb-0.5">ارزش فعلی</span>
                            <span className="font-medium text-sx-text">
                              {linkedView ? (
                                <Usd x={linkedView.v.netValueUsd} />
                              ) : mr.remainingPositionValueUsd === null ? (
                                'نیازمند قیمت'
                              ) : (
                                <Usd x={mr.remainingPositionValueUsd} />
                              )}
                            </span>
                          </div>
                          <div className="rounded-xl border border-sx-border/70 bg-sx-raised/35 px-3 py-2 col-span-2 sm:col-span-1">
                            <span className="text-sx-muted block mb-0.5">سود و زیان خالص</span>
                            {linkedView ? (
                              <Pnl usd={linkedView.v.pnlUsd} pct={linkedView.v.pnlPct} size="sm" word={false} />
                            ) : mr.netPnlUsd === null ? (
                              'ناقص'
                            ) : (
                              <Pnl usd={mr.netPnlUsd} pct={mr.roiPct} size="sm" word={false} />
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sx-faint border-t border-sx-border/50 pt-2">
                          <div className="flex flex-wrap gap-x-3">
                            <span>میانگین خرید: <Usd x={mr.avgBuyPriceUsd} digits={4} /></span>
                            <span>کارمزد کل: <Usd x={mr.totalBuyFeesUsd + mr.sideFeesUsd} /></span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span>منبع قیمت: {hasLiveApiPrice ? 'API زنده' : 'دستی'}</span>
                            {!hasLiveApiPrice && (
                              <button
                                type="button"
                                className="text-sx-accent hover:underline"
                                onClick={() => {
                                  setEditingMarketId(editingMarketId === mr.market.id ? null : mr.market.id);
                                  setManualMarketPrice(mr.market.manualPriceUsd ?? NaN);
                                }}
                              >
                                تنظیم قیمت دستی
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="flex flex-col gap-4">
          {computed.activeEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-sx-border bg-sx-raised/20 py-10 px-4 flex flex-col items-center gap-2.5 text-center">
              <span className="grid place-items-center size-10 rounded-full bg-sx-accent/12 text-sx-accent">
                <History size={18} aria-hidden />
              </span>
              <p className="text-sm text-sx-muted">رویدادی ثبت نشده است.</p>
            </div>
          ) : (
            (() => {
              const totalChrono = computed.activeEvents.length;
              const indexed = computed.activeEvents.map((ev, i) => ({ ev, stepNum: i + 1 }));
              const ordered = timelineDesc ? [...indexed].reverse() : indexed;

              const groups: { dateLabel: string; items: { ev: FinancialEvent; stepNum: number }[] }[] = [];
              for (const item of ordered) {
                const label = formatDate(item.ev.at);
                const last = groups[groups.length - 1];
                if (last && last.dateLabel === label) last.items.push(item);
                else groups.push({ dateLabel: label, items: [item] });
              }

              const claimedTotalUsd = computed.activeEvents
                .filter((e) => e.type === 'claim_reward' && e.usdValueAtTime !== null)
                .reduce((s, e) => s + (e.usdValueAtTime ?? 0), 0);
              const loopedTotalUsd = computed.activeEvents
                .filter(
                  (e) =>
                    (e.type === 'reinvest_market' ||
                      ((e.type === 'buy_yt' || e.type === 'rebuy_yt') &&
                        e.sourceAllocations?.some((a) => a.sourceType === 'lot'))) &&
                    e.usdValueAtTime !== null,
                )
                .reduce((s, e) => s + (e.usdValueAtTime ?? 0), 0);

              const flowMeta = (ev: FinancialEvent): {
                label: string;
                tone: 'accent' | 'warning' | 'muted' | 'success';
                dotClass: string;
              } => {
                const isLotBuy =
                  ev.type === 'reinvest_market' ||
                  ((ev.type === 'buy_yt' || ev.type === 'rebuy_yt') &&
                    Boolean(ev.sourceAllocations?.some((a) => a.sourceType === 'lot')));
                if (ev.type === 'claim_reward') {
                  return {
                    label: 'پاداش دریافت‌شده · آماده لوپ نقد',
                    tone: 'success',
                    dotClass: 'bg-sx-green text-black',
                  };
                }
                if (isLotBuy) {
                  return {
                    label: 'لوپ نقد · ورود با دارایی پرتفوی',
                    tone: 'accent',
                    dotClass: 'bg-sx-accent text-black',
                  };
                }
                if (ev.type === 'external_deposit') {
                  return {
                    label: 'ورود سرمایه جدید',
                    tone: 'success',
                    dotClass: 'bg-sx-green text-black',
                  };
                }
                if (ev.type === 'buy_yt' || ev.type === 'rebuy_yt') {
                  return {
                    label: 'خرید با سرمایه جدید',
                    tone: 'muted',
                    dotClass: 'bg-sx-raised text-sx-text border border-sx-border',
                  };
                }
                if (ev.type === 'settlement' || ev.type === 'sell_position') {
                  return {
                    label: 'تسویه / بازگشت به پرتفوی',
                    tone: 'accent',
                    dotClass: 'bg-sx-accent text-black',
                  };
                }
                if (ev.type === 'external_withdrawal' || ev.type === 'pay_fee') {
                  return {
                    label: 'خروج سرمایه / کارمزد',
                    tone: 'warning',
                    dotClass: 'bg-sx-orange text-black',
                  };
                }
                return {
                  label: 'جابه‌جایی / تبدیل دارایی',
                  tone: 'muted',
                  dotClass: 'bg-sx-raised text-sx-text border border-sx-border',
                };
              };

              return (
                <div className="flex flex-col gap-4">
                  {/* Capital Flow Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl border border-sx-border/80 bg-sx-raised/30 px-3.5 py-2.5">
                      <span className="text-[11px] text-sx-muted flex items-center gap-1">
                        <Wallet size={12} className="text-sx-accent" aria-hidden /> سرمایه جدید ورودی
                      </span>
                      <div className="mt-1 text-sm font-semibold text-sx-text">
                        <Usd x={summary.totalNewCapitalUsd} />
                      </div>
                    </div>
                    <div className="rounded-xl border border-sx-border/80 bg-sx-raised/30 px-3.5 py-2.5">
                      <span className="text-[11px] text-sx-muted flex items-center gap-1">
                        <Sparkles size={12} className="text-sx-green" aria-hidden /> پاداش‌های Claim شده
                      </span>
                      <div className="mt-1 text-sm font-semibold text-sx-green">
                        <Usd x={claimedTotalUsd} />
                      </div>
                    </div>
                    <div className="rounded-xl border border-sx-accent/30 bg-sx-accent/8 px-3.5 py-2.5">
                      <span className="text-[11px] text-sx-muted flex items-center gap-1">
                        <Repeat size={12} className="text-sx-accent" aria-hidden /> چرخش در لوپ نقد
                      </span>
                      <div className="mt-1 text-sm font-semibold text-sx-accent">
                        <Usd x={loopedTotalUsd} />
                      </div>
                    </div>
                    <div className="rounded-xl border border-sx-border/80 bg-sx-raised/30 px-3.5 py-2.5">
                      <span className="text-[11px] text-sx-muted flex items-center gap-1">
                        <Coins size={12} className="text-sx-muted" aria-hidden /> آماده چرخش در پرتفوی
                      </span>
                      <div className="mt-1 text-sm font-semibold text-sx-text">
                        {summary.heldAssetsValueUsd === null ? '—' : <Usd x={summary.heldAssetsValueUsd} />}
                      </div>
                    </div>
                  </div>

                  {/* Order Switcher */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sx-border bg-sx-raised/30 px-3.5 py-2.5">
                    <span className="text-xs text-sx-muted">
                      مسیر گام‌به‌گام <strong className="text-sx-text"><Num>{formatNumber(totalChrono, 0)}</Num></strong> رویداد ثبت‌شده
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTimelineDesc(false)}
                        className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                          !timelineDesc ? 'bg-sx-accent text-sx-ink font-semibold' : 'text-sx-muted hover:text-sx-text'
                        }`}
                      >
                        ترتیب زمانی (قدم به قدم)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimelineDesc(true)}
                        className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                          timelineDesc ? 'bg-sx-accent text-sx-ink font-semibold' : 'text-sx-muted hover:text-sx-text'
                        }`}
                      >
                        جدیدترین اول
                      </button>
                    </div>
                  </div>

                  {groups.map((grp) => (
                    <div key={grp.dateLabel} className="flex flex-col gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full border border-sx-border bg-sx-raised/65 px-3 py-0.5 text-xs font-medium text-sx-text">
                          {grp.dateLabel}
                        </span>
                        <div className="h-px flex-1 bg-sx-border/60" aria-hidden />
                      </div>
                      <ol className="relative border-r border-sx-border pr-6 flex flex-col gap-2.5">
                        {grp.items.map(({ ev, stepNum }) => {
                          const mkt = ev.marketId ? mergedCycleData.markets.find((m) => m.id === ev.marketId) : undefined;
                          const proj = ev.projectId ? mergedCycleData.projects.find((p) => p.id === ev.projectId) : undefined;
                          const proto = (mkt?.protocol || proj?.protocol || 'pendle') as ProtocolId;
                          const isExpanded = selectedEvent?.id === ev.id;
                          const isConfirmingDel = confirmDeleteEventId === ev.id;
                          const meta = flowMeta(ev);
                          return (
                            <li key={ev.id} className="relative">
                              <span
                                className={`absolute -right-[35px] top-3.5 grid place-items-center size-5 rounded-full text-[11px] font-bold ring-4 ring-sx-surface num ${meta.dotClass}`}
                                aria-label={`مرحله ${stepNum}`}
                              >
                                {formatNumber(stepNum, 0)}
                              </span>
                              <div className="rounded-xl border border-sx-border bg-sx-surface hover:bg-sx-raised/35 transition-colors overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEvent(isExpanded ? null : ev)}
                                  className="w-full text-right p-3.5 flex flex-wrap items-center justify-between gap-3"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <TokenLogo src={protocolLogo(proto)} name={proj?.name ?? proto} size={26} />
                                    <div className="flex flex-col gap-1 min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-sm text-sx-text">{CYCLE_EVENT_FA[ev.type]}</span>
                                        <Chip tone={meta.tone}>{meta.label}</Chip>
                                        {mkt && <Chip tone="muted">{mkt.name}</Chip>}
                                        {ev.cycleId && <Chip tone="accent">{cycleName(ev.cycleId)}</Chip>}
                                        {ev.investmentGoal && <Chip tone="muted">{goalLabel(ev.investmentGoal)}</Chip>}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sx-muted">
                                        <span>{formatDateTime(ev.at)}</span>
                                        {ev.marketUnits && ev.marketUnits > 0 ? (
                                          <span>· <Num>{formatNumber(ev.marketUnits, 2)}</Num> واحد {mkt?.assetType ?? 'YT'}</span>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-sm min-w-0 max-w-full">
                                    {ev.fromAsset && ev.fromAmount ? (
                                      <span className="text-sx-red font-medium" dir="ltr">
                                        −<Num>{formatToken(ev.fromAmount, ev.fromAsset.symbol, 4)}</Num>
                                      </span>
                                    ) : null}
                                    {ev.toAsset && ev.toAmount ? (
                                      <span className="text-sx-green font-medium" dir="ltr">
                                        +<Num>{formatToken(ev.toAmount, ev.toAsset.symbol, 4)}</Num>
                                      </span>
                                    ) : null}
                                    {ev.usdValueAtTime !== null ? <Usd x={ev.usdValueAtTime} /> : <Chip tone="warning">بدون قیمت</Chip>}
                                  </div>
                                </button>

                                {isExpanded && (
                                  <div className="border-t border-sx-border/70 bg-sx-raised/25 px-3.5 py-2.5 text-xs text-sx-muted flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-col gap-1">
                                      <div>پروژه: {projectName(ev.projectId)} · بازار: {marketName(ev.marketId)}</div>
                                      {ev.txHash && <div dir="ltr">TX: {ev.txHash}</div>}
                                      {ev.sourceAllocations && ev.sourceAllocations.length > 0 && (
                                        <div>
                                          منابع تأمین:{' '}
                                          {ev.sourceAllocations.map((sa, idx) => (
                                            <span key={idx} className="inline-block ml-2">
                                              {sa.sourceType === 'lot' ? 'موجودی پرتفوی (لوپ نقد)' : sa.sourceType === 'external' ? 'سرمایه جدید' : 'مستقل'} (<Num>{formatToken(sa.amount, sa.asset.symbol, 4)}</Num>)
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                      {ev.note && <div>یادداشت: {ev.note}</div>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                      {!ev.legacyEventId && (
                                        isConfirmingDel ? (
                                          <div className="flex items-center gap-1.5 rounded-lg border border-sx-red/40 bg-sx-red/10 px-2.5 py-1">
                                            <button
                                              type="button"
                                              className="text-xs font-medium text-sx-red hover:underline"
                                              onClick={() => {
                                                saveCycleData((prev) => ({
                                                  ...prev,
                                                  events: prev.events.filter((x) => x.id !== ev.id && x.reversedEventId !== ev.id),
                                                }));
                                                setConfirmDeleteEventId(null);
                                                setSelectedEvent(null);
                                              }}
                                            >
                                              تایید حذف رویداد
                                            </button>
                                            <span className="text-sx-muted">|</span>
                                            <button
                                              type="button"
                                              className="text-xs text-sx-muted hover:text-sx-text"
                                              onClick={() => setConfirmDeleteEventId(null)}
                                            >
                                              انصراف
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            className={`${btn.ghost} !min-h-8 !text-xs text-sx-red/85 hover:text-sx-red`}
                                            onClick={() => setConfirmDeleteEventId(ev.id)}
                                          >
                                            <Trash2 size={13} aria-hidden /> حذف رویداد
                                          </button>
                                        )
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                </div>
              );
            })()
          )}
        </div>
      )}

      {tab === 'assets' && (
        <div className="flex flex-col gap-4">
          {computed.heldAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-sx-border bg-sx-raised/20 py-10 px-4 flex flex-col items-center gap-2.5 text-center">
              <span className="grid place-items-center size-10 rounded-full bg-sx-accent/12 text-sx-accent">
                <Coins size={18} aria-hidden />
              </span>
              <p className="text-sm text-sx-muted">دارایی نگهداری‌شده‌ای نیست.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {computed.heldAssets.map((ha) => {
                const logo = tokenInfo(ha.asset.symbol)?.logo ?? null;
                return (
                  <div key={ha.assetKey} className="rounded-xl border border-sx-border bg-sx-raised/30 p-4 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <LogoWithNetwork icon={logo} name={ha.asset.symbol} chain={ha.asset.chain} size={24} />
                        <span className="font-semibold text-sx-text" dir="ltr">{ha.asset.symbol}</span>
                        <Chip tone="muted">{chainFa(ha.asset.chain)}</Chip>
                        {ha.isUnpriced && <Chip tone="warning">قیمت نامشخص</Chip>}
                      </div>
                      <button
                        type="button"
                        className={btn.ghost}
                        onClick={() => {
                          setEditingPriceKey(editingPriceKey === ha.assetKey ? null : ha.assetKey);
                          setManualPriceVal(ha.currentPriceUsd ?? NaN);
                        }}
                      >
                        تنظیم قیمت روز
                      </button>
                    </div>

                    {editingPriceKey === ha.assetKey && (
                      <div className="flex flex-wrap items-end gap-2 bg-sx-surface p-3 rounded-lg">
                        <NumberField persian label={`قیمت روز ${ha.asset.symbol}`} value={manualPriceVal} onChange={setManualPriceVal} suffix="دلار" />
                        <button
                          type="button"
                          className={btn.primary}
                          onClick={() => {
                            if (Number.isFinite(manualPriceVal) && manualPriceVal >= 0) {
                              saveCycleData((prev) => ({
                                ...prev,
                                manualAssetPrices: {
                                  ...prev.manualAssetPrices,
                                  [ha.assetKey]: { priceUsd: manualPriceVal, at: new Date().toISOString(), source: 'manual' },
                                },
                              }));
                            }
                            setEditingPriceKey(null);
                          }}
                        >
                          ثبت قیمت
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                      <div>
                        <span className="text-sx-muted block">موجودی فعلی</span>
                        <Num>{formatToken(ha.amount, ha.asset.symbol, 6)}</Num>
                      </div>
                      <div>
                        <span className="text-sx-muted block">بهای تمام‌شده (زمان Claim)</span>
                        {ha.costBasisUsd === null ? 'نامعلوم' : <Usd x={ha.costBasisUsd} />}
                      </div>
                      <div>
                        <span className="text-sx-muted block">ارزش روز</span>
                        {ha.currentValueUsd === null ? 'نامعلوم' : <Usd x={ha.currentValueUsd} />}
                      </div>
                      <div>
                        <span className="text-sx-muted block">سود و زیان تغییر قیمت پس از Claim</span>
                        {ha.unrealizedPnlUsd === null ? '—' : <Pnl usd={ha.unrealizedPnlUsd} pct={ha.unrealizedPnlPct} size="sm" word={false} />}
                      </div>
                      <div>
                        <span className="text-sx-muted block">منشأ دارایی</span>
                        <span>
                          {ha.origins.map((o, idx) => (
                            <span key={idx} className="block">
                              {LOT_ORIGIN_FA[o.originType]} {o.marketId ? `(${marketName(o.marketId)})` : o.projectId ? `(${projectName(o.projectId)})` : ''}
                            </span>
                          ))}
                        </span>
                      </div>
                    </div>
                    {ha.lastValuedAt && (
                      <div className="text-[11px] text-sx-faint">
                        منبع قیمت: {ha.priceSource === 'manual' ? 'ورود دستی' : 'بازار زنده (Pendle / DEX)'} · آخرین به‌روزرسانی: {formatDateTime(ha.lastValuedAt)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'operations' && (
        <div className="flex flex-col gap-4">
          {(() => {
            const allReversed = [...mergedCycleData.events].reverse();
            const isRowReversedOrAudit = (ev: FinancialEvent) =>
              computed.reversedEventIds.has(ev.id) || ev.type === 'reversal_adjustment';
            const activeLedgerRows = allReversed.filter((ev) => !isRowReversedOrAudit(ev));
            const reversedLedgerRows = allReversed.filter((ev) => isRowReversedOrAudit(ev));
            const visibleRows =
              ledgerFilter === 'active'
                ? activeLedgerRows
                : ledgerFilter === 'reversed'
                  ? reversedLedgerRows
                  : allReversed;
            const cashLoopRows = activeLedgerRows.filter(
              (ev) =>
                ev.type === 'reinvest_market' ||
                ((ev.type === 'buy_yt' || ev.type === 'rebuy_yt') &&
                  Boolean(ev.sourceAllocations?.some((a) => a.sourceType === 'lot'))),
            );
            const cashLoopUsd = cashLoopRows.reduce((s, e) => s + (e.usdValueAtTime ?? 0), 0);

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-sx-text">دفتر کل رویدادهای مالی (قابل حسابرسی)</h3>
                    <p className="text-[11px] text-sx-muted mt-0.5">
                      ثبت عملیات جدید فقط از دکمهٔ «ثبت عملیات» بالای صفحه انجام می‌شود تا تکراری ثبت نشود.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-xl border border-sx-border bg-sx-raised/40 p-1 text-xs" role="tablist" aria-label="فیلتر وضعیت دفتر کل">
                    {(
                      [
                        { id: 'active', label: `فعال (${formatNumber(activeLedgerRows.length, 0)})` },
                        { id: 'reversed', label: `برگشت‌خورده (${formatNumber(reversedLedgerRows.length, 0)})` },
                        { id: 'all', label: `همه (${formatNumber(allReversed.length, 0)})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={ledgerFilter === opt.id}
                        onClick={() => setLedgerFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1 transition-colors ${
                          ledgerFilter === opt.id
                            ? 'bg-sx-accent text-sx-ink font-semibold'
                            : 'text-sx-muted hover:text-sx-text'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cash Loop & Audit Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-sx-border/80 bg-sx-raised/30 px-3.5 py-2.5">
                    <span className="text-[11px] text-sx-muted block">رویدادهای معتبر فعال</span>
                    <strong className="text-sm text-sx-text mt-0.5 block">
                      <Num>{formatNumber(activeLedgerRows.length, 0)}</Num> تراکنش
                    </strong>
                  </div>
                  <div className="rounded-xl border border-sx-accent/35 bg-sx-accent/8 px-3.5 py-2.5">
                    <span className="text-[11px] text-sx-muted flex items-center gap-1">
                      <Repeat size={12} className="text-sx-accent" aria-hidden /> لوپ نقد ثبت‌شده در دفتر کل
                    </span>
                    <div className="flex items-baseline justify-between gap-2 mt-0.5">
                      <strong className="text-sm text-sx-accent"><Usd x={cashLoopUsd} /></strong>
                      <span className="text-[11px] text-sx-muted">
                        <Num>{formatNumber(cashLoopRows.length, 0)}</Num> چرخش
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-sx-border/80 bg-sx-raised/30 px-3.5 py-2.5">
                    <span className="text-[11px] text-sx-muted block">موارد برگشت‌خورده / ابطال‌شده</span>
                    <strong className="text-sm text-sx-text mt-0.5 block">
                      <Num>{formatNumber(reversedLedgerRows.length, 0)}</Num> ردیف (به‌صورت پیش‌فرض مخفی)
                    </strong>
                  </div>
                </div>

                {visibleRows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-sx-border bg-sx-raised/20 py-10 px-4 flex flex-col items-center gap-2 text-center">
                    <p className="text-sm text-sx-muted">
                      {mergedCycleData.events.length === 0
                        ? 'رویدادی در دفتر کل ثبت نشده است؛ از دکمه «ثبت عملیات» بالای صفحه شروع کنید.'
                        : 'ردیفی در این فیلتر وجود ندارد.'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {visibleRows.map((ev) => {
                      const isReversed = computed.reversedEventIds.has(ev.id);
                      const isAuditReversal = ev.type === 'reversal_adjustment';
                      const isCashLoop =
                        ev.type === 'reinvest_market' ||
                        ((ev.type === 'buy_yt' || ev.type === 'rebuy_yt') &&
                          Boolean(ev.sourceAllocations?.some((a) => a.sourceType === 'lot')));
                      const isConfirmingDel = confirmDeleteEventId === ev.id;
                      const mkt = ev.marketId ? mergedCycleData.markets.find((m) => m.id === ev.marketId) : undefined;
                      const proj = ev.projectId ? mergedCycleData.projects.find((p) => p.id === ev.projectId) : undefined;
                      const proto = (mkt?.protocol || proj?.protocol || 'pendle') as ProtocolId;

                      return (
                        <div
                          key={ev.id}
                          className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                            isReversed || isAuditReversal
                              ? 'border-sx-border/60 bg-sx-raised/20 opacity-75'
                              : isCashLoop
                                ? 'border-sx-accent/35 bg-sx-accent/[0.04]'
                                : 'border-sx-border bg-sx-surface hover:bg-sx-raised/30'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TokenLogo src={protocolLogo(proto)} name={proj?.name ?? proto} size={24} />
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-xs sm:text-sm text-sx-text">
                                  {CYCLE_EVENT_FA[ev.type]}
                                </span>
                                {ev.marketId && <Chip tone="muted">{marketName(ev.marketId)}</Chip>}
                                {isCashLoop && !isReversed && <Chip tone="accent">لوپ نقد</Chip>}
                                {ev.type === 'claim_reward' && !isReversed && <Chip tone="success">پاداش</Chip>}
                                {isReversed && <Chip tone="warning">برگشت‌خورده</Chip>}
                                {isAuditReversal && <Chip tone="muted">سند اصلاح</Chip>}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-sx-muted">
                                <span>{formatDateTime(ev.at)}</span>
                                {ev.note && <span>· {ev.note}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs min-w-0 max-w-full">
                            {ev.fromAsset && ev.fromAmount ? (
                              <span className="text-sx-red font-medium" dir="ltr">
                                −<Num>{formatToken(ev.fromAmount, ev.fromAsset.symbol, 4)}</Num>
                              </span>
                            ) : null}
                            {ev.toAsset && ev.toAmount ? (
                              <span className="text-sx-green font-medium" dir="ltr">
                                +<Num>{formatToken(ev.toAmount, ev.toAsset.symbol, 4)}</Num>
                              </span>
                            ) : null}
                            <div className="font-medium text-sx-text">
                              {ev.usdValueAtTime !== null ? (
                                <Usd x={ev.usdValueAtTime} />
                              ) : (
                                <Chip tone="muted">بدون مبلغ دلاری</Chip>
                              )}
                            </div>

                            {!isReversed && !isAuditReversal && !ev.legacyEventId && (
                              <button
                                type="button"
                                onClick={() => reverseEvent(ev)}
                                className={`${btn.ghost} !min-h-8 !px-2.5 !text-xs`}
                                title="ثبت سند برگشت (حفظ سابقه حسابرسی)"
                              >
                                <RotateCcw size={13} aria-hidden /> برگشت
                              </button>
                            )}

                            {!ev.legacyEventId && (
                              isConfirmingDel ? (
                                <div className="flex items-center gap-1.5 rounded-lg border border-sx-red/40 bg-sx-red/10 px-2 py-1">
                                  <button
                                    type="button"
                                    className="text-xs font-medium text-sx-red hover:underline"
                                    onClick={() => {
                                      saveCycleData((prev) => ({
                                        ...prev,
                                        events: prev.events.filter((x) => x.id !== ev.id && x.reversedEventId !== ev.id),
                                      }));
                                      setConfirmDeleteEventId(null);
                                    }}
                                  >
                                    تایید حذف
                                  </button>
                                  <span className="text-sx-muted">|</span>
                                  <button
                                    type="button"
                                    className="text-xs text-sx-muted hover:text-sx-text"
                                    onClick={() => setConfirmDeleteEventId(null)}
                                  >
                                    انصراف
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteEventId(ev.id)}
                                  className={`${btn.ghost} !min-h-8 !px-2 !text-xs text-sx-red/80 hover:text-sx-red hover:bg-sx-red/10`}
                                  title="حذف کامل از دفتر کل"
                                >
                                  <Trash2 size={13} aria-hidden />
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {tab === 'points' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm text-sx-muted flex items-center gap-2">
              <Sparkles size={15} className="text-sx-accent" />
              مجموع کل Points: <strong className="text-sx-text"><Num>{formatNumber(computed.totalPoints, 0)}</Num></strong>
            </div>
            {onOpenOperations && (
              <button
                type="button"
                className={btn.secondary}
                onClick={() => onOpenOperations('points')}
              >
                <Plus size={14} /> افزودن فصل / Points
              </button>
            )}
          </div>

          {mergedCycleData.pointsSeasons.length === 0 ? (
            <div className="rounded-xl border border-dashed border-sx-border bg-sx-raised/20 py-10 px-4 flex flex-col items-center gap-2.5 text-center">
              <span className="grid place-items-center size-10 rounded-full bg-sx-accent/12 text-sx-accent">
                <Award size={18} aria-hidden />
              </span>
              <p className="text-sm text-sx-muted">پوینتی ثبت نشده است.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {mergedCycleData.pointsSeasons.map((ps) => (
                <div key={ps.id} className="rounded-xl border border-sx-border bg-sx-raised/30 p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-sx-text">{projectName(ps.projectId)} — {ps.seasonName}</div>
                      <div className="text-xs text-sx-muted" dir="ltr">{ps.platformName}</div>
                    </div>
                    <button
                      type="button"
                      className={btn.ghost}
                      onClick={() => {
                        setEditingSeasonId(editingSeasonId === ps.id ? null : ps.id);
                        setEditPointsVal(ps.pointsAmount);
                      }}
                    >
                      ویرایش مقدار
                    </button>
                  </div>
                  <div className="text-lg font-medium text-sx-accent">
                    <Num>{formatNumber(ps.pointsAmount, 0)}</Num> <span className="text-xs text-sx-muted">Points</span>
                  </div>
                  {editingSeasonId === ps.id && (
                    <div className="flex flex-wrap items-end gap-2 bg-sx-surface p-2.5 rounded-lg">
                      <NumberField persian label="مقدار جدید Points" value={editPointsVal} onChange={setEditPointsVal} />
                      <button
                        type="button"
                        className={btn.primary}
                        onClick={() => {
                          if (Number.isFinite(editPointsVal) && editPointsVal >= 0) {
                            const now = new Date().toISOString();
                            saveCycleData((prev) => ({
                              ...prev,
                              pointsSeasons: prev.pointsSeasons.map((s) =>
                                s.id === ps.id
                                  ? {
                                      ...s,
                                      pointsAmount: editPointsVal,
                                      updatedAt: now,
                                      history: [...s.history, { at: now, previousAmount: s.pointsAmount, newAmount: editPointsVal, note: 'به‌روزرسانی دستی' }],
                                    }
                                  : s,
                              ),
                            }));
                          }
                          setEditingSeasonId(null);
                        }}
                      >
                        ذخیره
                      </button>
                    </div>
                  )}
                  <div className="text-xs text-sx-faint">
                    آخرین به‌روزرسانی: {formatDateTime(ps.updatedAt)} · <Num>{formatNumber(ps.history.length, 0)}</Num> تغییر ثبت‌شده
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
