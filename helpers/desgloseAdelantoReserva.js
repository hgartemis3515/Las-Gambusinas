function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Desglose de reserva para ComandaDetalle.
 * totalCuenta es el total de platos (precios con IGV incluido).
 */
export function desgloseAdelantoReservaMozo({
  totalCuenta = 0,
  adelanto = 0,
  estadoTicket = '',
  esReserva = false,
} = {}) {
  const total = round2(totalCuenta);
  const estado = String(estadoTicket || '').toLowerCase();
  const rechazado = estado === 'rechazado';
  const monto = rechazado ? 0 : round2(adelanto);
  const mostrar = !!esReserva && monto > 0;
  return {
    esReserva: !!esReserva,
    totalCuenta: total,
    adelanto: monto,
    pendiente: round2(Math.max(0, total - (mostrar ? monto : 0))),
    cobrado: estado === 'aprobado',
    mostrar,
  };
}
