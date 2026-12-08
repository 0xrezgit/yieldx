'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import protocols from '../../config/protocols.json';
import type {
  CapitalCycleState,
  CycleMarket,
  CycleProject,
  FinancialEvent,
  MarketStatus,
} from '../../types/cycle';
import type {
  MaturityRewardRecord,
  MaturitySettlementStatus,
  Position,
  PositionEvent,
  RateSource,
} from '../../types/position';
import type { PositionView } from '../../hooks/usePortfolioView';
import { chainFa } from '../../lib/portfolio/labels';
import { newId } from '../../lib/portfolio/portfolio';
import { lookupRewardPrice } from '../../lib/portfolio/price-lookup';
import { formatDate, formatDateTime, formatNumber } from '../../lib/utils/formatting';
import { todayIso } from '../../lib/utils/jalali';
import { DateField, NumberField, SelectField, TextField } from '../ui/field';
import { Num } from '../ui/num';
import { AssetPicker, ChainPicker } from './CyclePickers';
import { btn, Chip, MarketIdentity, Usd } from './parts';

interface RewardDraft {
  id: string;
  token: string;
  chain: string;
  address: string;
  logo: string | null;
  amount: number;
  unitPriceUsd: number;
  priceSource: RateSource;
  priceLabel: string;
  priceUpdatedAt: string | null;
  lookingUp: boolean;
}

interface Props {
  view: PositionView;
  onSavePosition: (p: Position) => void;
  onSaveCycleData: (updater: CapitalCycleState | ((prev: CapitalCycleState) => CapitalCycleState)) => void;
  onClose: () => void;
}

