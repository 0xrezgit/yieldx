'use client';

import { useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import type { CapitalCycleState, CycleMarket, InvestmentGoal } from '../../types/cycle';
import type { Position } from '../../types/position';
import type { PositionView } from '../../hooks/usePortfolioView';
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

export function EditPositionModal({
  view,
  market,
  cycleData,
  onSavePosition,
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
          (e.type === 'buy_yt' || e.type === 'reinvest_market'),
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
      onSaveCycleData((prev) => ({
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
        events: prev.events.map((ev) => {
          if (primaryCycleBuy && ev.id === primaryCycleBuy.id) {
            return {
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
            };
          }
          return ev;
        }),
      }));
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

        {missingUnits && (
          <div className="flex items-center gap-2 rounded-xl border border-sx-orange/50 bg-sx-orange/10 px-3.5 py-2.5 text-xs text-sx-orange">
            <AlertTriangle size={15} className="shrink-0" aria-hidden />
            <span>مقدار توکن خریداری‌شده صفر است؛ تعداد واحد {kindLabel} را وارد کنید تا ارزش و سود/زیان درست محاسبه شود.</span>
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
            label="قیمت دستی هر واحد (اختیاری)"
            value={manualPriceUsd}
            onChange={setManualPriceUsd}
            suffix="دلار"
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
          <DateField label="تاریخ خرید" value={buyDate} onChange={setBuyDate} />
          <DateField label="تاریخ سررسید" value={maturityDate} onChange={setMaturityDate} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <InvestmentGoalPicker value={goal} onChange={setGoal} />
          <TextField label="یادداشت" value={note} onChange={setNote} />
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-sx-border pt-3">
          <button type="button" onClick={onClose} className={btn.ghost}>
            انصراف
          </button>
          <button type="button" onClick={handleSave} className={btn.primary}>
            <Check size={16} aria-hidden /> ذخیره تغییرات
          </button>
        </footer>
      </div>
    </div>
  );
}
