import { describe, expect, it } from 'vitest';
import {
  buildPackBreakdown,
  calculateLandedCost,
  convertToBase,
  defaultFxDirection,
} from '../src/shared/costing';
import { computeFifoReplay } from '../src/worker/services/fifo';

describe('Landed Cost & FX Engine', () => {
  it('computes per-unit INR -> SGD landed cost accurately (bulk kg scenario)', () => {
    const res = calculateLandedCost({
      qty: 25,
      currency: 'INR',
      baseCurrency: 'SGD',
      unitCostOrig: 2850,
      originCost1Val: 6,
      originCost1Mode: 'per_unit',
      originCost2Val: 355.5,
      originCost2Mode: 'per_unit',
      fxRate: 75,
      fxDirection: 'divide',
      localCostVal: 0.6,
      localCostMode: 'per_unit',
    });

    expect(res.totalOrig).toBe(80287.5);
    expect(res.baseCost).toBe(1070.5);
    expect(res.localCostTotalBase).toBe(15);
    expect(res.landedTotalBase).toBe(1085.5);
    expect(res.landedCostPerUnit).toBe(43.42);
  });

  it('computes flat-total logistics INR -> SGD landed cost accurately (apparel piece scenario)', () => {
    const res = calculateLandedCost({
      qty: 20,
      currency: 'INR',
      baseCurrency: 'SGD',
      unitCostOrig: 650,
      originCost1Val: 400,
      originCost1Mode: 'flat',
      originCost2Val: 2200,
      originCost2Mode: 'flat',
      fxRate: 75,
      fxDirection: 'divide',
      localCostVal: 18,
      localCostMode: 'flat',
    });

    expect(res.totalOrig).toBe(15600);
    expect(res.baseCost).toBe(208);
    expect(res.localCostTotalBase).toBe(18);
    expect(res.landedTotalBase).toBe(226);
    expect(res.landedCostPerUnit).toBe(11.3);
  });

  it('handles USD multiply and same-currency SGD identity conversions', () => {
    expect(defaultFxDirection('INR', 'SGD')).toBe('divide');
    expect(defaultFxDirection('USD', 'SGD')).toBe('multiply');
    expect(convertToBase(100, 'USD', 'SGD', 1.34, 'multiply')).toBe(134);
    expect(convertToBase(250, 'SGD', 'SGD', 1, 'multiply')).toBe(250);
  });

  it('adapts pack/bundle pricing to kg vs piece units', () => {
    const kgPacks = buildPackBreakdown('kg', 40, 60);
    expect(kgPacks[0]).toMatchObject({ label: '100 g', price: 6, profit: 2 });
    expect(kgPacks[2]).toMatchObject({ label: '250 g', price: 15, profit: 5 });

    const pcBundles = buildPackBreakdown('piece', 11.3, 24);
    expect(pcBundles[0]).toMatchObject({ label: '1 piece', price: 24, profit: 12.7 });
    expect(pcBundles[3]).toMatchObject({ label: '10 pieces', price: 240, profit: 127 });
  });
});

describe('Deterministic FIFO Costing Engine', () => {
  it('allocates single-batch and multi-batch split sales accurately', () => {
    const purchases = [
      { id: 1, qty: 10, landed_cost_per_unit: 40 },
      { id: 2, qty: 20, landed_cost_per_unit: 50 },
    ];
    const sales = [
      { id: 101, qty: 6, net_billed_base: 330 }, // 6 from batch 1 @ 40 = 240 COGS, +90 profit
      { id: 102, qty: 10, net_billed_base: 580 }, // 4 from batch 1 (@40=160) + 6 from batch 2 (@50=300) = 460 COGS, +120 profit
    ];

    const replay = computeFifoReplay(purchases, sales);

    expect(replay.purchaseUpdates).toEqual([
      { id: 1, remaining_qty: 0, status: 'depleted' },
      { id: 2, remaining_qty: 14, status: 'open' },
    ]);

    expect(replay.saleUpdates).toEqual([
      { id: 101, cogs_base: 240, gross_profit_base: 90, unallocated_qty: 0 },
      { id: 102, cogs_base: 460, gross_profit_base: 120, unallocated_qty: 0 },
    ]);

    expect(replay.allocations).toHaveLength(3);
    expect(replay.allocations[1]).toMatchObject({ sale_id: 102, purchase_id: 1, qty: 4, cost_base: 160 });
    expect(replay.allocations[2]).toMatchObject({ sale_id: 102, purchase_id: 2, qty: 6, cost_base: 300 });
  });

  it('flags temporary stock shortfall and heals when purchase batch arrives', () => {
    const sales = [{ id: 201, qty: 5, net_billed_base: 300 }];

    // Before purchase entered
    const before = computeFifoReplay([], sales);
    expect(before.saleUpdates[0]).toEqual({
      id: 201,
      cogs_base: 0,
      gross_profit_base: 300,
      unallocated_qty: 5,
    });

    // After purchase batch entered
    const after = computeFifoReplay([{ id: 10, qty: 8, landed_cost_per_unit: 42 }], sales);
    expect(after.saleUpdates[0]).toEqual({
      id: 201,
      cogs_base: 210,
      gross_profit_base: 90,
      unallocated_qty: 0,
    });
    expect(after.purchaseUpdates[0]).toEqual({ id: 10, remaining_qty: 3, status: 'open' });
  });
});
