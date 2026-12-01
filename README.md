# ProjectPilot – Project Management

A project management app for project managers: plan projects with start/end dates,
break them into tasks, track status and progress, and see which projects are at risk.

**Stack:** React 19 · Ant Design v6 · NestJS 11 · TypeORM · SQL Server 2022 · Nx monorepo

## Features

- **Sign-in with five roles** – Admin, Manager, Finance Manager, CEO and User (see
  [Roles and permissions](#roles-and-permissions)). A User sees only the tasks assigned
  to them (and the projects those tasks belong to) and can update the status and progress
  of those tasks; everyone else sees the whole portfolio.

- **Dashboard** – project/task counts, overdue tasks, upcoming deadlines (next 14 days),
  projects needing attention and team workload.
- **Projects** – name, department, brands, manager, start & end date, status and priority. Each new
  project gets a code from the system, `PRJ-<year>-<number>` (e.g. `PRJ-2026-001`).
  Filter by status, priority, schedule health and manager; switch between a list and a
  portfolio **timeline (Gantt)** view.
- **Project page** – details, progress vs. time elapsed, and its tasks as a
  drag-and-drop **Kanban board**, a sortable list, or a timeline.
- **Tasks** – all tasks across projects with filters (project, assignee, status,
  priority, overdue only); change status inline or by dragging cards.
- **Team** – team members with open/overdue task counts and managed projects.
- **Project savings** – hours and USD a project saves per month and per year, signed off
  by the Manager, the Finance Manager and the CEO (see [Savings and approval](#savings-and-approval)).
- **Departments and brands** – every project can belong to one department and to any
  number of brands. Admins and Managers keep both lists up to date; the Dashboard's
  savings card shows the approved and in-approval yearly savings per department and per brand.
- Light and dark theme.

### Business rules

| Rule                                                                                                                                                                                  | Where             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| End/due date can't be before start date                                                                                                                                               | API + forms       |
| Task dates must lie within the project's schedule                                                                                                                                     | API + date picker |
| A project's dates can't shrink past existing tasks                                                                                                                                    | API               |
| `Done` ⇒ progress 100% and `completedAt` set; reopening clears `completedAt`                                                                                                          | API               |
| Project progress = average of its tasks' progress                                                                                                                                     | API               |
| **Health**: `Closed` (completed/cancelled) · `Overdue` (end date passed) · `At risk` (on hold, has overdue tasks, or progress > 15 points behind time elapsed) · otherwise `On track` | `libs/shared`     |
| Removing a team member unassigns their tasks/projects                                                                                                                                 | API               |
| Users only ever receive their own tasks; other tasks/projects return 404                                                                                                              | API               |
| Only Admins and Managers can create/edit/delete projects, tasks and team members                                                                                                      | API + UI          |
| Nobody can lower their own role, deactivate or delete their own account                                                                                                               | API + UI          |
| Only an Admin can give, remove or edit the Admin, Finance Manager and CEO roles and those accounts                                                                                    | API + UI          |
| The last active Finance Manager or CEO can't be deactivated, deleted or given another role                                                                                            | API               |
| Savings figures are never sent to Users (project, list, dashboard, history)                                                                                                           | API               |
| Savings need manual hours, system hours and cost per hour before they can be sent; the sender can't approve step 1                                                                    | API               |
| Editing the figures of waiting or approved savings restarts approval (back to _Not sent_)                                                                                             | API               |
| A project can be deleted only if its savings were never sent (_Not sent_ and no approval history); otherwise set it to Cancelled                                                      | API + UI          |
| Send, approve and reject carry the stage the page showed; if someone else acted first, the API answers 409 and the page shows the current state                                       | API + UI          |
| Cancelled projects are left out of the savings totals                                                                                                                                 | API               |
| New projects get the code `PRJ-<year>-<number>` (number restarts at 001 each year); it can't be typed or changed                                                                      | API               |
| A project number is never reused, even after the project is deleted                                                                                                                   | API               |
| A project has at most one department and any number of brands, chosen from the managed lists (there is no free-text client)                                                           | API + UI          |
| Department and brand names are unique, ignoring upper/lower case                                                                                                                     | API               |
| A department or brand can be deleted only while no project uses it                                                                                                                    | API + UI          |
| In the savings totals per brand a project counts in full under each of its brands (so brand rows add up to more than the portfolio); projects without one appear under _No department_ / _No brand_ | API               |

## Roles and permissions

| Can…                                           | Admin | Manager           | Finance Manager | CEO         | User                     |
| ---------------------------------------------- | :---: | :---------------: | :-------------: | :---------: | :----------------------: |
| See all projects and tasks                     |   ✓   |         ✓         |   ✓ read-only   | ✓ read-only |      own tasks only      |
| Create / edit / delete projects and tasks      |   ✓   |         ✓         |        –        |      –      | own task status/progress |
| Team page: add people, set passwords           |   ✓   |         ✓         |        –        |      –      |            –             |
| Give or remove Admin / Finance Mgr / CEO roles |   ✓   |         –         |        –        |      –      |            –             |
| See savings (project page, list, dashboard)    |   ✓   |         ✓         |        ✓        |      ✓      |            –             |
| Enter savings figures                          |   ✓   |         ✓         |        –        |      –      |            –             |
| Send for approval                              |   ✓   | project lead only |        –        |      –      |            –             |
| Approve / reject step 1                        |   ✓   | not their own send |        –        |      –      |            –             |
| Approve / reject step 2                        |   –   |         –         |        ✓        |      –      |            –             |
| Approve / reject step 3                        |   –   |         –         |        –        |      ✓      |            –             |

Finance Managers and the CEO see the portfolio Dashboard like a Manager, without edit
buttons. Only an Admin can edit, reset the password of, deactivate or delete an account
that holds the Admin, Finance Manager or CEO role.

## Savings and approval

Each project can record four monthly figures: manual hours, system hours, cost per hour
(USD) and system cost per month (USD). The app calculates the hours and money saved per
month and per year.

```
Not sent ──Send──▶ Waiting: Manager ──▶ Waiting: Finance ──▶ Waiting: CEO ──▶ Approved (locked)
                         │                     │                   │
                         └──── Reject (reason required) ───────────┴──▶ Not sent
Edit any figure in any state other than Not sent ──▶ Not sent (approval restarts)
```

- The **project lead** (the project's manager, who must be an active Admin or Manager)
  sends the figures; an Admin can send too. Manual hours, system hours and cost per hour
  are required.
- Step 1: any active Admin (even one who sent the figures), or any active Manager other
  than the sender. Step 2: any active Finance Manager. Step 3: any active CEO.
- Every send, approval, rejection and restart is kept in the project's approval history
  (who, when, the figures at that moment and the rejection reason).
- The Dashboard splits the totals into _Approved – achieved_ (completed projects),
  _Approved – expected_, _Waiting for approval_ and _Not sent_.

**Calculation** (per month; per year = per month × 12):

```
Hours saved  = manual hours − system hours
Cost before  = manual hours × cost per hour
Cost after   = system hours × cost per hour + system cost per month
Saved (USD)  = cost before − cost after
```

Savings show on the project page (_Savings_ card), in the projects list (_Saved / month_
and _Approval_ columns), on the **Approvals** page and in the Dashboard's savings card.
Cancelled projects are left out of all savings totals.

## Project structure

```
apps/
  api/            NestJS REST API (TypeORM + mssql)
    src/app/
      auth/       sign-in (JWT), global auth guard, @CanManage() / @PortfolioOnly()
      members/    team members
      projects/   projects, generated codes, per-project task statistics
      savings/    savings approval (send / approve / reject) and its history
      tasks/      tasks
      dashboard/  aggregated summary
      database/   connection config, migrations, demo seed
  web/            React + Ant Design v6 (Vite)
    src/
      api/        axios client + TanStack Query hooks
      components/ forms, Kanban board, Gantt chart, tables, tags
      pages/      Dashboard, Projects, Project detail, Tasks, Approvals, Team
libs/
  shared/         enums, API types, health and savings calculations, permissions and
                  project codes, shared by api and web (Vitest specs: `npm test`)
```

## Run with Docker Desktop (easiest)

Only [Docker Desktop](https://www.docker.com/products/docker-desktop/) is needed –
no Node.js or SQL Server installation.

1. Install and start Docker Desktop, and wait until it says **Engine running**.
2. Get the code: `git clone https://github.com/Nageswararao-L/project-management.git`
   (or on GitHub: **Code → Download ZIP**, then unzip it).
3. Start the app:
   - **Windows** – double-click **`start-docker.bat`** in the project folder.
   - **macOS / Linux** – run `./start-docker.sh` in a terminal in the project folder.
   - Or run `docker compose up -d --build` yourself.

   The first run downloads SQL Server and builds the app (5–10 minutes). The script
   opens **http://localhost:8080** when everything is ready.

4. Sign in, e.g. `aarav.patel@example.com` / `Password@123` (see [Signing in](#signing-in)).

Docker Desktop shows the app as **project-management** with three containers:

| Container  | What it is                                             |
| ---------- | ------------------------------------------------------ |
| `pm-mssql` | SQL Server 2022 (data kept in the `mssql-data` volume) |
| `pm-api`   | NestJS API                                             |
| `pm-web`   | The web app (nginx), forwards `/api` to the API        |

| Task                                 | Command                        |
| ------------------------------------ | ------------------------------ |
| Stop (data is kept)                  | `docker compose down`          |
| Start again                          | `docker compose up -d`         |
| Update after pulling new code        | `docker compose up -d --build` |
| API logs                             | `docker compose logs -f api`   |
| Delete everything incl. the database | `docker compose down -v`       |

**Settings** – copy `.env.docker.example` to `.env` and edit it to change the web port,
the SQL Server password, the sign-in secret (`JWT_SECRET` – set a long random value),
turn off demo data, or create your own first Admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
Then run `docker compose up -d` again.

**Connect with SSMS / Azure Data Studio** – server `localhost,14330`, login `sa`,
password `YourStrong!Passw0rd` (or your `MSSQL_SA_PASSWORD`), database `ProjectManagement`.

**Troubleshooting**

- _Port is already allocated_ – another program uses 8080 or 14330: set `WEB_PORT` /
  `MSSQL_PORT` in `.env` (e.g. `WEB_PORT=8081`), or stop a local SQL Server.
- _Mac with Apple Silicon (M1–M4)_ – SQL Server runs through emulation. In Docker Desktop
  enable _Settings → General → Use Rosetta for x86_64/amd64 emulation_.
- _Windows_ – Docker Desktop with the WSL 2 backend is recommended; give it at least 4 GB
  of memory (SQL Server needs 2 GB).
- _Sign-in says "server is not available" / error 502_ – the API is not running yet.
  Wait a minute after starting; check with `docker compose ps` (`pm-api` should be
  _healthy_) and `docker compose logs api --tail 50`.
- _SQL Server keeps restarting_ – the `sa` password is too weak; it needs 8+ characters
  with upper case, lower case, a digit and a symbol.

## Getting started (local development)

Prerequisites: Node.js 20+ and a SQL Server 2022 instance.

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Start SQL Server** (skip if you already have one) – starts SQL Server 2022 in Docker:

   ```bash
   npm run db:up
   ```

3. **Configure the API** (optional) – without `apps/api/.env` the API uses the defaults in
   `apps/api/.env.example`, which match `npm run db:up`. To change them, copy the file and edit it:

   ```bash
   cp apps/api/.env.example apps/api/.env
   ```

   | Variable                                        | Default               | Description                                                            |
   | ----------------------------------------------- | --------------------- | ---------------------------------------------------------------------- |
   | `DB_HOST` / `DB_PORT`                           | `localhost` / `14330` | SQL Server address                                                     |
   | `DB_USER` / `DB_PASSWORD`                       | `sa` / –              | SQL login                                                              |
   | `DB_NAME`                                       | `ProjectManagement`   | Database name                                                          |
   | `DB_ENCRYPT` / `DB_TRUST_SERVER_CERTIFICATE`    | `false` / `true`      | TLS options (Azure SQL: `true` / `false`)                              |
   | `DB_CREATE_DATABASE`                            | `true`                | Create the database on startup if missing                              |
   | `DB_MIGRATIONS_RUN`                             | `true`                | Apply pending migrations on startup                                    |
   | `DB_SYNCHRONIZE`                                | `false`               | Auto-sync schema from entities (dev only)                              |
   | `SEED_DEMO_DATA`                                | `true` in example     | Insert sample projects, tasks and team into an empty database          |
   | `JWT_SECRET`                                    | dev secret            | Secret used to sign sign-in tokens (**required in production**)        |
   | `JWT_EXPIRES_IN`                                | `12h`                 | How long a sign-in lasts                                               |
   | `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | –                     | Creates the first Admin account on startup if no Admin can sign in     |
   | `PORT`                                          | `3000`                | API port                                                               |
   | `CORS_ORIGIN`                                   | all                   | Comma-separated allowed origins                                        |

4. **Run the API and the web app**

   ```bash
   npm run dev
   ```

   - Web app: http://localhost:4200 (proxies `/api` to the API)
   - API: http://localhost:3000/api
   - Swagger docs: http://localhost:3000/api/docs

### Signing in

With `SEED_DEMO_DATA=true` every demo account uses the password `Password@123`:

| Email                                                                                                     | Access          |
| --------------------------------------------------------------------------------------------------------- | --------------- |
| `aarav.patel@example.com`                                                                                 | Admin           |
| `anita.desai@example.com`                                                                                 | Manager         |
| `vikram.shah@example.com`                                                                                 | Finance Manager |
| `meera.iyer@example.com`                                                                                  | CEO             |
| `priya.sharma@example.com`, `rahul.verma@example.com`, `sneha.reddy@example.com`, `kiran.rao@example.com` | User            |

Demo data is inserted only into an empty database. If you already ran an older version,
the new accounts (and the demo savings) appear only after you delete the database and
start fresh: `docker compose down -v` (or `npm run db:down`, remove the SQL Server
volume, then `npm run db:up`) and start the app again.

For a real database, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first start;
that Admin then adds the team under **Team** and sets each person's password and access.

## Scripts

| Command                                     | Description                                                  |
| ------------------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                               | Serve API and web app together                               |
| `npm run dev:api` / `npm run dev:web`       | Serve one app                                                |
| `npm run build`                             | Production build of all projects (`apps/*/dist`)             |
| `npm run typecheck`                         | Type-check all projects                                      |
| `npm test`                                  | Unit tests of `libs/shared` (Vitest)                         |
| `bash scripts/smoke-savings.sh`             | End-to-end check of savings, approvals, codes, departments    |
| `npm run db:up` / `npm run db:down`         | Start/stop only the SQL Server container (for `npm run dev`) |
| `npm run docker:up` / `npm run docker:down` | Build and run / stop the whole app in Docker                 |
| `npm run docker:logs`                       | Follow the API logs                                          |

## API overview

All endpoints except login and health need an `Authorization: Bearer <token>` header.
Endpoints marked _manager_ need the Admin or Manager role; the savings endpoints need
Admin, Manager, Finance Manager or CEO. Other callers get 403; list endpoints return only the
user's own data.

| Method                      | Path                                                                                      | Description                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| POST                        | `/api/auth/login`                                                                         | Sign in with email + password, returns a token                         |
| GET                         | `/api/auth/me`                                                                            | The signed-in member                                                   |
| GET                         | `/api/dashboard`                                                                          | Dashboard summary (users: their own tasks; `savings` for non-users)    |
| GET                         | `/api/projects?search=&status=&priority=&health=&managerId=`                              | Projects with progress & health                                        |
| GET / POST / PATCH / DELETE | `/api/projects/:id`                                                                       | Project CRUD (delete cascades to tasks); writes _manager_              |
| GET                         | `/api/tasks?projectId=&assigneeId=&status=&priority=&search=&overdue=true&dueWithinDays=` | Tasks                                                                  |
| POST / DELETE               | `/api/tasks/:id`                                                                          | Create / delete a task (_manager_)                                     |
| PATCH                       | `/api/tasks/:id`                                                                          | Update a task (users: only `status` and `progress` of their own tasks) |
| PATCH                       | `/api/tasks/:id/status`                                                                   | Change only the status (Kanban)                                        |
| GET                         | `/api/members`                                                                            | Team members with workload (Admin, Manager, Finance Manager, CEO)      |
| POST / PATCH / DELETE       | `/api/members/:id`                                                                        | Add / edit / remove a member, incl. access and password (_manager_)    |
| GET                         | `/api/projects?approvalStage=&waitingForMe=true`                                          | Filter by savings approval stage / projects waiting for you            |
| POST                        | `/api/projects/:id/savings/send`                                                          | Send the savings for approval (project lead or Admin)                  |
| POST                        | `/api/projects/:id/savings/approve`                                                       | Approve the current step (the role for that step)                      |
| POST                        | `/api/projects/:id/savings/reject`                                                        | Reject with `{ "reason": "…" }`; back to _Not sent_                    |
| GET                         | `/api/projects/:id/savings/history`                                                       | Approval history, newest first                                         |
| GET                         | `/api/projects?departmentId=&brandId=`                                                    | Filter by department / brand (a project lists all its brands)          |
| GET                         | `/api/departments`, `/api/brands`                                                         | The lists with how many projects use each (any signed-in user)         |
| POST / PATCH / DELETE       | `/api/departments/:id`, `/api/brands/:id`                                                 | Add / rename / delete; delete refused while used (_manager_)           |
| GET                         | `/api/health`                                                                             | API + database health check                                            |

Multi-value filters accept comma-separated values, e.g. `?status=IN_PROGRESS,ON_HOLD`.

Send, approve and reject also accept `"stage"`, the stage the client showed (e.g.
`{ "stage": "WAITING_FINANCE" }`). If the savings have moved on since, because someone else
acted first, the request gets 409 and nothing changes.

Projects are created without a `code`: the API generates it (`PRJ-<year>-<number>`), and a
`code` sent to POST `/api/projects` or PATCH `/api/projects/:id` is refused with 400.

Projects take `departmentId` (or `null`) and `brandIds` (the project's whole set of brands) and
return `department` and `brands`. Projects searched with `?search=` also match department and
brand names. The old free-text `client` field is gone; sending it is refused with 400.

The demo data has the departments Merchandising, Sales, Production, IT and Finance and the
brands Adidas, Target, Under Armour and Nike (e.g. ERP-03 is Finance with Adidas, Target and
Under Armour).

### End-to-end check

`scripts/smoke-savings.sh` (bash, curl and node) signs in as the demo accounts and checks
the savings rules, the approval flow and generated project codes against a running API.
It changes and deletes demo projects, so run it only against a **fresh throwaway database
with demo data** and the API on port 3100:

```bash
DB_NAME=PmSavingsCheck PORT=3100 SEED_DEMO_DATA=true npx nx serve api
bash scripts/smoke-savings.sh   # in a second terminal; ends with "All savings checks passed"
```

Drop the database (`DROP DATABASE PmSavingsCheck`) before each run. Set `BASE` to point it
at another API address (default `http://localhost:3100/api`).

## Database migrations

The schema is managed with TypeORM migrations in
`apps/api/src/app/database/migrations` and applied automatically on startup.
After changing an entity, add a new migration class there and register it in
`migrations/index.ts` (the API is bundled with webpack, so migrations are listed
explicitly rather than discovered by glob).
