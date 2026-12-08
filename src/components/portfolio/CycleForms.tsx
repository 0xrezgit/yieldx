'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  Coins,
  Loader2,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import protocols from '../../config/protocols.json';
import type { MarketData } from '../../types/market';
import type {
  AssetRef,
  CapitalCycleState,
  CycleMarket,
  CycleProject,
  FinancialEvent,
  HeldAssetBalance,
  InvestmentCycle,
  InvestmentGoal,
  MarketStatus,
  PointsSeason,
  SourceAllocation,
} from '../../types/cycle';
import type { ProtocolId } from '../../types/protocol';
import { fetchMarket } from '../../lib/data/market-data';
import { formatDollar, priceDigits } from '../../lib/portfolio/format';
import { chainFa } from '../../lib/portfolio/labels';
import { newId } from '../../lib/portfolio/portfolio';
import { lookupRewardPrice } from '../../lib/portfolio/price-lookup';
import { MARKET_STATUS_FA } from '../../lib/portfolio/cycle-storage';
import { PROTOCOLS } from '../../lib/registry/identity';
import { formatDate, formatNumber } from '../../lib/utils/formatting';
import { todayIso } from '../../lib/utils/jalali';
import { LogoWithNetwork } from '../ui/asset-identity';
import { DateField, NumberField, SelectField, TextField } from '../ui/field';
import { Num } from '../ui/num';
import { TokenLogo } from '../ui/token-logo';
import {
  AssetPicker,
  ChainPicker,
  ExistingMarketPicker,
  InvestmentGoalPicker,
  LiveMarketPicker,
  ProtocolPicker,
} from './CyclePickers';
import { btn, Chip } from './parts';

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

type OpGroup = 'invest' | 'settle' | 'move' | 'ledger';

const GROUP_FOR_OP: Record<OperationKind, OpGroup> = {
  buy_market: 'invest',
  claim_reward: 'settle',
  sell_settle: 'settle',
  convert_asset: 'move',
  cross_chain_transfer: 'move',
  internal_transfer: 'move',
  external_deposit: 'ledger',
  external_withdrawal: 'ledger',
  points: 'ledger',
};

const DEFAULT_OP_FOR_GROUP: Record<OpGroup, OperationKind> = {
  invest: 'buy_market',
  settle: 'claim_reward',
  move: 'convert_asset',
  ledger: 'external_deposit',
};

const PLATFORM_IDS: ProtocolId[] = ['pendle', 'exponent', 'spectra'];

