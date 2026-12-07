'use client';

import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type {
  AssetRef,
  CapitalCycleState,
  CycleMarket,
  CycleProject,
  FinancialEvent,
  HeldAssetBalance,
  InvestmentCycle,
  MarketStatus,
  PointsSeason,
  SourceAllocation,
} from '../../types/cycle';
import { newId } from '../../lib/portfolio/portfolio';
import { formatNumber } from '../../lib/utils/formatting';
import { DateField, NumberField, SelectField, TextField } from '../ui/field';
import { Num } from '../ui/num';
import { todayIso } from '../../lib/utils/jalali';
import { btn, Usd } from './parts';
import { MARKET_STATUS_FA } from '../../lib/portfolio/cycle-storage';

export type OperationKind =
  | 'buy_market'
  | 'claim_reward'
  | 'convert_asset'
  | 'cross_chain_transfer'
  | 'external_deposit'
  | 'external_withdrawal'
  | 'sell_settle'
  | 'internal_transfer'
  | 'points';

const today = () => todayIso();
const toIso = (d: string) => (Number.isFinite(new Date(d).getTime()) ? new Date(d).toISOString() : new Date().toISOString());

interface Props {
  state: CapitalCycleState;
  heldAssets: HeldAssetBalance[];
  onSaveState: (updater: (prev: CapitalCycleState) => CapitalCycleState) => void;
  initialOp?: OperationKind;
  onDone?: () => void;
}

