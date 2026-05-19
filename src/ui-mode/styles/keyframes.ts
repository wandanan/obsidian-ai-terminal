export const KEYFRAMES_CSS = `
@keyframes flow-particle {
  0%   { left: -8px; opacity: 1; }
  100% { left: calc(100% + 8px); opacity: 0; }
}
@keyframes line-breathe {
  0%, 100% { opacity: 0.25; background: var(--color-accent-soft); }
  50%      { opacity: 1;    background: var(--color-accent-glow); }
}
@keyframes glitch-burst {
  0%, 100% { transform: translateX(0); }
  50% { transform: translateX(-3px); background: var(--color-error-soft); }
}
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
@keyframes fade-in { to { opacity: 1; } }
@keyframes slide-up {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes expand-in {
  from { opacity: 0; max-height: 0; }
  to   { opacity: 1; max-height: 500px; }
}
@keyframes ui-pulse {
  0%, 100% { opacity: 0.35; }
  50%      { opacity: 1; }
}
@keyframes ui-spin {
  to { transform: rotate(360deg); }
}
`;
