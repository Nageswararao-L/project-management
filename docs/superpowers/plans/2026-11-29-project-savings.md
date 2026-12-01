# Project Savings with Layered Approval — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Projects record manual vs system hours and their USD cost; the app shows hours and budget saved, and the figures go through Manager → Finance Manager → CEO approval, visible only to Admin, Manager, Finance Manager and CEO. Project codes become system-generated (`PRJ-<year>-<number>`).

**Architecture:** All rules that both API and web need — roles/permissions, the savings calculation, the approval state machine, dashboard totals, USD formatting — are pure functions in `libs/shared`, unit-tested with Vitest. The API stores four figures plus the approval stage on `projects`, logs every approval event in a new `savings_approval_events` table, enforces every rule server-side, and strips savings from responses for Users. The web app replaces the single `isManager` flag with named permissions and adds a savings card, form section, Approvals page and dashboard card.

**Tech Stack:** Nx 24, NestJS 11, TypeORM 0.3 + mssql (SQL Server 2022), React 19 + Ant Design 6 + TanStack Query, Vitest (new).

**Spec:** `docs/superpowers/specs/2026-11-29-project-savings-design.md` — read it first; this plan argues from it.

## Global Constraints

- Work on branch `feature/project-savings` (created in Task 1). Commit messages follow the repo's style (plain imperative sentence, no prefix) and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Roles (enum values): `ADMIN`, `MANAGER`, `FINANCE_MANAGER`, `CEO`, `USER`. Labels: Admin, Manager, Finance Manager, CEO, User.
- Approval stages: `NOT_SENT`, `WAITING_MANAGER`, `WAITING_FINANCE`, `WAITING_CEO`, `APPROVED`.
- Figures are **per month**; yearly = × 12. Hours `decimal(10,2)`, money `decimal(14,2)`, all ≥ 0, all nullable; blank system cost counts as 0.
- Currency is **USD**, always formatted with the shared `formatUsd`.
- Users (`USER`) never receive a `savings` key from any endpoint, and get 403 from savings endpoints.
- Cancelled projects are left out of all savings totals.
- Every rule is enforced in the API; the web only hides controls.
- Demo password stays `Password@123`.
- `npm run typecheck`, `npm run build` and `npm test` must pass at the end of every task.

## Review Focus

1. **Re-saving unchanged figures** (the form sends `45` while the DB returns `45.00`, or the user edits only the project name) must not restart approval. → smoke test in Task 7.
2. **Two approvers acting at once / a stale page** must not advance two steps or record two approvals; the loser gets "Someone else just acted on these savings — reload the page." → conditional update in Task 6, parallel-request smoke test in Task 7.
3. **A User reaching savings by any route** (`/projects`, `/projects/:id`, `/projects?approvalStage=…`, `/dashboard`, history endpoint). → smoke test in Task 7.
4. **A project lead who is a User or Finance/CEO** (the "Project manager" field accepts any member) cannot send; an Admin can. → unit test in Task 3.
5. **Clearing figures on approved savings** restarts approval, and sending with any of manual hours / system hours / cost per hour missing is refused. → unit test in Task 3, smoke test in Task 7.

---

## File map

| File | Responsibility |
| --- | --- |
| `vitest.config.mts` (new) | Test runner for `libs/shared` |
| `libs/shared/src/lib/enums.ts` | + new roles, `SavingsApprovalStage`, `SavingsApprovalAction`, labels |
| `libs/shared/src/lib/permissions.ts` (new) | Who may manage / view portfolio / see savings / assign roles |
| `libs/shared/src/lib/savings.ts` (new) | `computeSavings`, `summarizeSavings`, `formatUsd` |
| `libs/shared/src/lib/approval.ts` (new) | Approval state machine: `whyCannotSend`, `whyCannotDecide`, `stageAfterApproval`, `approvalStep` |
| `libs/shared/src/lib/models.ts` | + savings types on `Project`, `ProjectInput`, `DashboardSummary`; `SavingsApprovalEvent` |
| `apps/api/src/app/database/migrations/1798000000002-project-savings.ts` (new) | Roles constraint, project columns, events table, first Admin |
| `apps/api/src/app/auth/*` | `CanManage()` / `PortfolioOnly()` decorators, generic 403 message |
| `apps/api/src/app/members/members.service.ts` | Role-assignment and privileged-account rules |
| `apps/api/src/app/projects/*` | Savings columns, visibility, restart-on-edit, delete block, filters |
| `apps/api/src/app/savings/*` (new module) | Event entity, send/approve/reject/history endpoints |
| `apps/api/src/app/dashboard/dashboard.service.ts` | Portfolio scope for Finance/CEO, savings totals |
| `apps/api/src/app/database/seed.service.ts` | New demo roles and savings, Admin bootstrap |
| `scripts/smoke-savings.sh` (new) | End-to-end API checks against a throwaway database |
| `apps/web/src/auth/AuthContext.tsx` | `canManage`, `canViewPortfolio`, `canSeeSavings` replace `isManager` |
| `apps/web/src/components/SavingsFields.tsx` (new) | Savings section of the project form |
| `apps/web/src/components/SavingsCard.tsx` (new) | Project page: figures, approval steps, actions, history |
| `apps/web/src/components/SavingsSummaryCard.tsx` (new) | Dashboard totals |
| `apps/web/src/pages/ApprovalsPage.tsx` (new) | Approval queue |
| `README.md` | Roles, savings, approval, endpoints, sign-in table |

