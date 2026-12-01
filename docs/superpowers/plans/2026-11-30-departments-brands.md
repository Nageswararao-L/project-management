# Departments and Brands — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace a project's free-text Client with one managed **department** and any number of managed **brands**, with a page to manage both lists, filters, and Dashboard savings per department and per brand.

**Architecture:** Two lookup tables (`departments`, `brands`), `projects.departmentId`, and a `project_brands` link table, created by one migration that turns today's client names into departments. A small catalog API manages the lists; the projects API and JSON switch from `client` to `department` + `brands`. The per-group savings totals are a pure function in `libs/shared`, used by the dashboard API.

**Tech Stack:** Nx 24, NestJS 11, TypeORM 0.3 + SQL Server 2022, React 19 + Ant Design 6 + TanStack Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-departments-brands-design.md` (builds on `2026-11-29-project-savings-design.md`).

## Global Constraints

- Branch `feature/project-savings` in the worktree `C:\Users\dilee\project-management\project-management\.claude\worktrees\project-savings`. Commit subjects are plain imperative sentences ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; commit only your own files.
- Every `nx` command is prefixed with `NX_WORKSPACE_ROOT_PATH="C:\Users\dilee\project-management\project-management\.claude\worktrees\project-savings" NX_DAEMON=false`; use `--parallel=1` for `nx run-many -t typecheck build`.
- Never use ports 3000/4200 or the `ProjectManagement` / `PmSavingsPreview` databases. API checks use DB `PmSavingsCheck` and port 3100 (drop with `MSYS_NO_PATHCONV=1 docker exec pm-mssql /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P 'YourStrong!Passw0rd' -Q "DROP DATABASE IF EXISTS PmSavingsCheck"`).
- Names are trimmed, 1–150 characters, unique ignoring upper/lower case.
- Exact messages: `A department named "<name>" already exists.` · `A brand named "<name>" already exists.` · `This department is used by <n> project(s). Move them to another department first.` · `This brand is used by <n> project(s). Remove it from those projects first.` · `Department #<id> does not exist.` · `Brand #<id> does not exist.`
- `client` disappears from the API, the shared types and the web; sending it gets 400 (unknown field).
- Lists are readable by every signed-in user; only Admin and Manager (`CanManage()`) change them. A project's department and brands are set by whoever may edit the project.
- Dashboard per-group tables: Approved (stage Approved) and In approval (any Waiting stage) savings per year; Not sent and Cancelled excluded; a project counts **in full** for each of its brands; "No department" / "No brand" row last; whole visible portfolio (not the list filters); only for roles that see savings.
- `npm test`, nx typecheck + build, and (from Task 3 on) `bash scripts/smoke-savings.sh` on a fresh DB pass at the end of every task.

## Review Focus

1. **Upgrading a database whose Client values differ only by case or spaces** (`Acme Corp`, `acme corp `, blank, null) must give one "Acme Corp" department, link every such project to it, and lose nothing. → Task 2 Step 4.
2. **Filtering by a brand must not hide the project's other brands** in the returned list (a join-filter pitfall). → Task 3 smoke check 10.
3. **A brand used only by a deleted project becomes deletable** (links go with the project), while one still in use is refused. → Task 3 smoke check 10.
4. **Users see department and brands on their projects but can't change the lists** (403) and still get no savings. → Task 3 smoke check 10.
5. **A project with three brands counts its full saving in each brand row; projects with no brand land in "No brand", last.** → Task 1 unit tests.

---

### Task 1: Shared types and per-group savings totals

**Files:** Create `libs/shared/src/lib/savings-by-group.spec.ts`; modify `libs/shared/src/lib/models.ts`, `libs/shared/src/lib/savings.ts`, `libs/shared/src/index.ts` (if needed).

**Interfaces — Produces** (additive; nothing removed in this task):
```ts
export interface NamedRef { id: number; name: string }
export interface CatalogItem extends NamedRef { projectCount: number }
export interface CatalogInput { name: string }
export interface GroupSavings {
  id: number | null;          // null for the "No department" / "No brand" row
  name: string;
  projects: number;           // projects counted in this row (Approved or In approval)
  approvedPerYear: number;    // Σ savedCostPerYear of Approved projects (null cost → 0)
  inApprovalPerYear: number;  // Σ savedCostPerYear of Waiting projects
}
export function summarizeSavingsByGroup<P extends Pick<Project, 'status' | 'savings'>>(
  projects: P[],
  groupsOf: (project: P) => NamedRef[],
  noneLabel: string,
): GroupSavings[];
```
Rows sorted by `approvedPerYear` descending, then name; the none row (if any) last. Money rounded to cents like `summarizeSavings`.

