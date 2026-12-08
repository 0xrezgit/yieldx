'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Loader2, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { CapitalCycleState, CycleMarket, InvestmentGoal } from '../../types/cycle';
import type { Position } from '../../types/position';
import type { ProtocolId } from '../../types/protocol';
import type { PositionView } from '../../hooks/usePortfolioView';
import { fetchMarket, fetchMarketsShared } from '../../lib/data/market-data';
import { newId } from '../../lib/portfolio/portfolio';
import { formatDollar, priceDigits } from '../../lib/portfolio/format';
import { todayIso } from '../../lib/utils/jalali';
import { DateField, NumberField, SelectField, TextField } from '../ui/field';
import { InvestmentGoalPicker } from './CyclePickers';
import { btn, Chip, MarketIdentity } from './parts';

interface Props {
  /** Either a PositionView (from top table) or a CycleMarket (from CycleWorkspace). */
  view?: PositionView | null;
  market?: CycleMarket | null;
  cycleData: CapitalCycleState;
  onSavePosition?: (p: Position) => void;
  onRemovePosition?: (id: string) => void;
  onSaveCycleData: (updater: (prev: CapitalCycleState) => CapitalCycleState) => void;
  onClose: () => void;
}

const toDateInput = (iso?: string | null) => {
  if (!iso) return todayIso();
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : todayIso();
};

const toIso = (dateStr: string, fallback: string) => {
  const d = new Date(dateStr);
  return Number.isFinite(d.getTime()) ? d.toISOString() : fallback;
};

const KNOWN_PROTOCOLS = new Set(['pendle', 'spectra', 'exponent', 'yield-basis']);

