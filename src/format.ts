export function formatScore(score: number): string {
  return Math.floor(score).toString().padStart(6, '0');
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('uk-UA');
}

export function hexToRgba(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
