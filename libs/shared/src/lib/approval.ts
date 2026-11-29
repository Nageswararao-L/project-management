import { SavingsApprovalStage, UserRole } from './enums.js';
import type { ProjectSavingsInfo, SavingsFigures } from './models.js';
import { canManage } from './permissions.js';

export interface ApprovalActor {
  id: number;
  role: UserRole;
}

export interface ApprovalSubject {
  /** The project lead. */
  managerId: number | null;
  savings: Pick<
    ProjectSavingsInfo,
    'stage' | 'sentById' | 'manualHoursPerMonth' | 'systemHoursPerMonth' | 'costPerHour'
  >;
}

export interface ApprovalRefusal {
  kind: 'forbidden' | 'invalid';
  message: string;
}

const forbidden = (message: string): ApprovalRefusal => ({ kind: 'forbidden', message });
const invalid = (message: string): ApprovalRefusal => ({ kind: 'invalid', message });

/** Null when the actor may send the project's savings for approval, otherwise why not. */
export function whyCannotSend(
  actor: ApprovalActor,
  project: ApprovalSubject,
): ApprovalRefusal | null {
  const isLead = actor.role === UserRole.Manager && project.managerId === actor.id;
  if (actor.role !== UserRole.Admin && !isLead) {
    return forbidden('Only the project lead or an Admin can send savings for approval.');
  }
  const s = project.savings;
  if (s.stage !== SavingsApprovalStage.NotSent) {
    return invalid('These savings are already waiting for approval or approved.');
  }
  if (s.manualHoursPerMonth === null || s.systemHoursPerMonth === null || s.costPerHour === null) {
    return invalid('Fill in manual hours, system hours and cost per hour before sending.');
  }
  return null;
}

export function approvalStep(stage: SavingsApprovalStage): 1 | 2 | 3 | null {
  switch (stage) {
    case SavingsApprovalStage.WaitingManager:
      return 1;
    case SavingsApprovalStage.WaitingFinance:
      return 2;
    case SavingsApprovalStage.WaitingCeo:
      return 3;
    default:
      return null;
  }
}

/** Null when the actor may approve or reject the current step, otherwise why not. */
export function whyCannotDecide(
  actor: ApprovalActor,
  project: ApprovalSubject,
): ApprovalRefusal | null {
  const step = approvalStep(project.savings.stage);
  if (step === null) return invalid('These savings are not waiting for approval.');

  if (step === 1) {
    if (!canManage(actor.role)) return forbidden('Step 1 must be approved by a Manager.');
    if (project.savings.sentById !== null && project.savings.sentById === actor.id) {
      return forbidden('You sent these savings, so another Manager must approve step 1.');
    }
    return null;
  }
  if (step === 2) {
    return actor.role === UserRole.FinanceManager
      ? null
      : forbidden('Step 2 must be approved by a Finance Manager.');
  }
  return actor.role === UserRole.Ceo ? null : forbidden('Step 3 must be approved by the CEO.');
}

/** The stage after a successful approval. Throws when nothing is waiting. */
export function stageAfterApproval(stage: SavingsApprovalStage): SavingsApprovalStage {
  switch (stage) {
    case SavingsApprovalStage.WaitingManager:
      return SavingsApprovalStage.WaitingFinance;
    case SavingsApprovalStage.WaitingFinance:
      return SavingsApprovalStage.WaitingCeo;
    case SavingsApprovalStage.WaitingCeo:
      return SavingsApprovalStage.Approved;
    default:
      throw new Error(`Savings at stage ${stage} are not waiting for approval.`);
  }
}

/** Compares all four figures numerically; null equals only null. */
export function savingsFiguresEqual(a: SavingsFigures, b: SavingsFigures): boolean {
  return (
    a.manualHoursPerMonth === b.manualHoursPerMonth &&
    a.systemHoursPerMonth === b.systemHoursPerMonth &&
    a.costPerHour === b.costPerHour &&
    a.systemCostPerMonth === b.systemCostPerMonth
  );
}
