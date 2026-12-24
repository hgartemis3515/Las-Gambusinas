export const MAX_CANTIDAD_PLATO = 1000;

export function clampCantidadPlato(valor, fallback = 1) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(MAX_CANTIDAD_PLATO, Math.floor(n)));
}

export function clampCantidadOpcion(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_CANTIDAD_PLATO, Math.floor(n));
}