export function CycleOperationForm({ state, heldAssets, onSaveState, initialOp = 'buy_market', onDone }: Props) {
  const [op, setOp] = useState<OperationKind>(initialOp);
  const [notice, setNotice] = useState<string | null>(null);

  // Common fields
  const [date, setDate] = useState(today());
  const [cycleId, setCycleId] = useState<string>(state.cycles[0]?.id ?? '');
  const [newCycleName, setNewCycleName] = useState('');
  const [projectId, setProjectId] = useState<string>(state.projects[0]?.id ?? '');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProtocolName, setNewProtocolName] = useState('');
  const [marketId, setMarketId] = useState<string>(state.markets[0]?.id ?? '');
  const [newMarketName, setNewMarketName] = useState('');
  const [assetType, setAssetType] = useState('YT');
  const [underlying, setUnderlying] = useState('');
  const [chain, setChain] = useState('Ethereum');
  const [tokenAddress, setTokenAddress] = useState('');
  const [maturityDate, setMaturityDate] = useState('');

  // Buy / Reinvest fields
  const [units, setUnits] = useState(NaN);
  const [unitPriceUsd, setUnitPriceUsd] = useState(NaN);
  const [payToken, setPayToken] = useState('USDC');
  const [payChain, setPayChain] = useState('Ethereum');
  const [payAmount, setPayAmount] = useState(NaN);
  const [payUsdRate, setPayUsdRate] = useState(1);
  const [feeUsd, setFeeUsd] = useState(0);
  const [fundingMode, setFundingMode] = useState<'external' | 'held' | 'multi' | 'unallocated'>('external');
  const [selectedLotKey, setSelectedLotKey] = useState(heldAssets[0]?.assetKey ?? '');
  const [multiSources, setMultiSources] = useState<{ lotKey: string; amount: number; usdValue: number }[]>([]);

  // Claim fields
  const [rewardToken, setRewardToken] = useState('');
  const [rewardChain, setRewardChain] = useState('Ethereum');
  const [rewardAddress, setRewardAddress] = useState('');
  const [rewardAmount, setRewardAmount] = useState(NaN);
  const [rewardUnitPrice, setRewardUnitPrice] = useState(NaN);
  const [claimPostAction, setClaimPostAction] = useState<'hold' | 'convert' | 'split'>('hold');
  const [splitHoldAmt, setSplitHoldAmt] = useState(NaN);
  const [splitConvertAmt, setSplitConvertAmt] = useState(NaN);
  const [splitConvertToToken, setSplitConvertToToken] = useState('USDT');
  const [splitConvertToAmt, setSplitConvertToAmt] = useState(NaN);

  // Convert / Transfer / Deposit / Withdraw fields
  const [fromKey, setFromKey] = useState(heldAssets[0]?.assetKey ?? '');
  const [fromAmt, setFromAmt] = useState(NaN);
  const [toToken, setToToken] = useState('USDT');
  const [toChain, setToChain] = useState('Ethereum');
  const [toAddress, setToAddress] = useState('');
  const [toAmt, setToAmt] = useState(NaN);
  const [usdTotal, setUsdTotal] = useState(NaN);
  const [gasUsd, setGasUsd] = useState(0);
  const [platform, setPlatform] = useState('');
  const [txHash, setTxHash] = useState('');
  const [destTxHash, setDestTxHash] = useState('');
  const [note, setNote] = useState('');

  // Sell / Settle
  const [sellAction, setSellAction] = useState<'sell_position' | 'settlement'>('settlement');
  const [newMarketStatus, setNewMarketStatus] = useState<MarketStatus>('settled');

  // Internal transfer
  const [targetCycleId, setTargetCycleId] = useState('');
  const [targetProjectId, setTargetProjectId] = useState('');

  // Points
  const [seasonName, setSeasonName] = useState('');
  const [pointsPlatform, setPointsPlatform] = useState('');
  const [pointsAmt, setPointsAmt] = useState(NaN);

  const ensureCycle = (prev: CapitalCycleState): { next: CapitalCycleState; cid: string | null } => {
    if (cycleId === '__new__' && newCycleName.trim()) {
      const now = new Date().toISOString();
      const c: InvestmentCycle = { id: newId(), name: newCycleName.trim(), description: '', status: 'active', createdAt: now, updatedAt: now };
      return { next: { ...prev, cycles: [...prev.cycles, c] }, cid: c.id };
    }
    return { next: prev, cid: cycleId || null };
  };

  const ensureProject = (prev: CapitalCycleState): { next: CapitalCycleState; pid: string } => {
    if ((projectId === '__new__' || !prev.projects.length) && newProjectName.trim()) {
      const now = new Date().toISOString();
      const p: CycleProject = { id: newId(), name: newProjectName.trim(), protocol: newProtocolName.trim() || newProjectName.trim(), description: '', createdAt: now, updatedAt: now };
      return { next: { ...prev, projects: [...prev.projects, p] }, pid: p.id };
    }
    return { next: prev, pid: projectId };
  };

  const submit = () => {
    const at = toIso(date);
    const now = new Date().toISOString();

    if (op === 'points') {
      if (!pointsAmt || !(pointsAmt >= 0) || !seasonName.trim()) {
        setNotice('نام فصل و مقدار پوینت را وارد کنید.');
        return;
      }
      onSaveState((prev) => {
        const { next, pid } = ensureProject(prev);
        if (!pid) return prev;
        const season: PointsSeason = {
          id: newId(),
          projectId: pid,
          platformName: pointsPlatform.trim() || next.projects.find((p) => p.id === pid)?.name || '',
          seasonName: seasonName.trim(),
          marketId: marketId && marketId !== '__none__' ? marketId : null,
          startDate: null,
          endDate: null,
          pointsAmount: pointsAmt,
          createdAt: now,
          updatedAt: now,
          notes: note.trim(),
          history: [{ at: now, previousAmount: 0, newAmount: pointsAmt, note: 'ثبت اولیه' }],
        };
        return { ...next, pointsSeasons: [...next.pointsSeasons, season] };
      });
      setNotice('پوینت و فصل با موفقیت ثبت شد.');
      setPointsAmt(NaN);
      onDone?.();
      return;
    }

    onSaveState((prev) => {
      let next = { ...prev };
      const cRes = ensureCycle(next);
      next = cRes.next;
      const cid = cRes.cid;

      if (op === 'buy_market') {
        const pRes = ensureProject(next);
        next = pRes.next;
        const pid = pRes.pid;
        if (!pid) return prev;

        let mid = marketId;
        if ((mid === '__new__' || !next.markets.length) && newMarketName.trim()) {
          const m: CycleMarket = {
            id: newId(),
            projectId: pid,
            name: newMarketName.trim(),
            tokenName: newMarketName.trim(),
            assetType: assetType.trim() || 'YT',
            underlyingAsset: underlying.trim(),
            chain: chain.trim(),
            tokenAddress: tokenAddress.trim() || null,
            startDate: at,
            maturityDate: maturityDate ? toIso(maturityDate) : at,
            status: 'active',
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
          next = { ...next, markets: [...next.markets, m] };
          mid = m.id;
        }

        const totalPayUsd = Number.isFinite(payAmount) && Number.isFinite(payUsdRate) ? payAmount * payUsdRate : Number.isFinite(units) && Number.isFinite(unitPriceUsd) ? units * unitPriceUsd : null;

        let sourceAllocations: SourceAllocation[] | undefined;
        let fromAsset: AssetRef = { symbol: payToken.trim(), chain: payChain.trim() };
        let fromAmountFinal = Number.isFinite(payAmount) ? payAmount : 0;

        if (fundingMode === 'held') {
          const held = heldAssets.find((h) => h.assetKey === selectedLotKey);
          if (held) {
            fromAsset = held.asset;
            sourceAllocations = [{ sourceType: 'lot', asset: held.asset, amount: fromAmountFinal, usdValueAtUse: totalPayUsd }];
          }
        } else if (fundingMode === 'multi' && multiSources.length > 0) {
          sourceAllocations = multiSources.map((ms) => {
            const held = heldAssets.find((h) => h.assetKey === ms.lotKey);
            return {
              sourceType: held ? ('lot' as const) : ('external' as const),
              asset: held?.asset ?? fromAsset,
              amount: ms.amount,
              usdValueAtUse: Number.isFinite(ms.usdValue) ? ms.usdValue : null,
            };
          });
          fromAmountFinal = multiSources.reduce((s, x) => s + (Number.isFinite(x.amount) ? x.amount : 0), 0);
        } else if (fundingMode === 'unallocated') {
          sourceAllocations = [{ sourceType: 'unallocated', asset: fromAsset, amount: fromAmountFinal, usdValueAtUse: totalPayUsd }];
        } else {
          sourceAllocations = [{ sourceType: 'external', asset: fromAsset, amount: fromAmountFinal, usdValueAtUse: totalPayUsd }];
        }

        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: fundingMode === 'held' || fundingMode === 'multi' ? 'reinvest_market' : 'buy_yt',
          cycleId: cid,
          projectId: pid,
          marketId: mid,
          marketUnits: Number.isFinite(units) ? units : 0,
          fromAsset,
          fromAmount: fromAmountFinal,
          fromUnitPriceUsd: Number.isFinite(payUsdRate) ? payUsdRate : null,
          usdValueAtTime: totalPayUsd,
          pricingStatus: totalPayUsd !== null ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: payChain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          sourceAllocations,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'claim_reward') {
        const mkt = next.markets.find((m) => m.id === marketId);
        const totalRewardUsd = Number.isFinite(rewardAmount) && Number.isFinite(rewardUnitPrice) ? rewardAmount * rewardUnitPrice : null;
        const rewardAsset: AssetRef = { symbol: rewardToken.trim(), chain: rewardChain.trim(), address: rewardAddress.trim() || null };
        const claimEv: FinancialEvent = {
          id: newId(),
          at,
          type: 'claim_reward',
          cycleId: cid,
          projectId: mkt?.projectId ?? projectId ?? null,
          marketId: marketId || null,
          toAsset: rewardAsset,
          toAmount: rewardAmount,
          toUnitPriceUsd: Number.isFinite(rewardUnitPrice) ? rewardUnitPrice : null,
          usdValueAtTime: totalRewardUsd,
          pricingStatus: totalRewardUsd !== null ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: rewardChain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          note: note.trim(),
        };
        const newEvents: FinancialEvent[] = [claimEv];

        if (claimPostAction === 'convert' && Number.isFinite(toAmt) && toAmt > 0) {
          const destAsset: AssetRef = { symbol: toToken.trim(), chain: toChain.trim(), address: toAddress.trim() || null };
          newEvents.push({
            id: newId(),
            at: new Date(new Date(at).getTime() + 1000).toISOString(),
            type: 'convert_asset',
            cycleId: cid,
            projectId: mkt?.projectId ?? projectId ?? null,
            marketId: marketId || null,
            fromAsset: rewardAsset,
            fromAmount: rewardAmount,
            toAsset: destAsset,
            toAmount: toAmt,
            usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : totalRewardUsd,
            pricingStatus: Number.isFinite(usdTotal) || totalRewardUsd !== null ? 'manual' : 'unpriced',
            fees: [],
            platform: platform.trim() || undefined,
            note: 'تبدیل بلافاصله پس از Claim',
          });
        } else if (claimPostAction === 'split' && Number.isFinite(splitConvertAmt) && splitConvertAmt > 0 && Number.isFinite(splitConvertToAmt)) {
          const destAsset: AssetRef = { symbol: splitConvertToToken.trim(), chain: rewardChain.trim() };
          const partUsd = Number.isFinite(rewardUnitPrice) ? splitConvertAmt * rewardUnitPrice : null;
          newEvents.push({
            id: newId(),
            at: new Date(new Date(at).getTime() + 1000).toISOString(),
            type: 'convert_asset',
            cycleId: cid,
            projectId: mkt?.projectId ?? projectId ?? null,
            marketId: marketId || null,
            fromAsset: rewardAsset,
            fromAmount: splitConvertAmt,
            toAsset: destAsset,
            toAmount: splitConvertToAmt,
            usdValueAtTime: partUsd,
            pricingStatus: partUsd !== null ? 'manual' : 'unpriced',
            fees: [],
            note: `تقسیم پاداش (${Number.isFinite(splitHoldAmt) ? splitHoldAmt : 0} نگهداری، ${splitConvertAmt} تبدیل)`,
          });
        }

        const updatedMarkets = next.markets.map((m) => (m.id === marketId ? { ...m, status: 'claimed' as MarketStatus, updatedAt: now } : m));
        return { ...next, markets: updatedMarkets, events: [...next.events, ...newEvents] };
      }

      if (op === 'convert_asset') {
        const held = heldAssets.find((h) => h.assetKey === fromKey);
        if (!held) return prev;
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: 'convert_asset',
          cycleId: cid,
          fromAsset: held.asset,
          fromAmount: fromAmt,
          toAsset: { symbol: toToken.trim(), chain: toChain.trim(), address: toAddress.trim() || null },
          toAmount: toAmt,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: held.asset.chain, usdValue: feeUsd, gasUsd, included: false }] : [],
          platform: platform.trim() || undefined,
          txHash: txHash.trim() || undefined,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'cross_chain_transfer') {
        const held = heldAssets.find((h) => h.assetKey === fromKey);
        if (!held) return prev;
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: 'cross_chain_transfer',
          cycleId: cid,
          fromAsset: held.asset,
          fromAmount: fromAmt,
          toAsset: { symbol: toToken.trim() || held.asset.symbol, chain: toChain.trim(), address: toAddress.trim() || null },
          toAmount: Number.isFinite(toAmt) ? toAmt : fromAmt,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: held.asset.chain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          destTxHash: destTxHash.trim() || undefined,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'external_deposit') {
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: 'external_deposit',
          cycleId: cid,
          toAsset: { symbol: toToken.trim(), chain: toChain.trim(), address: toAddress.trim() || null },
          toAmount: toAmt,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: toChain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'external_withdrawal') {
        const held = heldAssets.find((h) => h.assetKey === fromKey);
        if (!held) return prev;
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: 'external_withdrawal',
          cycleId: cid,
          fromAsset: held.asset,
          fromAmount: fromAmt,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: held.asset.chain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'sell_settle') {
        const mkt = next.markets.find((m) => m.id === marketId);
        if (!mkt) return prev;
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: sellAction,
          cycleId: cid,
          projectId: mkt.projectId,
          marketId: mkt.id,
          marketUnits: Number.isFinite(units) ? units : 0,
          toAsset: toToken.trim() ? { symbol: toToken.trim(), chain: mkt.chain } : null,
          toAmount: Number.isFinite(toAmt) ? toAmt : 0,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: mkt.chain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          note: note.trim(),
        };
        const updatedMarkets = next.markets.map((m) => (m.id === mkt.id ? { ...m, status: newMarketStatus, updatedAt: now } : m));
        return { ...next, markets: updatedMarkets, events: [...next.events, ev] };
      }

      if (op === 'internal_transfer') {
        const held = heldAssets.find((h) => h.assetKey === fromKey);
        if (!held) return prev;
        const ev: FinancialEvent = {
          id: newId(),
          at,
          type: 'internal_transfer',
          cycleId: cid,
          projectId: projectId || null,
          targetCycleId: targetCycleId || cid,
          targetProjectId: targetProjectId || projectId || null,
          fromAsset: held.asset,
          fromAmount: fromAmt,
          usdValueAtTime: Number.isFinite(usdTotal) ? usdTotal : null,
          pricingStatus: Number.isFinite(usdTotal) ? 'manual' : 'unpriced',
          fees: [],
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      return prev;
    });

    setNotice('عملیات با موفقیت ثبت و محاسبه شد.');
    onDone?.();
  };

  const opOptions: { value: OperationKind; label: string }[] = [
    { value: 'buy_market', label: 'ثبت بازار و خرید YT / ورود جدید' },
    { value: 'claim_reward', label: 'ثبت دریافت پاداش (Claim)' },
    { value: 'convert_asset', label: 'تبدیل دارایی (Swap / Convert)' },
    { value: 'cross_chain_transfer', label: 'انتقال بین شبکه‌ها (Bridge)' },
    { value: 'sell_settle', label: 'فروش پوزیشن / تسویه سررسید' },
    { value: 'external_deposit', label: 'واریز سرمایه جدید به پرتفوی' },
    { value: 'external_withdrawal', label: 'برداشت سرمایه از پرتفوی' },
    { value: 'internal_transfer', label: 'انتقال داخلی بین چرخه‌ها یا پروژه‌ها' },
    { value: 'points', label: 'ثبت دستی Points و Season' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SelectField label="نوع عملیات" value={op} onChange={(v) => { setOp(v); setNotice(null); }} options={opOptions} />
        <DateField label="تاریخ عملیات" value={date} onChange={setDate} max={today()} />
      </div>

      {op !== 'points' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <SelectField
            label="چرخه سرمایه‌گذاری مرتبط"
            value={cycleId}
            onChange={setCycleId}
            options={[
              { value: '', label: 'بدون چرخه مشخص' },
              ...state.cycles.map((c) => ({ value: c.id, label: c.name })),
              { value: '__new__', label: '+ ایجاد چرخه جدید' },
            ]}
          />
          {cycleId === '__new__' && <TextField label="نام چرخه جدید" value={newCycleName} onChange={setNewCycleName} placeholder="مثلاً چرخه فصل پاییز" />}
        </div>
      )}

      {(op === 'buy_market' || op === 'points') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-sx-border pt-3">
          <SelectField
            label="پروژه"
            value={projectId}
            onChange={setProjectId}
            options={[
              ...state.projects.map((p) => ({ value: p.id, label: p.name })),
              { value: '__new__', label: '+ ایجاد پروژه جدید' },
            ]}
          />
          {(projectId === '__new__' || state.projects.length === 0) && (
            <>
              <TextField label="نام پروژه جدید" value={newProjectName} onChange={setNewProjectName} placeholder="نام پروژه یا پروتکل" />
              <TextField label="پروتکل / پلتفرم" value={newProtocolName} onChange={setNewProtocolName} placeholder="مثلاً Pendle / Spectra / Custom" ltr />
            </>
          )}
        </div>
      )}

      {op === 'buy_market' && (
        <div className="flex flex-col gap-3 border-t border-sx-border pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              label="بازار"
              value={marketId}
              onChange={setMarketId}
              options={[
                ...state.markets.filter((m) => !projectId || projectId === '__new__' || m.projectId === projectId).map((m) => ({ value: m.id, label: `${m.name} (${m.chain})` })),
                { value: '__new__', label: '+ تعریف بازار جدید' },
              ]}
            />
          </div>
          {(marketId === '__new__' || state.markets.length === 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField label="نام بازار / توکن" value={newMarketName} onChange={setNewMarketName} ltr placeholder="YT-..." />
              <TextField label="نوع ابزار" value={assetType} onChange={setAssetType} ltr placeholder="YT" />
              <TextField label="دارایی پایه (Underlying)" value={underlying} onChange={setUnderlying} ltr placeholder="USDe" />
              <TextField label="شبکه" value={chain} onChange={setChain} ltr placeholder="Ethereum" />
              <TextField label="آدرس قرارداد (اختیاری)" value={tokenAddress} onChange={setTokenAddress} ltr placeholder="0x..." />
              <DateField label="تاریخ سررسید" value={maturityDate} onChange={setMaturityDate} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <NumberField label="تعداد واحد خریداری‌شده" value={units} onChange={setUnits} />
            <NumberField label="قیمت هر واحد (دلار)" value={unitPriceUsd} onChange={setUnitPriceUsd} suffix="دلار" />
            <SelectField<'external' | 'held' | 'multi' | 'unallocated'>
              label="منبع تأمین سرمایه"
              value={fundingMode}
              onChange={setFundingMode}
              options={[
                { value: 'external', label: 'سرمایه جدید (خارج از پرتفوی)' },
                { value: 'held', label: 'از موجودی نگهداری‌شده در پرتفوی' },
                { value: 'multi', label: 'ترکیب چند منبع' },
                { value: 'unallocated', label: 'موجودی مستقل (نامشخص)' },
              ]}
            />
          </div>

          {fundingMode === 'held' && heldAssets.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <SelectField
                label="انتخاب دارایی از پرتفوی"
                value={selectedLotKey}
                onChange={setSelectedLotKey}
                options={heldAssets.map((h) => ({ value: h.assetKey, label: `${h.asset.symbol} (${h.asset.chain}) — موجودی: ${formatNumber(h.amount, 4)}` }))}
              />
              <NumberField label="مقدار مصرف‌شده" value={payAmount} onChange={setPayAmount} />
              <NumberField label="نرخ دلاری در لحظه خرید" value={payUsdRate} onChange={setPayUsdRate} suffix="دلار" />
            </div>
          )}

          {(fundingMode === 'external' || fundingMode === 'unallocated' || (fundingMode === 'held' && heldAssets.length === 0)) && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <TextField label="ارز پرداختی" value={payToken} onChange={setPayToken} ltr />
              <TextField label="شبکه پرداخت" value={payChain} onChange={setPayChain} ltr />
              <NumberField label="مقدار پرداختی" value={payAmount} onChange={setPayAmount} />
              <NumberField label="نرخ دلاری واحد" value={payUsdRate} onChange={setPayUsdRate} suffix="دلار" />
            </div>
          )}

          {fundingMode === 'multi' && (
            <div className="flex flex-col gap-2 rounded-lg border border-sx-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-sx-muted">منابع تأمین سرمایه</span>
                <button
                  type="button"
                  className={btn.ghost}
                  onClick={() => setMultiSources([...multiSources, { lotKey: heldAssets[0]?.assetKey ?? '', amount: 0, usdValue: 0 }])}
                >
                  <Plus size={14} /> افزودن منبع
                </button>
              </div>
              {multiSources.map((ms, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <SelectField
                    label="منبع"
                    value={ms.lotKey}
                    onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, lotKey: v } : x)))}
                    options={[
                      ...heldAssets.map((h) => ({ value: h.assetKey, label: `${h.asset.symbol} (${h.asset.chain})` })),
                      { value: '__ext__', label: 'سرمایه جدید خارجی' },
                    ]}
                  />
                  <NumberField label="مقدار" value={ms.amount} onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, amount: v } : x)))} />
                  <NumberField label="ارزش دلاری" value={ms.usdValue} onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, usdValue: v } : x)))} suffix="دلار" />
                  <button type="button" className={btn.danger} onClick={() => setMultiSources(multiSources.filter((_, i) => i !== idx))}>
                    <Trash2 size={14} /> حذف
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {op === 'claim_reward' && (
        <div className="flex flex-col gap-3 border-t border-sx-border pt-3">
          <SelectField
            label="بازار مبدأ پاداش"
            value={marketId}
            onChange={setMarketId}
            options={state.markets.map((m) => ({ value: m.id, label: `${m.name} (${m.chain})` }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <TextField label="نام توکن پاداش" value={rewardToken} onChange={setRewardToken} ltr placeholder="ETH / ARB / ..." />
            <TextField label="شبکه" value={rewardChain} onChange={setRewardChain} ltr />
            <NumberField label="مقدار دریافت‌شده" value={rewardAmount} onChange={setRewardAmount} />
            <NumberField label="قیمت هر واحد زمان Claim (خالی = نامعلوم)" value={rewardUnitPrice} onChange={setRewardUnitPrice} suffix="دلار" />
          </div>
          <SelectField<'hold' | 'convert' | 'split'>
            label="اقدام پس از Claim"
            value={claimPostAction}
            onChange={setClaimPostAction}
            options={[
              { value: 'hold', label: 'نگهداری کامل در پرتفوی' },
              { value: 'convert', label: 'تبدیل کامل به دارایی دیگر' },
              { value: 'split', label: 'تقسیم (بخشی نگهداری + بخشی تبدیل)' },
            ]}
          />
          {claimPostAction === 'convert' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField label="دارایی مقصد" value={toToken} onChange={setToToken} ltr />
              <TextField label="شبکه مقصد" value={toChain} onChange={setToChain} ltr />
              <NumberField label="مقدار دریافتی" value={toAmt} onChange={setToAmt} />
            </div>
          )}
          {claimPostAction === 'split' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <NumberField label="مقدار نگهداری" value={splitHoldAmt} onChange={setSplitHoldAmt} />
              <NumberField label="مقدار تبدیل" value={splitConvertAmt} onChange={setSplitConvertAmt} />
              <TextField label="تبدیل به توکن" value={splitConvertToToken} onChange={setSplitConvertToToken} ltr />
              <NumberField label="مقدار دریافتی مقصد" value={splitConvertToAmt} onChange={setSplitConvertToAmt} />
            </div>
          )}
        </div>
      )}

      {(op === 'convert_asset' || op === 'cross_chain_transfer' || op === 'external_withdrawal' || op === 'internal_transfer') && (
        <div className="flex flex-col gap-3 border-t border-sx-border pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              label="دارایی مبدأ"
              value={fromKey}
              onChange={setFromKey}
              options={heldAssets.map((h) => ({ value: h.assetKey, label: `${h.asset.symbol} (${h.asset.chain}) — موجودی: ${formatNumber(h.amount, 4)}` }))}
            />
            <NumberField label="مقدار مبدأ" value={fromAmt} onChange={setFromAmt} />
          </div>
          {(op === 'convert_asset' || op === 'cross_chain_transfer') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField label="دارایی مقصد" value={toToken} onChange={setToToken} ltr />
              <TextField label="شبکه مقصد" value={toChain} onChange={setToChain} ltr />
              <NumberField label="مقدار دریافتی مقصد" value={toAmt} onChange={setToAmt} />
            </div>
          )}
          {op === 'internal_transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SelectField
                label="چرخه مقصد"
                value={targetCycleId}
                onChange={setTargetCycleId}
                options={[{ value: '', label: 'همان چرخه' }, ...state.cycles.map((c) => ({ value: c.id, label: c.name }))]}
              />
              <SelectField
                label="پروژه مقصد"
                value={targetProjectId}
                onChange={setTargetProjectId}
                options={[{ value: '', label: 'همان پروژه' }, ...state.projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </div>
          )}
          <NumberField label="ارزش کل دلاری معامله در لحظه انجام" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
        </div>
      )}

      {op === 'external_deposit' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t border-sx-border pt-3">
          <TextField label="نام توکن" value={toToken} onChange={setToToken} ltr />
          <TextField label="شبکه" value={toChain} onChange={setToChain} ltr />
          <NumberField label="مقدار واریزی" value={toAmt} onChange={setToAmt} />
          <NumberField label="ارزش دلاری" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
        </div>
      )}

      {op === 'sell_settle' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-sx-border pt-3">
          <SelectField
            label="بازار"
            value={marketId}
            onChange={setMarketId}
            options={state.markets.map((m) => ({ value: m.id, label: `${m.name} (${m.chain})` }))}
          />
          <SelectField<'sell_position' | 'settlement'>
            label="نوع عملیات"
            value={sellAction}
            onChange={setSellAction}
            options={[
              { value: 'settlement', label: 'ثبت تسویه (Settlement)' },
              { value: 'sell_position', label: 'فروش پوزیشن' },
            ]}
          />
          <SelectField<MarketStatus>
            label="وضعیت جدید بازار"
            value={newMarketStatus}
            onChange={setNewMarketStatus}
            options={(['settled', 'closed', 'claimed', 'partially_claimed', 'claim_pending'] as const).map((s) => ({ value: s, label: MARKET_STATUS_FA[s] }))}
          />
          <NumberField label="تعداد واحد فروخته‌شده/تسویه" value={units} onChange={setUnits} />
          <TextField label="دارایی دریافتی (اختیاری)" value={toToken} onChange={setToToken} ltr placeholder="USDC" />
          <NumberField label="مقدار دریافتی" value={toAmt} onChange={setToAmt} />
          <NumberField label="ارزش دلاری کل دریافتی" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
        </div>
      )}

      {op === 'points' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-sx-border pt-3">
          <TextField label="نام Season / فصل" value={seasonName} onChange={setSeasonName} placeholder="Season 2" />
          <TextField label="پلتفرم DeFi" value={pointsPlatform} onChange={setPointsPlatform} ltr placeholder="Ethena / EigenLayer / ..." />
          <NumberField label="مقدار Points" value={pointsAmt} onChange={setPointsAmt} />
        </div>
      )}

      {op !== 'points' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t border-sx-border pt-3">
          <NumberField label="کارمزد معامله / بریج" value={feeUsd} onChange={(v) => setFeeUsd(Number.isFinite(v) ? v : 0)} suffix="دلار" />
          <NumberField label="هزینه Gas" value={gasUsd} onChange={(v) => setGasUsd(Number.isFinite(v) ? v : 0)} suffix="دلار" />
          <TextField label="هش تراکنش (اختیاری)" value={txHash} onChange={setTxHash} ltr placeholder="0x..." />
          <TextField label="توضیحات" value={note} onChange={setNote} />
        </div>
      )}

      {notice && <p className="text-sm text-sx-green">{notice}</p>}

      <button type="button" onClick={submit} className={`${btn.primary} self-start`}>
        <Check size={16} aria-hidden /> ثبت و به‌روزرسانی چرخه
      </button>
    </div>
  );
}