---

### Task 1: Branch, test runner, roles and permissions in `libs/shared`

**Files:**
- Create: `vitest.config.mts`, `libs/shared/src/lib/permissions.ts`, `libs/shared/src/lib/permissions.spec.ts`
- Modify: `package.json` (devDependency + `"test": "vitest run"` script), `libs/shared/tsconfig.lib.json` (add `"exclude": ["src/**/*.spec.ts"]`), `libs/shared/src/lib/enums.ts`, `libs/shared/src/index.ts`

**Interfaces — Produces:**
- `UserRole` gains `Admin = 'ADMIN'`, `FinanceManager = 'FINANCE_MANAGER'`, `Ceo = 'CEO'`; `USER_ROLE_LABELS` gains `'Admin'`, `'Finance Manager'`, `'CEO'`.
- `enum SavingsApprovalStage { NotSent = 'NOT_SENT', WaitingManager = 'WAITING_MANAGER', WaitingFinance = 'WAITING_FINANCE', WaitingCeo = 'WAITING_CEO', Approved = 'APPROVED' }` + `SAVINGS_STAGE_LABELS` (`Not sent`, `Waiting: Manager`, `Waiting: Finance`, `Waiting: CEO`, `Approved`).
- `enum SavingsApprovalAction { Sent = 'SENT', Approved = 'APPROVED', Rejected = 'REJECTED', Restarted = 'RESTARTED' }`.
- `permissions.ts`: `PRIVILEGED_ROLES: UserRole[]` (= Admin, FinanceManager, Ceo); `canManage(role): boolean` (Admin, Manager); `canViewPortfolio(role): boolean` (every role except User); `canSeeSavings(role): boolean` (same set as `canViewPortfolio`, kept separate for meaning); `canAssignRole(actorRole, role): boolean` (Admin → any; Manager → User or Manager; others → none); `canEditMember(actorRole, targetRole): boolean` (Admin → any; Manager → target not in `PRIVILEGED_ROLES`; others → false).

- [ ] **Step 1:** `git switch -c feature/project-savings`. Commit the design doc and this plan as the first commit ("Add design and plan for project savings approval").
- [ ] **Step 2:** `npm install -D vitest` (a version whose peer range includes the installed Vite 8; check `npm ls vite` shows no peer warning). Add `vitest.config.mts` with `test.include: ['libs/shared/src/**/*.spec.ts']` and the root `test` script.
- [ ] **Step 3: Write the failing test** `permissions.spec.ts`:
  - `canManage`: true for ADMIN, MANAGER; false for FINANCE_MANAGER, CEO, USER.
  - `canViewPortfolio` / `canSeeSavings`: false only for USER.
  - `canAssignRole(MANAGER, FINANCE_MANAGER) === false`, `canAssignRole(MANAGER, MANAGER) === true`, `canAssignRole(ADMIN, CEO) === true`, `canAssignRole(FINANCE_MANAGER, USER) === false`.
  - `canEditMember(MANAGER, CEO) === false`, `canEditMember(MANAGER, USER) === true`, `canEditMember(ADMIN, ADMIN) === true`.
- [ ] **Step 4:** `npm test` → FAIL (module not found).
- [ ] **Step 5:** Implement enums and `permissions.ts`; export from `index.ts`.
- [ ] **Step 6:** `npm test` → PASS; `npm run typecheck` → pass (fix any exhaustive `Record<UserRole, …>` or `switch` that the new roles break).
- [ ] **Step 7:** Commit ("Add Admin, Finance Manager and CEO roles and shared permission rules").

---

### Task 2: Savings calculation, totals and USD formatting in `libs/shared`

**Files:**
- Create: `libs/shared/src/lib/savings.ts`, `libs/shared/src/lib/savings.spec.ts`
- Modify: `libs/shared/src/lib/models.ts`, `libs/shared/src/index.ts`

