# CareerOS — Personal Career Operating System

CareerOS is a full-stack AI-assisted career guidance platform for undergraduate engineering students. It organizes all eight career-building capabilities into a structured **three-group workspace** connected through **one central contextual AI Career Companion** powered by Google Gemini Function Calling and grounded in curated career, course, project, opportunity, and job datasets.

---

## Free-Tier Production Stack (Zero Billing / Zero Autopay)

* **Hosting (Frontend + Backend):** **Render Free Web Service** (Node.js runtime serving `client/dist/` + `/api/*` Express API)
* **Auth & Database:** **Firebase Spark Plan** (Firebase Authentication + Cloud Firestore)
* **AI Model:** **Google Gemini API Free Tier** (`gemini-2.5-flash` via Google AI Studio API key)
* **Source & Continuous Deploy:** Public **GitHub** repository connected to Render (`render.yaml`)

*(Previous Cloud Run configuration files are preserved for reference in `archive/cloud-run/`.)*

---

## Architecture & Three-Group Module Map

### Public Routes (No Login Required)
* `/` — Landing page & structured discovery overview
* `/how-it-works` — Methodology & guidance disclaimer
* `/explore` — Public career directory preview
* `/login` & `/register` — Firebase Auth sign-in/registration + 1-click **Demo Student Workspace** (`Ananya Sharma` populated demo & `Blank Onboarding` toggle)

### Authenticated Student Workspace
* **Overview (`/app/overview`):** Real database progress summary, active career goal, roadmap status, skill readiness, saved opportunities, and activity log.
* **1. DISCOVER**
  * **Discover Careers (`/app/discover`, `/app/discover/:careerId`):** 5-step guided assessment for undecided or exploring students; generates Top 3 matches, compatibility percentages, matching/missing skills, Gemini-personalized explanations, side-by-side comparison, and alternative career pathways.
* **2. CAREER DEVELOPMENT**
  * **My Roadmap (`/app/roadmap`):** Short-term and long-term goals, weekly milestones linked to courses and projects, progress persistence, and target-career regeneration.
  * **Learn & Upskill (`/app/learn`):** Skill-gap bar visualization (`recharts`), daily learning goals, weekly tasks, and verified course catalog ranked by missing skills.
  * **Build & Showcase (`/app/build`):** Skill-matched projects, folder blueprints, `README.md` template generator, GitHub URL tracking, and build status.
* **3. CAREER LAUNCH**
  * **Professional Identity (`/app/identity`):** Server-side PDF resume text extraction & transparent Readiness Checklist (never claims guaranteed ATS pass), LinkedIn profile assistant, and GitHub public repository inspector.
  * **Opportunities Hub (`/app/opportunities`):** Hackathons, fellowships, workshops, and competitions with filters, bookmarking, automatic expired-deadline closing, and provenance metadata.
  * **Internships & Jobs (`/app/jobs`):** Role-by-role matching (`matching_skills`, `missing_skills`, `match_pct`), eligibility info, and manual external application links.
  * **Application Tracking (`/app/applications`):** Manual pipeline tracker (`Interested` → `Saved` → `Applied` → `Interview` → `Rejected` → `Selected`).
* **Central Intelligence & Account**
  * **AI Career Companion (`/app/companion` + Global Slide-Over Drawer):** One central Gemini Function Calling agent aware of `activeModule` and `selectedRecord`, backed by 11 specialized tools (`getStudentProfile`, `getCareerRequirements`, `analyseSkillGap`, `generateRoadmap`, `searchCourses`, `recommendProjects`, `searchOpportunities`, `analyseResume`, `matchJobs`, `updateProgress`, `generateWeeklyPlan`) with explicit user confirmation before mutating saved state.
  * **My Profile (`/app/profile`):** Edit academic background, skills, subjects, interests, strengths, and portfolio links.
  * **Dataset Admin (`/admin`):** Browse all 5 catalog datasets and import CSV/JSON records with schema validation, duplicate detection, URL/date verification, and automatic expired-opportunity closing.

---

## Transparent Live vs. Demo Mode

