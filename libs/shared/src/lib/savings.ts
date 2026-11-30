import { ProjectStatus, SavingsApprovalStage } from './enums.js';
import type {
  DashboardSavings,
  GroupSavings,
  NamedRef,
  Project,
  SavingsCalculation,
  SavingsFigures,
  SavingsTotals,
} from './models.js';

const MONTHS_PER_YEAR = 12;

/** Rounds to 2 decimals; `+ 0` turns a negative zero into 0. */
const round2 = (value: number): number => Math.round(value * 100) / 100 + 0;

/** Returns null unless both the manual and the system hours are set. */
export function computeSavings(f: SavingsFigures): SavingsCalculation | null {
  const { manualHoursPerMonth: manual, systemHoursPerMonth: system } = f;
  if (manual === null || system === null) return null;

  const savedHoursPerMonth = round2(manual - system);
  const base = {
    savedHoursPerMonth,
    savedHoursPerYear: round2(savedHoursPerMonth * MONTHS_PER_YEAR),
    savedHoursPercent: manual === 0 ? null : Math.round((savedHoursPerMonth / manual) * 100),
  };

  if (f.costPerHour === null) {
    return {
      ...base,
      costBeforePerMonth: null,
      costAfterPerMonth: null,
      savedCostPerMonth: null,
      savedCostPerYear: null,
      savedCostPercent: null,
    };
  }

  const costBeforePerMonth = round2(manual * f.costPerHour);
  const costAfterPerMonth = round2(system * f.costPerHour + (f.systemCostPerMonth ?? 0));
  const savedCostPerMonth = round2(costBeforePerMonth - costAfterPerMonth);
  return {
    ...base,
    costBeforePerMonth,
    costAfterPerMonth,
    savedCostPerMonth,
    savedCostPerYear: round2(savedCostPerMonth * MONTHS_PER_YEAR),
    savedCostPercent:
      costBeforePerMonth === 0 ? null : Math.round((savedCostPerMonth / costBeforePerMonth) * 100),
  };
}

const emptyTotals = (): SavingsTotals => ({
  projects: 0,
  savedHoursPerMonth: 0,
  savedCostPerMonth: 0,
  savedCostPerYear: 0,
});

function addToTotals(totals: SavingsTotals, calc: SavingsCalculation): void {
  totals.projects += 1;
  totals.savedHoursPerMonth = round2(totals.savedHoursPerMonth + calc.savedHoursPerMonth);
  totals.savedCostPerMonth = round2(totals.savedCostPerMonth + (calc.savedCostPerMonth ?? 0));
  totals.savedCostPerYear = round2(totals.savedCostPerYear + (calc.savedCostPerYear ?? 0));
}

/** Sums savings per approval bucket. Cancelled projects and projects without a calculation count nowhere. */
export function summarizeSavings(
  projects: Pick<Project, 'status' | 'savings'>[],
): Omit<DashboardSavings, 'waitingForMe' | 'byDepartment' | 'byBrand'> {
  const result = {
    approvedAchieved: emptyTotals(),
    approvedExpected: emptyTotals(),
    waiting: emptyTotals(),
    notSent: emptyTotals(),
  };

  for (const { status, savings } of projects) {
    if (status === ProjectStatus.Cancelled || !savings?.calc) continue;

    let bucket: SavingsTotals;
    if (savings.stage === SavingsApprovalStage.Approved) {
      bucket = status === ProjectStatus.Completed ? result.approvedAchieved : result.approvedExpected;
    } else if (savings.stage === SavingsApprovalStage.NotSent) {
      bucket = result.notSent;
    } else {
      bucket = result.waiting;
    }
    addToTotals(bucket, savings.calc);
  }
  return result;
}

/**
 * Sums yearly cost savings per group (department or brand). A project counts in full for each
 * group it belongs to, and in the `noneLabel` row when it has none. Only Approved (approved) and
 * waiting (in approval) projects count; cancelled, not-sent and calc-less ones count nowhere.
 */
export function summarizeSavingsByGroup<P extends Pick<Project, 'status' | 'savings'>>(
  projects: P[],
  groupsOf: (project: P) => NamedRef[],
  noneLabel: string,
): GroupSavings[] {
  const rows = new Map<number | null, GroupSavings>();

  for (const project of projects) {
    const { status, savings } = project;
    if (status === ProjectStatus.Cancelled || !savings?.calc) continue;
    if (savings.stage === SavingsApprovalStage.NotSent) continue;
    const approved = savings.stage === SavingsApprovalStage.Approved;
    const cost = savings.calc.savedCostPerYear ?? 0;

    const distinct = [...new Map(groupsOf(project).map((g) => [g.id, g])).values()];
    const targets: { key: number | null; name: string }[] =
      distinct.length > 0
        ? distinct.map((g) => ({ key: g.id, name: g.name }))
        : [{ key: null, name: noneLabel }];
    for (const { key, name } of targets) {
      let row = rows.get(key);
      if (!row) {
        row = { id: key, name, projects: 0, approvedPerYear: 0, inApprovalPerYear: 0 };
        rows.set(key, row);
      }
      row.projects += 1;
      if (approved) row.approvedPerYear = round2(row.approvedPerYear + cost);
      else row.inApprovalPerYear = round2(row.inApprovalPerYear + cost);
    }
  }

  return [...rows.values()].sort((a, b) => {
    if ((a.id === null) !== (b.id === null)) return a.id === null ? 1 : -1;
    return b.approvedPerYear - a.approvedPerYear || a.name.localeCompare(b.name);
  });
}

const usdWhole = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** `$60,000` for whole amounts, `$1,234.50` otherwise. */
export function formatUsd(value: number): string {
  return (Number.isInteger(value) ? usdWhole : usdCents).format(value + 0);
}
