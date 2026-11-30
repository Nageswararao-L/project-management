# Departments and brands on projects

**Status:** approved 2026-11-30 · **Date:** 2026-11-30 · **Branch:** `feature/project-savings`
(builds on the project-savings work, not yet merged)

## Why

Every project is done for one internal **client department** (e.g. Merchandising) and serves one
or more **brands** (e.g. "BOM creation" is for Adidas, Target and Under Armour). Today a project
only has a free-text "Client" box. Leadership wants departments and brands as proper lists so
projects can be filtered by them and savings can be seen per department and per brand.

## Goals

- Two managed lists: **departments** (company-wide, not inside a brand) and **brands**.
- Each project has **one department** (optional, replaces Client) and **any number of brands**.
- Filter and search projects by department and brand.
- Dashboard: savings **per department** and **per brand** (user's decision: a project shared by
  several brands counts its **full** saving for each of its brands).

## Non-goals

- Team members belonging to a department or brand.
- Limiting who sees what by department or brand (access stays role-based as today).
- Linking departments to brands, splitting a project's saving between brands, brand logos.

## Anti-goals

- Totals that silently drop projects (projects with no department or no brand must still show,
  as "No department" / "No brand").
- Brand totals presented as if they add up to the company total (they don't — say so on screen).
- Losing what is in today's Client box when upgrading.

## Approaches considered

1. **Two lookup tables + links — chosen.** `departments`, `brands`, `projects.departmentId`, and a
   `project_brands` link table. Renames apply everywhere; totals are reliable.
2. Free-text department and brand tags — quickest, but "Adidas" / "adidas" / "Addidas" become
   three brands and totals break.
3. A generic tags system — more flexible than needed for two fixed lists.

## Data

| Table | Columns | Rules |
| --- | --- | --- |
| `departments` | `id`, `name nvarchar(150)` | name trimmed, 1–150 chars, unique (case-insensitive) |
| `brands` | `id`, `name nvarchar(150)` | same |
| `projects` | + `departmentId int null` → departments (no cascade) | `client` column is **removed** |
| `project_brands` | `projectId` → projects (**cascade on delete**), `brandId` → brands (no cascade), PK (projectId, brandId) | |

**Upgrade (migration):** every distinct non-empty, trimmed `client` value becomes a department
with that name (names are 150 long like `client`, so nothing is cut; values that differ only by
upper/lower case become one department, spelled as on the lowest-id project); each project's
`departmentId` is set from its old client; then `client` is dropped. `down()` restores `client`
from the department name and drops the new tables (departments not used by any project are lost
on the way down — acceptable for a rollback).

## Rules

- **Managing the lists:** Admin and Manager can add, rename and delete departments and brands.
  Everyone signed in can read the lists (they are only names).
- **Duplicate name** → 400 `A department named "<name>" already exists.` / `A brand named "<name>" already exists.`
- **Deleting one that is in use** → 400
  `This department is used by <n> project(s). Move them to another department first.` /
  `This brand is used by <n> project(s). Remove it from those projects first.`
  Unused ones can be deleted.
- **Who sets a project's department and brands:** the same people who edit projects today
  (Admin and Manager); they are ordinary project fields.
- **Projects API:** create/update accept `departmentId` (number or null) and `brandIds`
  (array of ids; replaces the project's whole set; duplicates ignored). Unknown ids → 400
  `Department #<id> does not exist.` / `Brand #<id> does not exist.` Sending `client` is
  rejected (unknown field), like `code`.
- **Project JSON** gains `department: { id, name } | null` and `brands: { id, name }[]`
  (sorted by name) and loses `client`. Visible to every role that can see the project
  (Users included — names are not sensitive).
- **Projects list filters:** `departmentId` and `brandId` query parameters; the search box also
  matches department and brand names.

## Screens

- **New page "Departments & Brands"** (menu item for Admin and Manager): two cards side by side,
  each a list with name, number of projects, Rename, Delete (disabled with a tooltip when the
  item is in use) and an Add button.
- **Project form:** "Client" is replaced by **Department** (dropdown, optional) and **Brands**
  (multi-select, optional), both with search.
- **Project page:** Department and Brands (as tags) replace Client.
- **Projects list:** under each project name `PRJ-2026-001 · Merchandising` (department instead of
  client); a **Brands** column with tags; **Department** and **Brand** filters.
- **Approvals page:** a Department column (no extra filter).
- **Dashboard** (Admin, Manager, Finance Manager, CEO only — same as the Savings card):
  two tables, **Savings by department** and **Savings by brand**, columns
  Projects · Approved / year · In approval / year. **Approved** = stage Approved (achieved and
  expected together); **In approval** = any of the three Waiting stages; **Projects** = how many
  projects in that row are Approved or In approval. Only non-cancelled projects with calculated
  savings count; "Not sent" savings are not included; a project with hours but no cost per hour
  counts as a project and adds $0. The tables always cover the whole portfolio the viewer can see
  (they don't follow the Projects-list filters) and are added to the existing dashboard
  response's `savings` block (still absent for Users). Rows sorted by Approved / year, highest
  first; "No department" / "No brand" row last when present. Under the brand table:
  *"A project shared by several brands counts in full for each brand, so brand totals can add up
  to more than the overall total."*

  ```
  Savings by brand          Projects   Approved / year   In approval / year
  Adidas                        3          $72,840             $34,560
  Target                        2          $17,400             $12,000
  Under Armour                  2               $0             $46,560
  ```

## Demo data

- Departments: Merchandising, Sales, Production, IT, Finance.
- Brands: Adidas, Target, Under Armour, Nike.
- CRM-01 → Sales · Adidas, Nike. MOB-02 → IT · Under Armour. ERP-03 → Finance · Adidas,
  Target, Under Armour. WEB-04 → Sales · Target. SEC-05 → IT · no brand.

## Calls I made (correct any of these)

- Department and brands are optional on a project (Client was optional).
- Everyone can read the lists; only Admin and Manager change them.
- In-use departments/brands can't be deleted (rename is always allowed).
- The per-department/per-brand tables count Approved and In-approval savings, not "Not sent".
- Existing client names become departments on upgrade.

## Left to the builder

- Shared pure function for the per-group totals (tested with Vitest), endpoint shapes for the
  lists (`/api/departments`, `/api/brands`), Swagger docs, smoke-script checks for the rules
  above, README updates.
