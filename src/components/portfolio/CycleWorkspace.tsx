'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Award,
  Coins,
  Filter,
  GitBranch,
  History,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { CapitalCycleState, FinancialEvent, PricingStatus } from '../../types/cycle';
import { computeCyclePortfolioState, type PortfolioFilters } from '../../lib/portfolio/cycle-engine';
import {
  CYCLE_EVENT_FA,
  LOT_ORIGIN_FA,
  MARKET_STATUS_FA,
  MARKET_STATUS_TONE,
} from '../../lib/portfolio/cycle-storage';
import { newId } from '../../lib/portfolio/portfolio';
import { formatDate, formatDateTime, formatNumber, formatPercent, formatToken } from '../../lib/utils/formatting';
import { DateField, NumberField, SelectField } from '../ui/field';
import { Num } from '../ui/num';
import { btn, Chip, Panel, Pnl, Segmented, Stat, StatGrid, Usd } from './parts';
import { CycleOperationForm, type OperationKind } from './CycleForms';

type Tab = 'overview' | 'projects' | 'timeline' | 'assets' | 'operations' | 'points';

interface Props {
  cycleData: CapitalCycleState;
  saveCycleData: (updater: CapitalCycleState | ((prev: CapitalCycleState) => CapitalCycleState)) => void;
  livePrices?: Record<string, { priceUsd: number; at: string; source: PricingStatus }>;
}

