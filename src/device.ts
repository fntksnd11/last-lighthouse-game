export function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}

export function vibrate(ms: number): void {
  if ('vibrate' in navigator) navigator.vibrate(ms);
}
