# YARDHUB

YARDHUB is the yard operations app: DOWNTIME, GATELOG, R&M (repairs & maintenance), Staff Management (users, staff, roles and access rights) and Hub Settings. It runs on GitHub only:

- **App hosting:** GitHub Pages, deployed from this repository by GitHub Actions.
- **Data:** a private GitHub repository that **you** own. The app reads and writes JSON tables there through the GitHub API, straight from your browser.
- **No other providers.** There is no Supabase, no CDN and no outside server. The PDF libraries (jsPDF and jsPDF-AutoTable) are vendored in `yardhub/runtime/vendor/`. npm is used only at Actions build time, to bundle the service code with esbuild and to run the tests.

## Open the app

After the `rebuild` pull request is merged into `main`, the **Deploy YARDHUB to GitHub Pages** workflow publishes the site at:

**https://aka30art.github.io/YARDHUB/**

(Settings → Pages → Source must be **GitHub Actions**.)

## Connect a private data repository (first run)

The app holds no data itself. On first open it shows **Connect YARDHUB to GitHub**.

1. **Create a new, empty private repository** for the data, for example `aka30art/YARDHUB-APP-DATA`. Tick **Add a README file**: the GitHub API cannot write to a repository that has no commits.
   - Do **not** use `YARDHUB-DATA`. That repository belongs to the DowntimeUI preview and the app refuses it.
   - Do not use this `YARDHUB` repository either, because it is public.
2. **Create a fine-grained personal access token:** GitHub → Settings → Developer settings → Fine-grained tokens.
   - **Repository access:** only the data repository.
   - **Permissions:** *Contents: Read and write* (*Metadata: Read* is added automatically).
3. In the app, enter the owner, the repository name, the branch (`main`) and the token, then press **CONNECT DATA REPOSITORY**.
4. The first connection creates the empty schema: 39 tables under `database/yardhub-primary/tables/`. It also shows a one-time **DEV bootstrap code**, valid for 15 minutes. Use it to create the first DEV account and PIN, then sign in with the PIN pad.
5. Set up the rest inside the app:
   - Users, staff and roles in Staff Management.
   - DOWNTIME areas, reasons, shifts and daily tasks in DOWNTIME → Settings.
   - Machinery in R&M → Configuration.
   - GATELOG settings in GATELOG.

Every save is a Git commit in the data repository. DOWNTIME settings saves wait for GitHub to confirm the commit. If a save is rejected, the app shows **NOT SAVED TO GITHUB**, rolls the change back on screen and asks you to use **REFRESH DATA**.

Each device or browser that uses the app needs the token once. The token is kept only in that browser's local storage, scoped to YARDHUB. Use a token that can reach only the data repository, and revoke it on GitHub if a device is lost.

## Data starts empty: nothing is copied from DOWNTIME or DowntimeUI

YARDHUB is rebuilt from the code of two earlier versions:

- **DOWNTIME**, the original app on Supabase.
- **DowntimeUI**, its GitHub-native port.

**No data was transferred from either one.** That means no records, reports, users, staff, photos, presets, areas, reasons, shift patterns, daily tasks, stations or settings. Specifically:

- Hard-coded staff rosters, staff photos and per-person image folders were removed. So were seed presets and default stations.
- `tests/yardhub-clean-rebuild.test.js` fails the build if seed names, data folders or images, or external hosts come back.
- Because GitHub Pages serves every `aka30art.github.io/*` site from one origin, YARDHUB keeps its browser storage under its own namespace (`yardhub-storage-scope.js`). Data that DOWNTIME or DowntimeUI cached in the same browser is not read.

## Develop and test

```bash
npm install
npm run build          # bundles the services (build:yardhub) and assembles dist/ (build:pages-site)
npm run check          # syntax checks, rebuild and unit tests
npm test               # unit and contract tests
npx playwright install chromium
npm run test:browser   # end-to-end browser test against an in-memory fake GitHub API (no real data)
```

Layout:

- `yardhub/runtime/`: the app pages, styles, assets and vendored libraries.
- `yardhub/services/`: service sources, bundled for the browser.
- `src/infrastructure/`: the GitHub data store, transactions and the Supabase-compatible shim.
- `scripts/`: build scripts and the optional real-repository acceptance tests.

Workflows:

- **YARDHUB CI** runs on pull requests: build, check and the browser test.
- **Deploy YARDHUB to GitHub Pages** runs on pushes to `main`.
- **YARDHUB Real GitHub Acceptance** is started by hand. It needs the secrets `YARDHUB_DATA_REPOSITORY` and `YARDHUB_DATA_TOKEN`, which must point at a disposable private test repository. It refuses `YARDHUB-DATA` and `YARDHUB`.

## Limits

- GitHub API rate limit: 5,000 requests per hour per token. Very busy multi-device use can reach it.
- Two devices saving at the same moment: one save wins and the other is asked to refresh and retry. Commits are fast-forward only.
- Photos and attachments are stored in the data repository, so keep files small. GitHub refuses files over 100 MB.
