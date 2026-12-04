# CareerOS Automated Testing & Verification Strategy

CareerOS uses **Vitest**, **Supertest**, **React Testing Library (`jsdom`)**, and **`axe-core`** across backend and frontend suites to verify business logic, API security boundaries, Firestore persistence, AI fallbacks, WCAG accessibility, and complete end-to-end student journeys.

---

## Quick Commands

Run from the repository root (`/`):

| Command | Scope | What It Executes |
| :--- | :--- | :--- |
| `npm test` | Full Suite | All backend and frontend unit, integration, E2E, and accessibility tests (`38` tests across `8` files) |
| `npm run test:unit` | Unit Tests | Career scoring, roadmap builder, resume word-boundary matching, auth helpers, UI primitives, and Firebase error translation (`server/src/__tests__/unit.test.ts`, `client/src/__tests__/components.test.tsx`, `client/src/__tests__/auth.test.tsx`) |
| `npm run test:integration` | Integration Tests | Express API routes, Demo Mode isolation, Firebase token/Admin diagnostics, Firestore adapter CRUD & UID isolation, Gemini fallbacks, and frontend workspace flows (`server/src/__tests__/api.test.ts`, `server/src/__tests__/auth-firestore.test.ts`, `client/src/__tests__/workspace.test.tsx`) |
| `npm run test:e2e` | End-to-End Tests | Multi-step onboarding -> all 8 CareerOS modules -> upload & input validation -> cross-student boundary -> AI Companion (`429` rate-limit resilience & non-fabrication) -> re-login persistence (`server/src/__tests__/e2e.test.ts`) |
| `npm run test:a11y` | Accessibility Audit | Automated `axe-core` WCAG 2.1/2.2 checks across all 16 public and workspace routes (`client/src/__tests__/a11y.test.tsx`, `components.test.tsx`, `workspace.test.tsx`) |
| `npm run typecheck` | Type Safety | Strict TypeScript checks (`tsc --noEmit`) for both `client/` and `server/` |
| `npm run build` | Production Build | Client TypeScript + Vite code-split production build (`client/dist/`) and server TypeScript compilation (`server/dist/`) |

---

## Test Suite Breakdown

### 1. Backend (`server/src/__tests__/`)
* **`unit.test.ts` (7 tests):**
  * Guided assessment scoring (`scoreCareersForStudent`) across undecided/exploring profiles.
  * Milestone roadmap generation (`buildRoadmapForCareer`).
  * Word-boundary regex resume skill extraction (`extractSkillsFromText` — prevents `"projects"` matching `"ts"` -> `TypeScript`, extracts `Docker & Containers`, detects `F1`/`AUC` metrics, avoids ATS pass guarantees).
  * Password hashing/verification (`scrypt`), HMAC local JWT verification/tamper rejection, and CSV/JSON dataset parsing + expired opportunity auto-closing.
* **`auth-firestore.test.ts` (9 tests):**
  * Clear `401` diagnostic when a Firebase JWT arrives without server Firebase Admin keys.
  * Mocked Firebase ID token verification & expiry rejection.
  * In-memory Firestore adapter read/write verification (`getUserBundle`, `updateProfile`, `saveAssessment`, `saveRoadmap`, `updateRoadmap` milestone check/uncheck without `undefined` properties, plus per-UID isolation and `bundleCache` read optimization + write invalidation).
  * `parseFirebasePrivateKey` edge cases (escaped/double-escaped/multiline/trailing-comma keys), live `/api/status` & `/api/health/firestore` write+read diagnostic probe, and strict refusal to fall back silently when Firestore fails.
  * Live Firebase mode admin-only RBAC (`403` for non-admin student vs `200`/`201` for `ADMIN_EMAILS`, rejecting `.exe` upload `400`).
  * Malformed/empty/503 Gemini API fallbacks, identical-input explanation caching, and confirmable AI agent actions (`/api/agent/chat` + `/api/agent/confirm`).
* **`api.test.ts` (4 tests):**
  * `/api/health`, `/api/status`, `/api/public/careers`, security headers, `401` on unauthenticated/spoofed requests, Demo Mode populated/fresh reset, and 8-module API workflow + admin CSV ingestion.
* **`e2e.test.ts` (2 tests):**
  * Realistic student end-to-end journey across public catalog, invalid registration/login rejection, Discover -> Roadmap -> Learn (`enroll` + daily goals) -> Build (`README` + progress) -> Opportunities (`open` filter) -> Identity (rejecting `.exe` upload, SSRF GitHub URL rejection, `.txt` resume extraction) -> Jobs & Application Tracker (`400` on invalid status, cross-student `404` isolation) -> AI Companion (`searchOpportunities`) -> re-login state persistence.
  * Simulated `429 RESOURCE_EXHAUSTED` Gemini failure verifying transparent rate-limit disclosure without crashes.

### 2. Frontend (`client/src/__tests__/`)
* **`components.test.tsx` (5 tests):** Design primitives (`Input` ARIA wiring, `ProgressBar`, `ErrorBanner`), `LandingPage`, `PublicLayout` footer Demo Mode disclosure, and `ExploreCareersPage` filtering + `axe-core`.
* **`workspace.test.tsx` (4 tests):** `LoginPage` Demo Mode navigation, `DiscoverPage` wizard navigation, `RoadmapPage` `role="checkbox"` persistence toggle, and `WorkspaceLayout` + `ContextualAgentDrawer` `Escape` key closing + `axe-core`.
* **`auth.test.tsx` (3 tests):** Friendly Firebase error translation (`formatFirebaseAuthError`), registration -> session reload persistence -> `signOut` storage cleanup, and failed login alert feedback.
* **`a11y.test.tsx` (4 tests):** `axe-core` audit covering `HowItWorksPage`, `RegisterPage`, `OverviewPage`, `LearnPage`, `BuildPage`, `OpportunitiesPage`, `IdentityPage`, `JobsPage`, `ApplicationsPage`, `CompanionPage`, `ProfilePage`, `CareerDetailPage`, and `AdminDatasetsPage` (run in `jsdom` with `color-contrast` disabled; foreground/background token contrast verified deterministically above 4.5:1 WCAG AA).

---

## Reproducing Locally

```bash
npm install
npm --prefix client install
npm --prefix server install
npm run typecheck
npm test
npm run build
```
