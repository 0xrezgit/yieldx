'use client';

import { useId, useMemo, useState } from 'react';
import { ChevronDown, Loader2, Search } from 'lucide-react';
import protocols from '../../config/protocols.json';
import tokensConfig from '../../config/tokens.json';
import type { CycleMarket, HeldAssetBalance, InvestmentGoal } from '../../types/cycle';
import type { OpportunityListing } from '../../lib/risk/opportunities';
import type { ProtocolId } from '../../types/protocol';
import { useAllMarkets } from '../../hooks/useAllMarkets';
import { chainFa, chainLogo, protocolLogo } from '../../lib/portfolio/labels';
import { MARKET_STATUS_FA, MARKET_STATUS_TONE } from '../../lib/portfolio/cycle-storage';
import { tokenInfo, tokensForChain } from '../../lib/portfolio/tokens';
import { formatDate, formatNumber, formatPercent } from '../../lib/utils/formatting';
import { LogoWithNetwork } from '../ui/asset-identity';
import { SelectField } from '../ui/field';
import { Num } from '../ui/num';
import { TokenLogo } from '../ui/token-logo';
import { Chip } from './parts';

export const INVESTMENT_GOALS: { value: InvestmentGoal; label: string }[] = [
  { value: 'points', label: 'کسب Points و ایردراپ' },
  { value: 'yield', label: 'دریافت Yield و بازده' },
  { value: 'capital_appreciation', label: 'افزایش ارزش سرمایه' },
  { value: 'points_and_yield', label: 'ترکیبی از Points و Yield' },
  { value: 'hedging', label: 'مدیریت ریسک / پوشش ریسک' },
  { value: 'other', label: 'سایر اهداف' },
];

export const ALL_CHAINS = Object.keys(tokensConfig.chains);
export const ALL_KNOWN_TOKENS = Object.entries(tokensConfig.tokens).map(([symbol, t]) => ({
  symbol,
  name: t.name,
  logo: t.logo,
  coingeckoId: t.coingeckoId,
  native: false,
}));

export function InvestmentGoalPicker({
  value,
  onChange,
}: {
  value: InvestmentGoal | '';
  onChange: (v: InvestmentGoal | '') => void;
}) {
  return (
    <SelectField<InvestmentGoal | ''>
      label="هدف سرمایه‌گذاری (تحلیلی)"
      value={value}
      onChange={onChange}
      options={[{ value: '', label: 'انتخاب نشده' }, ...INVESTMENT_GOALS]}
    />
  );
}

