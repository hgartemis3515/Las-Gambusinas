/**
 * Helpers para pagos parciales en PagosScreen.
 */

/** Precio unitario de una línea de plato (soporta ref poblada o sin poblar). */
export function resolverPrecioLineaPlato(platoItem) {
  // v3.0: priorizar precioUnitario snapshot (precio base + extras de complementos).
  // Si existe (comandas creadas tras la implementación v3), se usa directo.
  if (platoItem?.precioUnitario != null) {
    const v = Number(platoItem.precioUnitario);
    if (Number.isFinite(v) && v >= 0) return v;
  }
  const platoRef = platoItem?.plato;
  if (platoRef && typeof platoRef === 'object' && platoRef.precio != null) {
    return Number(platoRef.precio) || 0;
  }
  if (platoItem?.precio != null) return Number(platoItem.precio) || 0;
  return 0;
}

/** Cantidad de una línea de plato. */
export function resolverCantidadLineaPlato(platoItem, comanda, index) {
  return comanda?.cantidades?.[index] || platoItem?.cantidad || 1;
}

/** Subtotal de una línea (precio × cantidad). */
export function resolverSubtotalLineaPlato(platoItem, comanda, index) {
  return resolverPrecioLineaPlato(platoItem) * resolverCantidadLineaPlato(platoItem, comanda, index);
}

/** Clave estable para un plato cobrable. */
export function platoSelectionKey(comandaId, platoIndex, platoSubdocId) {
  const cid = comandaId?.toString?.() || String(comandaId);
  if (platoSubdocId) return `${cid}:${platoSubdocId}`;
  return `${cid}:${platoIndex}`;
}

/** Platos elegibles: entregados, no eliminados/anulados/pagados. */
export function listarPlatosPagables(comandas) {
  const items = [];
  (comandas || []).forEach((comanda) => {
    const comandaId = comanda._id?.toString?.() || comanda._id;
    (comanda.platos || []).forEach((platoItem, index) => {
      if (platoItem.eliminado || platoItem.anulado) return;
      const estado = (platoItem.estado || '').toLowerCase();
      if (estado !== 'entregado') return;
      const plato = platoItem.plato && typeof platoItem.plato === 'object' ? platoItem.plato : platoItem;
      const cantidad = resolverCantidadLineaPlato(platoItem, comanda, index);
      const precio = resolverPrecioLineaPlato(platoItem);
      const subtotal = resolverSubtotalLineaPlato(platoItem, comanda, index);
      items.push({
        key: platoSelectionKey(comandaId, index, platoItem._id),
        comandaId,
        comandaNumber: comanda.comandaNumber,
        platoIndex: index,
        platoSubdocId: platoItem._id?.toString?.() || null,
        platoItem,
        nombre: plato?.nombre || platoItem.nombre || 'Plato',
        cantidad,
        precio,
        subtotal,
        complementosSeleccionados: platoItem.complementosSeleccionados || [],
        notaEspecial: platoItem.notaEspecial || '',
        yaPagado: false,
      });
    });
  });
  return items;
}

/** Lista para UI de Pagos: entregados (seleccionables) + pagados (solo lectura con check).
 *  Si esPagoAdelantado=true, también incluye platos en pedido/en_espera/salio (elegibles para PPA).
 *
 *  ADAPTACIÓN PPA EN PARTES: los platos con pagoAdelantado (estadoTicket pendiente_aprobacion
 *  o aprobado) se muestran SIEMPRE (no solo en modo PPA) marcados con check de "ya pagado vía
 *  PPA", para que el mozo vea qué platos de la comanda ya fueron cobrados en partes por PPA
 *  aunque su estado de cocina siga en 'pedido'/'en_espera'. */