const today = () => todayIso();
const toIso = (d: string) => {
  if (d === today()) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T12:00:00`).toISOString();
  return Number.isFinite(new Date(d).getTime()) ? new Date(d).toISOString() : new Date().toISOString();
};

function StepSection({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-sx-border/80 bg-sx-raised/25 p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-sx-text flex items-center gap-2">
          <span className="grid place-items-center size-6 rounded-full bg-sx-accent/15 text-sx-accent text-xs num">
            {formatNumber(n, 0)}
          </span>
          {title}
        </h3>
        {hint && <span className="text-xs text-sx-muted">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

interface Props {
  state: CapitalCycleState;
  heldAssets: HeldAssetBalance[];
  onSaveState: (updater: (prev: CapitalCycleState) => CapitalCycleState) => void;
  initialOp?: OperationKind;
  onDone?: () => void;
}

export function CycleOperationForm({
  state,
  heldAssets,
  onSaveState,
  initialOp = 'buy_market',
  onDone,
}: Props) {
  const [op, setOp] = useState<OperationKind>(initialOp);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [lookingPrice, setLookingPrice] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Common fields
  const [date, setDate] = useState(today());
  const [cycleId, setCycleId] = useState<string>(state.cycles[0]?.id ?? '');
  const [newCycleName, setNewCycleName] = useState('');
  const [projectId, setProjectId] = useState<string>(state.projects[0]?.id ?? '');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProtocolId, setNewProtocolId] = useState<string>('pendle');
  const [newProtocolName, setNewProtocolName] = useState<string>('Pendle');
  const [marketId, setMarketId] = useState<string>(state.markets[0]?.id ?? '');
  const [liveMarketId, setLiveMarketId] = useState<string>('');
  const [liveProtocol, setLiveProtocol] = useState<ProtocolId>('pendle');
  const [liveMarketData, setLiveMarketData] = useState<MarketData | null>(null);
  const [fetchingMarket, setFetchingMarket] = useState(false);
  const [newMarketName, setNewMarketName] = useState('');
  const [newMarketIcon, setNewMarketIcon] = useState<string | null>(null);
  const [assetType, setAssetType] = useState('YT');
  const [underlying, setUnderlying] = useState('');
  const [chain, setChain] = useState('Ethereum');
  const [tokenAddress, setTokenAddress] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [investmentGoal, setInvestmentGoal] = useState<InvestmentGoal | ''>('');

  // Buy / Reinvest fields
  const [units, setUnits] = useState(NaN);
  const [unitPriceUsd, setUnitPriceUsd] = useState(NaN);
  const [payToken, setPayToken] = useState('USDC');
  const [payChain, setPayChain] = useState('Ethereum');
  const [payAddress, setPayAddress] = useState<string | null>(null);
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
  const [rewardPriceLabel, setRewardPriceLabel] = useState<string | null>(null);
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
  const [pointsPlatform, setPointsPlatform] = useState('Pendle');
  const [pointsAmt, setPointsAmt] = useState(NaN);

  // Fetch live YT/PT price from Pendle / Exponent / Spectra API whenever a live market is selected
  useEffect(() => {
    if (!liveMarketId || !liveProtocol) {
      setLiveMarketData(null);
      return;
    }
    const ctrl = new AbortController();
    setFetchingMarket(true);
    fetchMarket(liveProtocol, liveMarketId, 0, ctrl.signal)
      .then(({ market }) => {
        if (ctrl.signal.aborted) return;
        setLiveMarketData(market);
        const tokenPx = assetType.toUpperCase() === 'PT' ? market.ptPrice : market.ytPrice;
        const assetUsd = market.underlyingPrice ?? 1;
        if (Number.isFinite(tokenPx) && Number.isFinite(assetUsd)) {
          setUnitPriceUsd(Number((tokenPx * assetUsd).toFixed(6)));
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLiveMarketData(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setFetchingMarket(false);
      });
    return () => ctrl.abort();
  }, [liveMarketId, liveProtocol, assetType]);

  const autoFetchUnitPrice = async (
    sym: string,
    ch: string,
    addr?: string | null,
    onPrice?: (p: number, label: string) => void,
  ) => {
    if (!sym.trim()) return;
    setLookingPrice(true);
    const res = await lookupRewardPrice({
      symbol: sym,
      chain: ch,
      address: addr || null,
      atMs: new Date(toIso(date)).getTime(),
    });
    setLookingPrice(false);
    if (res.valid && res.priceUsd !== null) {
      onPrice?.(res.priceUsd, res.sourceLabel);
    } else {
      onPrice?.(NaN, res.sourceLabel);
    }
  };

  const ensureCycle = (prev: CapitalCycleState): { next: CapitalCycleState; cid: string | null } => {
    if (cycleId === '__new__' && newCycleName.trim()) {
      const now = new Date().toISOString();
      const c: InvestmentCycle = {
        id: newId(),
        name: newCycleName.trim(),
        description: '',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      return { next: { ...prev, cycles: [...prev.cycles, c] }, cid: c.id };
    }
    return { next: prev, cid: cycleId || null };
  };

  const ensureProject = (prev: CapitalCycleState): { next: CapitalCycleState; pid: string } => {
    if ((projectId === '__new__' || !prev.projects.length) && (newProjectName.trim() || newProtocolName.trim())) {
      const now = new Date().toISOString();
      const name = newProjectName.trim() || newProtocolName.trim();
      const p: CycleProject = {
        id: newId(),
        name,
        protocol: newProtocolId || newProtocolName.trim(),
        description: '',
        createdAt: now,
        updatedAt: now,
      };
      return { next: { ...prev, projects: [...prev.projects, p] }, pid: p.id };
    }
    return { next: prev, pid: projectId };
  };

  const handleSelectPlatform = (pid: ProtocolId) => {
    setLiveProtocol(pid);
    setNewProtocolId(pid);
    setNewProtocolName(PROTOCOLS[pid].name);
    const defaultChain = pid === 'exponent' ? 'Solana' : 'Ethereum';
    setChain(defaultChain);
    setPayChain(defaultChain);
    if (marketId === '__new__' || !newMarketName) {
      setLiveMarketId('');
      setNewMarketName('');
      setNewMarketIcon(null);
      setLiveMarketData(null);
      setUnitPriceUsd(NaN);
    }
  };

  const submit = () => {
    let at = toIso(date);
    const now = new Date().toISOString();

    // Ensure same-day lot-consuming operations always receive a timestamp strictly after the consumed lot's acquisition
    const consumedLotKeys: string[] = [];
    if (op === 'buy_market' && fundingMode === 'held' && selectedLotKey) {
      consumedLotKeys.push(selectedLotKey);
    } else if (op === 'buy_market' && fundingMode === 'multi') {
      for (const ms of multiSources) {
        if (ms.lotKey && ms.lotKey !== '__ext__') consumedLotKeys.push(ms.lotKey);
      }
    } else if (
      (op === 'convert_asset' ||
        op === 'cross_chain_transfer' ||
        op === 'external_withdrawal' ||
        op === 'internal_transfer') &&
      fromKey
    ) {
      consumedLotKeys.push(fromKey);
    }
    if (consumedLotKeys.length > 0) {
      const maxLotMs = heldAssets
        .filter((h) => consumedLotKeys.includes(h.assetKey))
        .flatMap((h) => h.lots)
        .reduce((mx, l) => Math.max(mx, new Date(l.acquiredAt).getTime()), -Infinity);
      const atMs = new Date(at).getTime();
      if (
        Number.isFinite(maxLotMs) &&
        new Date(atMs).toDateString() === new Date(maxLotMs).toDateString() &&
        atMs <= maxLotMs
      ) {
        at = new Date(maxLotMs + 60_000).toISOString();
      }
    }

    if (op === 'buy_market') {
      if (!newMarketName.trim() && !state.markets.some((m) => m.id === marketId)) {
        setNotice({ text: 'ابتدا بازار مورد نظر را انتخاب کنید.', tone: 'err' });
        return;
      }
      if (!(units > 0) && !(payAmount > 0)) {
        setNotice({ text: 'تعداد واحد توکن یا مبلغ پرداختی را وارد کنید.', tone: 'err' });
        return;
      }
    }

    if (op === 'points') {
      if (!(pointsAmt >= 0) || !seasonName.trim()) {
        setNotice({ text: 'نام فصل و مقدار پوینت را وارد کنید.', tone: 'err' });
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
      setNotice({ text: 'پوینت و فصل با موفقیت ثبت شد.', tone: 'ok' });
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
            protocol: liveProtocol || newProtocolId || 'pendle',
            liveMarketId: liveMarketId || null,
            tokenAddress: tokenAddress.trim() || null,
            icon: newMarketIcon,
            startDate: at,
            maturityDate: maturityDate ? toIso(maturityDate) : at,
            status: 'active',
            investmentGoal: investmentGoal || undefined,
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
          next = { ...next, markets: [...next.markets, m] };
          mid = m.id;
        }

        const safeUnits = Number.isFinite(units) && units > 0
          ? units
          : Number.isFinite(payAmount) && payAmount > 0 && Number.isFinite(unitPriceUsd) && unitPriceUsd > 0
            ? Number(((payAmount * (Number.isFinite(payUsdRate) ? payUsdRate : 1)) / unitPriceUsd).toFixed(4))
            : 0;

        const computedPayFromUnits =
          safeUnits > 0 && Number.isFinite(unitPriceUsd) && unitPriceUsd > 0 && Number.isFinite(payUsdRate) && payUsdRate > 0
            ? (safeUnits * unitPriceUsd) / payUsdRate
            : 0;

        const effectivePayAmount =
          Number.isFinite(payAmount) && payAmount > 0 ? payAmount : computedPayFromUnits;

        const totalPayUsd =
          effectivePayAmount > 0 && Number.isFinite(payUsdRate)
            ? effectivePayAmount * payUsdRate
            : safeUnits > 0 && Number.isFinite(unitPriceUsd)
              ? safeUnits * unitPriceUsd
              : null;

        let sourceAllocations: SourceAllocation[] | undefined;
        let fromAsset: AssetRef = { symbol: payToken.trim(), chain: payChain.trim(), address: payAddress };
        let fromAmountFinal = effectivePayAmount;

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
          marketUnits: safeUnits,
          fromAsset,
          fromAmount: fromAmountFinal,
          fromUnitPriceUsd: Number.isFinite(payUsdRate) ? payUsdRate : null,
          usdValueAtTime: totalPayUsd,
          pricingStatus: totalPayUsd !== null ? (liveMarketData ? 'market' : 'manual') : 'unpriced',
          fees: feeUsd > 0 || gasUsd > 0 ? [{ amount: feeUsd, token: 'USD', chain: payChain, usdValue: feeUsd, gasUsd, included: false }] : [],
          txHash: txHash.trim() || undefined,
          investmentGoal: investmentGoal || undefined,
          sourceAllocations,
          note: note.trim(),
        };
        return { ...next, events: [...next.events, ev] };
      }

      if (op === 'claim_reward') {
        const mkt = next.markets.find((m) => m.id === marketId);
        const totalRewardUsd =
          Number.isFinite(rewardAmount) && Number.isFinite(rewardUnitPrice) ? rewardAmount * rewardUnitPrice : null;
        const rewardAsset: AssetRef = {
          symbol: rewardToken.trim(),
          chain: rewardChain.trim(),
          address: rewardAddress.trim() || null,
        };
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
          pricingStatus: totalRewardUsd !== null ? 'market' : 'unpriced',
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
        } else if (
          claimPostAction === 'split' &&
          Number.isFinite(splitConvertAmt) &&
          splitConvertAmt > 0 &&
          Number.isFinite(splitConvertToAmt)
        ) {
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

        const updatedMarkets = next.markets.map((m) =>
          m.id === marketId ? { ...m, status: 'claimed' as MarketStatus, updatedAt: now } : m,
        );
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
        const updatedMarkets = next.markets.map((m) =>
          m.id === mkt.id ? { ...m, status: newMarketStatus, updatedAt: now } : m,
        );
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

    setNotice({ text: 'عملیات با موفقیت ثبت و محاسبه شد.', tone: 'ok' });
    onDone?.();
  };

  const opOptions: { value: OperationKind; label: string }[] = [
    { value: 'buy_market', label: 'ثبت بازار و خرید YT / PT یا سرمایه‌گذاری مجدد' },
    { value: 'claim_reward', label: 'ثبت دریافت پاداش (Claim)' },
    { value: 'sell_settle', label: 'فروش پوزیشن / تسویه سررسید' },
    { value: 'convert_asset', label: 'تبدیل دارایی (Swap / Convert)' },
    { value: 'cross_chain_transfer', label: 'انتقال بین شبکه‌ها (Bridge)' },
    { value: 'internal_transfer', label: 'انتقال داخلی بین چرخه‌ها یا پروژه‌ها' },
    { value: 'external_deposit', label: 'واریز سرمایه جدید به پرتفوی' },
    { value: 'external_withdrawal', label: 'برداشت سرمایه از پرتفوی' },
    { value: 'points', label: 'ثبت دستی Points و Season' },
  ];

  const activeGroup = GROUP_FOR_OP[op];
  const liveTokenUsd =
    liveMarketData && Number.isFinite(liveMarketData.underlyingPrice)
      ? (assetType.toUpperCase() === 'PT' ? liveMarketData.ptPrice : liveMarketData.ytPrice) *
        (liveMarketData.underlyingPrice ?? 1)
      : Number.isFinite(unitPriceUsd)
        ? unitPriceUsd
        : null;

  const estimatedUnitsFromPay =
    Number.isFinite(payAmount) && payAmount > 0 && liveTokenUsd && liveTokenUsd > 0 && Number.isFinite(payUsdRate) && payUsdRate > 0
      ? (payAmount * payUsdRate) / liveTokenUsd
      : null;

  const selectedProtoInfo = PROTOCOLS[liveProtocol] ?? PROTOCOLS.pendle;

  return (
    <div className="flex flex-col gap-4">
      {/* Kashi 4-pillar Operation Category Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist" aria-label="دسته عملیات">
        {(
          [
            { id: 'invest', label: 'خرید / سرمایه‌گذاری', icon: <ShoppingBag size={15} /> },
            { id: 'settle', label: 'تسویه و Claim', icon: <Sparkles size={15} /> },
            { id: 'move', label: 'تبدیل و انتقال', icon: <ArrowLeftRight size={15} /> },
            { id: 'ledger', label: 'واریز، برداشت و پوینت', icon: <Coins size={15} /> },
          ] as const
        ).map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={activeGroup === g.id}
            onClick={() => {
              setOp(DEFAULT_OP_FOR_GROUP[g.id]);
              setNotice(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-all ${
              activeGroup === g.id
                ? 'border-sx-accent bg-sx-accent/14 text-sx-text shadow-sm'
                : 'border-sx-border bg-sx-raised/35 text-sx-muted hover:text-sx-text hover:bg-sx-raised/70'
            }`}
          >
            <span className={activeGroup === g.id ? 'text-sx-accent' : 'text-sx-muted'}>{g.icon}</span>
            <span>{g.label}</span>
          </button>
        ))}
      </div>

      {/* Operation Type & Date */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SelectField
          label="نوع عملیات"
          value={op}
          onChange={(v) => {
            setOp(v);
            setNotice(null);
          }}
          options={opOptions}
        />
        <DateField label="تاریخ عملیات" value={date} onChange={setDate} max={today()} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sx-muted">
        <Link
          href="/learn#walk-portfolio-cycle"
          className="inline-flex items-center gap-1.5 rounded-lg border border-sx-accent/30 bg-sx-accent/10 px-2.5 py-1 text-sx-accent hover:bg-sx-accent/15 transition-colors font-medium"
        >
          <BookOpen size={13} aria-hidden />
          آموزش و مثال‌های موجودی کیف پول، سرمایه جدید و لوپ نقد
        </Link>
        <span className="text-sx-faint">موجودی آزاد کیف پول را واریز نکنید؛ موقع خرید مستقیم «سرمایه جدید» یا «لوپ نقد» را بزنید.</span>
      </div>

      {op === 'buy_market' && (
        <>
          {/* Step 1: 3-Platform Visual Selector + Live Market */}
          <StepSection n={1} title="انتخاب پلتفرم و بازار" hint="قیمت زنده مستقیم از API پلتفرم">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="انتخاب پلتفرم بازار">
              {PLATFORM_IDS.map((pid) => {
                const info = PROTOCOLS[pid];
                const cfg = protocols[pid];
                const selected = liveProtocol === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectPlatform(pid)}
                    className={`flex flex-col sm:flex-row items-center gap-2 sm:gap-2.5 rounded-xl border p-2.5 sm:px-3.5 sm:py-3 text-right transition-all ${
                      selected
                        ? 'border-sx-accent bg-sx-accent/12 shadow-sm ring-1 ring-sx-accent/30'
                        : 'border-sx-border bg-sx-surface/70 hover:bg-sx-raised/70'
                    }`}
                  >
                    <TokenLogo src={info.logo} name={info.name} size={28} />
                    <div className="min-w-0 flex-1 text-center sm:text-right">
                      <div className="text-xs sm:text-sm font-semibold text-sx-text truncate" dir="ltr">
                        {info.name}
                      </div>
                      <div className="text-[11px] text-sx-muted truncate hidden sm:block">
                        {cfg.chain === 'Solana' ? 'سولانا' : 'شبکه‌های EVM'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="sm:col-span-2">
                <LiveMarketPicker
                  label={`بازارهای ${selectedProtoInfo.nameFa} (${selectedProtoInfo.name})`}
                  protocolFilter={liveProtocol}
                  selectedMarketName={newMarketName || state.markets.find((m) => m.id === marketId)?.name || ''}
                  existingMarkets={state.markets.filter(
                    (m) => (m.protocol || 'pendle').toLowerCase() === liveProtocol,
                  )}
                  onSelectExistingMarket={(m) => {
                    setMarketId(m.id);
                    setProjectId(m.projectId);
                    setNewMarketName(m.name);
                    setChain(m.chain);
                    setPayChain(m.chain);
                    setUnderlying(m.underlyingAsset);
                    setAssetType(m.assetType);
                    setNewMarketIcon(m.icon ?? null);
                    setLiveProtocol(((m.protocol || liveProtocol).toLowerCase() as ProtocolId));
                    setLiveMarketId(m.liveMarketId || '');
                  }}
                  onSelectLiveMarket={(m) => {
                    setMarketId('__new__');
                    setNewMarketName(m.name);
                    setNewMarketIcon(m.icon ?? null);
                    setChain(m.chain);
                    setPayChain(m.chain);
                    setUnderlying(m.asset?.symbol || m.name);
                    setTokenAddress(m.asset?.address ?? '');
                    setMaturityDate(m.maturity.slice(0, 10));
                    setLiveProtocol(m.protocol);
                    setLiveMarketId(m.id);
                    const protoName = protocols[m.protocol as ProtocolId]?.name ?? m.protocol;
                    const existingProj = state.projects.find(
                      (p) => p.protocol.toLowerCase() === m.protocol.toLowerCase() || p.name.toLowerCase() === protoName.toLowerCase(),
                    );
                    if (existingProj) setProjectId(existingProj.id);
                    else {
                      setProjectId('__new__');
                      setNewProtocolId(m.protocol);
                      setNewProtocolName(protoName);
                      setNewProjectName(protoName);
                    }
                  }}
                />
              </div>

              {/* Instrument Segmented Toggle (YT / PT / LP) */}
              <div className="min-w-0">
                <span className="text-xs text-sx-muted block mb-1.5">نوع ابزار</span>
                <div className="grid grid-cols-3 h-11 rounded-lg border border-sx-border bg-sx-raised p-1 gap-1" role="radiogroup" aria-label="نوع ابزار">
                  {(['YT', 'PT', 'LP'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={assetType === t}
                      onClick={() => setAssetType(t)}
                      className={`rounded-md text-xs font-semibold transition-colors ${
                        assetType === t
                          ? 'bg-sx-accent text-black shadow-xs'
                          : 'text-sx-muted hover:text-sx-text'
                      }`}
                      dir="ltr"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Selected Market Identity & Live Quote Card */}
            {(newMarketName || liveMarketData) && (
              <div className="rounded-xl border border-sx-accent/35 bg-sx-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <LogoWithNetwork icon={newMarketIcon} name={newMarketName || 'Market'} chain={chain} size={32} />
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Chip tone="accent">{assetType}</Chip>
                      <span className="font-semibold text-sm text-sx-text truncate" dir="ltr">
                        {newMarketName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-sx-muted">
                      <TokenLogo src={selectedProtoInfo.logo} name={selectedProtoInfo.name} size={14} />
                      <span dir="ltr">{selectedProtoInfo.name}</span>
                      <span>· {chainFa(chain)}</span>
                      {maturityDate && <span>· سررسید {formatDate(maturityDate)}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {fetchingMarket ? (
                    <span className="text-sx-muted flex items-center gap-1.5">
                      <Loader2 size={13} className="animate-spin text-sx-accent" /> دریافت قیمت زنده...
                    </span>
                  ) : liveTokenUsd !== null ? (
                    <div className="text-left">
                      <span className="text-sx-muted block">قیمت زنده {assetType}</span>
                      <strong className="text-sm text-sx-accent">{formatDollar(liveTokenUsd, priceDigits(liveTokenUsd))}</strong>
                    </div>
                  ) : (
                    <span className="text-sx-muted">قیمت زنده در دسترس نیست</span>
                  )}
                </div>
              </div>
            )}
          </StepSection>

          {/* Step 2: Quantity, Live Price & Capital Source */}
          <StepSection n={2} title="حجم خرید و منبع تأمین سرمایه">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <NumberField
                persian
                label={`تعداد توکن ${assetType} خریداری‌شده`}
                value={units}
                onChange={setUnits}
                note={
                  estimatedUnitsFromPay !== null && !(units > 0) ? (
                    <button
                      type="button"
                      className="text-sx-accent hover:underline"
                      onClick={() => setUnits(Number(estimatedUnitsFromPay.toFixed(4)))}
                    >
                      تخمین با قیمت زنده: <Num>{formatNumber(estimatedUnitsFromPay, 4)}</Num> واحد
                    </button>
                  ) : undefined
                }
              />
              <NumberField
                persian
                label="قیمت واحد (خودکار از API)"
                value={unitPriceUsd}
                onChange={setUnitPriceUsd}
                suffix="دلار"
              />
              <SelectField<'external' | 'held' | 'multi' | 'unallocated'>
                label="منبع تأمین سرمایه"
                value={fundingMode}
                onChange={setFundingMode}
                options={[
                  { value: 'external', label: 'سرمایه جدید (خارج از پرتفوی)' },
                  { value: 'held', label: 'از دارایی‌های نگهداری‌شده / پاداش چرخه' },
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
                  options={heldAssets.map((h) => ({
                    value: h.assetKey,
                    label: `${h.asset.symbol} (${h.asset.chain}) — موجودی: ${formatNumber(h.amount, 4)}`,
                  }))}
                />
                <NumberField persian label="مقدار مصرف‌شده" value={payAmount} onChange={setPayAmount} />
                <NumberField persian label="نرخ دلاری در لحظه خرید" value={payUsdRate} onChange={setPayUsdRate} suffix="دلار" />
              </div>
            )}

            {(fundingMode === 'external' || fundingMode === 'unallocated' || (fundingMode === 'held' && heldAssets.length === 0)) && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <ChainPicker label="شبکه پرداخت" value={payChain} onChange={setPayChain} />
                <AssetPicker
                  label="ارز پرداختی"
                  value={payToken}
                  chain={payChain}
                  heldAssets={heldAssets}
                  onChange={(opt) => {
                    setPayToken(opt.symbol);
                    setPayChain(opt.chain || payChain);
                    setPayAddress(opt.address ?? null);
                    void autoFetchUnitPrice(opt.symbol, opt.chain || payChain, opt.address, (p) => {
                      if (Number.isFinite(p)) setPayUsdRate(p);
                    });
                  }}
                />
                <NumberField persian label="مقدار پرداختی" value={payAmount} onChange={setPayAmount} />
                <NumberField persian label="نرخ دلاری واحد" value={payUsdRate} onChange={setPayUsdRate} suffix="دلار" />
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
                    <NumberField
                      persian
                      label="مقدار"
                      value={ms.amount}
                      onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, amount: v } : x)))}
                    />
                    <NumberField
                      persian
                      label="ارزش دلاری"
                      value={ms.usdValue}
                      onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, usdValue: v } : x)))}
                      suffix="دلار"
                    />
                    <button
                      type="button"
                      className={btn.danger}
                      onClick={() => setMultiSources(multiSources.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} /> حذف
                    </button>
                  </div>
                ))}
              </div>
            )}
          </StepSection>
        </>
      )}

      {op === 'claim_reward' && (
        <StepSection n={1} title="ثبت دریافت پاداش (Claim)" hint="قیمت لحظه‌ای از Pendle / DEX">
          <ExistingMarketPicker label="بازار مبدأ پاداش" value={marketId} markets={state.markets} onChange={setMarketId} />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <ChainPicker
              label="شبکه پاداش"
              value={rewardChain}
              onChange={(c) => {
                setRewardChain(c);
                if (rewardToken) void autoFetchUnitPrice(rewardToken, c, rewardAddress, (p, lbl) => { setRewardUnitPrice(p); setRewardPriceLabel(lbl); });
              }}
            />
            <AssetPicker
              label="توکن پاداش (جست‌وجو و انتخاب)"
              value={rewardToken}
              chain={rewardChain}
              onChange={(opt) => {
                setRewardToken(opt.symbol);
                const c = opt.chain || rewardChain;
                setRewardChain(c);
                setRewardAddress(opt.address ?? '');
                void autoFetchUnitPrice(opt.symbol, c, opt.address, (p, lbl) => {
                  setRewardUnitPrice(p);
                  setRewardPriceLabel(lbl);
                });
              }}
            />
            <NumberField persian label="مقدار دریافت‌شده" value={rewardAmount} onChange={setRewardAmount} />
            <div className="flex items-end gap-1.5">
              <div className="flex-1">
                <NumberField
                  persian
                  label="قیمت واحد زمان Claim"
                  value={rewardUnitPrice}
                  onChange={setRewardUnitPrice}
                  suffix="دلار"
                />
              </div>
              <button
                type="button"
                className={btn.ghost}
                disabled={lookingPrice || !rewardToken}
                onClick={() =>
                  void autoFetchUnitPrice(rewardToken, rewardChain, rewardAddress, (p, lbl) => {
                    setRewardUnitPrice(p);
                    setRewardPriceLabel(lbl);
                  })
                }
                title="دریافت خودکار قیمت"
              >
                {lookingPrice ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              </button>
            </div>
          </div>
          {rewardPriceLabel && <p className="text-xs text-sx-muted">منبع قیمت: {rewardPriceLabel}</p>}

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
              <ChainPicker label="شبکه مقصد" value={toChain} onChange={setToChain} />
              <AssetPicker
                label="دارایی مقصد"
                value={toToken}
                chain={toChain}
                onChange={(opt) => {
                  setToToken(opt.symbol);
                  setToChain(opt.chain || toChain);
                }}
              />
              <NumberField persian label="مقدار دریافتی" value={toAmt} onChange={setToAmt} />
            </div>
          )}
          {claimPostAction === 'split' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <NumberField persian label="مقدار نگهداری" value={splitHoldAmt} onChange={setSplitHoldAmt} />
              <NumberField persian label="مقدار تبدیل" value={splitConvertAmt} onChange={setSplitConvertAmt} />
              <AssetPicker
                label="تبدیل به توکن"
                value={splitConvertToToken}
                chain={rewardChain}
                onChange={(opt) => setSplitConvertToToken(opt.symbol)}
              />
              <NumberField persian label="مقدار دریافتی مقصد" value={splitConvertToAmt} onChange={setSplitConvertToAmt} />
            </div>
          )}
        </StepSection>
      )}

      {(op === 'convert_asset' || op === 'cross_chain_transfer' || op === 'external_withdrawal' || op === 'internal_transfer') && (
        <StepSection n={1} title="جزئیات انتقال یا تبدیل">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              label="دارایی مبدأ از پرتفوی"
              value={fromKey}
              onChange={setFromKey}
              options={heldAssets.map((h) => ({
                value: h.assetKey,
                label: `${h.asset.symbol} (${h.asset.chain}) — موجودی: ${formatNumber(h.amount, 4)}`,
              }))}
            />
            <NumberField persian label="مقدار مبدأ" value={fromAmt} onChange={setFromAmt} />
          </div>
          {(op === 'convert_asset' || op === 'cross_chain_transfer') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <ChainPicker label="شبکه مقصد" value={toChain} onChange={setToChain} />
              <AssetPicker
                label="دارایی مقصد"
                value={toToken}
                chain={toChain}
                onChange={(opt) => {
                  setToToken(opt.symbol);
                  setToChain(opt.chain || toChain);
                  setToAddress(opt.address ?? '');
                }}
              />
              <NumberField persian label="مقدار دریافتی مقصد" value={toAmt} onChange={setToAmt} />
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
          <NumberField persian label="ارزش کل دلاری معامله در لحظه انجام" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
        </StepSection>
      )}

      {op === 'external_deposit' && (
        <StepSection n={1} title="جزئیات واریز جدید">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <ChainPicker label="شبکه واریز" value={toChain} onChange={setToChain} />
            <AssetPicker
              label="توکن واریزی"
              value={toToken}
              chain={toChain}
              onChange={(opt) => {
                setToToken(opt.symbol);
                setToChain(opt.chain || toChain);
                setToAddress(opt.address ?? '');
              }}
            />
            <NumberField persian label="مقدار واریزی" value={toAmt} onChange={setToAmt} />
            <NumberField persian label="ارزش دلاری" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
          </div>
        </StepSection>
      )}

      {op === 'sell_settle' && (
        <StepSection n={1} title="تسویه سررسید یا فروش پوزیشن">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <ExistingMarketPicker label="بازار" value={marketId} markets={state.markets} onChange={setMarketId} />
            <SelectField<'sell_position' | 'settlement'>
              label="نوع عملیات"
              value={sellAction}
              onChange={setSellAction}
              options={[
                { value: 'settlement', label: 'ثبت تسویه سررسید (Settlement)' },
                { value: 'sell_position', label: 'فروش پوزیشن در بازار' },
              ]}
            />
            <SelectField<MarketStatus>
              label="وضعیت جدید بازار"
              value={newMarketStatus}
              onChange={setNewMarketStatus}
              options={(['settled', 'closed', 'claimed', 'partially_claimed', 'claim_pending'] as const).map((s) => ({
                value: s,
                label: MARKET_STATUS_FA[s],
              }))}
            />
            <NumberField persian label="تعداد واحد تسویه/فروش" value={units} onChange={setUnits} />
            <AssetPicker
              label="دارایی دریافتی"
              value={toToken}
              chain={state.markets.find((m) => m.id === marketId)?.chain || chain}
              onChange={(opt) => setToToken(opt.symbol)}
            />
            <NumberField persian label="مقدار دریافتی" value={toAmt} onChange={setToAmt} />
            <NumberField persian label="ارزش دلاری کل دریافتی" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
          </div>
        </StepSection>
      )}

      {op === 'points' && (
        <StepSection n={1} title="ثبت دستی Points و Season">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SelectField
              label="پروژه"
              value={projectId}
              onChange={setProjectId}
              options={[
                ...state.projects.map((p) => ({ value: p.id, label: p.name })),
                { value: '__new__', label: '+ ایجاد پروژه جدید' },
              ]}
            />
            <TextField label="نام Season / فصل" value={seasonName} onChange={setSeasonName} placeholder="Season 2" />
            <ProtocolPicker
              label="پلتفرم DeFi"
              value={pointsPlatform}
              onChange={(_, pname) => setPointsPlatform(pname)}
            />
            <NumberField persian label="مقدار Points" value={pointsAmt} onChange={setPointsAmt} />
          </div>
          {(projectId === '__new__' || state.projects.length === 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ProtocolPicker
                label="پروتکل پروژه جدید"
                value={newProtocolId}
                onChange={(pid, pname) => {
                  setNewProtocolId(pid);
                  setNewProtocolName(pname);
                  if (!newProjectName.trim()) setNewProjectName(pname);
                }}
              />
              <TextField
                label="نام پروژه جدید"
                value={newProjectName}
                onChange={setNewProjectName}
                placeholder="مثلاً Pendle"
              />
            </div>
          )}
        </StepSection>
      )}

      {/* Collapsible Advanced Options (Cycle, Goal, Fees, Gas, TX, Note) */}
      {op !== 'points' && (
        <div className="rounded-xl border border-sx-border/75 bg-sx-raised/15">
          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            aria-expanded={showAdvanced}
            className="w-full flex items-center justify-between px-4 py-3 text-xs font-medium text-sx-muted hover:text-sx-text transition-colors"
          >
            <span>کارمزد، چرخه سرمایه و جزئیات تکمیلی (اختیاری)</span>
            <ChevronDown size={15} className={`transition-transform ${showAdvanced ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {showAdvanced && (
            <div className="px-4 pb-4 pt-1 flex flex-col gap-3 border-t border-sx-border/60">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <SelectField
                  label="چرخه سرمایه‌گذاری"
                  value={cycleId}
                  onChange={setCycleId}
                  options={[
                    { value: '', label: 'بدون چرخه مشخص' },
                    ...state.cycles.map((c) => ({ value: c.id, label: c.name })),
                    { value: '__new__', label: '+ ایجاد چرخه جدید' },
                  ]}
                />
                {cycleId === '__new__' && (
                  <TextField
                    label="نام چرخه جدید"
                    value={newCycleName}
                    onChange={setNewCycleName}
                    placeholder="مثلاً چرخه فصل پاییز"
                  />
                )}
                {op === 'buy_market' && (
                  <>
                    <SelectField
                      label="پروژه"
                      value={projectId}
                      onChange={setProjectId}
                      options={[
                        ...state.projects.map((p) => ({ value: p.id, label: p.name })),
                        { value: '__new__', label: '+ ایجاد پروژه جدید' },
                      ]}
                    />
                    <InvestmentGoalPicker value={investmentGoal} onChange={setInvestmentGoal} />
                  </>
                )}
              </div>
              {op === 'buy_market' && (projectId === '__new__' || state.projects.length === 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ProtocolPicker
                    label="انتخاب پروتکل / پلتفرم"
                    value={newProtocolId}
                    onChange={(pid, pname) => {
                      setNewProtocolId(pid);
                      setNewProtocolName(pname);
                      if (!newProjectName.trim()) setNewProjectName(pname);
                    }}
                  />
                  <TextField
                    label="نام دلخواه پروژه"
                    value={newProjectName}
                    onChange={setNewProjectName}
                    placeholder="مثلاً Pendle"
                  />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <NumberField
                  persian
                  label="کارمزد معامله / بریج"
                  value={feeUsd}
                  onChange={(v) => setFeeUsd(Number.isFinite(v) ? v : 0)}
                  suffix="دلار"
                />
                <NumberField
                  persian
                  label="هزینه Gas"
                  value={gasUsd}
                  onChange={(v) => setGasUsd(Number.isFinite(v) ? v : 0)}
                  suffix="دلار"
                />
                <TextField label="هش تراکنش (اختیاری)" value={txHash} onChange={setTxHash} ltr placeholder="0x..." />
                <TextField label="توضیحات" value={note} onChange={setNote} />
              </div>
            </div>
          )}
        </div>
      )}

      {notice && (
        <p className={`text-sm ${notice.tone === 'err' ? 'text-sx-red' : 'text-sx-green'}`} role={notice.tone === 'err' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <button type="button" onClick={submit} className={btn.primary}>
          <Check size={16} aria-hidden /> ثبت و به‌روزرسانی چرخه
        </button>
        {op === 'points' && (
          <span className="text-xs text-sx-muted flex items-center gap-1">
            <Award size={14} className="text-sx-accent" aria-hidden /> مستقل از محاسبات دلاری
          </span>
        )}
      </div>
    </div>
  );
}
