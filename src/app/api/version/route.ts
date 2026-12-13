import { connection, NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/version';

export async function GET() {
  await connection();

  const BUILD_SHA = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || '';

  return NextResponse.json(
    {
      version: APP_VERSION,
      buildId: BUILD_SHA || APP_VERSION,
      timestamp: Date.now(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