export function EditPositionModal({
  view,
  market,
  cycleData,
  onSavePosition,
  onRemovePosition,
  onSaveCycleData,
  onClose,
}: Props) {
  const isCycleProjected = Boolean(view?.p.id.startsWith('cycle-mkt-'));
  const targetMarketId = market?.id ?? (isCycleProjected ? view!.p.id.replace(/^cycle-mkt-/, '') : null);
  const resolvedMarket = targetMarketId
    ? cycleData.markets.find((m) => m.id === targetMarketId) ?? market ?? null
    : null;

  const primaryLegacyBuy = !isCycleProjected ? view?.p.events.find((e) => e.type === 'buy') : undefined;
  const primaryCycleBuy = resolvedMarket
    ? cycleData.events.find(
        (e) =>
          e.marketId === resolvedMarket.id &&
          (e.type === 'buy_yt' || e.type === 'rebuy_yt' || e.type === 'reinvest_market'),
      )
    : undefined;

  const initialUnits = primaryCycleBuy?.marketUnits ?? primaryLegacyBuy?.units ?? 0;
  const initialPayAmt = primaryCycleBuy?.fromAmount ?? primaryLegacyBuy?.cash.amount ?? 0;
  const initialPayToken = primaryCycleBuy?.fromAsset?.symbol ?? primaryLegacyBuy?.cash.token ?? 'USDC';
  const initialPayRate =
    primaryCycleBuy?.fromUnitPriceUsd ??
    (primaryCycleBuy?.fromAmount && primaryCycleBuy.usdValueAtTime !== null
      ? primaryCycleBuy.usdValueAtTime / primaryCycleBuy.fromAmount
      : primaryLegacyBuy?.cash.usdRate ?? 1);
  const initialFeeUsd =
    primaryCycleBuy?.fees.reduce((s, f) => s + (f.usdValue ?? f.amount) + (f.gasUsd ?? 0), 0) ??
    primaryLegacyBuy?.fees.reduce((s, f) => s + f.amount * (f.usdRate ?? 1), 0) ??
    0;

  const [units, setUnits] = useState<number>(initialUnits);
  const [payAmount, setPayAmount] = useState<number>(initialPayAmt);
  const [payToken, setPayToken] = useState<string>(initialPayToken);
  const [payRate, setPayRate] = useState<number>(initialPayRate ?? 1);
  const [feeUsd, setFeeUsd] = useState<number>(initialFeeUsd);
  const [buyDate, setBuyDate] = useState<string>(
    toDateInput(primaryCycleBuy?.at ?? primaryLegacyBuy?.at ?? resolvedMarket?.startDate ?? view?.p.createdAt),
  );
  const [maturityDate, setMaturityDate] = useState<string>(
    toDateInput(resolvedMarket?.maturityDate ?? view?.p.maturity),
  );
  const [goal, setGoal] = useState<InvestmentGoal | ''>(
    resolvedMarket?.investmentGoal ?? view?.p.investmentGoal ?? '',
  );
  const [manualPriceUsd, setManualPriceUsd] = useState<number>(
    resolvedMarket?.manualPriceUsd ?? view?.p.manual.tokenPrice?.value ?? NaN,
  );
  const [note, setNote] = useState<string>(resolvedMarket?.notes ?? view?.p.note ?? '');

  // Live Pendle / DEX price lookup
  const [livePriceUsd, setLivePriceUsd] = useState<number | null>(null);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const projectProto = resolvedMarket
    ? cycleData.projects.find((pr) => pr.id === resolvedMarket.projectId)?.protocol
    : undefined;
  const liveProto = (resolvedMarket?.protocol || projectProto || view?.p.protocol || '').toLowerCase();
  const liveId = resolvedMarket?.liveMarketId || view?.p.marketId || null;
  const kindUpper = (resolvedMarket?.assetType || (view?.p.kind === 'pt' ? 'PT' : 'YT')).toUpperCase();

  const loadLivePrice = async () => {
    if (!KNOWN_PROTOCOLS.has(liveProto)) return;
    setFetchingLive(true);
    try {
      let mData;
      if (liveId) {
        try {
          mData = (await fetchMarket(liveProto as ProtocolId, liveId, 0)).market;
        } catch {
          // fallback below
        }
      }
      if (!mData) {
        const { markets } = await fetchMarketsShared(liveProto as ProtocolId);
        const nameLower = (resolvedMarket?.name ?? view?.p.marketName ?? '').trim().toLowerCase();
        const symLower = (resolvedMarket?.underlyingAsset ?? view?.p.assetSymbol ?? '').trim().toLowerCase();
        const chLower = (resolvedMarket?.chain ?? view?.p.chain ?? '').trim().toLowerCase();
        const matMs = new Date(resolvedMarket?.maturityDate ?? view?.p.maturity ?? '').getTime();
        const candidates = markets.filter((mk) => {
          const nHit = (nameLower && mk.name.trim().toLowerCase() === nameLower) || (symLower && (mk.asset?.symbol ?? '').trim().toLowerCase() === symLower);
          const cHit = !chLower || mk.chain.trim().toLowerCase() === chLower;
          return nHit && cHit;
        });
        if (candidates.length > 0) {
          const best = Number.isFinite(matMs) && candidates.length > 1
            ? candidates.reduce((a, b) => (Math.abs(new Date(b.maturity).getTime() - matMs) < Math.abs(new Date(a.maturity).getTime() - matMs) ? b : a))
            : candidates[0];
          mData = (await fetchMarket(liveProto as ProtocolId, best.id, 0)).market;
          if (resolvedMarket && !resolvedMarket.liveMarketId) {
            onSaveCycleData((prev) => ({
              ...prev,
              markets: prev.markets.map((mk) => (mk.id === resolvedMarket.id ? { ...mk, liveMarketId: best.id, protocol: liveProto } : mk)),
            }));
          }
        }
      }
      if (mData) {
        const tokenPx = kindUpper === 'PT' ? mData.ptPrice : mData.ytPrice;
        const assetUsd = mData.underlyingPrice ?? 1;
        if (Number.isFinite(tokenPx) && Number.isFinite(assetUsd)) {
          setLivePriceUsd(tokenPx * assetUsd);
        }
      }
    } catch {
      // Keep manual fallback if live API fails
    } finally {
      setFetchingLive(false);
    }
  };

  useEffect(() => {
    void loadLivePrice();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on open
  }, [liveProto, liveId]);

  const missingUnits = !Number.isFinite(units) || units <= 0;

  const handleSave = () => {
    const now = new Date().toISOString();
    const safeUnits = Number.isFinite(units) && units >= 0 ? units : 0;
    const safePay = Number.isFinite(payAmount) && payAmount >= 0 ? payAmount : 0;
    const safeRate = Number.isFinite(payRate) && payRate >= 0 ? payRate : 1;
    const safeFee = Number.isFinite(feeUsd) && feeUsd >= 0 ? feeUsd : 0;
    const usdTotal = safePay * safeRate;
    const hasManualPrice = Number.isFinite(manualPriceUsd) && manualPriceUsd >= 0;

    if (resolvedMarket) {
      onSaveCycleData((prev) => {
        const hasPrimary = primaryCycleBuy && prev.events.some((ev) => ev.id === primaryCycleBuy.id);
        const nextEvents = hasPrimary
          ? prev.events.map((ev) =>
              ev.id === primaryCycleBuy!.id
                ? {
                    ...ev,
                    at: toIso(buyDate, ev.at),
                    marketUnits: safeUnits,
                    fromAsset: ev.fromAsset
                      ? { ...ev.fromAsset, symbol: payToken.trim() || ev.fromAsset.symbol }
                      : { symbol: payToken.trim() || 'USDC', chain: resolvedMarket.chain },
                    fromAmount: safePay,
                    fromUnitPriceUsd: safeRate,
                    usdValueAtTime: usdTotal,
                    fees:
                      safeFee > 0
                        ? [{ amount: safeFee, token: 'USD', chain: resolvedMarket.chain, usdValue: safeFee, gasUsd: 0, included: false }]
                        : [],
                    investmentGoal: goal || undefined,
                    note: note.trim(),
                  }
                : ev,
            )
          : [
              ...prev.events,
              {
                id: newId(),
                at: toIso(buyDate, now),
                type: 'buy_yt' as const,
                projectId: resolvedMarket.projectId,
                marketId: resolvedMarket.id,
                marketUnits: safeUnits,
                fromAsset: { symbol: payToken.trim() || 'USDC', chain: resolvedMarket.chain },
                fromAmount: safePay,
                fromUnitPriceUsd: safeRate,
                usdValueAtTime: usdTotal,
                pricingStatus: 'manual' as const,
                fees:
                  safeFee > 0
                    ? [{ amount: safeFee, token: 'USD', chain: resolvedMarket.chain, usdValue: safeFee, gasUsd: 0, included: false }]
                    : [],
                investmentGoal: goal || undefined,
                note: note.trim(),
              },
            ];

        return {
          ...prev,
          markets: prev.markets.map((m) =>
            m.id === resolvedMarket.id
              ? {
                  ...m,
                  maturityDate: toIso(maturityDate, m.maturityDate),
                  investmentGoal: goal || undefined,
                  manualPriceUsd: hasManualPrice ? manualPriceUsd : null,
                  manualPriceAt: hasManualPrice ? now : m.manualPriceAt,
                  notes: note.trim(),
                  updatedAt: now,
                }
              : m,
          ),
          events: nextEvents,
        };
      });
    }

    if (view && !isCycleProjected && onSavePosition) {
      const updatedEvents = view.p.events.map((ev) => {
        if (primaryLegacyBuy && ev.id === primaryLegacyBuy.id) {
          return {
            ...ev,
            at: toIso(buyDate, ev.at),
            units: safeUnits,
            cash: {
              ...ev.cash,
              amount: safePay,
              token: payToken.trim() || ev.cash.token,
              usdRate: safeRate,
              rateSource: 'manual' as const,
            },
            fees:
              safeFee > 0
                ? [
                    {
                      kind: 'trade' as const,
                      amount: safeFee,
                      token: 'USD',
                      usdRate: 1,
                      rateSource: 'manual' as const,
                      included: false,
                    },
                  ]
                : [],
            note: note.trim(),
          };
        }
        return ev;
      });

      onSavePosition({
        ...view.p,
        maturity: toIso(maturityDate, view.p.maturity),
        investmentGoal: goal || undefined,
        note: note.trim(),
        manual: {
          ...view.p.manual,
          tokenPrice: hasManualPrice ? { value: manualPriceUsd, at: now } : null,
        },
        events: updatedEvents,
        updatedAt: now,
      });
    }

    onClose();
  };

  const title = resolvedMarket?.name ?? view?.p.marketName ?? 'پوزیشن';
  const kindLabel = resolvedMarket?.assetType ?? (view?.p.kind === 'pt' ? 'PT' : view?.p.kind === 'loop' ? 'PT Loop' : 'YT');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="ویرایش پوزیشن"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-sx-border bg-sx-surface p-4 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 sx-pop flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-sx-border-strong sm:hidden shrink-0" aria-hidden />
        <header className="flex items-start justify-between gap-3 border-b border-sx-border pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {view ? (
              <MarketIdentity p={view.p} size={32} />
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sx-text" dir="ltr">{title}</span>
                <Chip tone="accent">{kindLabel}</Chip>
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} className={btn.ghost} aria-label="بستن">
            <X size={18} />
          </button>
        </header>

        {/* Live Pendle / DEX Quote Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sx-accent/30 bg-sx-accent/[0.06] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-sx-accent shrink-0" aria-hidden />
            {fetchingLive ? (
              <span className="text-sx-muted flex items-center gap-1.5">
                <Loader2 size={12} className="animate-spin" /> در حال دریافت قیمت زنده {kindLabel} از API...
              </span>
            ) : livePriceUsd !== null ? (
              <span className="text-sx-text">
                قیمت زنده بازار ({liveProto.toUpperCase()}): <strong className="text-sx-accent">{formatDollar(livePriceUsd, priceDigits(livePriceUsd))}</strong>
                {Number.isFinite(units) && units > 0 && (
                  <span className="text-sx-muted mr-2">· ارزش فعلی: <strong className="text-sx-text">{formatDollar(units * livePriceUsd)}</strong></span>
                )}
              </span>
            ) : (
              <span className="text-sx-muted">قیمت زنده در دسترس نیست — در صورت نیاز قیمت دستی وارد کنید.</span>
            )}
          </div>
          {liveId && KNOWN_PROTOCOLS.has(liveProto) && (
            <button type="button" onClick={loadLivePrice} disabled={fetchingLive} className="text-sx-accent hover:underline inline-flex items-center gap-1">
              <RefreshCw size={12} className={fetchingLive ? 'animate-spin' : ''} aria-hidden /> به‌روزرسانی
            </button>
          )}
        </div>

        {missingUnits && (
          <div className="flex items-center gap-2 rounded-xl border border-sx-orange/50 bg-sx-orange/10 px-3.5 py-2.5 text-xs text-sx-orange">
            <AlertTriangle size={15} className="shrink-0" aria-hidden />
            <span>مقدار توکن خریداری‌شده صفر است؛ تعداد واحد {kindLabel} را وارد کنید تا ارزش و سود/زیان محاسبه شود.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumberField
            persian
            label={`تعداد واحد خریداری‌شده (${kindLabel})`}
            value={units}
            onChange={(v) => setUnits(Number.isFinite(v) ? v : 0)}
          />
          <NumberField
            persian
            label="مبلغ پرداختی"
            value={payAmount}
            onChange={(v) => setPayAmount(Number.isFinite(v) ? v : 0)}
          />
          <TextField label="ارز پرداختی" value={payToken} onChange={setPayToken} ltr />
          <NumberField
            persian
            label="نرخ دلاری ارز پرداختی"
            value={payRate}
            onChange={(v) => setPayRate(Number.isFinite(v) ? v : 1)}
            suffix="دلار"
          />
          <NumberField
            persian
            label="کارمزد و Gas"
            value={feeUsd}
            onChange={(v) => setFeeUsd(Number.isFinite(v) ? v : 0)}
            suffix="دلار"
          />
          <NumberField
            persian
            label="قیمت دستی جایگزین (فقط در نبود قیمت زنده)"
            value={manualPriceUsd}
            onChange={setManualPriceUsd}
            suffix="دلار"
          />
          <DateField label="تاریخ خرید" value={buyDate} onChange={setBuyDate} />
          <DateField label="تاریخ سررسید" value={maturityDate} onChange={setMaturityDate} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <InvestmentGoalPicker value={goal} onChange={setGoal} />
          <TextField label="یادداشت" value={note} onChange={setNote} />
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-sx-border pt-3">
          <div>
            {(resolvedMarket || (view && !isCycleProjected && onRemovePosition)) && (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (view && !isCycleProjected && onRemovePosition) {
                        onRemovePosition(view.p.id);
                      }
                      onSaveCycleData((prev) => {
                        const removedMarketIds = new Set(
                          prev.markets
                            .filter(
                              (m) =>
                                m.id === resolvedMarket?.id ||
                                (view &&
                                  (m.legacyPositionId === view.p.id ||
                                    m.linkedPositionId === view.p.id ||
                                    m.id === `legacy-mkt-${view.p.id}`)),
                            )
                            .map((m) => m.id),
                        );
                        if (removedMarketIds.size === 0) return prev;
                        return {
                          ...prev,
                          markets: prev.markets.filter((m) => !removedMarketIds.has(m.id)),
                          events: prev.events.filter((ev) => !ev.marketId || !removedMarketIds.has(ev.marketId)),
                        };
                      });
                      onClose();
                    }}
                    className={btn.danger}
                  >
                    <Trash2 size={14} aria-hidden /> تایید حذف
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className={`${btn.ghost} !text-xs`}>
                    لغو
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className={`${btn.ghost} text-sx-red hover:text-sx-red`}>
                  <Trash2 size={14} aria-hidden /> حذف پوزیشن
                </button>
              )
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={btn.ghost}>
              انصراف
            </button>
            <button type="button" onClick={handleSave} className={btn.primary}>
              <Check size={16} aria-hidden /> ذخیره تغییرات
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
