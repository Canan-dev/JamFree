import * as webpush from 'web-push';

export function getVapidConfig() {
  const publicKey =
    process.env.VAPID_PUBLIC_KEY ?? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? '';
  const subject = process.env.VAPID_SUBJECT ?? 'mailto:admin@jamfree.app';

  return { publicKey, privateKey, subject };
}

export function getConfiguredWebPush() {
  const { publicKey, privateKey, subject } = getVapidConfig();
  if (!publicKey || !privateKey) {
    return null;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return webpush;
}