- [ ] **Step 1: Failing tests** (`savings-by-group.spec.ts`), using small project fixtures with `calc.savedCostPerYear`:
  - Approved project (12,000/yr) with brands Adidas, Target, Under Armour → each of the three rows has `projects: 1, approvedPerYear: 12000, inApprovalPerYear: 0`.
  - A WAITING_FINANCE project (6,000) with Adidas → Adidas row `projects: 2, inApprovalPerYear: 6000`.
  - NOT_SENT, CANCELLED-but-approved, and `calc: null` projects add nothing (no row created for a group they alone use).
  - Approved project with no groups → last row `{ id: null, name: 'No brand' }`.
  - Approved project with `savedCostPerYear: null` → counted in `projects`, adds 0.
  - Order: higher `approvedPerYear` first; ties by name; none row last.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implement in `savings.ts` and the types in `models.ts`. **Step 4:** `npm test` → PASS; typecheck passes.
- [ ] **Step 5:** Commit ("Add shared per-department and per-brand savings totals").

---

### Task 2: Database, catalog API and project fields

**Files:**
- Create: `apps/api/src/app/database/migrations/1798000000004-departments-brands.ts`, `apps/api/src/app/catalog/` (module, `department.entity.ts`, `brand.entity.ts`, controllers for `departments` and `brands`, service(s), DTO with `name`)
- Modify: `migrations/index.ts`, `database/database.config.ts` (entities), `app.module.ts`, `projects/project.entity.ts`, `projects/dto/project.dto.ts`, `projects/projects.service.ts`, `database/seed.service.ts`, `members/members.service.ts` only if needed, `libs/shared/src/lib/models.ts` (`Project`: remove `client`, add `department: NamedRef | null`, `brands: NamedRef[]`; `ProjectInput`: remove `client`, add `departmentId?: number | null`, `brandIds?: number[]`), and the web files that read `client` (`ProjectsPage.tsx` subtitle → department name, `ProjectDetailPage.tsx` Client → Department name, `ProjectFormDrawer.tsx` drop the Client field and payload key) so everything compiles. Task 4/5 build the real web UI.

**Interfaces — Produces:**
- Entities `DepartmentEntity` (table `departments`) and `BrandEntity` (table `brands`), both `extends BaseEntity` with `name: string` (`nvarchar(150)`, unique). `ProjectEntity` gains `departmentId: number | null`, `department` (ManyToOne, no cascade) and `brands` (ManyToMany via `project_brands` with `projectId` / `brandId`); `client` removed.
- HTTP (all under `/api`): `GET /departments`, `GET /brands` → `CatalogItem[]` sorted by name (any signed-in user); `POST` `{ name }` → `CatalogItem` (201); `PATCH /:id` `{ name }` → `CatalogItem`; `DELETE /:id` → 204 — the writes are `CanManage()`. 404 for unknown ids.
- Projects: create/update accept `departmentId` (int or null) and `brandIds` (int array; replaces the whole set; duplicates ignored); unknown ids → 400 with the exact messages. `GET /projects` gains `departmentId` and `brandId` (int) filters; the search box also matches department and brand names. Project JSON: `department`, `brands` (sorted by name).

Migration (raw SQL, named constraints like the existing ones):
1. `departments` and `brands` tables (`id` identity PK, `createdAt`/`updatedAt` with `getdate()` defaults, `name nvarchar(150) NOT NULL` + unique index).
2. `projects.departmentId int NULL` + FK to `departments` (no cascade) + index.
3. `project_brands (projectId int NOT NULL, brandId int NOT NULL)`, PK on both, FK `projectId` → `projects` **ON DELETE CASCADE**, FK `brandId` → `brands` (no cascade), index on `brandId`.
4. One department per distinct trimmed non-empty client, spelled as on the lowest project id:
   ```sql
   INSERT INTO departments (name)
   SELECT name FROM (SELECT LTRIM(RTRIM(client)) AS name,
     ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(client)) ORDER BY id) AS rn
     FROM projects WHERE client IS NOT NULL AND LTRIM(RTRIM(client)) <> '') t WHERE rn = 1
   ```
   (the default case-insensitive collation groups `Acme Corp` and `acme corp`), then `UPDATE p SET departmentId = d.id FROM projects p JOIN departments d ON d.name = LTRIM(RTRIM(p.client))`, then drop `client`.
