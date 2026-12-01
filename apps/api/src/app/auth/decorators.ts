import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { canManage, canViewPortfolio, UserRole } from '@pm/shared';
import type { MemberEntity } from '../members/member.entity';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Skips authentication (login, health check). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restricts a route (or controller) to the given roles. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

const rolesThat = (allowed: (role: UserRole) => boolean) =>
  Object.values(UserRole).filter(allowed);

/** Admins and Managers: create, edit and delete projects, tasks and members. */
export const CanManage = () => Roles(...rolesThat(canManage));

/** Everyone who sees the whole portfolio: Admin, Manager, Finance Manager, CEO. */
export const PortfolioOnly = () => Roles(...rolesThat(canViewPortfolio));

/** The signed-in member, set by AuthGuard. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): MemberEntity =>
    ctx.switchToHttp().getRequest().user,
);