export function ProtocolPicker({
  label = 'پروتکل / پلتفرم',
  value,
  onChange,
}: {
  label?: string;
  value: string;
  onChange: (protocolId: string, displayName: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const items = (Object.keys(protocols) as ProtocolId[]).map((k) => ({
      id: k,
      name: protocols[k].name,
      desc: protocols[k].description,
      logo: protocolLogo(k),
    }));
    const s = q.trim().toLowerCase();
    return s ? items.filter((p) => p.name.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)) : items;
  }, [q]);

  const current = (Object.keys(protocols) as ProtocolId[]).find(
    (k) => k.toLowerCase() === value.trim().toLowerCase() || protocols[k].name.toLowerCase() === value.trim().toLowerCase(),
  );
  const custom = q.trim() && !list.some((p) => p.id.toLowerCase() === q.trim().toLowerCase() || p.name.toLowerCase() === q.trim().toLowerCase()) ? q.trim() : null;

  return (
    <div className="min-w-0 relative">
      <label htmlFor={id} className="text-xs text-sx-muted block mb-1.5 leading-snug">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-2 bg-sx-raised border border-sx-border hover:border-strong rounded-md px-3 text-right text-sx-text text-sm transition-colors"
      >
        {value ? (
          <span className="inline-flex items-center gap-2 min-w-0">
            <TokenLogo src={current ? protocolLogo(current) : null} name={value} size={20} />
            <span dir="ltr" className="truncate">{current ? protocols[current].name : value}</span>
          </span>
        ) : (
          <span className="text-sx-faint leading-snug">انتخاب پروتکل</span>
        )}
        <ChevronDown size={14} className="text-sx-muted shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-sx-border bg-sx-surface sx-pop p-2 flex flex-col gap-1">
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sx-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="جست‌وجوی پروتکل..."
              className="w-full pr-8 pl-2 h-9 text-sm"
            />
          </div>
          <ul role="listbox" className="max-h-56 overflow-y-auto flex flex-col">
            {list.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(p.id, p.name);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors ${current === p.id ? 'bg-sx-accent/15' : ''}`}
                >
                  <TokenLogo src={p.logo} name={p.name} size={22} />
                  <span className="font-medium text-sx-text text-sm" dir="ltr">{p.name}</span>
                </button>
              </li>
            ))}
            {custom && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onChange(custom, custom);
                    setOpen(false);
                    setQ('');
                  }}
                  className="w-full rounded-md px-2 py-2 text-right text-sm text-sx-accent hover:bg-sx-raised"
                >
                  استفاده از «<span dir="ltr">{custom}</span>»
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ChainPicker({
  label = 'شبکه',
  value,
  onChange,
  extraChains = [],
}: {
  label?: string;
  value: string;
  onChange: (chain: string) => void;
  extraChains?: string[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const chains = useMemo(() => {
    const merged = [...new Set([...ALL_CHAINS, ...extraChains.filter(Boolean)])];
    const s = q.trim().toLowerCase();
    return s ? merged.filter((c) => c.toLowerCase().includes(s) || chainFa(c).toLowerCase().includes(s)) : merged;
  }, [q, extraChains]);

  const custom = q.trim() && !chains.some((c) => c.toLowerCase() === q.trim().toLowerCase()) ? q.trim() : null;

  return (
    <div className="min-w-0 relative">
      <label htmlFor={id} className="text-xs text-sx-muted block mb-1.5 leading-snug">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-2 bg-sx-raised border border-sx-border hover:border-strong rounded-md px-3 text-right text-sx-text text-sm transition-colors"
      >
        {value ? (
          <span className="inline-flex items-center gap-2 min-w-0">
            <TokenLogo src={chainLogo(value)} name={value} size={20} />
            <span className="truncate">{chainFa(value)}</span>
          </span>
        ) : (
          <span className="text-sx-faint leading-snug">انتخاب شبکه</span>
        )}
        <ChevronDown size={14} className="text-sx-muted shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-56 max-w-[calc(100vw-2rem)] rounded-lg border border-sx-border bg-sx-surface sx-pop p-2 flex flex-col gap-1">
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sx-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="جست‌وجوی شبکه..."
              className="w-full pr-8 pl-2 h-9 text-sm"
            />
          </div>
          <ul role="listbox" className="max-h-56 overflow-y-auto flex flex-col">
            {chains.map((c) => (
              <li key={c}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(c);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors ${value === c ? 'bg-sx-accent/15' : ''}`}
                >
                  <TokenLogo src={chainLogo(c)} name={c} size={22} />
                  <span className="font-medium text-sx-text text-sm">{chainFa(c)}</span>
                  <span className="text-xs text-sx-muted mr-auto" dir="ltr">{c}</span>
                </button>
              </li>
            ))}
            {custom && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onChange(custom);
                    setOpen(false);
                    setQ('');
                  }}
                  className="w-full rounded-md px-2 py-2 text-right text-sm text-sx-accent hover:bg-sx-raised"
                >
                  افزودن شبکه «<span dir="ltr">{custom}</span>»
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface SelectedAssetOption {
  symbol: string;
  chain: string;
  address?: string | null;
  logo?: string | null;
  assetKey?: string;
  balance?: number;
}