export function CycleWorkspace({ cycleData, saveCycleData, livePrices = {} }: Props) {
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
  const [opKind, setOpKind] = useState<OperationKind>('buy_market');
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [manualPriceVal, setManualPriceVal] = useState(NaN);
  const [editingMarketId, setEditingMarketId] = useState<string | null>(null);
  const [manualMarketPrice, setManualMarketPrice] = useState(NaN);
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);
  const [editPointsVal, setEditPointsVal] = useState(NaN);

  const computed = useMemo(
    () => computeCyclePortfolioState(cycleData, livePrices, Date.now(), filters),
    [cycleData, livePrices, filters],
  );

  const filterOptions = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
    return {
      chains: uniq([...cycleData.markets.map((m) => m.chain), ...computed.heldAssets.map((h) => h.asset.chain)]),
      tokens: uniq([...cycleData.markets.map((m) => m.tokenName), ...computed.heldAssets.map((h) => h.asset.symbol)]),
    };
  }, [cycleData.markets, computed.heldAssets]);

  const projectName = (id?: string | null) => cycleData.projects.find((p) => p.id === id)?.name ?? '—';
  const marketName = (id?: string | null) => cycleData.markets.find((m) => m.id === id)?.name ?? '—';
  const cycleName = (id?: string | null) => cycleData.cycles.find((c) => c.id === id)?.name ?? '—';

  const reverseEvent = (ev: FinancialEvent) => {
    const rev: FinancialEvent = {
      id: newId(),
      at: new Date().toISOString(),
      type: 'reversal_adjustment',
      cycleId: ev.cycleId,
      projectId: ev.projectId,
      marketId: ev.marketId,
      usdValueAtTime: null,
      pricingStatus: 'manual',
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
      subtitle="ردیابی کامل گردش سرمایه از خرید اولیه تا سررسید، Claim، تبدیل دارایی و سرمایه‌گذاری مجدد"
      icon={<GitBranch size={18} aria-hidden />}
      actions={
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setShowFilters((s) => !s)} className={btn.ghost}>
            <Filter size={15} aria-hidden /> فیلتر
          </button>
          <button
            type="button"
            onClick={() => {
              setOpKind('buy_market');
              setTab('operations');
            }}
            className={btn.secondary}
          >
            <Plus size={15} aria-hidden /> ثبت عملیات
          </button>
        </div>
      }
    >
      <div className="overflow-x-auto pb-1">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          label="بخش‌های چرخه سرمایه"
          options={[
            { id: 'overview', label: <><Activity size={14} /> نمای کلی</> },
            { id: 'projects', label: <><Layers size={14} /> پروژه‌ها و بازارها</> },
            { id: 'timeline', label: <><History size={14} /> مسیر سرمایه</> },
            { id: 'assets', label: <><Coins size={14} /> دارایی‌های نگهداری‌شده</> },
            { id: 'operations', label: <><ArrowLeftRight size={14} /> ثبت عملیات و دفتر کل</> },
            { id: 'points', label: <><Award size={14} /> پوینت‌ها</> },
          ]}
        />
      </div>

      {showFilters && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 rounded-xl border border-sx-border bg-sx-raised/30 p-3">
          <SelectField
            label="پروژه"
            value={filters.projectId ?? 'all'}
            onChange={(projectId) => setFilters((f) => ({ ...f, projectId }))}
            options={[{ value: 'all', label: 'همه' }, ...cycleData.projects.map((p) => ({ value: p.id, label: p.name }))]}
          />
          <SelectField
            label="چرخه"
            value={filters.cycleId ?? 'all'}
            onChange={(cycleId) => setFilters((f) => ({ ...f, cycleId }))}
            options={[{ value: 'all', label: 'همه' }, ...cycleData.cycles.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <SelectField
            label="بازار"
            value={filters.marketId ?? 'all'}
            onChange={(marketId) => setFilters((f) => ({ ...f, marketId }))}
            options={[{ value: 'all', label: 'همه' }, ...cycleData.markets.map((m) => ({ value: m.id, label: m.name }))]}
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
            options={[{ value: 'all', label: 'همه' }, ...filterOptions.chains.map((c) => ({ value: c, label: c }))]}
          />
          <DateField label="از تاریخ" value={filters.fromDate ?? ''} onChange={(fromDate) => setFilters((f) => ({ ...f, fromDate }))} />
        </div>
      )}

      {tab === 'overview' && (
        <div className="flex flex-col gap-5">
          {summary.isIncomplete && (
            <div className="rounded-lg border border-sx-orange/40 bg-sx-orange/10 px-4 py-2.5 text-xs text-sx-orange">
              برخی دارایی‌ها یا پاداش‌ها قیمت‌گذاری نشده‌اند (<Num>{formatNumber(summary.unpricedCount, 0)}</Num> مورد بدون قیمت)؛ بنابراین سود و زیان خالص به‌صورت ناقص یا نیازمند قیمت‌گذاری است و صفر فرض نشده است.
            </div>
          )}

          <StatGrid cols={4}>
            <Stat label="مجموع دارایی‌های فعلی" q={summary.totalPortfolioValueUsd === null ? 'missing' : 'manual'}>
              {summary.totalPortfolioValueUsd === null ? '—' : <Usd x={summary.totalPortfolioValueUsd} />}
            </Stat>
            <Stat label="ارزش پوزیشن‌های باز">
              {summary.openPositionsValueUsd === null ? '—' : <Usd x={summary.openPositionsValueUsd} />}
            </Stat>
            <Stat label="ارزش دارایی‌های نگهداری‌شده">
              {summary.heldAssetsValueUsd === null ? '—' : <Usd x={summary.heldAssetsValueUsd} />}
            </Stat>
            <Stat label="پاداش‌های مصرف‌نشده">
              {summary.unspentClaimedRewardsValueUsd === null ? '—' : <Usd x={summary.unspentClaimedRewardsValueUsd} />}
            </Stat>
            <Stat label="سرمایه جدید واردشده">
              <Usd x={summary.totalNewCapitalUsd} />
            </Stat>
            <Stat label="سود و زیان تحقق‌یافته">
              {summary.realizedPnlUsd === null ? '—' : <Pnl usd={summary.realizedPnlUsd} size="sm" />}
            </Stat>
            <Stat label="سود و زیان تحقق‌نیافته">
              {summary.unrealizedPnlUsd === null ? '—' : <Pnl usd={summary.unrealizedPnlUsd} size="sm" />}
            </Stat>
            <Stat label="سود و زیان خالص کل">
              {summary.netPnlUsd === null ? '—' : <Pnl usd={summary.netPnlUsd} pct={summary.roiPct} size="sm" />}
            </Stat>
            <Stat label="مجموع کارمزدها و Gas">
              <Usd x={summary.totalFeesUsd} />
            </Stat>
            <Stat label="مجموع برداشت‌های خارجی">
              <Usd x={summary.totalWithdrawalsUsd} />
            </Stat>
            <Stat label="تعداد چرخه‌های فعال">
              <Num>{formatNumber(computed.cycleReports.filter((c) => c.cycle.status === 'active').length, 0)}</Num>
            </Stat>
            <Stat label="مجموع Points کل پروژه‌ها">
              <Num>{formatNumber(summary.totalPoints, 0)}</Num>
            </Stat>
          </StatGrid>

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
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-sx-muted block">سرمایه اولیه</span>
                        <Usd x={cr.initialExternalCapitalUsd} />
                      </div>
                      <div>
                        <span className="text-sx-muted block">دارایی فعلی</span>
                        {cr.currentAssetsValueUsd === null ? '—' : <Usd x={cr.currentAssetsValueUsd} />}
                      </div>
                      <div>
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
        <div className="flex flex-col gap-4">
          {computed.projectReports.length === 0 ? (
            <p className="text-sm text-sx-muted py-6 text-center">هنوز پروژه‌ای در چرخه ثبت نشده است. از بخش «ثبت عملیات» اولین پروژه و بازار YT را ثبت کنید.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {computed.projectReports.map((pr) => (
                <button
                  key={pr.project.id}
                  type="button"
                  onClick={() => setSelectedProjectId(selectedProjectId === pr.project.id ? null : pr.project.id)}
                  className={`text-right rounded-xl border p-4 flex flex-col gap-3 transition-colors ${
                    selectedProjectId === pr.project.id ? 'border-sx-accent bg-sx-accent/5' : 'border-sx-border bg-sx-raised/30 hover:bg-sx-raised/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-sx-text">{pr.project.name}</div>
                      <div className="text-xs text-sx-muted" dir="ltr">{pr.project.protocol}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Chip tone="accent"><Num>{formatNumber(pr.activeMarketsCount, 0)}</Num> فعال</Chip>
                      <Chip tone="warning"><Num>{formatNumber(pr.expiredMarketsCount, 0)}</Num> منقضی</Chip>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-sx-muted block">سرمایه تخصیصی</span>
                      <Usd x={pr.allocatedCapitalUsd} />
                    </div>
                    <div>
                      <span className="text-sx-muted block">پاداش Claim شده</span>
                      {pr.claimedRewardsUsd === null ? '—' : <Usd x={pr.claimedRewardsUsd} />}
                    </div>
                    <div>
                      <span className="text-sx-muted block">سود تجمعی</span>
                      {pr.netPnlUsd === null ? 'ناقص' : <Pnl usd={pr.netPnlUsd} pct={pr.roiPct} size="sm" word={false} />}
                    </div>
                  </div>
                  <div className="text-xs text-sx-faint flex justify-between">
                    <span>تعداد بازارها: <Num>{formatNumber(pr.marketsCount, 0)}</Num></span>
                    <span>Points: <Num>{formatNumber(pr.totalPoints, 0)}</Num></span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {computed.marketReports.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-sx-border pt-4">
              <h3 className="text-sm font-medium text-sx-muted">
                بازارهای YT {selectedProjectId ? `— ${projectName(selectedProjectId)}` : '(همه پروژه‌ها)'}
              </h3>
              <div className="flex flex-col gap-3">
                {computed.marketReports
                  .filter((mr) => !selectedProjectId || mr.market.projectId === selectedProjectId)
                  .map((mr) => (
                    <div key={mr.market.id} className="rounded-xl border border-sx-border bg-sx-surface p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sx-text" dir="ltr">{mr.market.name}</span>
                          <Chip tone="muted">{mr.market.assetType}</Chip>
                          <span className="text-xs text-sx-muted">{mr.market.chain}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Chip tone={MARKET_STATUS_TONE[mr.effectiveStatus]}>{MARKET_STATUS_FA[mr.effectiveStatus]}</Chip>
                          <button
                            type="button"
                            className={btn.ghost}
                            onClick={() => {
                              setEditingMarketId(editingMarketId === mr.market.id ? null : mr.market.id);
                              setManualMarketPrice(mr.market.manualPriceUsd ?? NaN);
                            }}
                          >
                            قیمت‌گذاری دستی
                          </button>
                        </div>
                      </div>

                      {editingMarketId === mr.market.id && (
                        <div className="flex flex-wrap items-end gap-2 bg-sx-raised/40 p-3 rounded-lg">
                          <NumberField label="قیمت فعلی هر واحد بازار" value={manualMarketPrice} onChange={setManualMarketPrice} suffix="دلار" />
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

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
                        <div>
                          <span className="text-sx-muted block">مقدار خرید کل</span>
                          <Num>{formatNumber(mr.totalBoughtUnits, 4)}</Num>
                        </div>
                        <div>
                          <span className="text-sx-muted block">میانگین قیمت خرید</span>
                          <Usd x={mr.avgBuyPriceUsd} digits={4} />
                        </div>
                        <div>
                          <span className="text-sx-muted block">هزینه خرید کل</span>
                          <Usd x={mr.totalBuyCostUsd} />
                        </div>
                        <div>
                          <span className="text-sx-muted block">پاداش Claim شده</span>
                          {mr.claimedRewardsUsd === null ? 'نامعلوم' : <Usd x={mr.claimedRewardsUsd} />}
                        </div>
                        <div>
                          <span className="text-sx-muted block">ارزش باقی‌مانده</span>
                          {mr.remainingPositionValueUsd === null ? 'نیازمند قیمت' : <Usd x={mr.remainingPositionValueUsd} />}
                        </div>
                        <div>
                          <span className="text-sx-muted block">سود و زیان خالص</span>
                          {mr.netPnlUsd === null ? 'ناقص' : <Pnl usd={mr.netPnlUsd} pct={mr.roiPct} size="sm" word={false} />}
                        </div>
                      </div>
                      <div className="text-xs text-sx-faint flex flex-wrap gap-x-4">
                        <span>سررسید: {formatDate(mr.market.maturityDate)}</span>
                        <span>کارمزد خرید: <Usd x={mr.totalBuyFeesUsd} /></span>
                        <span>کارمزد جانبی: <Usd x={mr.sideFeesUsd} /></span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="flex flex-col gap-4">
          {computed.activeEvents.length === 0 ? (
            <p className="text-sm text-sx-muted py-6 text-center">هنوز رویدادی برای نمایش مسیر سرمایه ثبت نشده است.</p>
          ) : (
            <ol className="relative border-r border-sx-border pr-5 flex flex-col gap-3">
              {computed.activeEvents.map((ev) => (
                <li key={ev.id} className="relative">
                  <span className="absolute -right-[25px] top-3 size-3 rounded-full bg-sx-accent ring-4 ring-sx-surface" aria-hidden />
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(selectedEvent?.id === ev.id ? null : ev)}
                    className="w-full text-right rounded-xl border border-sx-border bg-sx-raised/30 hover:bg-sx-raised/60 p-3.5 transition-colors flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-sx-text">{CYCLE_EVENT_FA[ev.type]}</span>
                        {ev.cycleId && <Chip tone="accent">{cycleName(ev.cycleId)}</Chip>}
                        {ev.marketId && <Chip tone="muted">{marketName(ev.marketId)}</Chip>}
                      </div>
                      <span className="text-xs text-sx-muted">{formatDateTime(ev.at)}</span>
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      {ev.fromAsset && ev.fromAmount ? (
                        <span className="text-sx-red" dir="ltr">
                          −<Num>{formatToken(ev.fromAmount, ev.fromAsset.symbol, 4)}</Num>
                        </span>
                      ) : null}
                      {ev.toAsset && ev.toAmount ? (
                        <span className="text-sx-green" dir="ltr">
                          +<Num>{formatToken(ev.toAmount, ev.toAsset.symbol, 4)}</Num>
                        </span>
                      ) : null}
                      {ev.usdValueAtTime !== null ? <Usd x={ev.usdValueAtTime} /> : <Chip tone="warning">بدون قیمت</Chip>}
                    </div>
                  </button>

                  {selectedEvent?.id === ev.id && (
                    <div className="mt-2 rounded-lg border border-sx-border bg-sx-surface p-3 text-xs text-sx-muted flex flex-col gap-1.5">
                      <div>پروژه: {projectName(ev.projectId)} · بازار: {marketName(ev.marketId)}</div>
                      {ev.txHash && <div dir="ltr">TX: {ev.txHash}</div>}
                      {ev.sourceAllocations && ev.sourceAllocations.length > 0 && (
                        <div>
                          منابع تأمین:{' '}
                          {ev.sourceAllocations.map((sa, idx) => (
                            <span key={idx} className="inline-block ml-2">
                              {sa.sourceType === 'lot' ? 'موجودی پرتفوی' : sa.sourceType === 'external' ? 'سرمایه جدید' : 'مستقل'} (<Num>{formatToken(sa.amount, sa.asset.symbol, 4)}</Num>)
                            </span>
                          ))}
                        </div>
                      )}
                      {ev.note && <div>یادداشت: {ev.note}</div>}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {tab === 'assets' && (
        <div className="flex flex-col gap-4">
          {computed.heldAssets.length === 0 ? (
            <p className="text-sm text-sx-muted py-6 text-center">در حال حاضر موجودی نگهداری‌شده‌ای در پرتفوی چرخه وجود ندارد.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {computed.heldAssets.map((ha) => (
                <div key={ha.assetKey} className="rounded-xl border border-sx-border bg-sx-raised/30 p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sx-text" dir="ltr">{ha.asset.symbol}</span>
                      <Chip tone="muted">{ha.asset.chain}</Chip>
                      {ha.isUnpriced && <Chip tone="warning">نیازمند قیمت</Chip>}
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
                      <NumberField label={`قیمت روز ${ha.asset.symbol}`} value={manualPriceVal} onChange={setManualPriceVal} suffix="دلار" />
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

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <div>
                      <span className="text-sx-muted block">موجودی فعلی</span>
                      <Num>{formatToken(ha.amount, ha.asset.symbol, 6)}</Num>
                    </div>
                    <div>
                      <span className="text-sx-muted block">بهای تمام‌شده</span>
                      {ha.costBasisUsd === null ? 'نامعلوم' : <Usd x={ha.costBasisUsd} />}
                    </div>
                    <div>
                      <span className="text-sx-muted block">ارزش روز</span>
                      {ha.currentValueUsd === null ? 'نامعلوم' : <Usd x={ha.currentValueUsd} />}
                    </div>
                    <div>
                      <span className="text-sx-muted block">سود و زیان تحقق‌نیافته</span>
                      {ha.unrealizedPnlUsd === null ? '—' : <Pnl usd={ha.unrealizedPnlUsd} pct={ha.unrealizedPnlPct} size="sm" word={false} />}
                    </div>
                    <div>
                      <span className="text-sx-muted block">منشأ دارایی</span>
                      <span>
                        {ha.origins.map((o, idx) => (
                          <span key={idx} className="block">
                            {LOT_ORIGIN_FA[o.originType]} {o.projectId ? `(${projectName(o.projectId)})` : ''}
                          </span>
                        ))}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'operations' && (
        <div className="flex flex-col gap-6">
          <CycleOperationForm state={cycleData} heldAssets={computed.heldAssets} onSaveState={saveCycleData} initialOp={opKind} />

          {cycleData.events.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-sx-border pt-4">
              <h3 className="text-sm font-medium text-sx-muted">دفتر کل رویدادهای مالی (قابل حسابرسی)</h3>
              <div className="flex flex-col divide-y divide-sx-border text-xs">
                {[...cycleData.events].reverse().map((ev) => {
                  const isReversed = computed.reversedEventIds.has(ev.id);
                  return (
                    <div key={ev.id} className={`py-2.5 flex flex-wrap items-center justify-between gap-2 ${isReversed ? 'opacity-45 line-through' : ''}`}>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-sx-text">
                          {CYCLE_EVENT_FA[ev.type]} {ev.marketId ? `· ${marketName(ev.marketId)}` : ''}
                        </span>
                        <span className="text-sx-muted">{formatDateTime(ev.at)}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        {ev.usdValueAtTime !== null ? <Usd x={ev.usdValueAtTime} /> : <span className="text-sx-orange">بدون قیمت</span>}
                        {!isReversed && ev.type !== 'reversal_adjustment' && (
                          <button type="button" onClick={() => reverseEvent(ev)} className={btn.ghost} title="ثبت برگشت تراکنش">
                            <RotateCcw size={13} aria-hidden /> برگشت
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'points' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm text-sx-muted flex items-center gap-2">
              <Sparkles size={15} className="text-sx-accent" />
              مجموع کل Points ثبت‌شده: <strong className="text-sx-text"><Num>{formatNumber(computed.totalPoints, 0)}</Num></strong>
              <span className="text-xs text-sx-faint">(کاملاً مستقل از Pendle و محاسبات سود و زیان دلاری)</span>
            </div>
            <button
              type="button"
              className={btn.secondary}
              onClick={() => {
                setOpKind('points');
                setTab('operations');
              }}
            >
              <Plus size={14} /> افزودن فصل / Points
            </button>
          </div>

          {cycleData.pointsSeasons.length === 0 ? (
            <p className="text-sm text-sx-muted py-6 text-center">هنوز پوینتی ثبت نشده است.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {cycleData.pointsSeasons.map((ps) => (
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
                      <NumberField label="مقدار جدید Points" value={editPointsVal} onChange={setEditPointsVal} />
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
