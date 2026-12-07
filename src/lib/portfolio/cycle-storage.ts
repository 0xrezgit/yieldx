import type {
  CapitalCycleState,
  CycleMarket,
  CycleProject,
  FinancialEvent,
  FinancialEventType,
  InvestmentCycle,
  MarketStatus,
  PointsSeason,
} from '../../types/cycle';

export const emptyCycleState = (): CapitalCycleState => ({
  projects: [],
  markets: [],
  cycles: [],
  events: [],
  pointsSeasons: [],
  manualAssetPrices: {},
  valuationSnapshots: [],
});

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function normalizeCycleState(raw: unknown): CapitalCycleState {
  if (!isObj(raw)) return emptyCycleState();
  const projects = Array.isArray(raw.projects)
    ? raw.projects.filter((p): p is CycleProject => isObj(p) && isStr(p.id) && isStr(p.name))
    : [];
  const markets = Array.isArray(raw.markets)
    ? raw.markets.filter((m): m is CycleMarket => isObj(m) && isStr(m.id) && isStr(m.projectId) && isStr(m.name))
    : [];
  const cycles = Array.isArray(raw.cycles)
    ? raw.cycles.filter((c): c is InvestmentCycle => isObj(c) && isStr(c.id) && isStr(c.name))
    : [];
  const events = Array.isArray(raw.events)
    ? raw.events.filter((e): e is FinancialEvent => isObj(e) && isStr(e.id) && isStr(e.type) && isStr(e.at))
    : [];
  const pointsSeasons = Array.isArray(raw.pointsSeasons)
    ? raw.pointsSeasons.filter((s): s is PointsSeason => isObj(s) && isStr(s.id) && isStr(s.projectId) && isStr(s.seasonName) && isNum(s.pointsAmount))
    : [];
  const manualAssetPrices = isObj(raw.manualAssetPrices) ? (raw.manualAssetPrices as CapitalCycleState['manualAssetPrices']) : {};
  const valuationSnapshots = Array.isArray(raw.valuationSnapshots) ? (raw.valuationSnapshots as CapitalCycleState['valuationSnapshots']) : [];
  return { projects, markets, cycles, events, pointsSeasons, manualAssetPrices, valuationSnapshots };
}

export function mergeCycleState(current: CapitalCycleState, imported?: CapitalCycleState): CapitalCycleState {
  if (!imported) return current;
  const mergeById = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) map.set(x.id, x);
    return [...map.values()];
  };
  return {
    projects: mergeById(current.projects, imported.projects),
    markets: mergeById(current.markets, imported.markets),
    cycles: mergeById(current.cycles, imported.cycles),
    events: mergeById(current.events, imported.events),
    pointsSeasons: mergeById(current.pointsSeasons, imported.pointsSeasons),
    manualAssetPrices: { ...current.manualAssetPrices, ...imported.manualAssetPrices },
    valuationSnapshots: mergeById(current.valuationSnapshots, imported.valuationSnapshots),
  };
}

// ─── Persian Labels ───────────────────────────────────────────────────────────

export const MARKET_STATUS_FA: Record<MarketStatus, string> = {
  active: 'فعال',
  expired: 'منقضی‌شده',
  claim_pending: 'در انتظار دریافت پاداش',
  partially_claimed: 'دریافت بخشی از پاداش',
  claimed: 'پاداش دریافت‌شده',
  settled: 'تسویه‌شده',
  closed: 'بسته‌شده',
};

export const MARKET_STATUS_TONE: Record<MarketStatus, 'accent' | 'warning' | 'info' | 'success' | 'muted'> = {
  active: 'accent',
  expired: 'warning',
  claim_pending: 'warning',
  partially_claimed: 'info',
  claimed: 'success',
  settled: 'success',
  closed: 'muted',
};

export const CYCLE_EVENT_FA: Record<FinancialEventType, string> = {
  external_deposit: 'واریز سرمایه جدید',
  buy_yt: 'خرید پوزیشن / YT',
  rebuy_yt: 'خرید مجدد YT',
  sell_position: 'فروش پوزیشن',
  maturity_reached: 'رسیدن به سررسید',
  settlement: 'ثبت تسویه',
  claim_reward: 'دریافت پاداش (Claim)',
  hold_reward: 'نگهداری پاداش',
  convert_asset: 'تبدیل دارایی',
  sell_asset: 'فروش دارایی',
  receive_asset: 'دریافت دارایی مستقل',
  internal_transfer: 'انتقال داخلی بین چرخه/پروژه',
  cross_chain_transfer: 'انتقال بین شبکه‌ها',
  pay_fee: 'پرداخت کارمزد / Gas',
  reinvest_market: 'ورود به بازار جدید با دارایی قبلی',
  external_withdrawal: 'برداشت سرمایه از پرتفوی',
  reversal_adjustment: 'اصلاح / برگشت تراکنش',
};

export const LOT_ORIGIN_FA: Record<'external_deposit' | 'claim' | 'conversion' | 'transfer' | 'sale' | 'unallocated', string> = {
  external_deposit: 'واریز سرمایه جدید',
  claim: 'پاداش Claim شده',
  conversion: 'تبدیل دارایی',
  transfer: 'انتقال داخلی / بین‌شبکه‌ای',
  sale: 'فروش / تسویه پوزیشن',
  unallocated: 'موجودی مستقل (منشأ نامشخص)',
};
