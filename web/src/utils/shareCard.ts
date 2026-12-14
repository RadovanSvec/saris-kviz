import { FunnyTitle, GameMode } from '../types';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function generateShareCardFile(
  mode: GameMode,
  score: number,
  totalAnswered: number,
  title: FunnyTitle
): Promise<File | null> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm cream background
  ctx.fillStyle = '#FAF6EF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Decorative top terracotta band
  ctx.fillStyle = '#C84B31';
  ctx.fillRect(0, 0, canvas.width, 28);

  // Main white card
  drawRoundedRect(ctx, 84, 110, 912, 1100, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#E7DFD3';
  ctx.stroke();

  // Top mode pill
  const modeName =
    mode === 'sprint'
      ? 'RÝCHLY ŠPRINT'
      : mode === 'marathon'
        ? 'MARATÓN NA 3 ŽIVOTY'
        : 'DOPLŇ SLOVO DO VETY';

  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillTextWidth = ctx.measureText(modeName).width;
  const pillW = pillTextWidth + 64;
  drawRoundedRect(ctx, (1080 - pillW) / 2, 180, pillW, 60, 30);
  ctx.fillStyle = '#F1E8D9';
  ctx.fill();

  ctx.fillStyle = '#243B6B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(modeName, 540, 211);

  // Header
  ctx.fillStyle = '#6E645C';
  ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('ŠARIŠSKÝ KVÍZ', 540, 300);

  // Emoji badge
  ctx.font = '140px system-ui, sans-serif';
  ctx.fillText(title.badge, 540, 445);

  // Funny title
  ctx.fillStyle = '#1F1B18';
  ctx.font = 'bold 58px Georgia, serif';
  const titleLines = wrapText(ctx, title.title, 780);
  let y = 575;
  for (const line of titleLines) {
    ctx.fillText(line, 540, y);
    y += 72;
  }

  // Subtitle
  ctx.fillStyle = '#6E645C';
  ctx.font = '400 32px "Plus Jakarta Sans", system-ui, sans-serif';
  const subLines = wrapText(ctx, title.subtitle, 760);
  y += 16;
  for (const line of subLines) {
    ctx.fillText(line, 540, y);
    y += 44;
  }

  // Score box
  drawRoundedRect(ctx, 220, 820, 640, 210, 32);
  ctx.fillStyle = '#FAF6EF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E7DFD3';
  ctx.stroke();

  ctx.fillStyle = '#6E645C';
  ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('MOJE SKÓRE', 540, 875);

  ctx.fillStyle = '#C84B31';
  ctx.font = 'bold 96px Georgia, serif';
  const scoreText = mode === 'marathon' ? `${score}` : `${score} / ${totalAnswered}`;
  ctx.fillText(scoreText, 540, 960);

  // OZ Agregát footer inside card
  ctx.fillStyle = '#243B6B';
  ctx.font = 'bold 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OZ Agregát • Šarišské nárečie', 540, 1135);

  // Bottom URL
  ctx.fillStyle = '#6E645C';
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('radovansvec.github.io/saris-kviz', 540, 1275);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  );
  if (!blob) return null;

  return new File([blob], 'saris-kviz-vysledok.png', { type: 'image/png' });
}
