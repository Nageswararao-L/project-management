import { describe, expect, it } from 'vitest';
import { SavingsApprovalStage as S, UserRole as R } from './enums.js';
import {
  approvalStep,
  changedSavingsFigures,
  savingsFiguresEqual,
  stageAfterApproval,
  whyCannotDecide,
  whyCannotDeleteProject,
  whyCannotSend,
  type ApprovalSubject,
} from './approval.js';
import type { SavingsFigures } from './models.js';

const project = (
  over: Partial<ApprovalSubject['savings']> = {},
  managerId: number | null = 10,
): ApprovalSubject => ({
  managerId,
  savings: {
    stage: S.NotSent,
    sentById: 1,
    manualHoursPerMonth: 120,
    systemHoursPerMonth: 20,
    costPerHour: 500,
    ...over,
  },
});

const FORBIDDEN_SEND = 'Only the project lead or an Admin can send savings for approval.';

describe('whyCannotSend', () => {
  it('allows the lead Manager', () => {
    expect(whyCannotSend({ id: 10, role: R.Manager }, project())).toBeNull();
  });
  it('refuses a Manager who is not the lead', () => {
    expect(whyCannotSend({ id: 11, role: R.Manager }, project())).toEqual({
      kind: 'forbidden',
      message: FORBIDDEN_SEND,
    });
  });
  it('allows an Admin who is not the lead', () => {
    expect(whyCannotSend({ id: 99, role: R.Admin }, project())).toBeNull();
  });
  it.each([R.User, R.FinanceManager, R.Ceo])('refuses a lead who is %s', (role) => {
    expect(whyCannotSend({ id: 10, role }, project())).toMatchObject({ kind: 'forbidden' });
  });
  it('refuses when not in NOT_SENT', () => {
    expect(
      whyCannotSend({ id: 10, role: R.Manager }, project({ stage: S.WaitingFinance })),
    ).toEqual({
      kind: 'invalid',
      message: 'These savings are already waiting for approval or approved.',
    });
  });
  it('checks the person before the stage', () => {
    expect(
      whyCannotSend({ id: 11, role: R.Manager }, project({ stage: S.Approved })),
    ).toMatchObject({ kind: 'forbidden' });
  });
  it('refuses a missing figure', () => {
    expect(
      whyCannotSend({ id: 10, role: R.Manager }, project({ costPerHour: null })),
    ).toEqual({
      kind: 'invalid',
      message: 'Fill in manual hours, system hours and cost per hour before sending.',
    });
    expect(
      whyCannotSend({ id: 10, role: R.Manager }, project({ systemHoursPerMonth: null })),
    ).toMatchObject({ kind: 'invalid' });
  });
  it('treats 0 as a value', () => {
    expect(
      whyCannotSend({ id: 10, role: R.Manager }, project({ manualHoursPerMonth: 0 })),
    ).toBeNull();
  });
});

describe('whyCannotDecide', () => {
  it.each([S.NotSent, S.Approved])('refuses at stage %s', (stage) => {
    expect(whyCannotDecide({ id: 5, role: R.Admin }, project({ stage }))).toEqual({
      kind: 'invalid',
      message: 'These savings are not waiting for approval.',
    });
  });

  describe('step 1', () => {
    const p = (sentById: number | null = 1) => project({ stage: S.WaitingManager, sentById });
    it('allows another Manager', () => {
      expect(whyCannotDecide({ id: 2, role: R.Manager }, p())).toBeNull();
    });
    it('refuses the sender', () => {
      expect(whyCannotDecide({ id: 1, role: R.Manager }, p())).toEqual({
        kind: 'forbidden',
        message: 'You sent these savings, so another Manager must approve step 1.',
      });
    });
    it('allows an Admin who did not send', () => {
      expect(whyCannotDecide({ id: 3, role: R.Admin }, p())).toBeNull();
    });
    it('allows an Admin to approve savings they sent themselves', () => {
      expect(whyCannotDecide({ id: 1, role: R.Admin }, p())).toBeNull();
    });
    it('refuses a Finance Manager', () => {
      expect(whyCannotDecide({ id: 2, role: R.FinanceManager }, p())).toEqual({
        kind: 'forbidden',
        message: 'Step 1 must be approved by a Manager.',
      });
    });
    it('allows any Manager when the sender was deleted', () => {
      expect(whyCannotDecide({ id: 1, role: R.Manager }, p(null))).toBeNull();
    });
  });

  it('step 2 needs a Finance Manager', () => {
    const p = project({ stage: S.WaitingFinance });
    expect(whyCannotDecide({ id: 2, role: R.FinanceManager }, p)).toBeNull();
    expect(whyCannotDecide({ id: 2, role: R.Manager }, p)).toEqual({
      kind: 'forbidden',
      message: 'Step 2 must be approved by a Finance Manager.',
    });
  });

  it('step 3 needs the CEO', () => {
    const p = project({ stage: S.WaitingCeo });
    expect(whyCannotDecide({ id: 2, role: R.Ceo }, p)).toBeNull();
    expect(whyCannotDecide({ id: 2, role: R.Admin }, p)).toEqual({
      kind: 'forbidden',
      message: 'Step 3 must be approved by the CEO.',
    });
  });
});

