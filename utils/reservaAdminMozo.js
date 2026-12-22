/** Comanda nacida de una reserva. */
export function comandaEsDeReserva(comanda) {
  if (!comanda) return false;
  return comanda.origenCreacion === 'reserva'
    || !!comanda.origenReserva
    || comanda.programadaPorReserva === true;
}

export function listaTieneComandaReserva(comandas) {
  return (comandas || []).some(comandaEsDeReserva);
}

/** CEO, Flor y Jose entran con rol admin. El supervisor no edita ni borra reservas. */
export function usuarioEsAdminMozo(userInfo) {
  return String(userInfo?.rol || '').toLowerCase() === 'admin';
}

export function mozoPuedeEditarEliminarReserva(userInfo, comandaOLista) {
  const esReserva = Array.isArray(comandaOLista)
    ? listaTieneComandaReserva(comandaOLista)
    : comandaEsDeReserva(comandaOLista);
  if (!esReserva) return true;
  return usuarioEsAdminMozo(userInfo);
}

export const MENSAJE_RESERVA_SOLO_ADMIN = 'Solo un administrador puede editar o eliminar una comanda de reserva.';