export function listarPlatosEnPantallaPago(comandas, esPagoAdelantado = false) {
  const items = [];
  (comandas || []).forEach((comanda) => {
    const comandaId = comanda._id?.toString?.() || comanda._id;
    const reservaConSaldo = !!(comanda.origenReserva || comanda.origenCreacion === 'reserva');
    (comanda.platos || []).forEach((platoItem, index) => {
      if (platoItem.eliminado || platoItem.anulado) return;
      const estado = (platoItem.estado || '').toLowerCase();
      const estadoTicketPPA = platoItem.pagoAdelantado?.estadoTicket;
      const tienePPA = !reservaConSaldo && (estadoTicketPPA === 'pendiente_aprobacion' || estadoTicketPPA === 'aprobado');

      // Platos pagados siempre se muestran
      if (estado === 'pagado') {
        // OK, se muestra como ya pagado
      } else if (estado === 'entregado') {
        // OK, se muestra como entregado seleccionable
      } else if (estado === 'pendiente' || estado === 'pendiente_aprobar') {
        // OK, platos pendientes de aprobación (esperando cocina) siempre se muestran
      } else if (estado === 'pedido') {
        // OK, platos en pedido (cocina aprobó, entraron al KDS) se muestran para reimprimir comanda
      } else if (esPagoAdelantado && (estado === 'en_espera' || estado === 'salio')) {
        // OK, en modo PPA se muestran platos en espera y los que ya salieron de cocina
      } else if (tienePPA) {
        // ADAPTACIÓN PPA EN PARTES: mostrar siempre (incluso en modo Pagar normal)
        // los platos ya cobrados vía PPA, para que aparezcan con check y el mozo sepa
        // que ya fueron pagados en partes. No son seleccionables.
      } else {
        return; // No mostrar este estado
      }
      const plato = platoItem.plato && typeof platoItem.plato === 'object' ? platoItem.plato : platoItem;
      const cantidad = resolverCantidadLineaPlato(platoItem, comanda, index);
      const precio = resolverPrecioLineaPlato(platoItem);
      const subtotal = resolverSubtotalLineaPlato(platoItem, comanda, index);
      items.push({
        key: platoSelectionKey(comandaId, index, platoItem._id),
        comandaId,
        comandaNumber: comanda.comandaNumber,
        platoIndex: index,
        platoSubdocId: platoItem._id?.toString?.() || null,
        platoItem,
        nombre: plato?.nombre || platoItem.nombre || 'Plato',
        cantidad,
        precio,
        subtotal,
        complementosSeleccionados: platoItem.complementosSeleccionados || [],
        notaEspecial: platoItem.notaEspecial || '',
        tipoServicio: platoItem.tipoServicio || 'mesa',
        // BUG_PAGOS_PARCIALES_APROBACION_COCINA (Fase 5) + ADAPTACIÓN PPA EN PARTES:
        // Un plato está "cobrado" si:
        //   - ya fue aprobado por cocina ('pagado')
        //   - está esperando aprobación de un pago normal ('pendiente')
        //   - fue cobrado vía PPA (pagoAdelantado.estadoTicket pendiente_aprobacion o aprobado)
        // En cualquiera de estos casos no debe ser re-seleccionable en PagosScreen.
        yaPagado:
          estado === 'pagado' ||
          estado === 'pendiente' ||
          tienePPA,
        // Estado para UI: distinguir "enviado a cocina" de "aprobado" / "vía PPA"
        estadoCobro:
          estado === 'pagado' ? 'aprobado'
          : estado === 'pendiente' ? 'enviado_cocina'
          : tienePPA ? (estadoTicketPPA === 'aprobado' ? 'ppa_aprobado' : 'ppa_pendiente')
          : null,
      });
    });
  });
  return items;
}

/** Suma subtotales de platos cobrables en pantalla (sin IGV). */
export function calcularSubtotalPlatosPagables(comandas, esPagoAdelantado = false) {
  return listarPlatosEnPantallaPago(comandas, esPagoAdelantado)
    .filter((p) => !p.yaPagado)
    .reduce((s, p) => s + (p.subtotal || 0), 0);
}

/** Construye payload platosSeleccionados para POST /boucher. */
export function buildPlatosSeleccionadosPayload(selectedKeys, pagables, cantidadesPago) {
  const set = new Set(selectedKeys);
  return pagables
    .filter((p) => set.has(p.key))
    .map((p) => {
      const max = Number(p.cantidad) || 1;
      let qty = cantidadesPago && cantidadesPago[p.key] != null
        ? Number(cantidadesPago[p.key])
        : max;
      if (!Number.isFinite(qty) || qty < 1) qty = 1;
      if (qty > max) qty = max;
      return {
        comandaId: p.comandaId,
        platoIndex: p.platoIndex,
        platoSubdocId: p.platoSubdocId,
        cantidad: qty,
      };
    });
}

