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

## Multi-company mode (built, switched OFF)

YARDHUB can serve several companies from the same site, each with its **own private data repository**. It is off by default: without the two secrets below the published site is exactly the single-company app above, and a browser that already has a working single-company connection keeps it even after the mode is turned on, until it disconnects.

### How it works

- **Platform registry**: one new private repository (for example `aka30art/YARDHUB-PLATFORM`). It stores only `registry/dev-root.json` (DEV ROOT login) and `registry/companies.json` (company records). No users, staff, presets, records or photos.
  - Passwords and the optional DEV PIN: salted PBKDF2-SHA256, 600,000 iterations (WebCrypto).
  - GitHub tokens: AES-256-GCM, key derived from the owner's password, with additional authenticated data binding each ciphertext to its record (company id + repository, or DEV username + registry). A company token is encrypted with the company password only. The DEV password cannot decrypt it.
- **Company repositories**: one new private repository per company, named `YARDHUB-C-<NAME>`, created empty. YARDHUB writes only its empty structure (39 empty tables). No users, staff, presets or records are copied from anywhere, and no in-company DEV account is created. The company names its own first OWNER after signing in.
- **Isolation**: a company token must open only its own repository. YARDHUB refuses a token that can also open the platform registry, another company's repository or any other private repository, and refuses classic tokens. Every request a company session makes is also pinned in the browser to `api.github.com/repos/<owner>/<company repo>`. Anything else is refused before it is sent. Browser storage is scoped per company, and signing in to another company (or **LOG OUT COMPANY**) removes the previous company's cached data.
- **Token storage**: the DEV token is kept in page memory only and is gone on reload or log out. A company stays signed in on this browser (refresh, new tab, browser restart) until LOG OUT COMPANY: the session is encrypted with a random non-extractable WebCrypto key; the key is in IndexedDB and the ciphertext in localStorage. No plaintext token is written to browser storage. LOG OUT COMPANY deletes both. The person using the app (USER + PIN) is kept in page memory only, so they sign in again on every refresh and new tab.

### Turning it on (later)

1. Create the private registry repository, for example `aka30art/YARDHUB-PLATFORM`, **with a README** (the API cannot write to an empty repository).
2. Create three fine-grained tokens (GitHub → Settings → Developer settings → Fine-grained tokens):
   - **Registry read token** (goes into the public site): Only select repositories → the registry repository. Contents: **Read-only**.
   - **DEV registry token** (typed once on the DEV setup screen): Only select repositories → the registry repository. Contents: **Read and write**.
   - **Repository-creation token** (optional, DEV setup screen): All repositories. **Repository creation: Read and write** only, no Contents. Without it, DEV creates each `YARDHUB-C-<NAME>` repository on GitHub by hand.
3. In this repository add the Actions secrets `YARDHUB_PLATFORM_REPOSITORY` (`aka30art/YARDHUB-PLATFORM`) and `YARDHUB_PLATFORM_READ_TOKEN`, then re-run **Deploy YARDHUB to GitHub Pages**.
4. Open `https://aka30art.github.io/YARDHUB/platform-admin.html`. Set up DEV ROOT with a username, a password of at least 12 characters, an optional PIN and the DEV registry token. Setup is refused without a token that can write the registry, and it can only happen once.
5. As DEV ROOT: create a company (name, company username, company password), create its private repository, then make a fine-grained token for **that repository only** (Contents: Read and write) and paste it. DEV can list, disable and re-enable companies and reset a company password (needs the company token again). DEV cannot open any company's YARDHUB.
6. Company staff open the normal site address: company username + password, then the usual USER + PIN screen. The first time, they create their first OWNER.

### Limits

- GitHub allows 50 fine-grained tokens per account, so one account covers about 47 companies (up to three tokens go to the platform itself).
- The GitHub account owner can still open every private repository on github.com. Company data files are not encrypted at rest in this version. Isolation is between companies.
- The registry read token is public (it is in the published site). It can read only the registry: password hashes and encrypted tokens. That is why company and DEV passwords must be at least 12 characters and use a slow hash.
- Multi-company mode has been tested only against an in-memory fake GitHub API (`npm run test:platform-browser`), not yet against real GitHub.