* **Live Mode:** Active when `GEMINI_API_KEY` and `FIREBASE_*` credentials are configured. Authenticated student progress persists in **Cloud Firestore** (never on Render's ephemeral disk), and the Central AI Companion uses live Gemini Function Calling.
* **Demo Mode:** Available on `/login` for public hackathon judges without creating an account. In production (`NODE_ENV=production` or Firebase-configured mode), Demo Mode runs strictly **in-memory** so it never relies on Render's local filesystem or writes demo data into live Firestore.

---

## Local Development

```bash
npm install
npm --prefix client install
npm --prefix server install
cp .env.example .env
npm run dev
```
* Frontend (Vite): `http://localhost:5173`
* Backend API (Express): `http://localhost:8080`

Typecheck, automated test suite, and production build:
```bash
npm run typecheck
npm test
npm run build
npm start
```

### Automated Test Suite
`npm test` runs both backend and frontend Vitest suites:
* **Server Unit Tests (`server/src/__tests__/unit.test.ts`):** Assessment scoring consistency, skill-gap percentage & word-boundary matching, Resume Analyser metric/skill extraction, and automatic expired-opportunity status closing.
* **Backend API Integration Tests (`server/src/__tests__/api.test.ts`):** Supertest checks against Express for `/api/health`, `/api/status`, Demo Mode authentication/isolation, catalog pagination (`limit`/`offset`), security response headers, and `compression` encoding.
* **Frontend Component & Accessibility Tests (`client/src/__tests__/components.test.tsx`, `client/src/__tests__/workspace.test.tsx`):** React Testing Library + `axe-core` accessibility audits covering form error ARIA wiring, progressbars/checkboxes, `LandingPage`, `PublicLayout`, `ExploreCareersPage`, `LoginPage` Demo Mode, `DiscoverPage`, `RoadmapPage`, `WorkspaceLayout`, and `ContextualAgentDrawer` keyboard `Escape` handling.

---

## Firebase Spark Setup (Free Tier)

1. Go to [Firebase Console](https://console.firebase.google.com/) → **Create a project** (you do **not** need to upgrade to Blaze).
2. Enable **Firestore Database** (Production mode).
3. Enable **Authentication → Sign-in method** → **Email/Password** and **Google**.
4. Under **Project Settings → General → Your apps (`</> Web`)**, copy:
   * `VITE_FIREBASE_API_KEY`
   * `VITE_FIREBASE_AUTH_DOMAIN`
   * `VITE_FIREBASE_PROJECT_ID`
5. Under **Project Settings → Service accounts → Generate new private key**, download the JSON file (keep it **outside** this repository) and copy:
   * `FIREBASE_PROJECT_ID` (`project_id`)
   * `FIREBASE_CLIENT_EMAIL` (`client_email`)
   * `FIREBASE_PRIVATE_KEY` (`private_key`)
6. Deploy Firestore security rules from this repo:
   ```bash
   firebase login
   firebase use <YOUR_FIREBASE_PROJECT_ID>
   firebase deploy --only firestore:rules
   ```
   *(Catalog collections auto-seed into Firestore on server boot if empty, or you can run `npm run seed:firestore` locally with `.env` populated.)*

---

## Gemini API Free-Tier Setup

1. Open [Google AI Studio](https://aistudio.google.com/apikey) and click **Create API key**.
2. Set `GEMINI_API_KEY` (server-side only) and `GEMINI_MODEL=gemini-2.5-flash`.

---

## Render Free Web Service Deployment

1. Push this repository to a **public** GitHub repository (verify `.env` and `server/data/` are ignored by `.gitignore`).
2. Sign in to [Render](https://dashboard.render.com/) → **New + → Web Service** (or **Blueprint** using `render.yaml`), and connect your GitHub repository:
   * **Runtime:** Node
   * **Plan:** Free
   * **Build Command:** `npm install && npm --prefix client install && npm --prefix server install && npm run build`
   * **Start Command:** `npm start`
   * **Health Check Path:** `/api/health`
3. Add the **Environment Variables** in Render Dashboard → **Environment**:
   * `NODE_ENV` = `production`
   * `GEMINI_MODEL` = `gemini-2.5-flash`
   * `GEMINI_API_KEY` = *(from Google AI Studio)*
   * `SESSION_SECRET` = *(random 32+ char string)*
   * `FIREBASE_PROJECT_ID` = *(from Firebase service account JSON)*
   * `FIREBASE_CLIENT_EMAIL` = *(from Firebase service account JSON)*
   * `FIREBASE_PRIVATE_KEY` = *(paste the `"private_key"` value from Firebase service account JSON)*
   * `VITE_FIREBASE_API_KEY` = *(from Firebase Web app config)*
   * `VITE_FIREBASE_AUTH_DOMAIN` = *(from Firebase Web app config)*
   * `VITE_FIREBASE_PROJECT_ID` = *(from Firebase Web app config)*
   * `ADMIN_EMAILS` = *(your admin email)*
4. After the first deploy completes, copy your `https://<your-app>.onrender.com` URL and add `<your-app>.onrender.com` to **Firebase Console → Authentication → Settings → Authorized domains**.
5. Test `/api/status` and test the app in an **Incognito** browser window.
