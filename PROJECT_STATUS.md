# PixelHire project status

PixelHire uses Cloud Firestore and Firebase Authentication for the hosted account workflow. The backend is connected to the dedicated Firebase project `pixelhire-practice-63d1a8`. Public Vercel deployment remains pending. The original development brief and 27 November 2026 checkpoint are in the session history.

## Connected Firebase project

The dedicated Firebase project has billing disabled, one Firestore Standard database in Singapore, the seeded reference data, and deployed Firestore rules and index exemptions. Email/password registration is enabled. The Firebase account app runs locally at `http://127.0.0.1:5174/register`. Its public web config and server credentials are in the ignored `.env.local` file. The credential-free demo runs separately on port 5173.

Live Chromium verification used a temporary preverified account to sign in, select a career and position from Firestore, start an interview, and recover it after a reload. The temporary account and its records were removed. Actual verification email delivery awaits the first real signup.

The setup guide uses the exact Firebase Auth authorized hostname for local testing and the default Firebase email action handler. PixelHire still accepts previously issued verification and password reset links that point to its own email action route.

## Architecture

React, Vite, and Tailwind serve the frontend. The same REST handler runs in Vite's development server and in a Vercel Node function. The API verifies Firebase ID tokens and keeps Firestore access server-side. Firestore stores user-scoped records and transactional quotas. Career seed entries are grouped by field and cached server-side to keep reads low. Speech, animation, and camera preview run in the browser. The credential-free demo uses a temporary server store and the reference question bank.

