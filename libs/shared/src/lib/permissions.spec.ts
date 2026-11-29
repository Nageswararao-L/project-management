import { describe, expect, it } from 'vitest';
import { UserRole } from './enums.js';
import {
  canAssignRole,
  canEditMember,
  canManage,
  canSeeSavings,
  canViewPortfolio,
} from './permissions.js';

const { Admin, Manager, FinanceManager, Ceo, User } = UserRole;

describe('canManage', () => {
  it('allows Admin and Manager only', () => {
    expect([Admin, Manager].map(canManage)).toEqual([true, true]);
    expect([FinanceManager, Ceo, User].map(canManage)).toEqual([false, false, false]);
  });
});

describe.each([
  ['canViewPortfolio', canViewPortfolio],
  ['canSeeSavings', canSeeSavings],
])('%s', (_name, fn) => {
  it('is false only for User', () => {
    expect([Admin, Manager, FinanceManager, Ceo].map(fn)).toEqual([true, true, true, true]);
    expect(fn(User)).toBe(false);
  });
});

describe('canAssignRole', () => {
  it('limits what each actor may assign', () => {
    expect(canAssignRole(Manager, FinanceManager)).toBe(false);
    expect(canAssignRole(Manager, Manager)).toBe(true);
    expect(canAssignRole(Manager, User)).toBe(true);
    expect(canAssignRole(Admin, Ceo)).toBe(true);
    expect(canAssignRole(FinanceManager, User)).toBe(false);
  });
});

describe('canEditMember', () => {
  it('limits whom each actor may edit', () => {
    expect(canEditMember(Manager, Ceo)).toBe(false);
    expect(canEditMember(Manager, User)).toBe(true);
    expect(canEditMember(Admin, Admin)).toBe(true);
    expect(canEditMember(Ceo, User)).toBe(false);
  });
});
