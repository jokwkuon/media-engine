# Media Engine dashboard

[Local editorial production and finished media](production/editorial/README.md)

Media Engine is a private, multi-brand workspace for research, analytics, content planning, calendar drafts and slideshow production. LangGraph runs the intelligence workflow and ChatOllama provides local inference.

## Local setup

1. Use Node.js 22 or later. This branch was verified with Node.js 24.
2. From the repository root, run `cd dashboard && npm ci`.
3. Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for an authorized workspace. These variables reach the browser. Service-role keys and database passwords belong outside the dashboard environment.
4. Start Ollama and install the model with `ollama pull qwen3:8b`. Confirm the model with `ollama list`. Set `OLLAMA_BASE_URL` if Ollama runs outside the Next.js host or WSL distro. Change `OLLAMA_MODEL` to select another installed chat model with structured output support.
5. Review and replay the migrations against an isolated Supabase project before applying them to a shared environment. The approval endpoint and calendar-to-slideshow handoff require migration `20261129012159_stabilize_approvals_and_slide_sources.sql`.
6. Run `npm run dev` and open [localhost:3000](http://localhost:3000). Sign in with an existing Supabase Auth user.

Docker Desktop with WSL integration is required for a full local Supabase stack. The embedded PostgreSQL regression suite does not require Docker. FFmpeg and ImageMagick are optional for future media processing and are unused by the current Canvas PNG editor.

## Verification

| Command | Coverage |
| --- | --- |
| `npm run lint` | ESLint and React rules |
| `npm run typecheck` | TypeScript |
| `npm test` | Proposal and slide document contracts |
| `npm run test:db` | Migration replay, database uniqueness, foreign keys and RLS with local Auth and Storage stubs |
| `npm run test:planner` | Next.js, LangGraph, structured model requests, invalid response recovery and partial plans with fixtures |
| `npx playwright install --with-deps chromium` followed by `npm run test:browser` | Workspace workflow with isolated fixtures, with screenshots in `.next/screenshots` |
| `npm run test:ollama` | Opt-in repeated three- and five-item plans using local inference and fixture evidence |
| `npm run test:supabase-ollama` | Opt-in workflow against disposable Supabase Auth, PostgREST and Storage with real Ollama |
| `npm run build` | Production build |

For the full integration test, initialize a disposable Supabase CLI project in a separate directory, copy the repository migration files to its `supabase/migrations` directory, and run `supabase start` there. From the dashboard, set `MEDIA_ENGINE_SUPABASE_WORKDIR` to that directory and run `npm run test:supabase-ollama -- --count=3` or `--count=5`. The script accepts a loopback Supabase URL and creates isolated users and test records. Use a disposable stack because its test records remain available for inspection.

The optional Ollama tests can take several minutes. The test servers use ports 3317 and 3318 by default. Set `PLANNER_TEST_PORT` if needed.

## Workspace behavior

- Sign-in sessions are restored and refreshed by Supabase Auth. Sign-out terminates the current session.
- Planner controls scope accounts, count, dates, campaign and objective. When no account is selected, a named platform narrows the database query. Evidence is retrieved under the signed-in user's RLS policies. The Research Library passes record IDs, which the route resolves in the selected brand.
- The planner retains valid proposals through malformed batches and advisory review failures. The workflow details disclose rejections and source coverage. Calendar approval requires a human action.
- One active normalized title per account and planned date identifies a calendar slot. Repeated approval returns the existing row. A different account, a different day, or a cancelled slot permits a new draft.
- The editor uses revision-checked saves. A project created from a calendar draft keeps the source relationship. Individual PNGs export at 1080 × 1920 or 1080 × 1350. Contact sheets arrange reduced previews on one PNG.
- Analytics show saved snapshots and observed post metrics. Missing measurements stay unknown. TikTok sandbox delivery is available after the [integration setup](../docs/TIKTOK.md).

## Network workspace and carousel export

Choose **FitWithJim** or **Media Network** under **Workspace area**, then choose a working brand. FitWithJim is matched by name ignoring case, spaces, and punctuation. Other brands appear under Media Network. All brands remains available for cross-brand work.

Open a slideshow and choose **Ready to post ZIP**. The archive contains full-resolution PNGs in slide order, the current editor caption in `caption.txt`, and the platform, handle and planned date in `post.txt`. Calendar-linked projects use the source account and current calendar date. For a standalone project, select a posting account and optionally a date before exporting.

## Check a hosted dashboard

In GitHub, configure the **hosted-dashboard** environment with the variable `DASHBOARD_URL` set to the final HTTPS sign-in page. Run **Hosted dashboard check** from Actions on the main branch. With only the URL configured it verifies that the public sign-in page loads with Supabase configured.

For the signed-in check, set secrets `SMOKE_EMAIL` and `SMOKE_PASSWORD` for a dedicated test user. Set variables `SMOKE_BRAND_ID` and `SMOKE_DRAFT_ID` to a brand and a draft or scheduled post visible to that user. The check signs in, reloads the session, selects the draft in the slideshow editor, verifies the title and brand, and signs out. It leaves the calendar and slideshow records untouched. CI separately exercises saving and exporting using disposable fixtures.

## Account reconciliation

The dashboard record for FitWithJim TikTok is `@gym3823`. Volume lists `@getfitwithjim` as connected. Preserve both identifiers in review until an authorized provider response supplies a stable account ID or account history that proves a rename. Handle text, display names and profile appearance cannot establish identity.

If the provider ID matches, update the handle and profile URL on the existing dashboard account and keep the old handle as import provenance. If the provider verifies a distinct ID, create a separate account and import its observations under that record. Match historical posts by account and source URL, and keep observation timestamps and metric definitions. Leave saves, follows, spend and conversions unknown where the source omits them.

The connected Volume MCP session supports workspace account and public research reads. A dashboard connector requires its own supported authentication and permissions. Use authorized platform credentials for TikTok, Instagram, Facebook, X and YouTube. Website conversion tracking and RevenueCat require their own authenticated sources and attribution rules.
