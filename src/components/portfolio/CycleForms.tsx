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
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Repeat,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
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
import { tokenInfo } from '../../lib/portfolio/tokens';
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

const SUB_OPS_BY_GROUP: Record<OpGroup, { value: OperationKind; label: string }[]> = {
  invest: [{ value: 'buy_market', label: 'ورود به بازار YT / PT / LP' }],
  settle: [
    { value: 'claim_reward', label: 'دریافت پاداش (Claim)' },
    { value: 'sell_settle', label: 'فروش یا تسویه سررسید' },
  ],
  move: [
    { value: 'convert_asset', label: 'تبدیل دارایی (Swap)' },
    { value: 'cross_chain_transfer', label: 'انتقال بین شبکه‌ها (Bridge)' },
    { value: 'internal_transfer', label: 'انتقال داخلی چرخه' },
  ],
  ledger: [
    { value: 'external_deposit', label: 'واریز سرمایه جدید' },
    { value: 'external_withdrawal', label: 'برداشت از پرتفوی' },
    { value: 'points', label: 'ثبت Points / فصل' },
  ],
};

const OP_GUIDE: Record<OperationKind, string> = {
  buy_market: 'پلتفرم و بازار را انتخاب کنید و مشخص کنید با سرمایه جدید می‌خرید یا از لوپ نقد پرتفوی.',
  claim_reward: 'پاداش دریافت‌شده از بازار را ثبت کنید تا برای لوپ نقد یا تبدیل در دسترس باشد.',
  sell_settle: 'پوزیشن را بفروشید یا تسویه نهایی سررسید بازار را ثبت کنید.',
  convert_asset: 'یک دارایی موجود در پرتفوی را به توکن دیگر تبدیل کنید (آماده‌سازی برای لوپ نقد).',
  cross_chain_transfer: 'دارایی نگهداری‌شده در پرتفوی را به شبکه دیگری منتقل کنید.',
  internal_transfer: 'دارایی را بین چرخه‌ها یا پروژه‌های سرمایه‌گذاری جابه‌جا کنید.',
  external_deposit: 'دارایی تازه از کیف پول بیرونی وارد موجودی پرتفوی کنید.',
  external_withdrawal: 'دارایی را از پرتفوی خارج و به کیف پول بیرونی منتقل کنید.',
  points: 'امتیازها و فصل‌های ایردراپ را ثبت کنید (مستقل از محاسبات دلاری).',
};

const PLATFORM_IDS: ProtocolId[] = ['pendle', 'exponent', 'spectra'];

const today = () => todayIso();
const toIso = (d: string) => {
  if (d === today()) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return new Date(`${d}T12:00:00`).toISOString();
  return Number.isFinite(new Date(d).getTime()) ? new Date(d).toISOString() : new Date().toISOString();
};