describe('approvalStep', () => {
  it('maps waiting stages to steps', () => {
    expect(approvalStep(S.WaitingManager)).toBe(1);
    expect(approvalStep(S.WaitingFinance)).toBe(2);
    expect(approvalStep(S.WaitingCeo)).toBe(3);
    expect(approvalStep(S.NotSent)).toBeNull();
    expect(approvalStep(S.Approved)).toBeNull();
  });
});

describe('stageAfterApproval', () => {
  it('advances through the flow', () => {
    expect(stageAfterApproval(S.WaitingManager)).toBe(S.WaitingFinance);
    expect(stageAfterApproval(S.WaitingFinance)).toBe(S.WaitingCeo);
    expect(stageAfterApproval(S.WaitingCeo)).toBe(S.Approved);
  });
  it('throws for non-waiting stages', () => {
    expect(() => stageAfterApproval(S.NotSent)).toThrow();
    expect(() => stageAfterApproval(S.Approved)).toThrow();
  });
});

describe('savingsFiguresEqual', () => {
  const f = (over: Partial<SavingsFigures> = {}): SavingsFigures => ({
    manualHoursPerMonth: 45,
    systemHoursPerMonth: 5,
    costPerHour: 100,
    systemCostPerMonth: null,
    ...over,
  });
  it('compares numerically', () => {
    expect(savingsFiguresEqual(f(), f({ manualHoursPerMonth: 45.0 }))).toBe(true);
  });
  it('does not equate null and 0', () => {
    expect(savingsFiguresEqual(f({ systemCostPerMonth: null }), f({ systemCostPerMonth: 0 }))).toBe(false);
    expect(savingsFiguresEqual(f(), f())).toBe(true);
  });
  it('detects a difference in any figure', () => {
    expect(savingsFiguresEqual(f(), f({ costPerHour: 101 }))).toBe(false);
  });
});

describe('changedSavingsFigures', () => {
  const f = (over: Partial<SavingsFigures> = {}): SavingsFigures => ({
    manualHoursPerMonth: 45,
    systemHoursPerMonth: 5,
    costPerHour: 100,
    systemCostPerMonth: null,
    ...over,
  });
  it('is empty when nothing changed', () => {
    expect(changedSavingsFigures(f(), f({ manualHoursPerMonth: 45.0 }))).toEqual({});
  });
  it('returns only the changed figures, with their new values', () => {
    expect(
      changedSavingsFigures(f(), f({ costPerHour: 101, systemHoursPerMonth: null })),
    ).toEqual({ costPerHour: 101, systemHoursPerMonth: null });
  });
  it('treats null and 0 as different', () => {
    expect(changedSavingsFigures(f(), f({ systemCostPerMonth: 0 }))).toEqual({
      systemCostPerMonth: 0,
    });
    expect(changedSavingsFigures(f({ costPerHour: 0 }), f({ costPerHour: null }))).toEqual({
      costPerHour: null,
    });
  });
});

describe('whyCannotDeleteProject', () => {
  it('allows a project whose savings were never sent', () => {
    expect(whyCannotDeleteProject({ stage: S.NotSent, hasHistory: false })).toBeNull();
  });
  it.each([S.WaitingManager, S.WaitingFinance, S.WaitingCeo, S.Approved])(
    'refuses at stage %s',
    (stage) => {
      expect(whyCannotDeleteProject({ stage, hasHistory: true })).toEqual({
        kind: 'invalid',
        message:
          "These savings are waiting for approval or approved, so the project can't be deleted. " +
          'Set its status to Cancelled instead.',
      });
    },
  );
  it('refuses Not sent savings that have an approval history', () => {
    expect(whyCannotDeleteProject({ stage: S.NotSent, hasHistory: true })).toEqual({
      kind: 'invalid',
      message:
        "These savings have an approval history, so the project can't be deleted. " +
        'Set its status to Cancelled instead.',
    });
  });
});
