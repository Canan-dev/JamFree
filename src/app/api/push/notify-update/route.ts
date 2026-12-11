import { NextRequest, NextResponse } from 'next/server';
import {
  getPushSubscriptions,
  removePushSubscriptions,
} from '@/lib/push-store';
import { APP_VERSION } from '@/lib/version';
import { getConfiguredWebPush } from '@/lib/web-push';

export async function POST(req: NextRequest) {
  const expectedKey = process.env.ADMIN_PUSH_KEY;
  if (!expectedKey) {
    return NextResponse.json(
      { error: 'ADMIN_PUSH_KEY is not configured on the server' },
      { status: 500 }
    );
  }

  const headerKey = req.headers.get('x-admin-push-key');
  const authHeader = req.headers.get('authorization');
  const bearerKey = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  if (headerKey !== expectedKey && bearerKey !== expectedKey) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const webpush = getConfiguredWebPush();
  if (!webpush) {
    return NextResponse.json(
      { error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured' },
      { status: 500 }
    );
  }

  const subscriptions = await getPushSubscriptions();
  if (subscriptions.length === 0) {
    return NextResponse.json({
      ok: true,
      sent: 0,
      failed: 0,
      removedExpired: 0,
    });
  }

  const payload = JSON.stringify({
    title: `JamFree v${APP_VERSION} Available 🚀`,
    body: 'New Kampala traffic routes & features are ready. Tap to update!',
    url: `/?updateAvailable=1&v=${encodeURIComponent(APP_VERSION)}`,
    version: APP_VERSION,
    tag: 'jamfree-app-update',
  });

  const expiredEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          payload
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 410 || statusCode === 404) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  const removedExpired = await removePushSubscriptions(expiredEndpoints);

  return NextResponse.json({
    ok: true,
    sent,
    failed,
    removedExpired,
  });
}
