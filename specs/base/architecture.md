# Architecture

## Purpose

This starter provides a reusable internal business app foundation with:

- authenticated web UI
- role-based access control
- operational auditability
- background job processing
- PostgreSQL in local development and Docker deployment

## System Overview

```mermaid
flowchart LR
    User[Browser User]
    App[Next.js App]
    Auth[Better Auth]
    Db[(Prisma Database)]
    Worker[Python Worker]
    Audit[Audit Trail]
    Jobs[BackgroundJob Table]

    User --> App
    App --> Auth
    App --> Db
    App --> Audit
    App --> Jobs
    Worker --> Jobs
    Worker --> Db
    Audit --> Db
```

## Major Components

### Web Application

- Framework: Next.js 16 with App Router
- UI: React-based dashboard, auth pages, admin pages, and localized messages.
  Mantine is the default for new and migrated interactive components. Tailwind
  handles layout, and existing shadcn/Radix components remain supported.
- Tables use Mantine Table for straightforward lists. Audit Trail uses Mantine
  DataTable for server-paged results. [Spec 024](../024-mantine-ui-completion/spec.md)
  records the proposed remaining ports and the next DataTable candidate.
- API: route handlers under `src/app/api`
- Responsibilities:
  - authentication entry points
  - dashboard rendering
  - admin workflows
  - background job creation
  - audit export and operational endpoints

### Dashboard Shell And Theme

- The authenticated application shell defaults to dark mode when a user has no saved theme preference.
- The baseline visual system uses blue accent tokens and CSS variables shared
  by application pages, Mantine, and existing shadcn/Radix components.
- The dashboard shell keeps a sparse left navigation rail for the primary Dashboard destination.
- Secondary user-facing destinations, administrator destinations, theme switching, language switching, and sign-out live in the user avatar menu.
- Dropdown and submenu surfaces must render with an opaque panel background in both light and dark themes.

### Authentication

- Primary library: Better Auth
- Supported auth modes:
  - local email/password
  - Azure / Microsoft Entra SSO
- Session-aware server guards:
  - `requireSession()`
  - `requireApiUser()`

### Data Layer

- ORM/client: Prisma
- PostgreSQL in local, test and deployed environments
- Single schema: `prisma/schema.prisma`
- Single migration history: `prisma/migrations/`
- Runtime-specific PostgreSQL credentials remain separate

### Background Jobs

- Shared persistence model: `BackgroundJob`
- Producer:
  - Next.js API route creates jobs
- Consumer:
  - Python worker polls and claims jobs
- Current starter job types:
  - `noop`
  - `echo`

### Auditability And Observability

- audit entries stored in the app database
- structured JSON logging
- request IDs
- health endpoint
- continuity files for repo handoff state

## Role Model

```mermaid
flowchart TD
    Admin[PLATFORM_ADMIN]
    ScopeAdmin[SCOPE_ADMIN]
    ScopeUser[SCOPE_USER]

    Admin --> ScopeAdmin
    ScopeAdmin --> ScopeUser
```

- `PLATFORM_ADMIN`
  - full platform administration
  - user management
  - audit access
  - background jobs dashboard
- `SCOPE_ADMIN`
  - scoped administration
- `SCOPE_USER`
  - standard scoped usage

## Deployment Shape

```mermaid
flowchart TD
    subgraph Docker Compose
        Pg[(Postgres)]
        Migrate[Migrate Service]
        App[Next.js App Service]
        Worker[Python Worker Service]
    end

    Migrate --> Pg
    App --> Pg
    Worker --> Pg
```

- `migrate` applies Prisma Postgres migrations before app startup
- `app` and `migrate` reuse the same application image
- `worker` runs as a separate image and process

## Important Constraints

- Local development and database-backed tests require PostgreSQL. Use a
  dedicated test database for automated tests.
- production-style deployment should fail loudly if PostgreSQL is unavailable
- continuity files should reflect the current repo state
- dependency install policy should reject unsupported pnpm/uv environments