5. `down()`: re-add `client nvarchar(150) NULL`, copy the department name back, then drop the FK/index/column, `project_brands`, `brands`, `departments`.

Rules: names trimmed, 1–150 chars (DTO validation); duplicate check ignores case and excludes the item itself on rename; delete refused while used (count projects with that `departmentId` / rows in `project_brands`). The brand filter uses `EXISTS (SELECT 1 FROM project_brands …)` so the joined brands of a matching project are not cut down. Brand-set replacement runs in the existing `update` / `create` transaction. Seed (fresh DBs only): departments Merchandising, Sales, Production, IT, Finance; brands Adidas, Target, Under Armour, Nike; CRM-01 → Sales · Adidas, Nike; MOB-02 → IT · Under Armour; ERP-03 → Finance · Adidas, Target, Under Armour; WEB-04 → Sales · Target; SEC-05 → IT · no brand.

- [ ] **Step 1: Old-schema copy for the upgrade check:** stop anything on 3100, drop `PmSavingsCheck`, start the API from the current code (before your changes) with `DB_NAME=PmSavingsCheck PORT=3100 SEED_DEMO_DATA=true`, wait for "Demo data inserted", stop it. Then with sqlcmd add three projects to that DB only differing in client: `'Acme Corp'` already exists from the seed — insert rows (copy an existing row's required columns, new unique codes like `TST-1`..`TST-3`) with clients `'acme corp '`, `'   '`, `NULL`.
- [ ] **Step 2:** Implement migration, entities, catalog module, project changes, shared type changes, minimal web compile fixes, seed.
- [ ] **Step 3:** `npm test` and nx typecheck + build → pass.
- [ ] **Step 4: Verify the upgrade** (Review Focus 1): start the API on the same DB; sqlcmd `SELECT name FROM departments` → exactly `Acme Corp`, `Globex Ltd`, `Initech`, `Internal` (no duplicate Acme, no blank); the `acme corp ` project and the `Acme Corp` project share one `departmentId`; the blank and NULL ones have `departmentId` NULL; `projects` has no `client` column.
- [ ] **Step 5: Verify the API by hand** (curl, Aarav token): create/rename/delete a department and a brand; duplicate (different case) → 400 message; delete in use → 400 message; PATCH a project with `departmentId` + `brandIds` → JSON shows them; `?brandId=` filter; sending `client` → 400; unknown brand id → 400 message; Priya (User) `POST /departments` → 403, `GET /departments` → 200.
- [ ] **Step 6:** Stop the API. Commit ("Add departments and brands to projects in the API and database").

---

### Task 3: Dashboard totals, smoke checks and README

**Files:** Modify `apps/api/src/app/dashboard/dashboard.service.ts`, `libs/shared/src/lib/models.ts` (`DashboardSavings` gains `byDepartment: GroupSavings[]` and `byBrand: GroupSavings[]`), `scripts/smoke-savings.sh`, `README.md`.

**Interfaces — Consumes:** Task 1 `summarizeSavingsByGroup`; Task 2 `Project.department` / `brands`. **Produces:** `savings.byDepartment = summarizeSavingsByGroup(projects, p => p.department ? [p.department] : [], 'No department')`, `savings.byBrand = summarizeSavingsByGroup(projects, p => p.brands, 'No brand')` — only inside the existing `savings` block (absent for Users).

- [ ] **Step 1:** Implement the dashboard addition.
- [ ] **Step 2:** Add smoke **check 10 "Departments and brands"** (after check 9, using fresh names so it is independent of the demo data):
  - Priya: `GET /departments` → 200; `POST /departments` → 403. Her `/projects` items have a `department` key and no `savings` (Review Focus 4).
  - Aarav: create department `QA Dept` → 201; `qa dept` → 400 with the duplicate message; create brands `Brand A`, `Brand B`; create project `Smoke DB` with `departmentId` = QA Dept and `brandIds` = [A, B] → JSON `brands` names `["Brand A","Brand B"]`.
  - `GET /projects?brandId=<A>` → contains `Smoke DB` **with both brands listed** (Review Focus 2); `?departmentId=<QA>` → contains it; `?search=Brand B` → contains it.
  - `DELETE /brands/<A>` → 400 with the in-use message; delete project `Smoke DB` → 204; `DELETE /brands/<A>` → 204 (Review Focus 3); `DELETE /departments/<QA>` → 204.
  - POST a project with `"client":"x"` → 400; with `brandIds:[999999]` → 400 `Brand #999999 does not exist.`
  - Dashboard as Aarav: `savings.byBrand` has rows named `Adidas`, `Target`, `Under Armour`; `savings.byDepartment` has a `Finance` row.
- [ ] **Step 3:** README: features, the business rules (lists, delete rule, full-per-brand counting), the new endpoints and filters, the demo departments/brands.
- [ ] **Step 4:** Fresh DB, API on 3100, `bash scripts/smoke-savings.sh` → `All savings checks passed`; `npm test`; nx typecheck + build. Stop the API.
- [ ] **Step 5:** Commit ("Show savings per department and brand and check the catalog end to end").

---

### Task 4: Web — Departments & Brands page

**Files:** Create `apps/web/src/pages/DepartmentsBrandsPage.tsx`, `apps/web/src/components/CatalogCard.tsx`; modify `apps/web/src/api/hooks.ts`, `apps/web/src/app/app.tsx`.

**Interfaces — Produces:** hooks `useDepartments()`, `useBrands()` (query keys `['departments']`, `['brands']`, always enabled for signed-in users), `useSaveDepartment()` / `useSaveBrand()` (`{ id?, name }` → POST or PATCH), `useDeleteDepartment()` / `useDeleteBrand()` — all mutations via `useApiMutation`.

- Menu item **Departments & Brands** (icon `ApartmentOutlined`) and route `/departments-brands` for `canManage`; others redirected to `/dashboard`.
- Page: two `CatalogCard`s side by side (stacked on narrow screens), titles **Departments** and **Brands**. Each: an **Add** button, a table with Name, Projects (count), and row actions **Rename** (modal with the name, required, max 150) and **Delete** (Popconfirm; disabled with Tooltip `Used by <n> project(s) — can't be deleted.` when `projectCount > 0`). API errors show through the existing mutation message.

- [ ] **Step 1:** Implement. **Step 2:** typecheck + build (web, shared).
- [ ] **Step 3: Browser check** (if you have no browser tool, say so; the controller checks later): as Aarav add `Merchandising 2`, rename it, delete it; Delete is disabled on `Sales`.
- [ ] **Step 4:** Commit ("Add the Departments and Brands page").

---

### Task 5: Web — department and brands on projects, Dashboard tables

**Files:** Create `apps/web/src/components/SavingsByGroupCard.tsx`; modify `components/ProjectFormDrawer.tsx`, `pages/ProjectDetailPage.tsx`, `pages/ProjectsPage.tsx`, `pages/ApprovalsPage.tsx`, `pages/DashboardPage.tsx`, `api/hooks.ts` (`ProjectFilters` gains `departmentId?: number`, `brandId?: number`).

- **Project form:** **Department** (`Select`, allowClear, showSearch, options from `useDepartments`) and **Brands** (`Select mode="multiple"`, showSearch, options from `useBrands`) where Client was; loaded from `project.department?.id` / `project.brands`; payload `departmentId` (or null) and `brandIds`.
- **Project page:** **Department** (name or —) and **Brands** (tags or —) where Client was.
- **Projects list:** subtitle `<code> · <department>`; a **Brands** column of tags; **Department** and **Brand** filter selects next to the existing filters; search placeholder `Search code, name, department or brand`.
- **Approvals page:** a **Department** column after Project.
- **Dashboard:** when `data.savings` exists, `SavingsByGroupCard` below the Savings card: two tables **Savings by department** and **Savings by brand** with columns Name · Projects · Approved / year · In approval / year (`formatUsd`); under the brand table the note *A project shared by several brands counts in full for each brand, so brand totals can add up to more than the overall total.* Empty tables show `No approved or in-approval savings yet.`

- [ ] **Step 1:** Implement. **Step 2:** typecheck + build (web, shared); `npm test`.
- [ ] **Step 3: Browser check** (or say you can't): as Aarav set ERP-03's brands and department in the form; the list shows the tags and the filters work; the Dashboard shows both tables; as Priya no savings tables.
- [ ] **Step 4:** Commit ("Show departments and brands on projects and savings per group on the Dashboard").

---

### Task 6: Final verification and review (controller)

- [ ] Fresh DB: `npm test`, nx typecheck + build, `bash scripts/smoke-savings.sh`, and the headless-Edge UI walkthrough (scratchpad `ui-check/check.js`, extended for the new page, form, list and Dashboard) → all pass.
- [ ] Whole-branch review of this plan's commits against the spec; one fix wave; scoped re-review.
