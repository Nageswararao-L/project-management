import { describe, expect, it } from 'vitest';
import { ProjectStatus, SavingsApprovalStage } from './enums.js';
import type { NamedRef, Project } from './models.js';
import { summarizeSavingsByGroup } from './savings.js';

interface Fixture extends Pick<Project, 'status' | 'savings'> {
  groups: NamedRef[];
}

const adidas: NamedRef = { id: 1, name: 'Adidas' };
const target: NamedRef = { id: 2, name: 'Target' };
const underArmour: NamedRef = { id: 3, name: 'Under Armour' };

const project = (
  stage: SavingsApprovalStage,
  savedCostPerYear: number | null,
  groups: NamedRef[],
  over: { status?: ProjectStatus; noCalc?: boolean } = {},
): Fixture => ({
  status: over.status ?? ProjectStatus.Active,
  groups,
  savings: {
    stage,
    sentById: null,
    sentAt: null,
    hasHistory: false,
    manualHoursPerMonth: 10,
    systemHoursPerMonth: 5,
    costPerHour: 10,
    systemCostPerMonth: null,
    calc: over.noCalc
      ? null
      : {
          savedHoursPerMonth: 5,
          savedHoursPerYear: 60,
          savedHoursPercent: 50,
          costBeforePerMonth: null,
          costAfterPerMonth: null,
          savedCostPerMonth: null,
          savedCostPerYear,
          savedCostPercent: null,
        },
  },
});

const run = (projects: Fixture[]) => summarizeSavingsByGroup(projects, (p) => p.groups, 'No brand');

describe('summarizeSavingsByGroup', () => {
  it('counts an approved project in full for each of its groups', () => {
    const rows = run([project(SavingsApprovalStage.Approved, 12000, [adidas, target, underArmour])]);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({ projects: 1, approvedPerYear: 12000, inApprovalPerYear: 0 });
    }
  });

  it('counts a project once per distinct group', () => {
    const rows = run([project(SavingsApprovalStage.Approved, 12000, [adidas, adidas])]);
    expect(rows).toEqual([
      { id: 1, name: 'Adidas', projects: 1, approvedPerYear: 12000, inApprovalPerYear: 0 },
    ]);
  });

  it('adds waiting projects to inApprovalPerYear', () => {
    const rows = run([
      project(SavingsApprovalStage.Approved, 12000, [adidas]),
      project(SavingsApprovalStage.WaitingFinance, 6000, [adidas]),
    ]);
    expect(rows).toEqual([
      { id: 1, name: 'Adidas', projects: 2, approvedPerYear: 12000, inApprovalPerYear: 6000 },
    ]);
  });

  it('ignores not sent, cancelled and calc-less projects', () => {
    const rows = run([
      project(SavingsApprovalStage.NotSent, 5000, [adidas]),
      project(SavingsApprovalStage.Approved, 5000, [target], { status: ProjectStatus.Cancelled }),
      project(SavingsApprovalStage.Approved, 5000, [underArmour], { noCalc: true }),
    ]);
    expect(rows).toEqual([]);
  });

  it('puts projects without groups in a none row', () => {
    const rows = run([project(SavingsApprovalStage.Approved, 700, [])]);
    expect(rows).toEqual([
      { id: null, name: 'No brand', projects: 1, approvedPerYear: 700, inApprovalPerYear: 0 },
    ]);
  });

  it('counts a null cost in projects and adds 0', () => {
    const rows = run([project(SavingsApprovalStage.Approved, null, [adidas])]);
    expect(rows).toEqual([
      { id: 1, name: 'Adidas', projects: 1, approvedPerYear: 0, inApprovalPerYear: 0 },
    ]);
  });

  it('sorts by approved desc, then name, with the none row last', () => {
    const rows = run([
      project(SavingsApprovalStage.Approved, 99999, []),
      project(SavingsApprovalStage.Approved, 100, [target]),
      project(SavingsApprovalStage.Approved, 100, [adidas]),
      project(SavingsApprovalStage.Approved, 500, [underArmour]),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Under Armour', 'Adidas', 'Target', 'No brand']);
  });

  it('rounds money to cents', () => {
    const rows = run([
      project(SavingsApprovalStage.Approved, 0.1, [adidas]),
      project(SavingsApprovalStage.Approved, 0.2, [adidas]),
    ]);
    expect(rows[0].approvedPerYear).toBe(0.3);
  });
});
