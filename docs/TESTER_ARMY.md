# Tester Army: isolated Starlight publishing journeys

The suite exercises the actual optimized Angular 22.2 build and real Flask application using a temporary SQLite database. It runs without model calls, saved credentials or hosted services. Node 24.22.0, e2e 0.26.1, @e2e-dev/web 0.17.2 and Playwright 1.65.1 were used locally. The existing application dependency versions are preserved.

## Run locally

From the repository root:

```sh
npm ci --prefix starlight-ng
python3 -m venv .venv-tester-army
.venv-tester-army/bin/python starlight-ng/scripts/setup-tester-python.py
cd starlight-ng
npx playwright install chromium
npm run build:prod -- --base-href /
E2E_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 CI=1 npm run test:tester-army:ci
```

The Python setup script installs the existing pinned backend dependencies, excluding the PostgreSQL driver because these tests use SQLite. Local verification used Python 3.13.2; the new CI workflow uses Python 3.12. The existing backend virtual environment and databases are preserved.

## Verified journeys

| Journey | Real postconditions |
| --- | --- |
| Search | Seeded published story found; nonexistent search shows empty state |
| Community and article | Science category links to the real article; HTML body renders; anonymous comment sign-in prompt |
| Session/comment/bookmark | Real login cookie, submitted response and saved story survive navigation/reload |
| Guard and failed login | Protected publishing redirects to login; bad credentials produce visible error |
| Story titles (new and edit) | Both editors accept 5–200 Unicode code points after trimming. The field keeps the full text for correction when a title exceeds the limit. |
| Writing lifecycle | Registration, local TinyMCE typing, held request and simulated failure, retry with preserved draft, My Stories, edit title/body, reload persisted article, confirm deletion and prove search absence |
| Author following | Follow/unfollow state survives reload; author route lists published story |
| Responsive navigation | 375px and 1440px, light/dark themes, no horizontal overflow, rendered feed evidence and actual menu navigation |
| Response lifecycle | Card response create/edit/delete, native confirmation, reload and article absence |
| Search categories | Science finds story, Fantasy is empty, clear resets results |
| Profile and logout | Name changes survive reload; logout removes server session and protected bookmark API denies access |
| Development recovery | Real local development reset token, new password login; no email service invoked |
| Reduced motion | Actual Chromium media emulation at both widths; cards remain opaque/readable, animation duration reduced, no overflow |
| Confirmed deletion | Search, community and Reading List remove the final card and show the empty state. The tests simulate the deletion response and seed the Reading List response separately to keep the shared story intact. |
| Edit failure | A delayed failed update locks title and body only while pending. The editor retains the submitted text for retry. |

The reduced-motion journey uses a separately owned Playwright browser within the official e2e test because the SDK's web engine does not expose media emulation. It closes that browser and its contexts in `finally`. The other journeys use the SDK browser fixture directly. All steps are deterministic, and the report records zero model calls/tokens.

## Isolation and evidence boundaries

`tester-server.py` disables dotenv loading, replaces the secret/database configuration with synthetic values, seeds local author/reader accounts, and starts Flask on the runner's free loopback port. The runner probes `/api/health` for readiness. Its database directory is deleted when the server terminates normally. The real built JavaScript is served with only its fixed production API origin rewritten to the local origin, so requests exercise real Flask handlers and cookies. Production API configuration stays unchanged.

The test server mirrors the exact Bootstrap 5.3.2 and Bootstrap Icons 1.11.1 CDN dependencies from development packages. Every browser blocks non-loopback requests. The optimized build inlines Google font CSS; remote font files are blocked and system fallback fonts are used. Live Render, GitHub Pages subpath routing/CDN, PostgreSQL, email delivery, external images and externally hosted font rendering are not verified. There are no implemented admin routes, so no admin coverage is claimed. Profile avatar selection previews a local file but has no implemented upload persistence, and is not claimed as an upload journey.

The browser database is shared within one serial run and recreated for the next run. Accounts/content are entirely synthetic. No original user databases, environment files or production credentials are read. Existing CI/deployment workflows are preserved. The new workflow has read-only repository permissions and uploads reports; it performs no deployment.

The SDK report is `starlight-ng/.e2e/report.json`; normal screenshots/traces are under `.e2e/results/`, with two reduced-motion full-page screenshots directly under `.e2e/`. Four ordinary screenshots capture mobile/desktop light/dark after finite entrance animations finish. Temporary capture artifacts are ignored by Git.

## Bugs fixed and regression checks

Angular 22 changed the default component strategy to OnPush, while Angular 21+ defaults to zoneless operation. Existing components use imperative HTTP subscriptions. Real successful HTTP requests left search, community/article loading and login error UI stale. The app now explicitly preserves its existing ZoneJS architecture through supported `bootstrapModule.applicationProviders`, and its legacy components declare `ChangeDetectionStrategy.Eager`. This restores normal asynchronous rendering without adding test-only detection calls. See the [Angular strategy API](https://angular.dev/api/core/ChangeDetectionStrategy), [Zone provider API](https://angular.dev/api/core/provideZoneChangeDetection) and [zoneless guide](https://angular.dev/guide/zoneless).

TinyMCE Angular defaults to a cloud script even when `base_url` points to local assets. The app now provides the supported local script source, and editor URLs resolve against `document.baseURI` for GitHub Pages subpaths. See the [official TinyMCE Angular reference](https://www.tiny.cloud/docs/tinymce/latest/angular-ref/). Icon-only post/comment edit/delete buttons now have explicit accessible names. Browser inspection also exposed Bootstrap navbar column layout clipping desktop links and crowded mobile authentication links hiding the menu button. The navigation now declares its row layout, preserves mobile authentication in both the header and menu, exposes the complete menu button, and uses 44px menu/theme controls. Dashboard header text/background follow the existing theme variables. The visual journey checks the relevant navigation bounds as well as document overflow. Reduced-motion preferences suppress prolonged entrance/transition movement while preserving visible content.
