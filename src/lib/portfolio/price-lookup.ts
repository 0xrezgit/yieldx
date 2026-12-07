import type { ProtocolId } from '../../types/protocol';
import { fetchCoinPrices, fetchMarket, fetchPrices } from '../data/market-data';
import { coinId } from '../../hooks/useCoinPrice';
import { tokenInfo } from './tokens';

export interface RewardPriceLookupInput {
  symbol: string;
  chain: string;
  address?: string | null;
  atMs?: number;
  marketProtocol?: ProtocolId | string | null;
  marketId?: string | null;
}

export interface RewardPriceResult {
  priceUsd: number | null;
  source: 'market' | 'historical' | 'unpriced';
  sourceLabel: string;
  updatedAt: string | null;
  valid: boolean;
}

const KNOWN_PROTOCOLS = new Set(['pendle', 'spectra', 'exponent', 'yield-basis']);

/**
 * Resolves the USD price of a claimed or held reward asset in strict priority:
 * 1. Protocol / Pendle Market API (underlyingPrice ONLY — never ytPrice/ptPrice) when symbol or address matches.
 * 2. DEX / DefiLlama contract-address price on the specific chain (at Claim time or current).
 * 3. Listed CoinGecko/DefiLlama token price by symbol.
 * 4. Unpriced (returns null, never 0, so the UI asks for manual entry).
 */
export async function lookupRewardPrice(
  input: RewardPriceLookupInput,
  signal?: AbortSignal,
): Promise<RewardPriceResult> {
  const sym = input.symbol.trim();
  const addr = input.address?.trim() || null;

  // 1. Protocol Market API (only when recent / live and symbol or address matches the underlying asset, NEVER YT!)
  const isLiveWindow = input.atMs === undefined || Math.abs(Date.now() - input.atMs) <= 6 * 60 * 60_000;
  if (
    isLiveWindow &&
    input.marketProtocol &&
    input.marketId &&
    KNOWN_PROTOCOLS.has(String(input.marketProtocol))
  ) {
    try {
      const { market } = await fetchMarket(input.marketProtocol as ProtocolId, input.marketId, 0, signal);
      const underlyingSym = (market.assetSymbol || market.asset?.symbol || '').trim().toLowerCase();
      const underlyingAddr = market.asset?.address?.trim().toLowerCase() || null;
      const matchesAddr = !!addr && !!underlyingAddr && addr.toLowerCase() === underlyingAddr;
      const matchesSym = !!sym && !!underlyingSym && sym.toLowerCase() === underlyingSym && market.chain.toLowerCase() === input.chain.trim().toLowerCase();
      if ((matchesAddr || matchesSym) && market.underlyingPrice !== null && Number.isFinite(market.underlyingPrice) && market.underlyingPrice > 0) {
        return {
          priceUsd: market.underlyingPrice,
          source: 'market',
          sourceLabel: `${market.protocol.toUpperCase()} API (دارایی پایه)`,
          updatedAt: market.fetchedAt || new Date().toISOString(),
          valid: true,
        };
      }
    } catch {
      // Fall through to DEX / DefiLlama lookup
    }
  }

  // 2. DEX / Contract address lookup on the specific network
  const cid = coinId(input.chain, addr);
  if (cid) {
    try {
      const prices = await fetchCoinPrices([cid], input.atMs, signal);
      const found = prices[cid];
      if (found && Number.isFinite(found.usd) && found.usd > 0) {
        return {
          priceUsd: found.usd,
          source: input.atMs ? 'historical' : 'market',
          sourceLabel: input.atMs ? 'DEX / DefiLlama (تاریخی با آدرس قرارداد)' : 'DEX / DefiLlama (لحظه‌ای با آدرس قرارداد)',
          updatedAt: found.at,
          valid: true,
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Listed token lookup via DefiLlama / CoinGecko ID
  const known = tokenInfo(sym);
  if (known?.coingeckoId) {
    try {
      const prices = await fetchPrices([known.symbol], input.atMs, signal);
      const found = prices[known.symbol];
      if (found && Number.isFinite(found.usd) && found.usd > 0) {
        return {
          priceUsd: found.usd,
          source: input.atMs ? 'historical' : 'market',
          sourceLabel: input.atMs ? 'قیمت تاریخی بازار (DefiLlama)' : 'قیمت لحظه‌ای بازار (DefiLlama)',
          updatedAt: found.at,
          valid: true,
        };
      }
    } catch {
      // Fall through
    }
  }

  return {
    priceUsd: null,
    source: 'unpriced',
    sourceLabel: 'قیمت‌گذاری نامشخص — نیازمند ورود دستی',
    updatedAt: null,
    valid: false,
  };
}
