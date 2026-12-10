'use client';
// Minimal message pop-up for errors and confirmations from the backend.
const listeners = new Set();
export function toast(message, tone = 'info') {
  listeners.forEach((fn) => fn({ id: Math.random(), message, tone }));
}
export function onToast(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
