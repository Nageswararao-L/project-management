# Project savings with layered approval

**Status:** approved 2026-11-29 · **Date:** 2026-11-29

## Why

Projects replace work people do by hand with a system. Leadership wants to see, per project
and for the whole portfolio, how many hours and how much budget (USD) each project saves —
and the savings figures must be signed off in layers (Manager → Finance Manager → CEO)
before they count as approved.

## Goals

- Record, per project, manual hours vs system hours and what they cost; calculate hours and
  budget saved per month and per year.
- Savings figures go through a three-step approval: the project's **Manager**, then a
  **Finance Manager**, then the **CEO**. Approved figures are locked: changing them starts
  approval again.
- Only Admin, Manager, Finance Manager and CEO can see savings. Users (team members) never do.
- Portfolio totals on the Dashboard, split by approval state.

## Non-goals

- Approval of the project itself: a project can start, progress and finish whatever the
  state of its savings approval.
- Several processes per project, monthly actual hours, currency conversion, exports, email
  notifications.

## Anti-goals (would make this a failure even if it works)

- Savings figures reaching a User through the API, even if the UI hides them.
- Figures changing after approval while still showing as approved.
- Totals mixing months and years, or counting cancelled projects.

## Approaches considered

**Savings data**

1. **Four fields on the project — chosen.** Matches how health and progress already work.
2. A list of processes per project, each with before/after hours — only worth it if one
   project usually covers several jobs; not the case.
3. Monthly log of actual hours — needs data entry every month; the user describes fixed
   before/after figures.

**Approval**

1. **Approval state on the project + an approval history table — chosen.** Fixed three-step
   chain, full audit trail (who, when, which figures, why rejected).
2. Generic configurable workflow engine — too much for one fixed chain.
3. State on the project only, no history — loses the audit trail Finance needs.

