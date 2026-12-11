import { NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/version';

const SERVER_BOOT_ID =
  process.env.VERCEL_GIT_COMMIT_SHA ??
  process.env.VERCEL_DEPLOYMENT_ID ??
  process.env.NEXT_BUILD_ID ??
  `local-${Math.floor(Date.now() / 60_000)}`;

export async function GET() {
  return NextResponse.json(
    { version: APP_VERSION, buildId: SERVER_BOOT_ID },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