/** Extrae boucher y resumen de la respuesta del backend (compat legacy). */
export function parseBoucherResponse(data) {
  if (!data) return { boucher: null, resumen: null };
  if (data.boucher?._id) {
    return { boucher: data.boucher, resumen: data.resumen || null };
  }
  if (data._id) {
    return { boucher: data, resumen: data.resumen || null };
  }
  return { boucher: null, resumen: null };
}

/**
 * Calcula subtotal de platos seleccionados (precio * cantidad a cobrar).
 */
export function subtotalLineaSeleccion(item, cantidadesPago) {
  const max = Number(item?.cantidad) || 1;
  let qty = cantidadesPago && item?.key != null && cantidadesPago[item.key] != null
    ? Number(cantidadesPago[item.key])
    : max;
  if (!Number.isFinite(qty) || qty < 0) qty = 0;
  if (qty > max) qty = max;
  return (Number(item?.precio) || 0) * qty;
}

export function calcularSubtotalSeleccion(selectedKeys, items, cantidadesPago) {
  if (!selectedKeys?.length || !items?.length) return 0;
  const set = new Set(selectedKeys);
  return items
    .filter((p) => set.has(p.key) && !p.yaPagado)
    .reduce((s, it) => s + subtotalLineaSeleccion(it, cantidadesPago), 0);
}

export function comandaTieneDescuento(c) {
  return Number(c?.descuento) > 0
    || Number(c?.montoDescuento) > 0
    || Number(c?.descuentoMontoFijo) > 0;
}

export function montoDescuentoDeComanda(c) {
  const n = Number(c?.montoDescuento);
  if (Number.isFinite(n) && n > 0) return n;
  const fijo = Number(c?.descuentoMontoFijo);
  if (Number.isFinite(fijo) && fijo > 0) return fijo;
  const sin = Number(c?.totalSinDescuento);
  const neto = c?.totalCalculado != null ? Number(c.totalCalculado) : NaN;
  if (comandaTieneDescuento(c) && Number.isFinite(sin) && Number.isFinite(neto) && sin > neto) {
    return Math.round((sin - neto) * 100) / 100;
  }
  return 0;
}

const CAMPOS_DESCUENTO_COMANDA = [
  'descuento',
  'montoDescuento',
  'descuentoMontoFijo',
  'motivoDescuento',
  'totalCalculado',
  'totalSinDescuento',
  'precioTotal',
  'descuentoAplicadoPor',
  'descuentoAplicadoAt',
];

/** Copia campos de descuento/totales sin reemplazar platos ni el resto de la comanda. */
export function parcheDescuentoComanda(destino, fuente) {
  if (!destino || !fuente) return destino;
  const next = { ...destino };
  for (const k of CAMPOS_DESCUENTO_COMANDA) {
    if (fuente[k] !== undefined) next[k] = fuente[k];
  }
  return next;
}

export function fuenteTraeCamposDescuento(c) {
  return c != null && (
    c.descuento !== undefined
    || c.montoDescuento !== undefined
    || c.descuentoMontoFijo !== undefined
    || c.totalCalculado !== undefined
  );
}

/**
 * Descuento de las comandas prorrateado a los platos seleccionados (igual que el backend).
 */
export function prorratearDescuentoSeleccion(comandas, selectedKeys, items, cantidadesPago) {
  let desc = 0;
  (comandas || []).forEach((comanda) => {
    if (!comandaTieneDescuento(comanda)) return;
    const monto = montoDescuentoDeComanda(comanda);
    if (!(monto > 0)) return;
    const comandaId = comanda._id?.toString?.() || comanda._id;
    const subTotal = (comanda.platos || []).reduce((s, p, i) => {
      if (p?.eliminado || p?.anulado) return s;
      return s + resolverSubtotalLineaPlato(p, comanda, i);
    }, 0);
    if (!(subTotal > 0)) return;
    const set = new Set(selectedKeys || []);
    const subSel = (items || [])
      .filter((it) => set.has(it.key) && !it.yaPagado && String(it.comandaId) === String(comandaId))
      .reduce((s, it) => s + subtotalLineaSeleccion(it, cantidadesPago), 0);
    desc += monto * Math.min(1, subSel / subTotal);
  });
  return Math.round(desc * 100) / 100;
}

/**
 * Preview de totales alineado con calculosPrecios del backend.
 * montoDescuento se resta del total (con IGV), como en la comanda.
 */
