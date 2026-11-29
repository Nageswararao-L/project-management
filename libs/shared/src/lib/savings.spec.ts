import { describe, expect, it } from 'vitest';
import { ProjectStatus, SavingsApprovalStage } from './enums.js';
import type { ProjectSavingsInfo, SavingsFigures } from './models.js';
import { computeSavings, formatUsd, summarizeSavings } from './savings.js';

const figures = (over: Partial<SavingsFigures> = {}): SavingsFigures => ({
  manualHoursPerMonth: 120,
  systemHoursPerMonth: 20,
  costPerHour: 500,
  systemCostPerMonth: null,
  ...over,
});

describe('computeSavings', () => {
  it('computes hours and cost savings', () => {
    expect(computeSavings(figures())).toEqual({
      savedHoursPerMonth: 100,
      savedHoursPerYear: 1200,
      savedHoursPercent: 83,
      costBeforePerMonth: 60000,
      costAfterPerMonth: 10000,
      savedCostPerMonth: 50000,
      savedCostPerYear: 600000,
      savedCostPercent: 83,
    });
  });

  it('adds the system cost per month to the cost after', () => {
    const calc = computeSavings(figures({ systemCostPerMonth: 1000 }));
    expect(calc?.costAfterPerMonth).toBe(11000);
    expect(calc?.savedCostPerMonth).toBe(49000);
  });

  it('reports negative savings when the system takes longer', () => {
    const calc = computeSavings(
      figures({ manualHoursPerMonth: 10, systemHoursPerMonth: 20, costPerHour: 50 }),
    );
    expect(calc?.savedHoursPerMonth).toBe(-10);
    expect(calc?.savedHoursPercent).toBe(-100);
    expect(calc?.savedCostPerMonth).toBe(-500);
  });

  it('leaves cost fields null without a cost per hour', () => {
    expect(computeSavings(figures({ costPerHour: null }))).toEqual({
      savedHoursPerMonth: 100,
      savedHoursPerYear: 1200,
      savedHoursPercent: 83,
      costBeforePerMonth: null,
      costAfterPerMonth: null,
      savedCostPerMonth: null,
      savedCostPerYear: null,
      savedCostPercent: null,
    });
  });

  it('has no hours percent when manual hours are 0', () => {
    const calc = computeSavings(figures({ manualHoursPerMonth: 0, systemHoursPerMonth: 0 }));
    expect(calc?.savedHoursPercent).toBeNull();
    expect(calc?.savedCostPercent).toBeNull();
  });

  it('returns null unless both hours are set', () => {
    expect(computeSavings(figures({ systemHoursPerMonth: null }))).toBeNull();
    expect(computeSavings(figures({ manualHoursPerMonth: null }))).toBeNull();
  });

  it('rounds hours to 2 decimals', () => {
    const calc = computeSavings({
      manualHoursPerMonth: 10.1,
      systemHoursPerMonth: 10,
      costPerHour: null,
      systemCostPerMonth: null,
    });
    expect(calc?.savedHoursPerMonth).toBe(0.1);
    expect(calc?.savedHoursPerYear).toBe(1.2);
  });

  it('rounds money to cents', () => {
    const calc = computeSavings(
      figures({ manualHoursPerMonth: 1, systemHoursPerMonth: 0, costPerHour: 33.333 }),
    );
    expect(calc?.costBeforePerMonth).toBe(33.33);
  });
});

describe('summarizeSavings', () => {
  const info = (
    stage: SavingsApprovalStage,
    over: Partial<ProjectSavingsInfo> = {},
  ): ProjectSavingsInfo => ({
    ...figures(),
    stage,
    sentById: null,
    sentAt: null,
    hasHistory: false,
    calc: computeSavings(figures()),
    ...over,
  });
  const bucket = { projects: 1, savedHoursPerMonth: 100, savedCostPerMonth: 50000, savedCostPerYear: 600000 };
  const empty = { projects: 0, savedHoursPerMonth: 0, savedCostPerMonth: 0, savedCostPerYear: 0 };

  it('puts each project in its bucket', () => {
    const result = summarizeSavings([
      { status: ProjectStatus.Completed, savings: info(SavingsApprovalStage.Approved) },
      { status: ProjectStatus.InProgress, savings: info(SavingsApprovalStage.Approved) },
      { status: ProjectStatus.InProgress, savings: info(SavingsApprovalStage.WaitingFinance) },
      { status: ProjectStatus.InProgress, savings: info(SavingsApprovalStage.NotSent) },
    ]);
    expect(result).toEqual({
      approvedAchieved: bucket,
      approvedExpected: bucket,
      waiting: bucket,
      notSent: bucket,
    });
  });

  it('ignores cancelled projects and projects without a calculation', () => {
    const result = summarizeSavings([
      { status: ProjectStatus.Cancelled, savings: info(SavingsApprovalStage.Approved) },
      { status: ProjectStatus.InProgress, savings: info(SavingsApprovalStage.NotSent, { calc: null }) },
      { status: ProjectStatus.InProgress },
    ]);
    expect(result).toEqual({
      approvedAchieved: empty,
      approvedExpected: empty,
      waiting: empty,
      notSent: empty,
    });
  });

  it('adds hours but no cost for a project without a cost per hour', () => {
    const noCost = info(SavingsApprovalStage.NotSent, {
      calc: computeSavings(figures({ costPerHour: null })),
    });
    const result = summarizeSavings([{ status: ProjectStatus.InProgress, savings: noCost }]);
    expect(result.notSent).toEqual({
      projects: 1,
      savedHoursPerMonth: 100,
      savedCostPerMonth: 0,
      savedCostPerYear: 0,
    });
  });
});

describe('formatUsd', () => {
  it('formats whole amounts without cents', () => {
    expect(formatUsd(60000)).toBe('$60,000');
    expect(formatUsd(-500)).toBe('-$500');
  });

  it('never shows a negative zero', () => {
    expect(formatUsd(-0)).toBe('$0');
  });

  it('shows cents for fractional amounts', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50');
  });
});
