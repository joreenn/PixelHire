# PixelHire

PixelHire is a virtual job interview practice app. Choose a career, configure a practice session, and answer an animated interviewer by voice or text. Review your submitted answers, print your report, and track practice over time.

## Run the local demo

Install **Node.js 24** and npm. The following commands install the locked dependencies and start the demo from the project directory.

```sh
npm ci
npm run dev:demo -- --port 5173 --strictPort
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and select **Start Practicing**. You can also choose **Continue with Local Demo** on the sign-in page. [The local health endpoint](http://127.0.0.1:5173/api/health) should report `demo: true` and `aiAvailable: false`.

This mode runs the frontend and REST API together. It uses the local question bank and requires no accounts, API keys, database, or Docker. Practice records remain in server memory while the process runs and clear after a restart. Demo preferences are stored in the browser. Demo mode is available only on a local development server.

## Practice and career coverage

- Set the position, specialization, experience, interview type, difficulty, interviewer, and five, ten, or fifteen questions. Enter a custom career or position when needed.
- Practice with Alex or Sarah. Questions can be read aloud with subtitles. Speak or type, edit the transcript, and submit it when ready. Repeat a question, skip, pause, resume, or end early. The camera preview is optional.
- Practice with role-specific questions from the built-in question bank and review your transcript and completion summary. Custom roles use general practice questions. Previously saved scores remain available where present.
- With Firebase configured, your account retains interviews, reports, profile, and settings. View history and practice activity by career, print or save reports as PDF, and delete individual interviews or the account.

The catalog contains 122 positions across 16 fields and 2,707 original, distinct question-bank entries. The fields cover IT and computer science, healthcare and medical sciences, engineering, accounting and finance, business and management, sales and marketing, education, hospitality and tourism, architecture and design, arts and multimedia, psychology and social sciences, agriculture and environmental sciences, law and legal services, customer service and BPO, logistics and supply chain, and public administration. Example positions include Medical Technologist, Registered Nurse, Software Developer, QA Engineer, Accountant, and Civil Engineer.

## How it works

The React application uses TypeScript, Vite, React Router, Tailwind CSS, Lucide, Framer Motion, and Recharts. Speech synthesis, speech recognition, microphone visualization, video preview, and sprite animation run in the browser. The frontend sends relative REST requests to the same TypeScript handler in the Vite development server and on Vercel. The handler validates inputs with Zod, verifies Firebase ID tokens, and scopes Firestore data to the verified account. Firestore transactions enforce mutation leases across server instances. Firestore Security Rules deny direct client reads and writes.

| Location | Contents |
| --- | --- |
| `src/pages/` and `src/lib/` | Public and authenticated pages, session, API, and preferences |
| `src/interview/` | Interview room, media and voice controls, avatar renderer |
| `public/avatars/` and `public/backgrounds/` | Static portraits, animation frames, and office art |
| `api/index.ts` and `server/` | Vercel entry point, REST, persistence, reporting, request limits, and mocked provider tests |
| `shared/` | Validation contracts, career catalog, and question bank |
| `firebase.json`, `firestore.rules`, `firestore.indexes.json` | Firebase Emulator Suite configuration, Firestore access rules, and index exemptions |
| `scripts/seed-firestore.ts`, `tests/firebase/` | Firestore reference seed and Auth/Firestore emulator smoke tests |
| `tests/` | Catalog, frontend, and browser tests. Backend tests sit with the server code |

## Configure Firebase

PixelHire uses Cloud Firestore for durable records and Firebase Authentication for email/password accounts. Firebase's Spark plan includes one free Firestore database with 1 GiB of storage, 50,000 document reads and 20,000 writes per day. Firebase email verification and password reset have separate sending limits. PixelHire stores reference questions in compact documents and loads them by career to limit database reads. [Firebase pricing](https://firebase.google.com/pricing) · [Firestore quotas](https://firebase.google.com/docs/firestore/pricing#free-quota) · [Firebase Auth limits](https://firebase.google.com/docs/auth/limits)

### Test with Firebase locally

Install the Firebase CLI and Java 21 or newer. Run the emulators in one terminal, then seed and start the app in a second terminal.

```sh
npm run firebase:emulators
```

```sh
npm run firebase:seed:emulator
npm run dev:firebase
```

Open [http://127.0.0.1:5173/register](http://127.0.0.1:5173/register) and use a fictional address. Open the verification link printed by the Auth emulator in its terminal. The emulator config uses project `demo-pixelhire` with Auth on port 9099 and Firestore on port 8080. Emulators run locally and start with empty data. Seed again after restarting them. Use a free port, such as `npm run dev:firebase -- --port 5174`, if the local demo already occupies 5173. [Firebase Local Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure) · [Auth emulator email flows](https://firebase.google.com/docs/emulator-suite/connect_auth)

### Set up a hosted Spark project

1. Create a Firebase project on the **Spark** plan in the Firebase console. Add a Web app and copy its configuration. It supplies the `VITE_FIREBASE_*` variables below. [Add Firebase to a web app](https://firebase.google.com/docs/web/setup)
2. In **Authentication → Sign-in method**, enable **Email/Password**. Set the password minimum to 12 characters if you configure a project password policy. In **Authentication → Settings → Authorized domains**, add the exact hostname you use to open PixelHire. For the local URLs in this guide, add `127.0.0.1`. If you use `localhost` instead, add `localhost`. Enter hostnames without a scheme, port, or path. In **Authentication → Templates**, use Firebase's default hosted email action handler for email verification, password reset, and email address recovery. If the project has a custom action URL, restore the Firebase default for newly sent emails. [Password sign-in](https://firebase.google.com/docs/auth/web/password-auth) · [Authorized domains for email actions](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions#passing_state_of_a_continue_url_in_email_actions) · [Firebase email action handlers](https://firebase.google.com/docs/auth/custom-email-handler)
3. Create the default **Cloud Firestore Standard** database. Use the rules and index exemptions in this repository for a dedicated PixelHire database. Install the Firebase CLI, then deploy the database configuration with the exact project ID. [Firestore setup](https://firebase.google.com/docs/firestore/quickstart) · [Index configuration](https://firebase.google.com/docs/reference/firestore/indexes)

   ```sh
   firebase login
   firebase deploy --only firestore --project YOUR_PROJECT_ID
   ```

4. In **Project settings → Service accounts**, obtain Admin SDK credentials for that project. Put the credential values in a copy of [`.env.example`](.env.example) named `.env.local`. Keep the downloaded JSON, the values of server credentials, and actual environment files out of Git and chat. Firebase Admin uses privileged access, and the REST API verifies ID tokens and scopes operations to the signed-in user. [Firebase Admin setup](https://firebase.google.com/docs/admin/setup) · [Verify ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | The Firebase Web app's API key from `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | The Web app's `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` and `FIREBASE_PROJECT_ID` | The same Firebase project ID in both variables |
| `VITE_FIREBASE_APP_ID` | The Web app identifier from `appId` |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Optional public reCAPTCHA v3 site key for hosted Firebase App Check |
| `FIREBASE_CLIENT_EMAIL` | Server-only service account `client_email` |
| `FIREBASE_PRIVATE_KEY` | Server-only service account `private_key`. Supports the PEM text or literal `\\n` newlines. |
| `APP_URL` | Exact app origin, such as `http://127.0.0.1:5173` or the Vercel HTTPS origin |
| `DEFAULT_TIMEZONE` | Fallback analytics time zone, defaulting to `Asia/Manila` |

