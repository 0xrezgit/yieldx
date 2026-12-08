import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { CycleWorkspace } from '../../src/components/portfolio/CycleWorkspace';
import { CycleOperationForm } from '../../src/components/portfolio/CycleForms';
import type { CapitalCycleState } from '../../src/types/cycle';

const sampleState: CapitalCycleState = {
  projects: [{ id: 'p1', name: 'Ethena', protocol: 'Pendle', description: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }],
  markets: [
    {
      id: 'm1',
      projectId: 'p1',
      name: 'YT-sUSDe',
      tokenName: 'YT-sUSDe',
      assetType: 'YT',
      underlyingAsset: 'USDe',
      chain: 'Ethereum',
      startDate: '2026-01-01T00:00:00.000Z',
      maturityDate: '2026-06-01T00:00:00.000Z',
      status: 'active',
      manualPriceUsd: 0.05,
      notes: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  cycles: [{ id: 'c1', name: 'چرخه اول', description: '', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }],
  events: [
    {
      id: 'e1',
      at: '2026-01-02T00:00:00.000Z',
      type: 'buy_yt',
      cycleId: 'c1',
      projectId: 'p1',
      marketId: 'm1',
      marketUnits: 1000,
      fromAsset: { symbol: 'USDC', chain: 'Ethereum' },
      fromAmount: 50,
      usdValueAtTime: 50,
      pricingStatus: 'manual',
      fees: [],
      note: '',
    },
  ],
  pointsSeasons: [],
  manualAssetPrices: {},
  valuationSnapshots: [],
};

describe('CycleWorkspace UI', () => {
  it('renders in Persian with Persian digits and no $ sign', () => {
    const html = renderToString(<CycleWorkspace cycleData={sampleState} saveCycleData={() => {}} />);
    const visible = html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ');
    expect(visible).toContain('چرخه سرمایه، بازارهای YT، پاداش‌ها و دارایی‌ها');
    expect(visible).toContain('دلار');
    expect(visible).not.toContain('$');
    expect(visible.match(/[0-9]/g)).toBeNull();
  });

  it('renders CycleOperationForm cleanly', () => {
    const html = renderToString(<CycleOperationForm state={sampleState} heldAssets={[]} onSaveState={() => {}} />);
    expect(html).toContain('دسته عملیات');
    expect(html).toContain('منبع تأمین سرمایه');
    expect(html).toContain('لوپ نقد');
    expect(html).toContain('پیش‌نمایش جریان نقد و اثر بر سرمایه');
    expect(html).toContain('ثبت و به‌روزرسانی چرخه');
  });
});
