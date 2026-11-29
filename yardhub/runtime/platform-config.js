// YARDHUB multi-company (platform) mode configuration.
// Committed default: OFF. The site behaves exactly as the single-company GitHub app.
// The Pages build replaces this file only when the repository secrets
// YARDHUB_PLATFORM_REPOSITORY and YARDHUB_PLATFORM_READ_TOKEN are both set
// (see scripts/build-yardhub-pages-site.mjs). Never commit a token here.
export const YARDHUB_PLATFORM_CONFIG = Object.freeze({ enabled: false });