**Interfaces — Produces** (in `models.ts` unless noted):
```ts
export interface SavingsFigures {
  manualHoursPerMonth: number | null;
  systemHoursPerMonth: number | null;
  costPerHour: number | null;
  systemCostPerMonth: number | null;
}
export interface SavingsCalculation {
  savedHoursPerMonth: number;
  savedHoursPerYear: number;
  savedHoursPercent: number | null;   // whole number; null when manual hours = 0
  costBeforePerMonth: number | null;  // null when costPerHour is null
  costAfterPerMonth: number | null;
  savedCostPerMonth: number | null;
  savedCostPerYear: number | null;
  savedCostPercent: number | null;    // null when cost before = 0 or unknown
}
export interface ProjectSavingsInfo extends SavingsFigures {
  stage: SavingsApprovalStage;
  sentById: number | null;
  sentAt: string | null;
  calc: SavingsCalculation | null;    // null unless both hours are set
}
// Project gains:      savings?: ProjectSavingsInfo   (absent for Users)
// ProjectInput gains: extends Partial<SavingsFigures>
export interface SavingsTotals { projects: number; savedHoursPerMonth: number; savedCostPerMonth: number; savedCostPerYear: number; }
export interface DashboardSavings {
  approvedAchieved: SavingsTotals;  // APPROVED and status COMPLETED
  approvedExpected: SavingsTotals;  // APPROVED and not completed
  waiting: SavingsTotals;           // any WAITING_* stage
  notSent: SavingsTotals;           // NOT_SENT
  waitingForMe: number;             // filled by the API (Task 6)
}
// DashboardSummary gains: savings?: DashboardSavings   (absent for Users)
export interface SavingsApprovalEvent {
  id: number; projectId: number; action: SavingsApprovalAction;
  step: 1 | 2 | 3 | null; memberId: number | null; memberName: string;
  comment: string | null; figures: SavingsFigures; createdAt: string;
}
```
`savings.ts`: `computeSavings(f: SavingsFigures): SavingsCalculation | null`; `summarizeSavings(projects: Pick<Project, 'status' | 'savings'>[]): Omit<DashboardSavings, 'waitingForMe'>`; `formatUsd(value: number): string`.

- [ ] **Step 1: Write the failing tests** `savings.spec.ts`:
  - `computeSavings({ manual 120, system 20, costPerHour 500, systemCost null })` → saved hours 100, per year 1200, hours % 83, before 60000, after 10000, saved 50000, per year 600000, cost % 83.
  - Same with `systemCostPerMonth: 1000` → after 11000, saved 49000.
  - `manual 10, system 20, rate 50` → saved hours −10, hours % −100, saved cost −500.
  - `costPerHour: null` → all cost fields null, hour fields set.
  - `manual 0, system 0` → hours % null.
  - `systemHoursPerMonth: null` → returns null.
  - Money is rounded to cents: `manual 1, system 0, rate 33.333` → before 33.33.
  - `summarizeSavings`: one project per bucket (approved+COMPLETED, approved+IN_PROGRESS, WAITING_FINANCE, NOT_SENT) lands in the right bucket with `projects: 1`; a CANCELLED approved project and a project with `calc: null` count nowhere; a project with null cost adds hours but 0 to cost sums.
  - `formatUsd(60000) === '$60,000'`, `formatUsd(1234.5) === '$1,234.50'`, `formatUsd(-500) === '-$500'`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. `formatUsd` uses `Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })` with 0 fraction digits for whole numbers, 2 otherwise.
- [ ] **Step 4:** `npm test` → PASS; API typecheck still passes (fields are optional).
- [ ] **Step 5:** Commit ("Add shared savings calculation and USD formatting").

---

### Task 3: Approval rules in `libs/shared`

**Files:**
- Create: `libs/shared/src/lib/approval.ts`, `libs/shared/src/lib/approval.spec.ts`
- Modify: `libs/shared/src/index.ts`

**Interfaces — Consumes:** Task 1 roles/permissions, Task 2 `SavingsFigures`.
**Produces:**
```ts
export interface ApprovalActor { id: number; role: UserRole }
export interface ApprovalSubject {
  managerId: number | null;                       // the project lead
  savings: Pick<ProjectSavingsInfo, 'stage' | 'sentById' | 'manualHoursPerMonth' | 'systemHoursPerMonth' | 'costPerHour'>;
}
export interface ApprovalRefusal { kind: 'forbidden' | 'invalid'; message: string }
export function whyCannotSend(actor: ApprovalActor, project: ApprovalSubject): ApprovalRefusal | null;
export function whyCannotDecide(actor: ApprovalActor, project: ApprovalSubject): ApprovalRefusal | null;
export function approvalStep(stage: SavingsApprovalStage): 1 | 2 | 3 | null;
export function stageAfterApproval(stage: SavingsApprovalStage): SavingsApprovalStage; // throws on non-waiting stage
export function savingsFiguresEqual(a: SavingsFigures, b: SavingsFigures): boolean;    // compares numerically, null ≠ 0
```
Exact messages (copy is part of the spec):
- send, wrong person → forbidden `Only the project lead or an Admin can send savings for approval.`
- send, stage ≠ NOT_SENT → invalid `These savings are already waiting for approval or approved.`
- send, missing figure → invalid `Fill in manual hours, system hours and cost per hour before sending.`
- decide, stage not waiting → invalid `These savings are not waiting for approval.`
- step 1, not Admin/Manager → forbidden `Step 1 must be approved by a Manager.`
- step 1, actor sent them → forbidden `You sent these savings, so another Manager must approve step 1.`
- step 2, not Finance Manager → forbidden `Step 2 must be approved by a Finance Manager.`
- step 3, not CEO → forbidden `Step 3 must be approved by the CEO.`

Check order for send: person, then stage, then figures. For decide: stage, then person.