export function AssetPicker({
  label,
  value,
  chain,
  onChange,
  heldAssets = [],
  extraTokens = [],
}: {
  label: string;
  value: string;
  chain: string;
  onChange: (asset: SelectedAssetOption) => void;
  heldAssets?: HeldAssetBalance[];
  extraTokens?: { symbol: string; name?: string; logo?: string | null; address?: string | null; chain?: string }[];
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const options = useMemo(() => {
    const map = new Map<string, SelectedAssetOption & { desc: string }>();

    // 1. User's held assets first (so balances are easy to click)
    for (const h of heldAssets) {
      const k = `${h.asset.symbol.toLowerCase()}::${h.asset.chain.toLowerCase()}`;
      map.set(k, {
        symbol: h.asset.symbol,
        chain: h.asset.chain,
        address: h.asset.address,
        logo: tokenInfo(h.asset.symbol)?.logo ?? null,
        assetKey: h.assetKey,
        balance: h.amount,
        desc: `موجودی پرتفوی: ${formatNumber(h.amount, 4)} (${chainFa(h.asset.chain)})`,
      });
    }

    // 2. Market / extra contextual tokens
    for (const et of extraTokens) {
      if (!et.symbol.trim()) continue;
      const c = et.chain || chain || 'Ethereum';
      const k = `${et.symbol.toLowerCase()}::${c.toLowerCase()}`;
      if (!map.has(k)) {
        map.set(k, {
          symbol: et.symbol,
          chain: c,
          address: et.address ?? null,
          logo: et.logo ?? tokenInfo(et.symbol)?.logo ?? null,
          desc: et.name || 'دارایی بازار',
        });
      }
    }

    // 3. Chain tokens + all known tokens
    const chainList = chain ? tokensForChain(chain) : ALL_KNOWN_TOKENS;
    for (const t of [...chainList, ...ALL_KNOWN_TOKENS]) {
      const k = `${t.symbol.toLowerCase()}::${(chain || 'Ethereum').toLowerCase()}`;
      if (!map.has(k)) {
        map.set(k, {
          symbol: t.symbol,
          chain: chain || 'Ethereum',
          logo: t.logo,
          desc: t.name,
        });
      }
    }

    const s = q.trim().toLowerCase();
    const arr = [...map.values()];
    return s
      ? arr.filter((o) => o.symbol.toLowerCase().includes(s) || o.desc.toLowerCase().includes(s) || o.chain.toLowerCase().includes(s))
      : arr;
  }, [heldAssets, extraTokens, chain, q]);

  const selectedOpt = options.find((o) => o.symbol.toLowerCase() === value.trim().toLowerCase());
  const resolvedLogo = selectedOpt?.logo ?? tokenInfo(value)?.logo ?? null;
  const custom = q.trim() && !options.some((o) => o.symbol.toLowerCase() === q.trim().toLowerCase()) ? q.trim() : null;

  return (
    <div className="min-w-0 relative">
      <label htmlFor={id} className="text-xs text-sx-muted block mb-1.5 leading-snug">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-2 bg-sx-raised border border-sx-border hover:border-strong rounded-md px-3 text-right text-sx-text text-sm transition-colors"
      >
        {value ? (
          <span className="inline-flex items-center gap-2 min-w-0">
            <LogoWithNetwork icon={resolvedLogo} name={value} chain={selectedOpt?.chain || chain || 'Ethereum'} size={24} />
            <span dir="ltr" className="truncate font-medium">{value}</span>
          </span>
        ) : (
          <span className="text-sx-faint leading-snug">جست‌وجو و انتخاب توکن</span>
        )}
        <ChevronDown size={14} className="text-sx-muted shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-sx-border bg-sx-surface sx-pop p-2 flex flex-col gap-1">
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sx-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="جست‌وجوی نماد توکن..."
              dir="ltr"
              className="w-full pr-8 pl-2 h-9 text-sm"
            />
          </div>
          <ul role="listbox" className="max-h-60 overflow-y-auto flex flex-col">
            {options.map((o, idx) => (
              <li key={`${o.symbol}-${o.chain}-${idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors ${o.symbol.toLowerCase() === value.toLowerCase() ? 'bg-sx-accent/15' : ''}`}
                >
                  <LogoWithNetwork icon={o.logo} name={o.symbol} chain={o.chain} size={24} />
                  <div className="min-w-0 flex-1 flex flex-col">
                    <span className="font-medium text-sx-text text-sm" dir="ltr">{o.symbol}</span>
                    <span className="text-xs text-sx-muted truncate">{o.desc}</span>
                  </div>
                </button>
              </li>
            ))}
            {custom && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    onChange({ symbol: custom, chain: chain || 'Ethereum' });
                    setOpen(false);
                    setQ('');
                  }}
                  className="w-full rounded-md px-2 py-2 text-right text-sm text-sx-accent hover:bg-sx-raised"
                >
                  انتخاب نماد «<span dir="ltr">{custom}</span>»
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function LiveMarketPicker({
  label = 'انتخاب بازار از لیست زنده یا بازارهای موجود',
  selectedMarketName,
  chainFilter,
  protocolFilter,
  existingMarkets = [],
  onSelectLiveMarket,
  onSelectExistingMarket,
}: {
  label?: string;
  selectedMarketName: string;
  chainFilter?: string;
  protocolFilter?: string;
  existingMarkets?: CycleMarket[];
  onSelectLiveMarket: (m: OpportunityListing) => void;
  onSelectExistingMarket?: (m: CycleMarket) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [showExpired, setShowExpired] = useState(false);
  const { markets, loading } = useAllMarkets();

  const filteredExisting = useMemo(() => {
    const s = q.trim().toLowerCase();
    return existingMarkets.filter((m) => {
      if (chainFilter && m.chain.toLowerCase() !== chainFilter.toLowerCase()) return false;
      if (!s) return true;
      return m.name.toLowerCase().includes(s) || m.underlyingAsset.toLowerCase().includes(s) || m.chain.toLowerCase().includes(s);
    });
  }, [existingMarkets, chainFilter, q]);

  const filteredLive = useMemo(() => {
    const s = q.trim().toLowerCase();
    return markets
      .filter((m) => showExpired || !m.expired)
      .filter((m) => !chainFilter || m.chain.toLowerCase() === chainFilter.toLowerCase())
      .filter((m) => !protocolFilter || m.protocol.toLowerCase() === protocolFilter.toLowerCase())
      .filter((m) => !s || m.name.toLowerCase().includes(s) || (m.platform ?? '').toLowerCase().includes(s) || m.chain.toLowerCase().includes(s))
      .sort((a, b) => (b.liquidity ?? 0) - (a.liquidity ?? 0))
      .slice(0, 60);
  }, [markets, showExpired, chainFilter, protocolFilter, q]);

  return (
    <div className="min-w-0 relative">
      <label htmlFor={id} className="text-xs text-sx-muted block mb-1.5 leading-snug">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-2 bg-sx-raised border border-sx-border hover:border-strong rounded-md px-3 text-right text-sx-text text-sm transition-colors"
      >
        {selectedMarketName ? (
          <span dir="ltr" className="font-medium break-words text-left leading-snug">{selectedMarketName}</span>
        ) : (
          <span className="text-sx-faint leading-snug">جست‌وجو و انتخاب بازار (Pendle / Spectra / Exponent)</span>
        )}
        <ChevronDown size={14} className="text-sx-muted shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-sx-border bg-sx-surface sx-pop p-2.5 flex flex-col gap-2">
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sx-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="جست‌وجوی نام بازار، توکن یا شبکه..."
              className="w-full pr-8 pl-2 h-9 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-sx-muted">
            <input type="checkbox" checked={showExpired} onChange={(e) => setShowExpired(e.target.checked)} />
            نمایش بازارهای سررسیدشده
          </label>
          {loading && !markets.length && (
            <p className="text-xs text-sx-muted flex items-center gap-1.5 px-2 py-1">
              <Loader2 size={12} className="animate-spin" /> در حال دریافت بازارهای زنده...
            </p>
          )}
          <ul role="listbox" className="max-h-72 overflow-y-auto flex flex-col gap-1">
            {filteredExisting.length > 0 && onSelectExistingMarket && (
              <>
                <li className="text-[11px] text-sx-faint px-2 pt-1">بازارهای ثبت‌شده در پرتفوی</li>
                {filteredExisting.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectExistingMarket(m);
                        setOpen(false);
                        setQ('');
                      }}
                      className="w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors"
                    >
                      <LogoWithNetwork icon={m.icon} name={m.name} chain={m.chain} size={24} />
                      <div className="min-w-0 flex-1 flex flex-col">
                        <span className="font-medium text-sx-text text-sm truncate" dir="ltr">{m.name}</span>
                        <span className="text-xs text-sx-muted">
                          {chainFa(m.chain)} · سررسید {formatDate(m.maturityDate)}
                        </span>
                      </div>
                      <Chip tone={MARKET_STATUS_TONE[m.status]}>{MARKET_STATUS_FA[m.status]}</Chip>
                    </button>
                  </li>
                ))}
              </>
            )}
            <li className="text-[11px] text-sx-faint px-2 pt-1">بازارهای زنده پروتکل‌ها</li>
            {filteredLive.map((m) => (
              <li key={`${m.protocol}:${m.id}`}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectLiveMarket(m);
                    setOpen(false);
                    setQ('');
                  }}
                  className="w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors"
                >
                  <LogoWithNetwork icon={m.icon} name={m.name} chain={m.chain} size={24} />
                  <div className="min-w-0 flex-1 flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-sx-text text-sm truncate" dir="ltr">{m.name}</span>
                      {m.expired && <span className="text-[11px] text-sx-orange">سررسیدشده</span>}
                    </div>
                    <span className="text-xs text-sx-muted inline-flex items-center gap-1.5">
                      <TokenLogo src={protocolLogo(m.protocol)} name={protocols[m.protocol]?.name ?? m.protocol} size={14} />
                      <span dir="ltr">{protocols[m.protocol]?.name ?? m.protocol}</span> · {chainFa(m.chain)} · سررسید {formatDate(m.maturity)}
                    </span>
                  </div>
                  <span className="text-xs text-sx-accent shrink-0">
                    <Num>{formatPercent(m.impliedAPY, 1)}</Num>
                  </span>
                </button>
              </li>
            ))}
            {!filteredLive.length && !filteredExisting.length && !loading && (
              <li className="text-xs text-sx-muted text-center py-4">بازاری پیدا نشد.</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ExistingMarketPicker({
  label = 'انتخاب بازار',
  value,
  markets,
  onChange,
}: {
  label?: string;
  value: string;
  markets: CycleMarket[];
  onChange: (marketId: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const selected = markets.find((m) => m.id === value);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s
      ? markets.filter((m) => m.name.toLowerCase().includes(s) || m.chain.toLowerCase().includes(s) || m.underlyingAsset.toLowerCase().includes(s))
      : markets;
  }, [markets, q]);

  return (
    <div className="min-w-0 relative">
      <label htmlFor={id} className="text-xs text-sx-muted block mb-1.5 leading-snug">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-11 py-2 flex items-center justify-between gap-2 bg-sx-raised border border-sx-border hover:border-strong rounded-md px-3 text-right text-sx-text text-sm transition-colors"
      >
        {selected ? (
          <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
            <LogoWithNetwork icon={selected.icon} name={selected.name} chain={selected.chain} size={24} />
            <span dir="ltr" className="font-medium break-words">{selected.assetType} {selected.name}</span>
            <span className="text-xs text-sx-muted shrink-0">({chainFa(selected.chain)})</span>
          </span>
        ) : (
          <span className="text-sx-faint leading-snug">انتخاب بازار</span>
        )}
        <ChevronDown size={14} className="text-sx-muted shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-full min-w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-sx-border bg-sx-surface sx-pop p-2 flex flex-col gap-1">
          <div className="relative">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sx-muted" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="جست‌وجوی بازار..."
              className="w-full pr-8 pl-2 h-9 text-sm"
            />
          </div>
          <ul role="listbox" className="max-h-60 overflow-y-auto flex flex-col">
            {list.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(m.id);
                    setOpen(false);
                    setQ('');
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-md px-2 py-2 text-right hover:bg-sx-raised transition-colors ${m.id === value ? 'bg-sx-accent/15' : ''}`}
                >
                  <LogoWithNetwork icon={m.icon} name={m.name} chain={m.chain} size={24} />
                  <div className="min-w-0 flex-1 flex flex-col">
                    <span className="font-medium text-sx-text text-sm truncate" dir="ltr">{m.assetType} {m.name}</span>
                    <span className="text-xs text-sx-muted">{chainFa(m.chain)} · سررسید {formatDate(m.maturityDate)}</span>
                  </div>
                  <Chip tone={MARKET_STATUS_TONE[m.status]}>{MARKET_STATUS_FA[m.status]}</Chip>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