5. Seed the reference questions and test a real account. `firebase:seed` reads `.env.local` and writes the reference documents to the Firebase project identified in that file. It leaves existing user records intact. Reopen the app at the authorized local hostname.

   ```sh
   npm run firebase:seed
   npm run dev
   ```

   Open [http://127.0.0.1:5173/register](http://127.0.0.1:5173/register) and register with a test email address. Complete verification on Firebase's hosted page, return to PixelHire, and start a basic interview. Check history after a refresh and test password recovery. The local Firebase emulator and the separate demo can be used without hosted credentials.

### Protect hosted sign-up

PixelHire shows the same confirmation for new and existing addresses. Keep email enumeration protection enabled in Firebase Auth. Firebase can still return an account-exists error directly from its sign-up service, so enable provider-side abuse protection before opening public registration. [Google’s email enumeration guidance](https://docs.cloud.google.com/identity-platform/docs/admin/email-enumeration-protection)

Register the hosted web app in Firebase App Check with a reCAPTCHA v3 key for its hostname. Keep the reCAPTCHA secret in the Firebase console and set `VITE_FIREBASE_APP_CHECK_SITE_KEY` to the public site key for the hosted build. After deployment, confirm that sign-up, sign-in, and password recovery generate verified requests in the App Check dashboard. Then enable enforcement for **Authentication** if available in the project. Use the Firebase emulators for local testing. [Web App Check setup](https://firebase.google.com/docs/app-check/web/recaptcha-provider) · [App Check enforcement](https://firebase.google.com/docs/app-check/enable-enforcement)

### Update the reference catalog

Edit `shared/catalog.ts` or `shared/questionBank.ts`, then run the relevant Firebase seed command. The seed replaces the reference documents with the definitions in those files. Stable IDs preserve career references and saved interviews retain the career and position names from the session. The `supabase/` directory contains the original database implementation's SQL archive.

## Practice mode and limits

PixelHire uses the built-in question bank for this release, which supports teens and adults. The app has no switch to enable Gemini. Automated tests use simulated provider responses. [Gemini API terms](https://aistudio.google.com/docs/terms#age-requirements)

An interview can contain up to 15 questions and an answer up to 5,000 characters. The `MAX_QUESTIONS_PER_INTERVIEW` and `MAX_ANSWER_CHARACTERS` values in [`.env.example`](.env.example) can lower those limits. Firebase applies separate limits to Firestore storage and operations and to authentication emails. [Firestore quotas](https://firebase.google.com/docs/firestore/pricing#free-quota) · [Firebase Auth limits](https://firebase.google.com/docs/auth/limits)

The mocked provider tests cover separate request allowances for questions and evaluations. The default allowances are 16 question requests and three evaluation requests over the life of an interview. Both count toward shared per-user and per-project daily limits, which reset at midnight UTC. A question retry uses only the question allowance within that interview.

## Browser voice and avatar assets

Use current desktop Chrome or Edge for the widest coverage of the browser speech APIs. Use HTTPS in production or the local loopback URL during development. Microphone and camera access require permission. Voice availability and quality vary with the browser, operating system, and selected English voice or recognition language. Where recognition is unavailable, type your answer. If speech synthesis is unavailable, read the question as text. Browser speech recognition may require internet access. [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API) · [Microphone and camera permissions](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

The supplied Alex and Sarah sprites are replaceable placeholders at `public/avatars/alex/` and `public/avatars/sarah/`. Use the following layout for approved art.

1. Put each character's base portrait at `idle.png` in the corresponding folder. Use aligned, transparent PNG frames for expressions, blinking, and mouth shapes, with the same canvas and framing for every pose.
2. Keep the manifest's frame keys and update the PNG filenames in `manifest.json`. Set `placeholder` to `false` for approved art. Missing optional frames fall back to the base portrait. With no usable portrait the app displays an initial.
3. Replace `public/backgrounds/office.png` and `neutral-office.png` to update the pixel-art scenery. Keep the filenames unless you also update the references in the room. Reload and test both interviewers, reduced motion, missing frames, and speaking transitions.

Mouth movement follows speech playback events and approximates speaking. The original placeholder frames can be regenerated with `node src/interview/generateAssets.mjs`, which rewrites the bundled art files.

## Reports, privacy, and data retention

For reports with a saved evaluation, the scoring rubric weights answer relevance (25%), knowledge (25%), communication (20%), structure (15%), and completeness (15%). Analytics use only saved scores for score averages and show competencies within their career and role. The streak counts consecutive calendar days with a completed interview, beginning today if you completed one today, or yesterday otherwise. It uses the profile timezone and includes basic sessions. Weekly and monthly activity count completed interviews in the last seven and thirty calendar days.

PixelHire stores submitted answer text and optional timing data. Webcam preview stays on the device. The browser vendor may process microphone audio for recognition. Use typed answers to avoid browser speech processing. The current app keeps interview questions and answers out of Gemini. Use fictional examples and leave personal, patient, employer, financial, and other confidential information out of practice answers.

Interview history is retained in Firestore until deletion. An interview document contains the questions, answers, and evaluation, so deleting the interview removes those together. Firestore retains usage counters and a start-operation marker to prevent a stale request from recreating the interview. Account deletion removes the Firebase Auth user, profile, preferences, and interviews. A minimal deletion marker prevents in-flight requests from restoring data. Aggregate project usage contains no user identity. External provider logs and backups follow the providers' own terms. Feedback is for educational interview practice. See `/privacy` and `/terms` in the app.

## Tests and build

```sh
npm run lint
npm run typecheck
npm test
npm run check:seed
npm run test:e2e:install
npm run test:e2e
npm run test:firebase
npm run test:e2e:firebase
npm run build
```

Vitest covers the catalog, server behavior, and React components. Playwright uses Chromium and starts the demo on `http://127.0.0.1:4173`. Leave that port free. The browser installer uses the project's `.playwright/` cache unless `PLAYWRIGHT_BROWSERS_PATH` is set. The build writes static frontend assets to `dist/`. Use `npm run dev` to exercise the local API alongside the frontend.

`npm run test:firebase` uses the installed Firebase CLI and Java to start isolated Auth and Firestore emulators. It exercises account registration and verification, password reset, scoped account preferences, durable interview operations, Firestore access rules, and account deletion. `npm run test:e2e:firebase` also exercises the account screens in Chromium on port 5180. Leave ports 8080 and 9099 free for the emulators. Confirm hosted email delivery and physical microphone, speaker, and camera behavior separately. Automated voice tests use browser mocks. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for observed results.

## Deploy to Vercel

Vercel Hobby is for eligible personal, non-commercial use and has usage limits. The app can run on the Vercel-provided HTTPS subdomain. Use Firebase's Spark plan for the documented configuration. Reassess terms and costs before commercial deployment. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel terms](https://vercel.com/legal/terms)

1. If starting without Git, run `git init -b main`. Review `.gitignore` and `git status --short`. Stage the source and check `git diff --cached --name-only` for secret files and local artifacts before committing. Create or connect an eligible personal GitHub repository. For a new remote, substitute your account and repository below.

   ```sh
   git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPOSITORY.git
   git push -u origin main
   ```
2. Import the repository into Vercel. Use the **Vite** preset, **Node.js 24.x**, the `npm run build` build command, and `dist` output. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
3. Complete the hosted Firebase setup and copy the required variables into Vercel. Add the Vercel hostname to Firebase Auth **Authorized domains** and set `APP_URL` to the exact production HTTPS origin. Use the hosted Firebase environment values on Vercel. The committed `.env.firebase` file is for local emulator use.
4. Deploy. The checked-in `vercel.json` routes `/api/*` through the Node function and supports direct navigation or reload on frontend routes. Verify that `/api/health` returns JSON with `demo: false`, and that an unauthenticated request to `/api/careers` receives an authorization error.
5. With a test account, verify email confirmation, password recovery, the career catalog, both portraits, speaking and microphone permissions over HTTPS, persistence across reload, and interview and account deletion.

## Known limits and future work

- Transcription can miss words or punctuation. Review and edit transcripts before submission. Speaking pace uses measured speech from unedited voice answers and appears only when enough timing is available.
- Question-bank reports include submitted answers and practice statistics. Historical reports with scores are educational feedback.
- Practice duration excludes explicit pauses. If you leave a session running, the active timer includes time away.
- Recent and oldest History pages use database cursors. Filtered History and Analytics use at most 500 candidate records and show a notice if results are partial. History dates use the start of the interview. Analytics uses completion dates for finished interviews.
- Authenticated reads use a per-instance request limit without writing Firestore counters. Updates and account deletion still use shared Firestore rate limits.
- The existing asset manifest can support professional portraits, additional interviewers, and more detailed mouth animation.
- Possible extensions include additional interview languages, resume-guided practice, and administrator-managed question banks.
