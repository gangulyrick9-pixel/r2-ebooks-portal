import fs from 'node:fs';
import path from 'node:path';

const BRAND_LOGO_SVG = `<svg width="512" height="512" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="ricks-brass-gold" x1="24" y1="16" x2="76" y2="84" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#D69E4E" />
      <stop offset="48%" stop-color="#B45309" />
      <stop offset="100%" stop-color="#C98A3A" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="100" height="100" rx="24" fill="#1E1B18" />
  <path
    fill="url(#ricks-brass-gold)"
    fill-rule="evenodd"
    clip-rule="evenodd"
    d="M27.5 19 H52.5 C64.2 19 71.5 25.1 71.5 34.8 C71.5 42.4 66.8 48.2 59.3 50.6 L66.5 64.2 C69.3 69.5 72.1 72.6 76.2 74.1 L75.6 76.5 C67.2 76.8 61.5 73.1 57.5 65.4 L49.8 51.4 H41.2 V83.5 L35.5 77.6 L29.8 83.5 V26.8 C29.8 24.4 29 22.8 26.8 22.1 L27.5 19 Z M41.2 26.2 V44.8 H50.8 C57.8 44.8 61.6 41.2 61.6 35.4 C61.6 29.5 57.8 26.2 50.8 26.2 H41.2 Z"
  />
</svg>`;

const outDir = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

async function generateWithSharp() {
  const { default: sharp } = await import('sharp');
  const svgBuffer = Buffer.from(BRAND_LOGO_SVG, 'utf-8');

  await sharp(svgBuffer)
    .resize(192, 192)
    .png()
    .toFile(path.join(outDir, 'icon-192.png'));

  await sharp(svgBuffer)
    .resize(512, 512)
    .png()
    .toFile(path.join(outDir, 'icon-512.png'));

  console.log(
    "Rendered Bookmark 'R' SVG into public/icons/icon-192.png and icon-512.png"
  );
}

generateWithSharp().catch((err) => {
  console.error('Failed to render icons with sharp:', err);
  process.exit(1);
});