The current teen- and adult-facing release uses question-bank practice. All local and hosted runtime configurations disable Gemini. Automated provider tests use simulated responses and separate per-interview allowances for questions and evaluations. The defaults allow 16 question requests and three evaluation requests per interview within shared daily per-user and project limits. [Gemini API terms](https://aistudio.google.com/docs/terms#age-requirements)

The local demo entry explains that practice is available without an account. The demo page omits credential fields and continues to the requested workspace page. The focused auth suite and a live Chromium check verified this flow.

## Development checklist

| Phase | Delivered | Verification still needed |
| --- | --- | --- |
| 1. Foundation | Strict TypeScript, shared Zod contracts, Vite, route splitting, design tokens, and themes | Production routing after deployment |
| 2. Interface | Landing, Firebase auth forms and email action routes, setup wizard, workspace, profile, settings, privacy, terms, and 404 | Hosted email verification and password recovery |
| 3. Database and authentication | Firebase Auth, protected Firestore documents, owner-scoped account routes, and a seeded Spark project with rules and indexes deployed | Verify actual email delivery for a real account |
| 4. Characters | Replaceable Alex and Sarah pixel portraits, aligned expression, blink and mouth frames, office backgrounds, and missing-asset fallback | Physical playback with the browser's installed voices if available |
| 5. Interview room and voice | State machine, voice playback, editable transcripts, microphone and camera permission controls, silence cancellation, manual mode, skip, pause, resume, and finish | Physical microphone, camera, speaker, and browser-vendor recognition behavior |
| 6. Question generation | Role-specific bank questions, deterministic category limits, and mocked tests for provider output, follow-ups, and separate question and evaluation quotas | Current release verification is recorded below |
| 7. Persistence and results | Saved answers and historical career snapshots, refresh recovery, scoring rubric for saved evaluations, answer statistics, and print stylesheet | Hosted signup through email delivery |
| 8. Analytics | Actual history, grouping and filters, score trends, role-specific competencies, and recommendations | Review chart behavior with actual hosted evaluated sessions |
| 9. Security and QA | Verified-ID authorization, deployed Firestore rules, stale-request fencing, quota reservation, client credential scan, browser and unit suites | Confirm public origin and deployed app security after hosting setup |
| 10. Deployment | Environment template, Vercel SPA/API config, locked dependencies, production build, and operator README | Provision eligible hosting and verify the production HTTPS URL |

## Verification results

| Command or check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed. The production build also ran the TypeScript compiler. |
| `npm test` | 133 passed across 14 files, including answer recovery, browser media mocks, speech timing, basic report repair, date filtering, read throttling, setup preferences, account themes, and room controls. |
| `npm run test:e2e` | Five passed in Chromium against the real local demo API. Covered landing, keyboard focus, dark theme, protected routes, profile and settings, career search, a full custom-role interview, healthcare pause/resume and refresh, transcript review, skip and early-end counts, filtering and deletion. Tested desktop, 820 px tablet, and 390 px mobile room widths. |
| `npm run check:seed` | Passed. 16 predefined career fields, 122 positions, and 2,707 distinct question-bank entries. |
| `npm run build` | Passed. Vite wrote the optimized client build to `dist/`. |
| Production bundle credential scan | Passed. Built with synthetic Firebase Admin and Gemini credentials and scanned client output for the values and environment variable names. |
| HTTP security and concurrency | Mocked integration tests passed for authorization, cross-user isolation, malformed payloads, duplicate operations, recovery, and quota denial. The Firebase emulator test also checks actual transactions and quota races. |
| Native Vercel handler | Local health smoke returned HTTP 200. Vercel routing and hosting still need a deployment smoke test. |
| `npm run test:firebase` | Passed against Firebase Auth and Firestore emulators. Verified registration, verification, reset, records, ownership, access rules, account deletion, and transaction fencing. |
| `npm run test:e2e:firebase` | One passed in Chromium against Firebase emulators. Verified browser signup, email action handling, persistent profile edits, password reset, login with the new password, and account deletion. |
| Dependency audit | `npm audit --omit=dev` reported zero vulnerabilities after the Firebase dependency update. |
| Hosted services and physical audio/video | Firebase live sign-in and Firestore persistence verified in Chromium. Hosted verification emails, Vercel deployment, and actual device verification remain open. |

## Source and deliverables

The workspace started empty. The implementation added the following source groups.

| Location | Content |
| --- | --- |
| `src/App.tsx`, `src/pages/`, `src/lib/`, `src/ui.tsx`, `src/styles.css` | Routes, public pages, auth, setup, account preferences, dashboard, history, charts, and results |
| `src/interview/`, `public/avatars/`, `public/backgrounds/` | The animated interview room, speech and media hooks, device tests, avatar manifests, and art |
| `api/index.ts`, `server/` | Vercel adapter, REST endpoints, Firebase token verification, Firestore repository, transactional quotas, mocked provider tests, scoring, and analytics |
| `shared/contracts.ts`, `shared/catalog.ts`, `shared/questionBank.ts` | Validated request models, reference professions and competencies, and original question bank |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.env.firebase` | Firestore rules and indexes and local Auth/Firestore emulation |
| `scripts/seed-firestore.ts`, `shared/account.ts` | Firebase reference data bootstrap and account validation |
| `tests/e2e/`, `tests/firebase/`, and test files alongside the source | Browser, React, API, catalog, scoring, and Auth/Firestore emulator suites |
| `supabase/` | Original SQL archive from the first implementation |
| `package.json`, `package-lock.json`, tool configs, `.env.example`, `vercel.json`, `README.md` | Install, build, demo, verification, and deployment instructions |

## Run and continue

1. Run `npm run dev:demo` in the project directory and open `http://127.0.0.1:5173/`. Demo sessions survive browser refresh and reset when the server restarts. They use the question bank and display a transcript and practice statistics.
2. For durable practice, open `http://127.0.0.1:5174/register` while the Firebase-connected server is running. Restart it with `npm run dev -- --port 5174 --strictPort`. The README documents setup for a new Firebase project and the upcoming public deployment.
3. Use the automated provider tests to check question and evaluation logic with fictional answers. The current app uses the question bank for live practice.
4. Verify actual device behavior, replace the Alex and Sarah placeholders if approved frames are available, then follow the Vercel deployment and HTTPS verification steps. The repository contains original motion frames and approximate speaking animation. Browser speech quality and supported voices vary.

Question-bank reports are saved with session completion and can be rebuilt for older sessions that lack a summary. Reports preserve the distinction between skipped and unanswered questions. Speaking pace uses measured speech from unedited answers. History uses database pagination for chronological pages and labels interview start dates. Analytics uses completion dates for finished interviews and discloses when large result sets are capped.
