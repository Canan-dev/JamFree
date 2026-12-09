import { NextRequest, NextResponse } from 'next/server';
import { savePushSubscription } from '@/lib/push-store';
import { getVapidConfig } from '@/lib/web-push';

interface SubscribePayload {
  endpoint?: unknown;
  expirationTime?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
  preferences?: {
    updateAlerts?: unknown;
    jamAlerts?: unknown;
  };
}

export async function GET() {
  const { publicKey } = getVapidConfig();
  return NextResponse.json({
    publicKey: publicKey || null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SubscribePayload;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
    const auth = typeof body.keys?.auth === 'string' ? body.keys.auth.trim() : '';

    if (!endpoint || !endpoint.startsWith('https://') || !p256dh || !auth) {
      return NextResponse.json(
        { error: 'Invalid push subscription payload' },
        { status: 400 }
      );
    }

    const preferences = {
      updateAlerts:
        typeof body.preferences?.updateAlerts === 'boolean'
          ? body.preferences.updateAlerts
          : true,
      jamAlerts:
        typeof body.preferences?.jamAlerts === 'boolean'
          ? body.preferences.jamAlerts
          : true,
    };

    const result = await savePushSubscription({
      endpoint,
      expirationTime:
        typeof body.expirationTime === 'number' ? body.expirationTime : null,
      keys: { p256dh, auth },
      preferences,
    });

    return NextResponse.json({
      ok: true,
      saved: result.saved,
      count: result.count,
    });
  } catch {
    return NextResponse.json(
      { error: 'Failed to save push subscription' },
      { status: 500 }
    );
  }
}