export function calcularTotalesPreview(subtotalPlatos, configMoneda, montoDescuento = 0) {
  const igvPct = configMoneda?.igvPorcentaje ?? 18;
  const incluyeIGV = configMoneda?.preciosIncluyenIGV ?? false;
  const decs = configMoneda?.decimales ?? 2;
  const desc = Number(montoDescuento) > 0 ? Number(montoDescuento) : 0;

  let bruto;
  let subtotal;
  let igv;
  if (incluyeIGV) {
    bruto = subtotalPlatos;
    subtotal = bruto / (1 + igvPct / 100);
    igv = bruto - subtotal;
  } else {
    subtotal = subtotalPlatos;
    igv = subtotalPlatos * (igvPct / 100);
    bruto = subtotalPlatos + igv;
  }
  const totalNeto = Math.max(0, bruto - desc);
  return {
    subtotal: Number(subtotal.toFixed(decs)),
    igv: Number(igv.toFixed(decs)),
    total: Number(totalNeto.toFixed(decs)),
    totalSinDescuento: Number(bruto.toFixed(decs)),
    montoDescuento: Number(desc.toFixed(decs)),
  };
}

/** Toggle seleccionar todos los pagables. */
export function toggleSeleccionarTodos(selectedKeys, pagables) {
  const allKeys = pagables.map((p) => p.key);
  const allSelected = allKeys.length > 0 && allKeys.every((k) => selectedKeys.includes(k));
  if (allSelected) return [];
  return allKeys;
}

/**
 * Preview del total a cobrar de una selección (IGV + descuento), igual que PagosScreen.
 */
export function totalPreviewSeleccion(selectedKeys, items, cantidadesPago, comandas, configMoneda) {
  const sub = calcularSubtotalSeleccion(selectedKeys, items, cantidadesPago);
  const desc = prorratearDescuentoSeleccion(comandas, selectedKeys, items, cantidadesPago);
  return calcularTotalesPreview(sub, configMoneda, desc);
}

/**
 * Reparte un monto en soles entre unidades enteras de plato (sin exceder).
 * Usa knapsack 0/1 sobre el total visible de cada unidad (IGV), p.ej. 60 y 40 de un total 100.
 */
export function asignarPagoPorMonto(platosPagables, montoObjetivo, {
  items = platosPagables,
  comandas = [],
  configMoneda = null,
} = {}) {
  const target = Math.round((Number(montoObjetivo) || 0) * 100) / 100;
  if (!(target > 0) || !Array.isArray(platosPagables) || platosPagables.length === 0) {
    return { keys: [], cantidades: {}, cobrado: 0 };
  }

  const units = [];
  for (const p of platosPagables) {
    if (p?.yaPagado || !p?.key) continue;
    const max = Math.max(1, Number(p.cantidad) || 1);
    const unitTotal = calcularTotalesPreview(Number(p.precio) || 0, configMoneda, 0).total;
    const cents = Math.round(unitTotal * 100);
    if (!(cents > 0)) continue;
    for (let i = 0; i < max; i++) {
      units.push({ key: p.key, cents });
    }
  }

  if (units.length === 0) {
    return { keys: [], cantidades: {}, cobrado: 0 };
  }

  const targetCents = Math.round(target * 100);
  const dp = new Array(targetCents + 1).fill(false);
  const take = new Array(targetCents + 1).fill(-1);
  const prev = new Array(targetCents + 1).fill(-1);
  dp[0] = true;

  for (let i = 0; i < units.length; i++) {
    const w = units[i].cents;
    if (w > targetCents) continue;
    for (let c = targetCents; c >= w; c--) {
      if (dp[c - w] && !dp[c]) {
        dp[c] = true;
        take[c] = i;
        prev[c] = c - w;
      }
    }
  }

  let best = 0;
  for (let c = targetCents; c >= 0; c--) {
    if (dp[c]) {
      best = c;
      break;
    }
  }

  const cantidades = {};
  const keysSet = new Set();
  for (let c = best; c > 0 && take[c] >= 0; c = prev[c]) {
    const u = units[take[c]];
    keysSet.add(u.key);
    cantidades[u.key] = (cantidades[u.key] || 0) + 1;
  }

  const keys = platosPagables.filter((p) => keysSet.has(p.key)).map((p) => p.key);
  const cobrado = keys.length
    ? totalPreviewSeleccion(keys, items, cantidades, comandas, configMoneda).total
    : 0;
  return { keys, cantidades, cobrado };
}
