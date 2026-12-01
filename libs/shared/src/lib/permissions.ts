import { UserRole } from './enums.js';

/** Roles that only an Admin may assign to, or change on, other members. */
export const PRIVILEGED_ROLES: UserRole[] = [
  UserRole.Admin,
  UserRole.FinanceManager,
  UserRole.Ceo,
];

/** Can create and edit projects, tasks and members. */
export function canManage(role: UserRole): boolean {
  return role === UserRole.Admin || role === UserRole.Manager;
}

/** Can see every project, not just their own tasks. */
export function canViewPortfolio(role: UserRole): boolean {
  return role !== UserRole.User;
}

/** Can see savings figures (same set as the portfolio, kept separate for meaning). */
export function canSeeSavings(role: UserRole): boolean {
  return canViewPortfolio(role);
}

export function canAssignRole(actorRole: UserRole, role: UserRole): boolean {
  if (actorRole === UserRole.Admin) return true;
  if (actorRole === UserRole.Manager) {
    return role === UserRole.User || role === UserRole.Manager;
  }
  return false;
}

export function canEditMember(actorRole: UserRole, targetRole: UserRole): boolean {
  if (actorRole === UserRole.Admin) return true;
  if (actorRole === UserRole.Manager) return !PRIVILEGED_ROLES.includes(targetRole);
  return false;
}
