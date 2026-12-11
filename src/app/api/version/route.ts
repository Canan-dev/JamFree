import { connection, NextResponse } from 'next/server';
import { APP_VERSION } from '@/lib/version';

export async function GET() {
  await connection();

  const version =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_BUILD_ID ||
    APP_VERSION;

  return NextResponse.json(
    {
      version,
      timestamp: Date.now(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