**What approval controls** (user's choice): the savings figures only. After the CEO approves
they are locked; editing them restarts approval. Projects can start before approval.

## Roles (user's decision: add Admin, Finance Manager, CEO)

Today there are two roles, `MANAGER` and `USER`. New set: `ADMIN`, `MANAGER`,
`FINANCE_MANAGER`, `CEO`, `USER`.

| Can…                                              | Admin | Manager | Finance Mgr | CEO | User      |
| ------------------------------------------------- | :---: | :-----: | :---------: | :-: | :-------: |
| See all projects and tasks                        | ✓     | ✓       | ✓ read-only | ✓ read-only | own tasks only |
| Create / edit / delete projects and tasks         | ✓     | ✓       | –           | –   | own task status/progress |
| Team page: add people, set passwords              | ✓     | ✓       | –           | –   | –         |
| Give or remove Admin / Finance Mgr / CEO roles    | ✓     | –       | –           | –   | –         |
| See savings (project page, list, dashboard)       | ✓     | ✓       | ✓           | ✓   | –         |
| Enter savings figures                             | ✓     | ✓       | –           | –   | –         |
| Send for approval                                 | ✓     | project lead only | – | –   | –         |
| Approve / reject step 1                           | ✓     | not their own send | –           | –   | –         |
| Approve / reject step 2                           | –     | –       | ✓           | –   | –         |
| Approve / reject step 3                           | –     | –       | –           | ✓   | –         |

- Finance Manager and CEO see the portfolio Dashboard (like a Manager) without edit buttons.
- **My call:** Admin = everything a Manager can do, plus only an Admin can give or remove the
  Admin, Finance Manager and CEO roles (a Manager can still add Users and Managers).
- **My call — getting the first Admin:** the migration promotes the earliest-created active
  Manager to Admin, once. `ADMIN_EMAIL`/`ADMIN_PASSWORD` now create an Admin (instead of a
  Manager) when no Admin can sign in.
- The existing self-protection rule extends to Admins: nobody can lower their own role,
  deactivate or delete themselves.
- **My call — protecting the approval chain:** only an Admin can edit, reset the password of,
  deactivate or delete an account that holds the Admin, Finance Manager or CEO role. A
  Manager sees those rows read-only. (Otherwise a Manager could reset the CEO's password and
  approve as the CEO.)
- **My call:** the last active Finance Manager or the last active CEO can't be deactivated,
  deleted or given another role — add the replacement first. This keeps approvals from
  getting stuck.

## Savings figures (per project, all optional)

| Field                  | Meaning                                                | Type            |
| ---------------------- | ------------------------------------------------------ | --------------- |
| Manual hours per month | Hours the work takes by hand, before the system        | decimal(10,2) ≥ 0 |
| System hours per month | Hours the work still takes with the system             | decimal(10,2) ≥ 0 |
| Cost per hour (USD)    | What one hour of staff time costs                      | decimal(14,2) ≥ 0 |
| System cost per month (USD) | Running cost of the system (licence, server, support) | decimal(14,2) ≥ 0, blank = 0 |

Calculated in `libs/shared` (next to the health calculation), only when both hours are set:

- Hours saved / month = manual − system
- Cost before / month = manual × cost per hour
- Cost after / month = system × cost per hour + system cost per month
- Cost saved / month = before − after (money only when cost per hour is set)
- Saved % = saved ÷ before; per year = per month × 12
- A negative saving is allowed and shown in red.

Money is USD, shown like `$60,000` (no cents unless non-zero; one shared formatter).

## Approval flow

```
Not sent ──Send──▶ Waiting: Manager ──▶ Waiting: Finance ──▶ Waiting: CEO ──▶ Approved 🔒
                         │                     │                   │
                         └──── Reject (reason required) ───────────┴──▶ Not sent
Edit any figure in any state other than Not sent ──▶ Not sent (approval restarts)
```

- **Send (user's decision):** the **project lead** sends the figures for approval. The project
  lead is the person in the project's "Project manager" field, and must be an active Admin or
  Manager to send. An Admin can also send (for projects with no lead, or a lead who can't).
  Needs manual hours, system hours and cost per hour filled in.
- **Step 1 approver:** any active Admin — even one who sent the figures (user's decision,
  2026-11-30) — or any active Manager **other than the person who sent**.
- **Step 2:** any active Finance Manager. **Step 3:** any active CEO.
- **Reject:** at any step, reason required; goes back to *Not sent*. The figures stay so they
  can be fixed and sent again.
- **Editing figures** that are waiting or approved puts them back to *Not sent*; the form
  warns first ("Changing these figures will restart approval").
- **History** (new table): one row per event — sent, approved (step), rejected (step +
  reason), restarted by edit — with who, when and the four figures at that moment. Shown on
  the project page.
- **My call — deleting:** a project whose savings are waiting for approval or approved can't
  be deleted (set it to Cancelled instead); a project whose savings were never sent can be
  deleted, and its history goes with it. Each history row stores the person's name as text
  as well as their id, so deleting a team member keeps the name in the history (the id is
  cleared).
- All approval actions are checked in the API (role, step, current state); the buttons in the
  UI are only a convenience.

## Where it shows (Admin, Manager, Finance Manager, CEO only)

- **Project form** (Admin/Manager): "Savings" section with the four fields.
- **Project page:** "Savings" card — before / after / saved table, approval stage, Send /
  Approve / Reject buttons for the right person, and the history list.

  ```
  Savings                Before (manual)   After (system)   Saved
  Hours per month              120               20          100  (83%)
  Cost per month           $60,000          $10,000      $50,000  (83%)
  Per year                                              $600,000
  Approval:  ✓ Manager (A. Patel, 2 Dec)  ✓ Finance (…)  ⏳ CEO
  ```

- **Projects list:** "Saved / month" (hours and $) and an approval-stage tag.
- **Approvals page** (new menu item): projects with savings and their stage; "Waiting for
  me" filter is the default for Manager, Finance Manager and CEO.
- **Dashboard:** "Savings" card (hours/month, $/month, $/year) with rows *Approved —
  achieved* (Completed projects), *Approved — expected* (not yet completed), *Waiting for
  approval*, *Not sent*. Cancelled projects are left out. Plus a "Waiting for my approval"
  count linking to the Approvals page.
- **API:** savings fields and approval data are left out of every response for Users.
- **Demo data:** demo projects get savings in different stages; demo accounts for an Admin,
  a Finance Manager and a CEO (password `Password@123`), README updated.

## Automatic project codes (added 2026-11-29)

The project code is generated by the system, never typed (user's decision).

- Format **`PRJ-<year>-<number>`**, e.g. `PRJ-2026-001`: the year the project is created
  (server date) and a running number padded to 3 digits that restarts at 001 each year
  (user's choice). Past 999 it simply grows (`PRJ-2026-1000`).
- The code is set when the project is created and can't be changed afterwards; the API no
  longer accepts `code` on create or update, and the form has no code field (the code shows
  in the drawer title and on the project page as today).
- Numbers are never reused, even after a project is deleted (a counter per year is kept in the
  database), and two projects created at the same moment never get the same code.
- **My call:** existing projects keep their current codes. If an existing project already uses
  a `PRJ-<year>-<number>` code, the counter starts above it, and a code that is somehow taken
  is skipped.
- **My call:** demo data keeps its fixed codes (CRM-01 …), which stand for projects that
  existed before this change.

## Left to the builder

- Migration: widen the `members.role` check constraint; add the four nullable columns and an
  approval-stage column to `projects`; create the approval history table; promote the first
  Admin.
- Replacing the scattered `role === Manager` checks with named permissions (e.g. "can manage",
  "can see savings") in both API and web.
- Endpoint shapes, Swagger docs, page layout details, tests (the repo has no test runner yet;
  add one for the savings calculation and the approval rules).