function HeldAssetCardPicker({
  label,
  heldAssets,
  value,
  onChange,
  emptyHint,
}: {
  label: string;
  heldAssets: HeldAssetBalance[];
  value: string;
  onChange: (asset: HeldAssetBalance) => void;
  emptyHint?: string;
}) {
  if (heldAssets.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-sx-border bg-sx-surface/40 p-3.5 text-xs text-sx-muted leading-relaxed">
        {emptyHint ||
          'هنوز دارایی نگهداری‌شده‌ای در پرتفوی ندارید. ابتدا یک پاداش (Claim) یا واریز جدید ثبت کنید.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-sx-muted">{label}</span>
        <span className="text-[11px] text-sx-faint num">{formatNumber(heldAssets.length, 0)} دارایی در دسترس</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label={label}>
        {heldAssets.map((h) => {
          const selected = h.assetKey === value;
          const logo = tokenInfo(h.asset.symbol)?.logo ?? null;
          return (
            <button
              key={h.assetKey}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(h)}
              className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-right transition-all min-w-0 ${
                selected
                  ? 'border-sx-accent bg-sx-accent/12 ring-1 ring-sx-accent/30 shadow-sm'
                  : 'border-sx-border bg-sx-surface/70 hover:bg-sx-raised/70'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <LogoWithNetwork icon={logo} name={h.asset.symbol} chain={h.asset.chain} size={32} />
                <div className="min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-semibold text-sx-text truncate" dir="ltr">
                      {h.asset.symbol}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-sx-raised text-sx-muted shrink-0">
                      {chainFa(h.asset.chain)}
                    </span>
                  </div>
                  <span className="text-xs text-sx-muted truncate">
                    موجودی: <strong className="text-sx-text num">{formatNumber(h.amount, 4)}</strong>
                  </span>
                </div>
              </div>
              <div className="text-left shrink-0 flex flex-col items-end gap-0.5">
                {h.currentValueUsd !== null ? (
                  <span className="text-xs font-medium text-sx-accent num">
                    {formatDollar(h.currentValueUsd, priceDigits(h.currentValueUsd))}
                  </span>
                ) : (
                  <span className="text-[11px] text-sx-faint">بدون قیمت زنده</span>
                )}
                {selected && <Check size={14} className="text-sx-accent" aria-hidden />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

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
  const [marketId, setMarketId] = useState<string>(initialOp === 'buy_market' ? '' : (state.markets[0]?.id ?? ''));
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

  // Sync op when parent opens the modal with a specific initialOp
  useEffect(() => {
    setOp(initialOp);
  }, [initialOp]);

  // Keep selectedLotKey and fromKey synced when heldAssets load asynchronously from localStorage
  useEffect(() => {
    if (heldAssets.length > 0) {
      if (!heldAssets.some((h) => h.assetKey === selectedLotKey)) {
        setSelectedLotKey(heldAssets[0].assetKey);
      }
      if (!heldAssets.some((h) => h.assetKey === fromKey)) {
        setFromKey(heldAssets[0].assetKey);
      }
    }
  }, [heldAssets, selectedLotKey, fromKey]);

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
    setMarketId('');
    setLiveMarketId('');
    setNewMarketName('');
    setNewMarketIcon(null);
    setLiveMarketData(null);
    setUnitPriceUsd(NaN);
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
      const hasSelectedExisting = Boolean(marketId && marketId !== '__new__' && state.markets.some((m) => m.id === marketId));
      if (!newMarketName.trim() && !hasSelectedExisting) {
        setNotice({ text: 'ابتدا بازار مورد نظر را انتخاب کنید.', tone: 'err' });
        return;
      }
      if (!(units > 0) && !(payAmount > 0)) {
        setNotice({ text: 'تعداد واحد توکن یا مبلغ پرداختی را وارد کنید.', tone: 'err' });
        return;
      }
      if (fundingMode === 'held' && !heldAssets.some((h) => h.assetKey === selectedLotKey)) {
        setNotice({
          text: 'برای لوپ نقد ابتدا یک دارایی از پرتفوی انتخاب کنید (یا در صورت نبود دارایی، ابتدا پاداش Claim یا واریز ثبت کنید).',
          tone: 'err',
        });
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
        let pid = pRes.pid;
        if (!pid || !next.projects.some((p) => p.id === pid)) {
          const protoKey = (liveProtocol || newProtocolId || 'pendle').toLowerCase() as ProtocolId;
          const protoName = protocols[protoKey]?.name ?? (newProjectName.trim() || newProtocolName.trim() || 'Pendle');
          const existingInNext = next.projects.find(
            (p) => p.id === pid || p.protocol.toLowerCase() === protoKey || p.name.toLowerCase() === protoName.toLowerCase(),
          );
          if (existingInNext) {
            pid = existingInNext.id;
          } else {
            const createdProj: CycleProject = {
              id: pid || newId(),
              name: newProjectName.trim() || protoName,
              protocol: protoKey,
              description: '',
              createdAt: now,
              updatedAt: now,
            };
            next = { ...next, projects: [...next.projects, createdProj] };
            pid = createdProj.id;
          }
        }

        let mid = marketId;
        let existingMkt = next.markets.find((m) => m.id === mid);
        if (!existingMkt && mid && mid !== '__new__') {
          const bridgedMkt = state.markets.find((m) => m.id === mid);
          if (bridgedMkt) {
            const cloned: CycleMarket = {
              ...bridgedMkt,
              id: bridgedMkt.id.startsWith('legacy-mkt-') ? newId() : bridgedMkt.id,
              projectId: pid,
              legacyPositionId: undefined,
              linkedPositionId: undefined,
              updatedAt: now,
            };
            next = { ...next, markets: [...next.markets, cloned] };
            existingMkt = cloned;
            mid = cloned.id;
          }
        }
        if ((!existingMkt || mid === '__new__') && newMarketName.trim()) {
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
        } else if (!existingMkt) {
          return prev;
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

  const activeGroup = GROUP_FOR_OP[op];
  const subOps = SUB_OPS_BY_GROUP[activeGroup];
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
  const selectedHeldForBuy = heldAssets.find((h) => h.assetKey === selectedLotKey);
  const selectedHeldForMove = heldAssets.find((h) => h.assetKey === fromKey);

  const buyTotalUsdPreview =
    Number.isFinite(payAmount) && payAmount > 0 && Number.isFinite(payUsdRate) && payUsdRate > 0
      ? payAmount * payUsdRate
      : Number.isFinite(units) && units > 0 && Number.isFinite(unitPriceUsd) && unitPriceUsd > 0
        ? units * unitPriceUsd
        : null;

  const claimTotalUsdPreview =
    Number.isFinite(rewardAmount) && rewardAmount > 0 && Number.isFinite(rewardUnitPrice) && rewardUnitPrice > 0
      ? rewardAmount * rewardUnitPrice
      : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Kashi 4-pillar Operation Category Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" role="tablist" aria-label="دسته عملیات">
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
            className={`flex items-center justify-center gap-2 rounded-xl border px-2.5 sm:px-3 py-2.5 text-xs font-medium text-center leading-snug min-w-0 transition-all ${
              activeGroup === g.id
                ? 'border-sx-accent bg-sx-accent/14 text-sx-text shadow-sm'
                : 'border-sx-border bg-sx-raised/35 text-sx-muted hover:text-sx-text hover:bg-sx-raised/70'
            }`}
          >
            <span className={`shrink-0 ${activeGroup === g.id ? 'text-sx-accent' : 'text-sx-muted'}`}>{g.icon}</span>
            <span className="min-w-0 break-words">{g.label}</span>
          </button>
        ))}
      </div>

      {/* Sub-operation Pills + Plain Guide + Date */}
      <div className="rounded-xl border border-sx-border/75 bg-sx-surface/60 p-3 flex flex-col gap-3">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-3 items-start">
          <div className="flex flex-col gap-2 min-w-0">
            {subOps.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="زیرمجموعه عملیات">
                {subOps.map((sub) => {
                  const active = op === sub.value;
                  return (
                    <button
                      key={sub.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setOp(sub.value);
                        setNotice(null);
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                        active
                          ? 'border-sx-accent bg-sx-accent/15 text-sx-accent'
                          : 'border-sx-border bg-sx-raised/50 text-sx-muted hover:text-sx-text'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-sx-muted leading-relaxed">{OP_GUIDE[op]}</p>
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
          </div>
          <div className="w-full min-w-0">
            <DateField label="تاریخ عملیات" value={date} onChange={setDate} max={today()} />
          </div>
        </div>
      </div>

      {op === 'buy_market' && (
        <>
          {/* Step 1: 3-Platform Visual Selector + Live Market */}
          <StepSection n={1} title="انتخاب پلتفرم و بازار" hint="قیمت زنده مستقیم از API پلتفرم">
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2" role="radiogroup" aria-label="انتخاب پلتفرم بازار">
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
                    className={`min-w-0 flex flex-col sm:flex-row items-center gap-1.5 sm:gap-2.5 rounded-xl border p-2 sm:px-3.5 sm:py-3 text-right transition-all ${
                      selected
                        ? 'border-sx-accent bg-sx-accent/12 shadow-sm ring-1 ring-sx-accent/30'
                        : 'border-sx-border bg-sx-surface/70 hover:bg-sx-raised/70'
                    }`}
                  >
                    <TokenLogo src={info.logo} name={info.name} size={28} />
                    <div className="min-w-0 w-full flex-1 text-center sm:text-right">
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
          <StepSection n={2} title="حجم خرید و منبع تأمین سرمایه" hint="انتخاب واضح بین سرمایه جدید و لوپ نقد">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            </div>

            {/* Full-width Visual Capital Source Cards */}
            <div className="flex flex-col gap-2">
              <span className="text-xs text-sx-muted">منبع تأمین سرمایه</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="منبع تأمین سرمایه">
                {(
                  [
                    {
                      id: 'held',
                      title: 'لوپ نقد (از دارایی یا پاداش پرتفوی)',
                      desc:
                        heldAssets.length > 0
                          ? `چرخش مجدد از ${formatNumber(heldAssets.length, 0)} دارایی موجود بدون افزایش اصل سرمایه`
                          : 'چرخش مجدد دارایی‌های پرتفوی بدون افزایش اصل سرمایه',
                      badge: 'لوپ نقد',
                      icon: <Repeat size={16} />,
                    },
                    {
                      id: 'external',
                      title: 'سرمایه جدید (خارج از پرتفوی)',
                      desc: 'ورود نقدینگی تازه از کیف پول بیرونی (افزایش اصل سرمایه ورودی)',
                      badge: null,
                      icon: <Wallet size={16} />,
                    },
                    {
                      id: 'multi',
                      title: 'ترکیب چند منبع',
                      desc: 'تأمین هم‌زمان از دارایی پرتفوی و سرمایه جدید',
                      badge: null,
                      icon: <Layers size={16} />,
                    },
                    {
                      id: 'unallocated',
                      title: 'موجودی مستقل',
                      desc: 'ثبت خرید بدون اتصال به دارایی یا منبع مشخص',
                      badge: null,
                      icon: <Coins size={16} />,
                    },
                  ] as const
                ).map((opt) => {
                  const selected = fundingMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setFundingMode(opt.id);
                        if (opt.id === 'held' && selectedHeldForBuy?.currentPriceUsd) {
                          setPayUsdRate(Number(selectedHeldForBuy.currentPriceUsd.toFixed(6)));
                        }
                      }}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-right transition-all min-w-0 ${
                        selected
                          ? 'border-sx-accent bg-sx-accent/12 ring-1 ring-sx-accent/30 shadow-sm'
                          : 'border-sx-border bg-sx-surface/70 hover:bg-sx-raised/70'
                      }`}
                    >
                      <span
                        className={`mt-0.5 grid place-items-center size-8 rounded-lg shrink-0 ${
                          selected ? 'bg-sx-accent/20 text-sx-accent' : 'bg-sx-raised text-sx-muted'
                        }`}
                      >
                        {opt.icon}
                      </span>
                      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs sm:text-sm font-semibold text-sx-text">{opt.title}</span>
                          {opt.badge && <Chip tone="accent">{opt.badge}</Chip>}
                        </div>
                        <span className="text-[11px] text-sx-muted leading-relaxed">{opt.desc}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {fundingMode === 'held' && (
              <div className="flex flex-col gap-3 rounded-xl border border-sx-accent/25 bg-sx-surface/50 p-3.5">
                <HeldAssetCardPicker
                  label="انتخاب دارایی از پرتفوی برای لوپ نقد"
                  heldAssets={heldAssets}
                  value={selectedLotKey}
                  onChange={(h) => {
                    setSelectedLotKey(h.assetKey);
                    if (h.currentPriceUsd !== null && Number.isFinite(h.currentPriceUsd)) {
                      setPayUsdRate(Number(h.currentPriceUsd.toFixed(6)));
                    }
                  }}
                  emptyHint="در حال حاضر دارایی نگهداری‌شده‌ای در پرتفوی ندارید. برای ایجاد لوپ نقد، ابتدا از تب «تسویه و Claim» پاداش بگیرید یا از تب «واریز» سرمایه وارد کنید."
                />
                {heldAssets.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <NumberField
                      persian
                      label="مقدار مصرف‌شده"
                      value={payAmount}
                      onChange={setPayAmount}
                      suffix={selectedHeldForBuy?.asset.symbol}
                      note={
                        selectedHeldForBuy ? (
                          <button
                            type="button"
                            className="text-sx-accent hover:underline"
                            onClick={() => {
                              setPayAmount(Number(selectedHeldForBuy.amount.toFixed(6)));
                              if (selectedHeldForBuy.currentPriceUsd !== null && Number.isFinite(selectedHeldForBuy.currentPriceUsd)) {
                                setPayUsdRate(Number(selectedHeldForBuy.currentPriceUsd.toFixed(6)));
                              }
                            }}
                          >
                            کل موجودی: <Num>{formatNumber(selectedHeldForBuy.amount, 4)}</Num>
                          </button>
                        ) : undefined
                      }
                    />
                    <NumberField
                      persian
                      label="نرخ دلاری در لحظه خرید"
                      value={payUsdRate}
                      onChange={setPayUsdRate}
                      suffix="دلار"
                    />
                  </div>
                )}
              </div>
            )}

            {(fundingMode === 'external' || fundingMode === 'unallocated') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
                    <SelectField
                      label="منبع"
                      value={ms.lotKey}
                      onChange={(v) => setMultiSources(multiSources.map((x, i) => (i === idx ? { ...x, lotKey: v } : x)))}
                      options={[
                        ...heldAssets.map((h) => ({ value: h.assetKey, label: `${h.asset.symbol} (${chainFa(h.asset.chain)})` })),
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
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

          <div className="flex flex-col gap-2">
            <span className="text-xs text-sx-muted">اقدام پس از دریافت پاداش</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="اقدام پس از Claim">
              {(
                [
                  { id: 'hold', title: 'نگهداری در پرتفوی', desc: 'آماده استفاده در لوپ نقد خرید بعدی' },
                  { id: 'convert', title: 'تبدیل کامل به توکن دیگر', desc: 'تبدیل فوری به استیبل‌کوین یا دارایی هدف' },
                  { id: 'split', title: 'تقسیم پاداش', desc: 'بخشی نگهداری + بخشی تبدیل هم‌زمان' },
                ] as const
              ).map((act) => {
                const selected = claimPostAction === act.id;
                return (
                  <button
                    key={act.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setClaimPostAction(act.id)}
                    className={`rounded-xl border p-3 text-right transition-all ${
                      selected
                        ? 'border-sx-accent bg-sx-accent/12 ring-1 ring-sx-accent/30'
                        : 'border-sx-border bg-sx-surface/70 hover:bg-sx-raised/70'
                    }`}
                  >
                    <div className="text-xs font-semibold text-sx-text">{act.title}</div>
                    <div className="text-[11px] text-sx-muted mt-0.5">{act.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
        <StepSection n={1} title="انتخاب دارایی مبدأ و جزئیات انتقال">
          <HeldAssetCardPicker
            label="دارایی مبدأ از پرتفوی"
            heldAssets={heldAssets}
            value={fromKey}
            onChange={(h) => {
              setFromKey(h.assetKey);
              if (Number.isFinite(fromAmt) && fromAmt > 0 && h.currentPriceUsd !== null && Number.isFinite(h.currentPriceUsd)) {
                setUsdTotal(Number((fromAmt * h.currentPriceUsd).toFixed(2)));
              }
            }}
          />
          {heldAssets.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <NumberField
                persian
                label="مقدار مبدأ"
                value={fromAmt}
                onChange={setFromAmt}
                suffix={selectedHeldForMove?.asset.symbol}
                note={
                  selectedHeldForMove ? (
                    <button
                      type="button"
                      className="text-sx-accent hover:underline"
                      onClick={() => {
                        const maxAmt = Number(selectedHeldForMove.amount.toFixed(6));
                        setFromAmt(maxAmt);
                        if (selectedHeldForMove.currentPriceUsd !== null && Number.isFinite(selectedHeldForMove.currentPriceUsd)) {
                          setUsdTotal(Number((maxAmt * selectedHeldForMove.currentPriceUsd).toFixed(2)));
                        }
                      }}
                    >
                      کل موجودی: <Num>{formatNumber(selectedHeldForMove.amount, 4)}</Num>
                    </button>
                  ) : undefined
                }
              />
              <NumberField persian label="ارزش کل دلاری معامله در لحظه انجام" value={usdTotal} onChange={setUsdTotal} suffix="دلار" />
            </div>
          )}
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
        </StepSection>
      )}

      {op === 'external_deposit' && (
        <StepSection n={1} title="جزئیات واریز جدید">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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

      {/* Live Cash Loop & Capital Impact Preview */}
      {op !== 'points' && (
        <div className="rounded-xl border border-sx-accent/30 bg-sx-accent/6 p-3.5 flex flex-col gap-1.5 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-semibold text-sx-text flex items-center gap-1.5">
              <Repeat size={14} className="text-sx-accent" aria-hidden />
              پیش‌نمایش جریان نقد و اثر بر سرمایه
            </span>
            {op === 'buy_market' && buyTotalUsdPreview !== null && (
              <strong className="text-sx-accent num">{formatDollar(buyTotalUsdPreview, 2)}</strong>
            )}
            {op === 'claim_reward' && claimTotalUsdPreview !== null && (
              <strong className="text-sx-green num">+{formatDollar(claimTotalUsdPreview, 2)}</strong>
            )}
            {(op === 'convert_asset' || op === 'cross_chain_transfer' || op === 'external_deposit' || op === 'external_withdrawal' || op === 'sell_settle') &&
              Number.isFinite(usdTotal) &&
              usdTotal > 0 && <strong className="text-sx-accent num">{formatDollar(usdTotal, 2)}</strong>}
          </div>
          <p className="text-sx-muted leading-relaxed">
            {op === 'buy_market' && fundingMode === 'held' && (
              <>
                <strong className="text-sx-text">لوپ نقد:</strong>{' '}
                {selectedHeldForBuy
                  ? `از موجودی ${selectedHeldForBuy.asset.symbol} (${chainFa(selectedHeldForBuy.asset.chain)}) در پرتفوی کسر و وارد بازار ${newMarketName || assetType} می‌شود؛ اصل سرمایه ورودی تغییر نمی‌کند.`
                  : 'دارایی انتخاب‌شده از پرتفوی به بازار منتقل می‌شود؛ اصل سرمایه ورودی تغییر نمی‌کند.'}
              </>
            )}
            {op === 'buy_market' && fundingMode === 'external' && (
              <>
                <strong className="text-sx-text">ورود سرمایه جدید:</strong> با {payToken} ({chainFa(payChain)}) وارد بازار{' '}
                {newMarketName || assetType} می‌شود و به «اصل سرمایه ورودی» پرتفوی اضافه می‌گردد.
              </>
            )}
            {op === 'buy_market' && fundingMode === 'multi' && (
              <>ترکیبی از دارایی پرتفوی (لوپ نقد) و سرمایه جدید به بازار {newMarketName || assetType} وارد می‌شود.</>
            )}
            {op === 'buy_market' && fundingMode === 'unallocated' && (
              <>ثبت ورود به بازار {newMarketName || assetType} بدون اتصال به منبع مشخص.</>
            )}
            {op === 'claim_reward' && claimPostAction === 'hold' && (
              <>پاداش دریافتی به موجودی پرتفوی اضافه می‌شود تا بتوانید در خرید بعدی با «لوپ نقد» دوباره وارد بازار کنید.</>
            )}
            {op === 'claim_reward' && claimPostAction !== 'hold' && (
              <>پاداش دریافتی ثبت و هم‌زمان به {toToken || splitConvertToToken} تبدیل می‌شود تا آماده لوپ نقد باشد.</>
            )}
            {op === 'convert_asset' && (
              <>
                {selectedHeldForMove ? `${selectedHeldForMove.asset.symbol}` : 'دارایی مبدأ'} از پرتفوی کسر و{' '}
                {toToken || 'دارایی مقصد'} به موجودی پرتفوی اضافه می‌شود (آماده لوپ نقد).
              </>
            )}
            {op === 'cross_chain_transfer' && (
              <>
                دارایی از {selectedHeldForMove ? chainFa(selectedHeldForMove.asset.chain) : 'شبکه مبدأ'} به{' '}
                {chainFa(toChain)} منتقل می‌شود.
              </>
            )}
            {op === 'external_deposit' && (
              <>واریز سرمایه جدید به موجودی پرتفوی اضافه می‌شود و اصل سرمایه ورودی را افزایش می‌دهد.</>
            )}
            {op === 'external_withdrawal' && (
              <>دارایی انتخاب‌شده از موجودی پرتفوی خارج می‌شود.</>
            )}
            {op === 'sell_settle' && (
              <>پوزیشن تسویه یا فروخته می‌شود و دارایی دریافتی برای چرخش مجدد به پرتفوی برمی‌گردد.</>
            )}
            {op === 'internal_transfer' && (
              <>جابه‌جایی داخلی بین چرخه‌ها یا پروژه‌ها بدون تغییر در کل سرمایه پرتفوی.</>
            )}
          </p>
        </div>
      )}

      {notice && (
        <p className={`text-sm ${notice.tone === 'err' ? 'text-sx-red' : 'text-sx-green'}`} role={notice.tone === 'err' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <button type="button" onClick={submit} className={`${btn.primary} w-full sm:w-auto justify-center`}>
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