- [ ] **Step 1: Write the failing tests** `approval.spec.ts`:
  - Manager who is the lead can send; Manager who is not the lead → forbidden; Admin who is not the lead → allowed; **User or Finance Manager who is the lead → forbidden** (Review Focus 4).
  - Send when WAITING_FINANCE → invalid; send with `costPerHour: null` → invalid; with `manualHoursPerMonth: 0` and others set → allowed (0 is a value).
  - Step 1: another Manager → null; the sender (same id as `sentById`) → forbidden; an Admin who did not send → null; Finance Manager → forbidden; **`sentById: null` (sender deleted) → any Manager allowed**.
  - Step 2: Finance Manager → null, Manager → forbidden. Step 3: CEO → null, Admin → forbidden.
  - Decide on NOT_SENT or APPROVED → invalid.
  - `stageAfterApproval`: WAITING_MANAGER→WAITING_FINANCE→WAITING_CEO→APPROVED; throws for NOT_SENT.
  - `savingsFiguresEqual({45,…}, {45.0,…})` true; `null` vs `0` false.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Implement. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit ("Add shared approval rules for project savings").

---

### Task 4: Database migration and entities

**Files:**
- Create: `apps/api/src/app/database/migrations/1798000000002-project-savings.ts`, `apps/api/src/app/savings/savings-approval-event.entity.ts`
- Modify: `apps/api/src/app/database/migrations/index.ts`, `apps/api/src/app/projects/project.entity.ts`, `apps/api/src/app/app.module.ts` only if entities are registered explicitly (check `database.config.ts`; register the new entity the same way existing ones are)

**Interfaces — Produces:**
- `ProjectEntity` gains `manualHoursPerMonth`, `systemHoursPerMonth` (`decimal(10,2)`), `costPerHour`, `systemCostPerMonth` (`decimal(14,2)`) — all `number | null`, `decimalTransformer`; `savingsStage: SavingsApprovalStage` (`simple-enum`, length 20, default `NOT_SENT`); `savingsSentById: number | null` (int, **no FK**); `savingsSentAt: Date | null` (`datetime2`).
- `SavingsApprovalEventEntity` (table `savings_approval_events`, extends `BaseEntity`): `projectId` int NOT NULL, FK → `projects` **ON DELETE CASCADE**, indexed; `action` simple-enum `SavingsApprovalAction`; `step` int null; `memberId` int null (**no FK** — cleared when a member is deleted); `memberName` nvarchar(150) NOT NULL; `comment` nvarchar(1000) null; the four figure columns with the same types as on `projects`.

Migration `up` (raw SQL like the existing migrations):
1. Drop `CHK_d6846f064f2e7aa0d426879ca7_ENUM` on `members` and add a check allowing the five roles.
2. Add the seven project columns (stage NOT NULL with default `'NOT_SENT'` and a check constraint on the five stages).
3. Create `savings_approval_events` with its FK and index.
4. Promote the first Admin: `UPDATE members SET role = 'ADMIN' WHERE id = (SELECT TOP 1 id FROM members WHERE role = 'MANAGER' AND isActive = 1 ORDER BY createdAt, id)`.

`down`: drop the table, drop the project columns and their constraints, map `ADMIN`→`MANAGER` and `FINANCE_MANAGER`/`CEO`→`USER`, restore the original two-role check.

The first-Admin promotion only does something on a database that already has members, so it is verified on an old-schema database upgraded in place — the path the developer's real database will take.

