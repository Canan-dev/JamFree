export const APP_VERSION = '1.0.1';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
export const INSTALLED_VERSION_STORAGE_KEY = 'jamfree_installed_version';
export const CLIENT_BUILD_ID =
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
  process.env.NEXT_PUBLIC_BUILD_ID ||
  APP_VERSION;
