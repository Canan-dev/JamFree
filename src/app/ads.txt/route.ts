import { NextResponse } from 'next/server';

export function GET() {
  const adsTxt =
    process.env.NEXT_PUBLIC_ADSENSE_ADS_TXT?.trim() ||
    '# Google AdSense ads.txt not configured yet';

  return new NextResponse(`${adsTxt}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