- [ ] **Step 1: Create an old-schema throwaway database** (never touch the developer's `ProjectManagement` DB): with `pm-mssql` running (`npm run db:up`) and **before any code change**, start the API in the background with `DB_NAME=PmSavingsCheck PORT=3100 SEED_DEMO_DATA=true npx nx serve api`; wait for "Demo data inserted" and the listening log, then stop it.
- [ ] **Step 2:** Write the entity changes and the migration; register it in `migrations/index.ts`.
- [ ] **Step 3: Verify the upgrade:** start the API again with the same command. Expected log: `ProjectSavings1798000000002` runs. Then `docker exec pm-mssql /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P 'YourStrong!Passw0rd' -d PmSavingsCheck -Q "SELECT name, role FROM members WHERE role='ADMIN'; SELECT DISTINCT savingsStage FROM projects"` → exactly one Admin (Aarav Patel, the earliest Manager) and stage `NOT_SENT` only. Keep this DB for Tasks 5–6.
- [ ] **Step 4:** Stop the API. Commit ("Add savings columns, approval history table and new roles to the database").

---

### Task 5: API roles and access rules

**Files:**
- Modify: `apps/api/src/app/auth/decorators.ts`, `auth.guard.ts`, `members/members.controller.ts`, `members/members.service.ts`, `projects/projects.controller.ts`, `projects/projects.service.ts`, `tasks/tasks.controller.ts`, `tasks/tasks.service.ts`, `dashboard/dashboard.service.ts`, `database/seed.service.ts` (`ensureAdmin` only)

**Interfaces — Consumes:** Task 1 permissions. **Produces:**
- `CanManage()` = `Roles(Admin, Manager)` replaces every `ManagerOnly()` (delete `ManagerOnly`). `PortfolioOnly()` = `Roles(Admin, Manager, FinanceManager, Ceo)`.
- Guard 403 message: `You don't have permission to do this.`
- `MembersService.create(dto, actor: MemberEntity)`, `update(id, dto, actor: MemberEntity)`, `remove(id, actor: MemberEntity)`.

Rules:
- **Scoping** — every `role !== Manager` / `isManager()` that limits *what is visible* becomes `!canViewPortfolio(role)` (projects list/one, tasks list/one, dashboard `scopedToUser`). Task **editing** for non-managers: `!canManage(role)` may only change status/progress **of a task assigned to them**; otherwise 403 `Only managers can change other people's tasks.` (Finance/CEO can now load any task, so the old "not found" no longer protects edits.)
- **Members controller:** `GET /members` → `PortfolioOnly()` (Finance/CEO need the list for filters); POST/PATCH/DELETE → `CanManage()`.
- **Members service:**
  - Giving a role the actor may not assign (`canAssignRole`) → 403 `Only an Admin can give the Admin, Finance Manager or CEO role.`
  - Editing or deleting a member the actor may not edit (`canEditMember`) → 403 `Only an Admin can change Admin, Finance Manager or CEO accounts.`
  - Self: changing own role → 400 `You cannot change your own role.`; existing self-deactivate/delete rules stay.
  - Last active Finance Manager / CEO: deactivating, changing the role of, or deleting the only active member with that role → 400 `This is the only active Finance Manager. Add another one first.` / `This is the only active CEO. Add another one first.`
  - `remove` also clears `projects.savingsSentById` and `savings_approval_events.memberId` for that member inside the existing transaction.
- **`ensureAdmin`:** checks for an **Admin** who can sign in; `ADMIN_EMAIL`/`ADMIN_PASSWORD` create an Admin; log/warn texts say "Admin".

- [ ] **Step 1:** Implement the rules above.
- [ ] **Step 2: Verify** on the throwaway DB (API on 3100 as in Task 4). Using curl with tokens from `POST /api/auth/login`: Aarav (Admin) and Anita (Manager) both list `/api/projects` and `/api/members`; Priya (User) gets 403 on `/api/members` and only her projects; Anita `PATCH /api/members/<Aarav id>` → 403 with the exact message; Anita creating a member with role `CEO` → 403; Aarav creating `cfo@example.com` as `FINANCE_MANAGER` → 201, then deactivating that only Finance Manager → 400 with the exact message.
- [ ] **Step 3:** Commit ("Enforce Admin, Finance Manager and CEO access rules in the API").

---

### Task 6: API savings — fields, visibility, approval endpoints, dashboard totals

**Files:**
- Create: `apps/api/src/app/savings/savings.module.ts`, `savings.controller.ts`, `savings.service.ts`, `dto/reject-savings.dto.ts`
- Modify: `projects/dto/project.dto.ts`, `projects/projects.service.ts`, `projects/projects.controller.ts`, `projects/projects.module.ts` (export what savings needs), `dashboard/dashboard.service.ts`, `app.module.ts`

**Interfaces — Consumes:** Tasks 2–5. **Produces (HTTP):**

| Method & path | Who | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/projects/:id/savings/send` | `CanManage()` + `whyCannotSend` | – | `Project` |
| `POST /api/projects/:id/savings/approve` | `PortfolioOnly()` + `whyCannotDecide` | – | `Project` |
| `POST /api/projects/:id/savings/reject` | `PortfolioOnly()` + `whyCannotDecide` | `{ reason: string }` (trimmed, 1–1000 chars) | `Project` |
| `GET /api/projects/:id/savings/history` | `PortfolioOnly()` | – | `SavingsApprovalEvent[]`, newest first |
| `GET /api/projects?approvalStage=A,B&waitingForMe=true` | as today | – | `Project[]` |

Rules:
- `CreateProjectDto` gains the four figures: optional, nullable, `@IsNumber({ maxDecimalPlaces: 2 })`, `@Min(0)`, max `99999999.99` (hours) / `999999999999.99` (money).
- `toJson(p, raw, viewer?)` adds `savings` (figures, stage, sentById, sentAt ISO, `calc: computeSavings(figures)`) **only when `viewer` is undefined (internal) or `canSeeSavings(viewer.role)`**. Filtering by `approvalStage`/`waitingForMe` is ignored for Users (they get the normal list, without savings).
- `update(id, dto, actor)`: if the merged figures differ (`!savingsFiguresEqual`) and stage ≠ `NOT_SENT` → stage `NOT_SENT`, clear `savingsSentById`/`savingsSentAt`, insert a `RESTARTED` event (actor, new figures). Same figures or non-figure edits leave the stage alone (Review Focus 1).
- `remove`: stage ≠ `NOT_SENT` → 400 `These savings are waiting for approval or approved, so the project can't be deleted. Set its status to Cancelled instead.`
- Refusals from the shared rules map to `ForbiddenException` (`forbidden`) or `BadRequestException` (`invalid`).
- Every stage change is a **conditional update** — `UPDATE projects SET … WHERE id = :id AND savingsStage = :expectedStage` — in one transaction with its event insert; 0 rows affected → `ConflictException('Someone else just acted on these savings — reload the page.')` (Review Focus 2).
- Events: send → `SENT` (step null); approve → `APPROVED` with `approvalStep(stage)`; reject → `REJECTED` with step and `comment = reason`, stage back to `NOT_SENT`, sender cleared. `memberName` = actor's name; figures = current figures.
- Dashboard: for `canSeeSavings` viewers add `savings = { ...summarizeSavings(projects), waitingForMe }` where `waitingForMe` counts projects with `whyCannotDecide(viewer, p) === null`.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Verify** on the throwaway DB: Aarav sets figures 120/20/50/0 on ERP-03 (his project) via PATCH, sends → `WAITING_MANAGER`; Aarav approving → 403 "You sent these savings…"; Anita approves → `WAITING_FINANCE`. Leave Finance/CEO steps for Task 7 (demo accounts arrive there).
- [ ] **Step 3:** Commit ("Add project savings figures and the Manager, Finance, CEO approval flow to the API").

---

### Task 7: Demo data, README and the end-to-end smoke script

**Files:**
- Create: `scripts/smoke-savings.sh`
- Modify: `apps/api/src/app/database/seed.service.ts`, `README.md`

Demo data (append new members **after** the existing six so task assignee indexes stay valid):
- Roles: Aarav Patel → **Admin**; Anita Desai stays Manager; add `Vikram Shah` / `vikram.shah@example.com` / "Finance Manager" / `FINANCE_MANAGER`, and `Meera Iyer` / `meera.iyer@example.com` / "Chief Executive Officer" / `CEO`.
- Savings (manual h, system h, $/h, system $/month → stage, events):
  - CRM-01: 160, 24, 45, 1500 → `APPROVED`; SENT Aarav, APPROVED step 1 Anita, step 2 Vikram, step 3 Meera.
  - MOB-02: 120, 30, 40, 800 → `WAITING_FINANCE`; SENT Anita, APPROVED step 1 Aarav.
  - ERP-03: 200, 40, 50, 2000 → `NOT_SENT`.
  - WEB-04: 60, 10, 35, 300 → `APPROVED` (completed ⇒ "achieved"); full chain as CRM-01 but SENT by Anita, step 1 Aarav.
  - SEC-05: 40, 16, 60, null → `WAITING_MANAGER`; SENT Aarav (so Anita sees it as "waiting for me").
- README: roles table (the spec's permission table), savings and approval section, new business-rules rows, the new endpoints, the sign-in table with the two new accounts, and a note that an existing demo database gets the new accounts only after `docker compose down -v` (or `npm run db:down` + removing the volume) and a fresh start.

`scripts/smoke-savings.sh` (bash + curl + `grep`/`node -e` for JSON; `BASE` defaults to `http://localhost:3100/api`; exits non-zero on the first failed check, printing it). It must cover, against a **fresh** throwaway DB:
1. Priya (User): `/projects`, `/projects/<CRM id>`, `/projects?approvalStage=APPROVED`, `/dashboard` contain no `"savings"`; `/projects/<id>/savings/history` → 403 (Review Focus 3).
2. MOB-02: Meera (CEO) approve → 403; Vikram approve → `WAITING_CEO`; Meera approve → `APPROVED`.
3. Re-PATCH CRM-01 with its current figures, then with only a new name → stays `APPROVED` both times (Review Focus 1).
4. PATCH CRM-01 `costPerHour: null` → `NOT_SENT`, newest history entry `RESTARTED`; Aarav send → 400 "Fill in…" (Review Focus 5).
5. SEC-05 (`WAITING_MANAGER`): Vikram reject → 403 (wrong step); Anita reject with `reason: "Hours look too high"` → `NOT_SENT`, history shows `REJECTED` step 1 with that comment.
6. Race on ERP-03: Aarav send, Anita approve (→ `WAITING_FINANCE`), then two parallel `approve` calls as Vikram → exactly one 2xx, the other 409 or 403, and history has exactly one step-2 `APPROVED` (Review Focus 2).
7. Delete CRM-01 (now `NOT_SENT`) → 204; delete WEB-04 (`APPROVED`) → 400 with the Cancelled message.
8. Dashboard as Meera: `savings.waitingForMe` ≥ 1 (ERP-03); as Aarav: `approvedAchieved.projects` = 1 (WEB-04) and `approvedExpected.projects` = 1 (MOB-02).

- [ ] **Step 1:** Update the seed and README; write the script.
- [ ] **Step 2: Run it:** drop the throwaway DB (`… -Q "DROP DATABASE PmSavingsCheck"` after stopping the API), start the API on 3100 against it, run `bash scripts/smoke-savings.sh` → ends with `All savings checks passed`.
- [ ] **Step 3:** Commit ("Add demo savings data, README and an end-to-end savings check").

---

### Task 8: Web — permissions instead of `isManager`

**Files:**
- Modify: `apps/web/src/auth/AuthContext.tsx`, `api/hooks.ts`, `app/app.tsx`, `components/TaskFormDrawer.tsx`, `components/TaskTable.tsx`, `components/KanbanBoard.tsx`, `components/tags.tsx`, `pages/DashboardPage.tsx`, `pages/ProjectDetailPage.tsx`, `pages/ProjectsPage.tsx`, `pages/TasksPage.tsx`, `pages/TeamPage.tsx`

**Interfaces — Produces:** `useAuth()` returns `canManage`, `canViewPortfolio`, `canSeeSavings` (from Task 1 functions on `user.role`); `isManager` is removed. `tags.tsx` exports `RoleTag({ role })` (colours: Admin magenta, Manager gold, Finance Manager cyan, CEO purple, User blue) used by the header and Team page.

Classification rule for each former `isManager`: wording or filters about *seeing everyone* ("Projects" vs "My projects", dashboard title, workload, assignee/manager filters, `useMembers` enabled) → `canViewPortfolio`; anything that *creates, edits, deletes, adds* → `canManage`.
- Kanban cards are draggable only when `canManage || task.assigneeId === user.id`.
- `TaskFormDrawer`: Finance/CEO opening someone else's task get a read-only drawer (all fields disabled, no Save button).
- Team page: role options filtered with `canAssignRole(user.role, r)`; rows where `!canEditMember(user.role, m.role)` show no edit/delete buttons.

- [ ] **Step 1:** Implement. **Step 2:** `npm run typecheck && npm run build` → pass.
- [ ] **Step 3: Verify in the browser** (web dev server proxied to the API on 3100, or set `VITE_API_URL=http://localhost:3100/api`): sign in as Meera (CEO) → sees all projects and tasks, no New/Edit/Delete buttons, no Team menu, can't drag cards; as Anita (Manager) → Team page shows Aarav/Vikram/Meera rows without edit buttons and the role dropdown offers only User and Manager.
- [ ] **Step 4:** Commit ("Show and hide actions by role in the web app").

---

### Task 9: Web — savings in the project form, project page and projects list

**Files:**
- Create: `apps/web/src/components/SavingsFields.tsx`, `apps/web/src/components/SavingsCard.tsx`
- Modify: `components/ProjectFormDrawer.tsx`, `components/tags.tsx`, `pages/ProjectDetailPage.tsx`, `pages/ProjectsPage.tsx`, `api/hooks.ts`

**Interfaces — Produces:**
- hooks: `useSavingsHistory(projectId: number, enabled: boolean)` (query key `['savings-history', id]`), `useSendSavings()`, `useApproveSavings()`, `useRejectSavings()` (`{ id, reason }`) — all via `useApiMutation`; `ProjectFilters` gains `approvalStage?: SavingsApprovalStage[]`, `waitingForMe?: boolean`.
- `tags.tsx`: `ApprovalStageTag({ stage })` — Not sent default, Waiting:* gold, Approved green.

Behaviour:
- `SavingsFields` (in the project drawer): four `InputNumber`s (min 0, precision 2); hours with suffix `h / month`, money with prefix `$`. On save, if the project's stage ≠ `NOT_SENT` and `savingsFiguresEqual` is false, confirm first: **"Changing these figures will restart approval. Continue?"**
- `SavingsCard` (project page, only when `project.savings` exists): the before / after / saved table (hours per month, cost per month, per year) with `formatUsd`, negative savings in red; an antd `Steps` row Sent → Manager → Finance → CEO with names and dates from history; buttons **Send for approval** (shown when `whyCannotSend` is null), **Approve** and **Reject** (when `whyCannotDecide` is null; Reject opens a modal with a required reason); the history as a `Timeline`. With no hours entered: "No savings entered yet." plus, for `canManage`, an "Add savings" button that opens the edit drawer.
- Projects list: when `canSeeSavings`, columns **Saved / month** (`100 h · $50,000`, `—` when no calc) and **Approval** (`ApprovalStageTag`).

- [ ] **Step 1:** Implement. **Step 2:** `npm run typecheck && npm run build` → pass.
- [ ] **Step 3: Verify in the browser:** as Aarav edit ERP-03 savings → card shows the right numbers; send → stage tag "Waiting: Manager"; as Anita approve; as Vikram reject with a reason → card back to "Not sent" and the reason in the history; as Priya the card and the two columns are absent.
- [ ] **Step 4:** Commit ("Add savings to the project form, project page and projects list").

---

### Task 10: Web — Approvals page and dashboard savings card

**Files:**
- Create: `apps/web/src/pages/ApprovalsPage.tsx`, `apps/web/src/components/SavingsSummaryCard.tsx`
- Modify: `apps/web/src/app/app.tsx`, `apps/web/src/pages/DashboardPage.tsx`

Behaviour:
- Menu item **Approvals** (icon `AuditOutlined`) and route `/approvals` for `canSeeSavings`; others are redirected to `/dashboard`.
- Approvals page: `Segmented` filter **Waiting for me** (default) · **In approval** · **Approved** · **Not sent**, mapped to `waitingForMe=true` / the three waiting stages / `APPROVED` / `NOT_SENT`. Table: Project (link), Lead, Saved / month, Saved / year, Stage, Sent on. Empty "Waiting for me" says "Nothing is waiting for your approval."
- Dashboard: when `data.savings` exists, a full-width **Savings** card under the tiles: rows Approved — achieved, Approved — expected, Waiting for approval, Not sent; columns Projects, Hours / month, Saved / month, Saved / year (`formatUsd`); a link "N waiting for your approval →" to `/approvals` when `waitingForMe > 0`.

- [ ] **Step 1:** Implement. **Step 2:** `npm run typecheck && npm run build` → pass.
- [ ] **Step 3: Verify in the browser:** as Anita the dashboard shows "1 waiting for your approval" (SEC-05) and the link opens the filtered Approvals page; as Meera after approving a project its saving moves from "Waiting" to "Approved" on the dashboard; as Priya neither the menu item nor the card appears and `/approvals` redirects.
- [ ] **Step 4:** Commit ("Add the Approvals page and dashboard savings totals").

---

### Task 11: Automatic project codes

**Files:**
- Create: `libs/shared/src/lib/project-code.ts`, `libs/shared/src/lib/project-code.spec.ts`, `apps/api/src/app/database/migrations/1798000000003-project-code-counter.ts`, `apps/api/src/app/projects/project-code-counter.entity.ts`
- Modify: `libs/shared/src/lib/models.ts` (`ProjectInput` loses `code`), `libs/shared/src/index.ts`, `apps/api/src/app/database/migrations/index.ts`, `apps/api/src/app/projects/dto/project.dto.ts`, `apps/api/src/app/projects/projects.service.ts`, `apps/web/src/components/ProjectFormDrawer.tsx`, `scripts/smoke-savings.sh`, `README.md`

**Interfaces — Produces:**
- `project-code.ts`: `formatProjectCode(year: number, n: number): string` (`PRJ-2026-001`; pads to 3 digits, longer numbers unpadded); `parseProjectCode(code: string): { year: number; n: number } | null` (only exact `PRJ-<4 digits>-<3+ digits>`).
- Table `project_code_counters` (`year` int PK, `lastNumber` int NOT NULL) and `ProjectCodeCounterEntity`.
- `ProjectsService.create` assigns `code`; `CreateProjectDto`/`UpdateProjectDto` have no `code` (with `forbidNonWhitelisted: true` in `main.ts`, sending `code` now gets 400 — that is the intended "can't be changed").

Rules (spec section "Automatic project codes"):
- Year = server's current year (`new Date().getFullYear()`).
- Next number is taken inside the **same transaction** as the project insert, with locking that makes two concurrent creates get different numbers (e.g. `UPDATE … WITH (UPDLOCK, HOLDLOCK) SET lastNumber = lastNumber + 1 OUTPUT inserted.lastNumber WHERE year = @year`, inserting the row when missing).
- A year's counter row, when first created, starts at the highest existing `PRJ-<year>-<n>` code's `n` (via `parseProjectCode`), else 0. If the generated code still exists, take the next number.
- Numbers are never reused: deleting a project never lowers the counter.
- Demo seed keeps its fixed codes (it inserts directly; no change needed).
- Web: remove the Code input from `ProjectFormDrawer` (the name field takes the full row) and stop sending `code`; the drawer title keeps showing `Edit <code>`.

- [ ] **Step 1: Write the failing test** `project-code.spec.ts`: `formatProjectCode(2026, 1) === 'PRJ-2026-001'`, `formatProjectCode(2026, 42) === 'PRJ-2026-042'`, `formatProjectCode(2026, 1000) === 'PRJ-2026-1000'`; `parseProjectCode('PRJ-2026-007')` → `{ year: 2026, n: 7 }`; `parseProjectCode('CRM-01')`, `parseProjectCode('PRJ-26-001')`, `parseProjectCode('prj-2026-001')` → `null`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Implement `project-code.ts`. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Implement the migration, entity, service, DTO and web changes.
- [ ] **Step 6: Extend `scripts/smoke-savings.sh`** with: as Aarav create two projects without a code → codes `PRJ-<current year>-001` and `-002`; PATCH one with `code` → 400; delete the `-002` project, create another → `-003` (not reused); two creates fired in parallel → two different codes.
- [ ] **Step 7:** README: replace the "code" wording in Features/business rules with the generated format and the never-reused rule.
- [ ] **Step 8:** Fresh throwaway DB, API on 3100, `bash scripts/smoke-savings.sh` → `All savings checks passed`; `npm test`, `npm run typecheck`, `npm run build` → pass.
- [ ] **Step 9:** Commit ("Generate project codes automatically as PRJ-<year>-<number>").

---

### Task 12: Final verification and review

- [ ] **Step 1:** From a clean throwaway DB run `npm test`, `npm run typecheck`, `npm run build`, then the API on 3100 and `bash scripts/smoke-savings.sh` → all pass.
- [ ] **Step 2:** Start the developer's normal setup (`npm run dev` against `ProjectManagement`) and confirm the migration runs on the existing data: Aarav is now Admin, existing projects show "Not sent", nothing else changed.
- [ ] **Step 3:** Drop the throwaway database `PmSavingsCheck`.
- [ ] **Step 4:** Whole-branch review against the spec (superpowers:requesting-code-review), fix findings, re-run Step 1.