export function MaturitySettlementModal({ view, onSavePosition, onSaveCycleData, onClose }: Props) {
  const { p, v } = view;
  const existing = p.maturitySettlement;

  const [status, setStatus] = useState<MaturitySettlementStatus>(existing?.status ?? 'claimed');
  const [date, setDate] = useState(() => (existing?.settledAt ? existing.settledAt.slice(0, 10) : todayIso()));
  const [time, setTime] = useState(() => (existing?.settledAt ? existing.settledAt.slice(11, 16) : '12:00'));
  const [claimFeeUsd, setClaimFeeUsd] = useState<number>(existing?.claimFeeUsd ?? 0);
  const [gasUsd, setGasUsd] = useState<number>(existing?.gasUsd ?? 0);
  const [txHash, setTxHash] = useState<string>(existing?.txHash ?? '');
  const [note, setNote] = useState<string>(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const [rewards, setRewards] = useState<RewardDraft[]>(() => {
    if (existing?.rewards?.length) {
      return existing.rewards.map((r) => ({
        id: newId(),
        token: r.token,
        chain: r.chain || p.chain,
        address: r.address ?? '',
        logo: r.logo ?? null,
        amount: r.amount,
        unitPriceUsd: r.unitPriceUsd ?? NaN,
        priceSource: r.priceSource,
        priceLabel: r.priceSource === 'manual' ? 'ورود دستی' : r.unitPriceUsd !== null ? 'دریافت‌شده از بازار' : 'قیمت‌گذاری نامشخص — نیازمند ورود دستی',
        priceUpdatedAt: r.priceUpdatedAt ?? null,
        lookingUp: false,
      }));
    }
    return [
      {
        id: newId(),
        token: p.assetSymbol || p.marketName,
        chain: p.chain,
        address: '',
        logo: p.icon || null,
        amount: NaN,
        unitPriceUsd: NaN,
        priceSource: 'unknown',
        priceLabel: 'در حال بررسی قیمت...',
        priceUpdatedAt: null,
        lookingUp: false,
      },
    ];
  });

  const atIso = `${date}T${time || '12:00'}:00.000Z`;
  const atMs = Number.isFinite(new Date(atIso).getTime()) ? new Date(atIso).getTime() : Date.now();

  const resolvePriceForRow = async (rowId: string, token: string, chain: string, address: string) => {
    if (!token.trim()) return;
    setRewards((prev) => prev.map((r) => (r.id === rowId ? { ...r, lookingUp: true } : r)));
    const res = await lookupRewardPrice({
      symbol: token,
      chain,
      address: address || null,
      atMs,
      marketProtocol: p.protocol,
      marketId: p.marketId,
    });
    setRewards((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        if (res.valid && res.priceUsd !== null) {
          return {
            ...r,
            lookingUp: false,
            unitPriceUsd: res.priceUsd,
            priceSource: res.source === 'historical' ? 'historical' : 'market',
            priceLabel: res.sourceLabel,
            priceUpdatedAt: res.updatedAt,
          };
        }
        return {
          ...r,
          lookingUp: false,
          priceSource: r.priceSource === 'manual' && Number.isFinite(r.unitPriceUsd) ? 'manual' : 'unknown',
          priceLabel: res.sourceLabel,
          priceUpdatedAt: null,
        };
      }),
    );
  };

  useEffect(() => {
    // Auto-lookup price for initial default reward row on mount
    if (!existing?.rewards?.length && rewards[0]?.token) {
      void resolvePriceForRow(rewards[0].id, rewards[0].token, rewards[0].chain, rewards[0].address);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const extraTokens = [
    ...(p.assetSymbol ? [{ symbol: p.assetSymbol, name: 'دارایی پایه بازار', logo: p.icon || null, chain: p.chain }] : []),
    ...(p.marketName && p.marketName !== p.assetSymbol ? [{ symbol: p.marketName, name: 'توکن بازار', logo: p.icon || null, chain: p.chain }] : []),
  ];

  const firstBuy = [...p.events].sort((a, b) => a.at.localeCompare(b.at)).find((e) => e.type === 'buy');

  const submit = () => {
    if (status !== 'claim_pending') {
      const validRewards = rewards.filter((r) => r.token.trim() && Number.isFinite(r.amount) && r.amount > 0);
      if (!validRewards.length) {
        setError('برای ثبت Claim یا تسویه، حداقل یک دارایی دریافتی با مقدار معتبر انتخاب کنید.');
        return;
      }
    }

    const settledAt = Number.isFinite(new Date(atIso).getTime()) ? new Date(atIso).toISOString() : new Date().toISOString();
    const rewardRecords: MaturityRewardRecord[] = rewards
      .filter((r) => r.token.trim() && Number.isFinite(r.amount) && r.amount > 0)
      .map((r) => {
        const unit = Number.isFinite(r.unitPriceUsd) && r.unitPriceUsd >= 0 ? r.unitPriceUsd : null;
        return {
          token: r.token.trim(),
          chain: r.chain.trim() || p.chain,
          address: r.address.trim() || null,
          amount: r.amount,
          unitPriceUsd: unit,
          priceSource: unit !== null ? (r.priceSource === 'unknown' ? 'manual' : r.priceSource) : 'unknown',
          priceUpdatedAt: r.priceUpdatedAt,
          totalUsd: unit !== null ? r.amount * unit : null,
          logo: r.logo,
        };
      });

    const isCycleProjected = p.id.startsWith('cycle-mkt-');
    const cycleMarketId = isCycleProjected ? p.id.replace(/^cycle-mkt-/, '') : null;

    // 1. Update Position with maturitySettlement and real claim event(s) — NEVER a market sell!
    const existingCleanEvents = p.events.filter((e) => !e.note?.includes('[maturity-settlement]'));
    const newPositionEvents: PositionEvent[] =
      status === 'claim_pending'
        ? []
        : rewardRecords.map((r, idx) => ({
            id: newId(),
            type: p.kind === 'pt' ? 'redeem' : 'claim_yield',
            at: new Date(new Date(settledAt).getTime() + idx * 1000).toISOString(),
            units: p.kind === 'pt' && idx === 0 ? v.ledger.units : 0,
            cash: {
              amount: r.amount,
              token: r.token,
              usdRate: r.unitPriceUsd,
              rateSource: r.priceSource,
            },
            assetUsd: r.unitPriceUsd,
            assetUsdSource: r.priceSource,
            fees:
              idx === 0 && (claimFeeUsd > 0 || gasUsd > 0)
                ? [
                    ...(claimFeeUsd > 0 ? [{ kind: 'trade' as const, amount: claimFeeUsd, token: 'USD', usdRate: 1, rateSource: 'manual' as const, included: false }] : []),
                    ...(gasUsd > 0 ? [{ kind: 'network' as const, amount: gasUsd, token: 'USD', usdRate: 1, rateSource: 'manual' as const, included: false }] : []),
                  ]
                : [],
            note: `[maturity-settlement] ${note.trim() || 'تسویه سررسید و Claim پاداش'}${txHash.trim() ? ` · ${txHash.trim()}` : ''}`,
          }));

    if (!isCycleProjected) {
      const updatedPosition: Position = {
        ...p,
        updatedAt: new Date().toISOString(),
        events: [...existingCleanEvents, ...newPositionEvents],
        maturitySettlement: {
          status,
          settledAt,
          rewards: rewardRecords,
          claimFeeUsd: Number.isFinite(claimFeeUsd) ? claimFeeUsd : 0,
          gasUsd: Number.isFinite(gasUsd) ? gasUsd : 0,
          txHash: txHash.trim() || undefined,
          note: note.trim() || undefined,
        },
      };
      onSavePosition(updatedPosition);
    }

    // 2. Sync into CapitalCycleState so claimed assets automatically appear in Held Assets («دارایی‌های نگهداری‌شده»)
    onSaveCycleData((prev) => {
      const now = new Date().toISOString();
      const protoLabel = protocols[p.protocol]?.name ?? p.protocol;

      let projects = [...prev.projects];
      let project: CycleProject | undefined = projects.find(
        (pr) => pr.id === `legacy-proj-${p.protocol}` || pr.name.toLowerCase() === protoLabel.toLowerCase(),
      );
      if (!project) {
        project = {
          id: `legacy-proj-${p.protocol}`,
          name: protoLabel,
          protocol: p.protocol,
          description: '',
          createdAt: p.createdAt,
          updatedAt: now,
        };
        projects.push(project);
      }

      let markets = [...prev.markets];
      let market: CycleMarket | undefined = markets.find(
        (m) => (cycleMarketId && m.id === cycleMarketId) || m.legacyPositionId === p.id || m.linkedPositionId === p.id,
      );
      const cycleStatus: MarketStatus = status;
      if (!market) {
        market = {
          id: `legacy-mkt-${p.id}`,
          projectId: project.id,
          name: p.marketName,
          tokenName: p.marketName,
          assetType: p.kind === 'loop' ? 'PT' : p.kind.toUpperCase(),
          underlyingAsset: p.assetSymbol,
          chain: p.chain,
          icon: p.icon || null,
          startDate: p.createdAt,
          maturityDate: p.maturity,
          status: cycleStatus,
          legacyPositionId: isCycleProjected ? undefined : p.id,
          linkedPositionId: isCycleProjected ? undefined : p.id,
          investmentGoal: p.investmentGoal,
          notes: p.note || '',
          createdAt: p.createdAt,
          updatedAt: now,
        };
        markets.push(market);
      } else {
        project = projects.find((pr) => pr.id === market!.projectId) ?? project;
        markets = markets.map((m) => (m.id === market!.id ? { ...m, status: cycleStatus, updatedAt: now } : m));
      }

      // Remove any prior maturity-settlement cycle events for this position to avoid duplicates on re-edit
      const filteredEvents = prev.events.filter(
        (ev) => !(ev.marketId === market!.id && ev.note?.includes('[maturity-settlement]')),
      );

      // Ensure original buy event exists in cycleData if not already there
      const existingLegacyIds = new Set(filteredEvents.map((e) => e.legacyEventId).filter(Boolean));
      const buySyncEvents: FinancialEvent[] = existingCleanEvents
        .filter((e) => e.type === 'buy' && !existingLegacyIds.has(e.id))
        .map((e) => {
          const usd = e.cash.usdRate !== null ? e.cash.amount * e.cash.usdRate : null;
          return {
            id: `legacy-ev-${e.id}`,
            legacyEventId: e.id,
            at: e.at,
            type: p.kind === 'yt' ? 'buy_yt' : 'reinvest_market',
            projectId: project!.id,
            marketId: market!.id,
            marketUnits: e.units,
            fromAsset: { symbol: e.cash.token, chain: p.chain },
            fromAmount: e.cash.amount,
            fromUnitPriceUsd: e.cash.usdRate,
            usdValueAtTime: usd,
            pricingStatus: usd !== null ? 'market' : 'unpriced',
            fees: e.fees.map((f) => ({
              amount: f.amount,
              token: f.token,
              chain: p.chain,
              usdValue: f.usdRate !== null ? f.amount * f.usdRate : null,
              gasUsd: f.kind === 'network' && f.usdRate !== null ? f.amount * f.usdRate : 0,
              included: f.included,
            })),
            sourceAllocations: [
              {
                sourceType: 'external',
                asset: { symbol: e.cash.token, chain: p.chain },
                amount: e.cash.amount,
                usdValueAtUse: usd,
              },
            ],
            note: e.note,
          };
        });

      const claimCycleEvents: FinancialEvent[] =
        status === 'claim_pending'
          ? []
          : rewardRecords.map((r, idx) => ({
              id: newId(),
              legacyEventId: newPositionEvents[idx]?.id ?? null,
              at: new Date(new Date(settledAt).getTime() + idx * 1000).toISOString(),
              type: 'claim_reward',
              projectId: project!.id,
              marketId: market!.id,
              toAsset: { symbol: r.token, chain: r.chain, address: r.address ?? null },
              toAmount: r.amount,
              toUnitPriceUsd: r.unitPriceUsd,
              usdValueAtTime: r.totalUsd,
              pricingStatus:
                r.unitPriceUsd === null
                  ? 'unpriced'
                  : r.priceSource === 'manual'
                    ? 'manual'
                    : r.priceSource === 'historical'
                      ? 'historical'
                      : 'market',
              fees:
                idx === 0 && (claimFeeUsd > 0 || gasUsd > 0)
                  ? [{ amount: claimFeeUsd, token: 'USD', chain: r.chain, usdValue: claimFeeUsd, gasUsd, included: false }]
                  : [],
              txHash: txHash.trim() || undefined,
              note: `[maturity-settlement] ${note.trim() || 'تسویه سررسید و دریافت پاداش'}`,
            }));

      return {
        ...prev,
        projects,
        markets,
        events: [...filteredEvents, ...buySyncEvents, ...claimCycleEvents],
      };
    });

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settle-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-t-2xl sm:rounded-2xl border border-sx-border bg-sx-surface p-4 sm:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6 sx-pop flex flex-col gap-5 sm:my-auto max-h-[92dvh] sm:max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-sx-border-strong sm:hidden shrink-0" aria-hidden />
        <div className="flex items-start justify-between gap-3 border-b border-sx-border pb-4">
          <div>
            <h2 id="settle-modal-title" className="text-lg font-semibold text-sx-text">
              ثبت تسویه سررسید و پاداش
            </h2>
            <p className="text-xs text-sx-muted mt-1">
              این عملیات مستقل از فروش عادی در بازار است؛ پاداش واقعی Claim شده را ثبت و به «دارایی‌های نگهداری‌شده» اضافه می‌کند.
            </p>
          </div>
          <button type="button" onClick={onClose} className={btn.ghost} aria-label="بستن">
            <X size={18} />
          </button>
        </div>

        {/* Previous Market Context */}
        <div className="rounded-xl border border-sx-border bg-sx-raised/30 p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <MarketIdentity p={p} size={36} />
            <Chip tone="warning">سررسید: {formatDate(p.maturity)}</Chip>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-sx-muted block">تاریخ خرید</span>
              <span>{firstBuy ? formatDate(firstBuy.at) : formatDate(p.createdAt)}</span>
            </div>
            <div>
              <span className="text-sx-muted block">مقدار پوزیشن</span>
              <Num>{formatNumber(v.ledger.units, 4)}</Num> <span dir="ltr">{p.kind.toUpperCase()}</span>
            </div>
            <div>
              <span className="text-sx-muted block">سرمایه ورودی</span>
              <Usd x={v.investedUsd} />
            </div>
            <div>
              <span className="text-sx-muted block">کارمزدهای قبلی</span>
              <Usd x={v.ledger.fees.total} />
            </div>
          </div>
        </div>

        {/* Settlement Status & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SelectField<MaturitySettlementStatus>
            label="وضعیت تسویه سررسید"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'claimed', label: 'پاداش Claim شده' },
              { value: 'settled', label: 'تسویه‌شده و بسته' },
              { value: 'claim_pending', label: 'در انتظار Claim (هنوز دریافت نشده)' },
            ]}
          />
          <DateField label="تاریخ Claim / تسویه" value={date} onChange={setDate} max={todayIso()} />
          <TextField label="ساعت (UTC)" value={time} onChange={setTime} ltr placeholder="12:00" />
        </div>

        {/* Claimed Rewards (Multi-Asset with Searchable Pickers & Auto Price Lookup) */}
        {status !== 'claim_pending' && (
          <div className="flex flex-col gap-3 border-t border-sx-border pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-sx-text">دارایی‌های دریافت‌شده (پاداش Claim شده)</h3>
              <button
                type="button"
                className={btn.ghost}
                onClick={() =>
                  setRewards((prev) => [
                    ...prev,
                    {
                      id: newId(),
                      token: '',
                      chain: p.chain,
                      address: '',
                      logo: null,
                      amount: NaN,
                      unitPriceUsd: NaN,
                      priceSource: 'unknown',
                      priceLabel: 'انتخاب دارایی برای دریافت قیمت',
                      priceUpdatedAt: null,
                      lookingUp: false,
                    },
                  ])
                }
              >
                <Plus size={14} /> افزودن دارایی دیگر
              </button>
            </div>

            {rewards.map((rw) => {
              const totalUsd = Number.isFinite(rw.amount) && Number.isFinite(rw.unitPriceUsd) ? rw.amount * rw.unitPriceUsd : null;
              return (
                <div key={rw.id} className="rounded-xl border border-sx-border bg-sx-raised/20 p-4 flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <ChainPicker
                      label="شبکه دارایی دریافتی"
                      value={rw.chain}
                      onChange={(newChain) => {
                        setRewards((prev) => prev.map((x) => (x.id === rw.id ? { ...x, chain: newChain } : x)));
                        if (rw.token) void resolvePriceForRow(rw.id, rw.token, newChain, rw.address);
                      }}
                    />
                    <AssetPicker
                      label="توکن دریافتی (جست‌وجو و انتخاب)"
                      value={rw.token}
                      chain={rw.chain}
                      extraTokens={extraTokens}
                      onChange={(opt) => {
                        const nextChain = opt.chain || rw.chain;
                        const nextAddr = opt.address ?? rw.address;
                        setRewards((prev) =>
                          prev.map((x) =>
                            x.id === rw.id
                              ? { ...x, token: opt.symbol, chain: nextChain, address: nextAddr, logo: opt.logo ?? null }
                              : x,
                          ),
                        );
                        void resolvePriceForRow(rw.id, opt.symbol, nextChain, nextAddr);
                      }}
                    />
                    <NumberField
                      persian
                      label="مقدار دقیق دریافتی"
                      value={rw.amount}
                      onChange={(amount) => setRewards((prev) => prev.map((x) => (x.id === rw.id ? { ...x, amount } : x)))}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <TextField
                      label="آدرس قرارداد (اختیاری — برای قیمت DEX)"
                      value={rw.address}
                      onChange={(address) => setRewards((prev) => prev.map((x) => (x.id === rw.id ? { ...x, address } : x)))}
                      ltr
                      placeholder="0x..."
                    />
                    <NumberField
                      persian
                      label="قیمت هر واحد زمان Claim (دلار)"
                      value={rw.unitPriceUsd}
                      onChange={(unitPriceUsd) =>
                        setRewards((prev) =>
                          prev.map((x) =>
                            x.id === rw.id
                              ? {
                                  ...x,
                                  unitPriceUsd,
                                  priceSource: Number.isFinite(unitPriceUsd) ? 'manual' : 'unknown',
                                  priceLabel: Number.isFinite(unitPriceUsd) ? 'ورود دستی توسط کاربر' : 'قیمت‌گذاری نامشخص — نیازمند ورود دستی',
                                }
                              : x,
                          ),
                        )
                      }
                      suffix="دلار"
                    />
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <div className="text-xs">
                        <span className="text-sx-muted block">ارزش دلاری کل</span>
                        {totalUsd !== null ? <Usd x={totalUsd} /> : <span className="text-sx-orange">نیازمند قیمت</span>}
                      </div>
                      <button
                        type="button"
                        className={btn.ghost}
                        disabled={rw.lookingUp || !rw.token}
                        onClick={() => void resolvePriceForRow(rw.id, rw.token, rw.chain, rw.address)}
                        title="دریافت خودکار قیمت از Pendle / DEX"
                      >
                        {rw.lookingUp ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                      </button>
                      {rewards.length > 1 && (
                        <button
                          type="button"
                          className={btn.danger}
                          onClick={() => setRewards((prev) => prev.filter((x) => x.id !== rw.id))}
                          aria-label="حذف ردیف"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sx-muted">
                    <span>
                      منبع قیمت: <strong className="text-sx-text">{rw.priceLabel}</strong>
                    </span>
                    {rw.priceUpdatedAt && <span>به‌روزرسانی: {formatDateTime(rw.priceUpdatedAt)}</span>}
                    {!Number.isFinite(rw.unitPriceUsd) && !rw.lookingUp && (
                      <Chip tone="warning">قیمت‌گذاری نامشخص — نیازمند ورود دستی</Chip>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Fees & TX */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t border-sx-border pt-4">
          <NumberField persian label="کارمزد Claim (دلار)" value={claimFeeUsd} onChange={(v) => setClaimFeeUsd(Number.isFinite(v) ? v : 0)} suffix="دلار" />
          <NumberField persian label="هزینه Gas (دلار)" value={gasUsd} onChange={(v) => setGasUsd(Number.isFinite(v) ? v : 0)} suffix="دلار" />
          <TextField label="هش تراکنش (اختیاری)" value={txHash} onChange={setTxHash} ltr placeholder="0x..." />
          <TextField label="توضیحات" value={note} onChange={setNote} placeholder="مثلاً Claim پس از سررسید روی Arbitrum" />
        </div>

        {error && <p className="text-sm text-sx-red">{error}</p>}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sx-border pt-4">
          <button type="button" onClick={onClose} className={btn.ghost}>
            انصراف
          </button>
          <button type="button" onClick={submit} className={btn.primary}>
            <Check size={16} aria-hidden /> ثبت تسویه و افزودن به دارایی‌های نگهداری‌شده
          </button>
        </div>
      </div>
    </div>
  );
}
