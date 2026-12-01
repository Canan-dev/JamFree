import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const publicDir = path.join(process.cwd(), 'public');
const iconsDir = path.join(publicDir, 'icons');
const logoPath = path.join(publicDir, 'logo.png');

fs.mkdirSync(iconsDir, { recursive: true });

async function ensureLogo() {
  if (fs.existsSync(logoPath)) {
    return;
  }

  // Fallback high-contrast JamFree emblem (user can replace public/logo.png anytime)
  const svg = `
  <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#064e3b"/>
      </linearGradient>
      <linearGradient id="road" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stop-color="#10b981"/>
        <stop offset="55%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#34d399"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="112" fill="url(#bg)"/>
    <circle cx="256" cy="256" r="184" fill="none" stroke="#10b981" stroke-opacity="0.22" stroke-width="14"/>
    <path d="M132 372 C170 278, 208 258, 256 238 C308 216, 336 176, 376 132" fill="none" stroke="url(#road)" stroke-width="34" stroke-linecap="round"/>
    <path d="M256 238 C314 252, 344 294, 372 356" fill="none" stroke="#34d399" stroke-width="24" stroke-linecap="round" stroke-dasharray="10 18"/>
    <circle cx="132" cy="372" r="22" fill="#f59e0b"/>
    <circle cx="376" cy="132" r="24" fill="#10b981"/>
    <circle cx="372" cy="356" r="18" fill="#34d399"/>
  </svg>`;

  await sharp(Buffer.from(svg)).png().toFile(logoPath);
  console.log('Created placeholder public/logo.png');
}

async function generateIcons() {
  await ensureLogo();

  for (const size of [192, 512]) {
    const outPath = path.join(iconsDir, `icon-${size}x${size}.png`);
    await sharp(logoPath)
      .resize(size, size, { fit: 'contain', background: { r: 11, g: 17, b: 32, alpha: 1 } })
      .png()
      .toFile(outPath);
    console.log(`Generated ${outPath}`);
  }
}

generateIcons().catch((err) => {
  console.error('Failed to generate icons:', err);
  process.exit(1);
});
