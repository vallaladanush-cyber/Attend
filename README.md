<p align="center">
  <img src="docs/screenshots/attend-logo.png" alt="Attend" width="420" />
</p>

<p align="center">
  <strong>Attendance, automated.</strong><br />
  Multi-tenant face-recognition attendance for colleges — live capture, stills, timetable-backed sessions, and human confirmation before anything is saved.
</p>

<p align="center">
  Mobile (Expo) · Admin Desktop (Electron) · Student Web · FastAPI · InsightFace · FAISS · PostgreSQL
</p>

---

## Table of contents

- [What Attend is](#what-attend-is)
- [System design](#system-design)
- [Architecture](#architecture)
- [Recognition pipeline](#recognition-pipeline)
- [Attendance & timetable plan](#attendance--timetable-plan)
- [Tenancy and roles](#tenancy-and-roles)
- [Stack](#stack)
- [Product surfaces](#product-surfaces)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [API](#api)
- [Deployment](#deployment)
- [Tooling](#tooling)

---

## What Attend is

Attend is a production-shaped attendance platform for one or many colleges. Teachers capture a class on a phone. The backend detects faces, matches 512-d ArcFace embeddings against a per-college FAISS index, and returns candidates. A person still confirms the roster before the write. Department admins own the official week grid; teachers start those slots or add extra classes. Super admins and platform operators run colleges, departments, and users from the desktop app.

Designed for **20,000+ students per college**, with embeddings stored in PostgreSQL and searched in-process with FAISS `IndexFlatIP`.

---

## System design

### Design constraints

| Constraint | Decision |
|---|---|
| Trust | Recognition proposes; staff confirms. No silent writes. |
| Isolation | JWT + `college_id` on every tenant row. FAISS cache is per college. |
| Capture modes | Live stream uses a single 640×640 detector pass (latency). Classroom stills use a capped 2×2 tile pass (coverage). |
| Official time | Department admin **finalizes** a weekly timetable per section. Teachers cannot invent “Period 1”. Extra classes are explicit and dated. |
| Dev vs field | Local API on `:8000`. `npm run dev` also opens a Cloudflare quick tunnel so Expo Go on cellular can reach the same API. |
| Data plane | Supabase PostgreSQL + Storage (primary faces, attendance crops, college logos). Backend uses the service role; clients never hold it. |

### Control flow

```mermaid
flowchart LR
  subgraph Clients
    M[Expo mobile]
    D[Electron admin]
    W[Student web]
  end

  subgraph Edge
    T[JWT API<br/>FastAPI :8000]
  end

  subgraph Compute
    F[InsightFace buffalo_l<br/>SCRFD + ArcFace]
    X[FAISS IndexFlatIP<br/>college cache]
  end

  subgraph Data
    P[(PostgreSQL)]
    S[(Supabase Storage)]
  end

  M -->|HTTPS + Bearer| T
  D --> T
  W --> T
  T --> F
  F --> X
  T --> P
  T --> S
```

### Request path (attendance still)

1. Teacher opens a **scheduled** slot for today (or creates an extra class with start/end).
2. Phone uploads a JPEG (live frame or still).
3. Backend decodes, optionally **downscales long side to 1920**, runs **at most four overlapping 1280 tiles**, NMS at IoU 0.45.
4. Each face above `det_score 0.5` is embedded (512-d, L2-normalized).
5. FAISS inner product vs college gallery; cosine ≥ `RECOGNITION_THRESHOLD` (0.5) is a hit.
6. Crops land in Storage; the UI shows matches for **confirm**.
7. Confirm persists `attendance` rows keyed to `attendance_classes` (slot + date, or manual extra).

---

## Architecture

```
                    ┌────────────────────┐  ┌─────────────────────┐  ┌──────────────┐
                    │  Expo / RN mobile  │  │ Electron admin app  │  │ Student web  │
                    │  teachers & depts  │  │ platform / college  │  │  self-serve  │
                    └─────────┬──────────┘  └──────────┬──────────┘  └──────┬───────┘
                              │                        │                    │
                              │     @attend/shared     │                    │
                              │   endpoints · roles    │                    │
                              └───────────┬────────────┴────────────────────┘
                                          │  JWT
                              ┌───────────▼────────────┐
                              │     FastAPI /v1        │
                              │  auth · org · faces    │
                              │  timetable · attendance│
                              └───────────┬────────────┘
                     ┌────────────────────┼────────────────────┐
                     ▼                    ▼                    ▼
              buffalo_l ONNX         FAISS per college     Supabase
              det_10g + r50          IndexFlatIP 512-d     Postgres + Storage
```

Clients share TypeScript contracts in `packages/shared`. The Python API is the only process that loads InsightFace or talks to the database with a service key.

---

## Recognition pipeline

**Model pack:** InsightFace `buffalo_l` — SCRFD-10G detector (`det_10g.onnx`) and ArcFace `w600k_r50` (512-d). CPU ONNX on Darwin (CoreML is skipped: not numerically compatible with this pack).

| Stage | Live / enrollment | Classroom still |
|---|---|---|
| Input | Camera frame or three enrollment poses | Wide JPEG |
| Scale | Detector `det_size` 640×640 | Long side capped at 1920 |
| Detect | Single full pass | ≤ 2×2 tiles of 1280, 20% overlap, origins at 0 and last |
| Fuse | — | NMS IoU 0.45; **no extra full-image pass** |
| Gate | `det_score > 0.5` | same |
| Embed | 512-d L2-normalized | same |
| Match | FAISS IP, threshold 0.5 | same |

Enrollment stores the primary crop in Storage and the embedding in `face_embeddings`. The in-memory FAISS index is rebuilt or patched per college so recognition does not scan SQL on every frame.

This is **row-scale classroom coverage** (a few rows in one still), not a lecture-hall panoramic pipeline. Increasing tile count or adding a second full pass is a measured trade against latency, not a default.

---

## Attendance & timetable plan

Official time lives on the **section**, not as a teacher-typed “Period N”.

| Object | Owner | Rules |
|---|---|---|
| `section_timetable_slots` | Department admin | Weekday 0=Mon … 6=Sun, `start_time` / `end_time`, no overlap on the same section |
| `subjects.timetable_published_at` | Department admin | **Finalize** publishes the week. Teachers only see published grids |
| `attendance_classes` | Teacher | `source = timetable` (idempotent start from a slot + date) or `source = manual` (extra class with clock range) |
| Teacher agenda | `GET /api/v1/attendance/agenda` | Dated list: scheduled slots + extras already created |

Mobile **Attendance** is that agenda: Take / Resume on a slot, plus an extra-class sheet. Reports show **date and clock range**, not period numbers.

Apply `apps/backend/migrations/006_timetable.sql` on the Supabase project if the columns are not present yet.

---

## Tenancy and roles

```
PLATFORM_ADMIN
  └── College
        ├── SUPER_ADMIN          desktop + org
        ├── DEPARTMENT_ADMIN     timetable, enrollment, department hub
        ├── TEACHER              agenda, capture, reports
        └── STUDENT              student-web
```

Every privileged call is scoped by `college_id` (and `department_id` where the role is departmental). Platform admin has no college; everyone else does.

---

## Stack

| Layer | Choice | Why |
|---|---|---|
| Mobile | React Native 0.88, Expo 58, React 19, Expo Router, Zustand, TanStack Query, MMKV | One codebase, Expo Go for field tests, tunnel-friendly |
| Admin | Electron + Vite + React 19 | College operators on a desk, dock icon Attend |
| Student | Vite React | Self-service without the native app |
| API | FastAPI, Uvicorn, Python 3.11, Pydantic | Typed HTTP, OpenAPI at `/docs` |
| Face | InsightFace buffalo_l, ONNX Runtime | Standard academic detector + ArcFace |
| Index | FAISS `IndexFlatIP` | Exact cosine on L2-normalized vectors; college-sized galleries |
| Data | PostgreSQL (Supabase), RLS on new tables | Source of truth; Storage for JPEGs |
| Auth | JWT (backend-issued) | Mobile, desktop, and web share the same login |
| Monorepo | npm workspaces, Turborepo | `npm run dev` runs API, tunnel, mobile, desktop, student-web, shared |
| Dev tunnel | Cloudflare `trycloudflare` (`apps/api-tunnel`) | Phone on cellular without a named hostname |

---

## Product surfaces

### Admin desktop

Top navigation, college mark in the header, dashboard as the operating picture. Users are grouped by **role**, then teachers by **department**.

| Login | Dashboard |
|---|---|
| ![Desktop login](docs/screenshots/desktop-login.png) | ![Desktop dashboard](docs/screenshots/desktop-dashboard.png) |

| Departments | Users |
|---|---|
| ![Departments](docs/screenshots/desktop-departments.png) | ![Teachers](docs/screenshots/desktop-users-teachers.png) |

| Subjects | Approvals |
|---|---|
| ![Subjects](docs/screenshots/desktop-subjects.png) | ![Approvals](docs/screenshots/desktop-approvals.png) |

### Mobile — department admin

Department hub (including **Timetable**), dashboard, enrollment.

| Login | Dashboard | Hub | Enroll |
|---|---|---|---|
| ![Mobile login](docs/screenshots/mobile-login.png) | ![Dept dashboard](docs/screenshots/mobile-dept-admin-dashboard.png) | ![Hub](docs/screenshots/mobile-dept-hub.png) | ![Enroll](docs/screenshots/mobile-enroll.png) |

### Mobile — teacher

Dated agenda (scheduled + extra), capture, reports.

| Home | Attendance | Timetable | Reports |
|---|---|---|---|
| ![Teacher home](docs/screenshots/mobile-teacher-dashboard.png) | ![Attendance](docs/screenshots/mobile-teacher-attendance.png) | ![Timetable](docs/screenshots/mobile-timetable.png) | ![Reports](docs/screenshots/mobile-teacher-reports.png) |

### Student web

![Student web](docs/screenshots/student-web.png)

---

## Repository layout

```
Attend/
├── apps/
│   ├── backend/          FastAPI, InsightFace, FAISS, SQL migrations
│   ├── mobile/           Expo Router (nested (main) tabs + timetable)
│   ├── admin-desktop/    Electron + Vite
│   ├── student-web/      Student-facing Vite app
│   └── api-tunnel/       Cloudflare quick tunnel for Expo on WAN
├── packages/shared/      Endpoints, roles, Zod
├── docs/                 Architecture notes, screenshots, install guides
├── scripts/              Dev preflight, tunnel wait
└── package.json          Turborepo scripts
```

---

## Quick start

**Need:** Node 18+, Python 3.11+, a Supabase project.

```bash
git clone <repo-url>
cd Attend
npm install
cp apps/backend/.env.example apps/backend/.env   # fill Supabase + JWT_SECRET
```

Run migrations in order in the Supabase SQL editor (`001` … including `006_timetable.sql` and later logo/storage migrations). Storage buckets `primary-faces`, `attendance-crops`, and `college-logos` are created by those migrations.

Seed a platform admin (hash a password with passlib bcrypt, insert `PLATFORM_ADMIN` into `users`).

```bash
npm run dev
```

Turbo starts backend, API tunnel, mobile (Expo `--tunnel`), admin desktop, student-web, and shared watch. API docs: [http://localhost:8000/docs](http://localhost:8000/docs).

```bash
npm run backend    # API only
npm run mobile     # waits for tunnel, then Expo
npm run desktop    # Electron
```

---

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` | backend | Data plane |
| `JWT_SECRET` | backend | Token signing |
| `EXPO_PUBLIC_API_URL` | mobile | API origin (tunnel URL in field tests) |
| `VITE_API_URL` | desktop / student-web | API origin |

See each app’s `.env.example`. Do not commit real `.env` files.

---

## API

OpenAPI is authoritative at `/docs`. Representative routes:

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/v1/auth/login` | JWT |
| `GET/POST` | `/api/v1/colleges` | Platform |
| `GET/POST` | `/api/v1/users` | Admin roles |
| `GET/POST` | `/api/v1/departments` | Super admin |
| `GET/POST` | `/api/v1/subjects` | Dept / teacher |
| `GET/POST/DELETE` | `/api/v1/subjects/.../timetable` | Slots + publish |
| `GET/POST` | `/api/v1/students` | Enroll (three poses) |
| `POST` | `/api/v1/recognize` · `/recognize/stream` | Stills vs live |
| `GET` | `/api/v1/attendance/agenda` | Teacher day plan |
| `POST` | `/api/v1/attendance` | Confirm roster |

---

## Deployment

- Domain and DNS: [docs/BUY_AND_DNS.md](docs/BUY_AND_DNS.md)
- API on a VPS (Docker, nginx, Let’s Encrypt): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Database and Storage stay on Supabase
- [Android](docs/install-android.md) · [iOS](docs/install-ios.md) · [Windows admin](docs/install-desktop.md)

Longer technical notes: [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md), [docs/SOFTWARE_DOCUMENTATION.md](docs/SOFTWARE_DOCUMENTATION.md), [docs/testing/TEST_MANUAL.md](docs/testing/TEST_MANUAL.md).

---

## Tooling

Cursor is used in this repository **only to create Git commits and to help diagnose and fix local errors** (dev tunnel, Expo, recognition scoring, UI regressions). Architecture, product decisions, and ownership stay with the Attend team.

---

## License

Private. All rights reserved.
