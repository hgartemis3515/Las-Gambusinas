/**
 * Funciones de utilidad para gestión de comandas
 * Extraídas de InicioScreen para reutilización
 *
 * CICLO DE VIDA: Comandas "activas" = en servicio actual, sin pago/boucher cerrado.
 * Una comanda se considera cerrada (no activa) si tiene boucher, está eliminada o está pagada.
 */

import { slugTipoPedido } from './tipoPedidoLinea';
import { textoOpcionComplemento } from './precioComplementos';

/** Estados que indican comanda cerrada (fin de ciclo de servicio) */
const ESTADOS_COMANDA_CERRADA = ['pagado', 'completado', 'cerrado', 'cancelado', 'anulado'];

/** Primer paso (mesa o para llevar, aún sin pago / sin cocina): se pueden editar y eliminar. */
const ESTADOS_PLATO_PRE_COCINA = ['pedido', 'en_espera', 'pendiente'];
const ESTADOS_PLATO_YA_PREPARADOS = ['recoger', 'salio', 'entregado', 'pagado'];

/** Número del día (desde las 04:00). Si aún no existe, cae al histórico. */
export const numeroComandaVisible = (comanda) => {
  if (!comanda) return null;
  const n = comanda.numeroComandaDia;
  if (n != null && n !== '' && Number.isFinite(Number(n))) return Number(n);
  if (comanda.comandaNumber != null && comanda.comandaNumber !== '') return comanda.comandaNumber;
  return null;
};

/** 1ª revisión: a; 2ª: B; 3ª: C … Z; luego AA. */
export const letraRevisionTicket = (n) => {
  const k = Math.floor(Number(n) || 0);
  if (k < 1) return '';
  let x = k + 1;
  let s = '';
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(97 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
};

/** Última comanda (mayor número del día) primero; el resto hacia atrás. */
export const ordenarNumerosLetrero = (nums) => {
  const list = [...nums].filter((n) => Number.isFinite(n));
  if (list.length <= 1) return list;
  const max = Math.max(...list);
  return [max, ...list.filter((n) => n !== max).sort((a, b) => b - a)];
};

/** Letrero del papel: #15+#14+#13a. */
export const numeroTicketImpresion = (comandas) => {
  const byN = new Map();
  for (const c of comandas || []) {
    const n = numeroComandaVisible(c);
    if (n == null || n === '') continue;
    const num = Number(n);
    if (!Number.isFinite(num)) continue;
    const rev = Math.max(0, Math.floor(Number(c.revisionTicket) || 0));
    const prev = byN.get(num);
    if (prev == null || rev > prev) byN.set(num, rev);
  }
  const nums = ordenarNumerosLetrero([...byN.keys()]);
  if (!nums.length) return '';
  return nums.map((n) => `#${n}${letraRevisionTicket(byN.get(n))}`).join('+');
};

/** `Jose 1` o `Jose 1+2 · Ana 3`. Sin número, solo el nombre. */
export const etiquetaMozosComandas = (comandas) => {
  const ordenadas = [...(comandas || [])].sort(
    (a, b) => (Number(numeroComandaVisible(b)) || 0) - (Number(numeroComandaVisible(a)) || 0)
  );
  const grupos = new Map();
  for (const c of ordenadas) {
    const nombre = c?.mozos?.name
      || c?.mozoNombre
      || (typeof c?.mozo === 'string' ? c.mozo : c?.mozo?.name)
      || '';
    const limpio = String(nombre || '').trim();
    if (!limpio || limpio === 'Sin asignar' || limpio === 'Desconocido') continue;
    if (!grupos.has(limpio)) grupos.set(limpio, []);
    const n = Number(c?.numeroComandaMozo);
    if (Number.isFinite(n) && n > 0) grupos.get(limpio).push(n);
  }
  return [...grupos.entries()]
    .map(([nombre, nums]) => (nums.length ? `${nombre} ${nums.join('+')}` : nombre))
    .join(' · ');
};

export const esEstadoPlatoPreCocina = (estado) =>
  ESTADOS_PLATO_PRE_COCINA.includes(String(estado || 'pedido').toLowerCase());

export const esEstadoPlatoYaPreparados = (estado) =>
  ESTADOS_PLATO_YA_PREPARADOS.includes(String(estado || '').toLowerCase());

/** Unifica en_espera y pendiente con pedido para acciones (eliminar/editar). */
export const normalizarEstadoPlatoAccion = (estado) => {
  const e = String(estado || 'pedido').toLowerCase();
  if (e === 'en_espera' || e === 'pendiente') return 'pedido';
  return e;
};

/**
 * Estado visual en ComandaDetalle: el ticket PPA manda sobre plato.estado.
 * Tras aprobar, platos de reserva siguen `pendiente` hasta T−15; no pintar "PENDIENTE" de aprobación.
 */
export const estadoVisualPlatoDetalle = (plato) => {
  const ticket = plato?.pagoAdelantado?.estadoTicket;
  if (ticket === 'pendiente_aprobacion') return 'pendiente_pago';
  const estado = String(plato?.estado || '').toLowerCase();
  if (estado === 'pendiente' && ticket === 'aprobado') {
    if (String(plato?.tipoServicio || '').toLowerCase() === 'para_llevar') {
      return 'pendiente_entregar';
    }
    return 'pedido';
  }
  return plato?.estado;
};

/**
 * Determina si una comanda está activa (en ciclo de servicio actual, sin pago/boucher).
 * Fuente única de verdad para filtrar comandas en toda la app.
 * @param {Object} comanda - Objeto comanda del backend
 * @returns {boolean} true si la comanda está activa (no cerrada)
 */
export const esComandaActiva = (comanda) => {
  if (!comanda || typeof comanda !== 'object') return false;

  // Comanda eliminada (soft-delete)
  if (comanda.IsActive === false) return false;
  if (comanda.eliminado === true || comanda.eliminada === true) return false;
  if (comanda.fechaEliminacion) return false;

  const status = (comanda.status || '').toString().toLowerCase().trim();
  if (ESTADOS_COMANDA_CERRADA.some((e) => status === e)) return false;

  // Entregado = aún en la mesa (falta Pagar o Liberar tras PPA). El boucher del adelanto no cierra.
  if (status === 'entregado') return true;
  // Pago parcial enviado a cocina: quedan platos por cobrar; no tratar la comanda como cerrada.
  if (status === 'pendiente_aprobar') return true;

  // PPA: el boucher del adelanto no cierra el ciclo (platos siguen en cocina/entrega).
  const tienePPAVigente = (comanda.platos || []).some((p) => {
    if (!p?.pagoAdelantado) return false;
    if (p.pagoAdelantado.cobrado === true) return true;
    const et = p.pagoAdelantado.estadoTicket;
    return et === 'pendiente_aprobacion' || et === 'aprobado';
  });
  if (!tienePPAVigente) {
    const boucherId = comanda.boucherId ?? comanda.boucher;
    if (boucherId != null && boucherId !== '') return false;
  }

  // Defensivo: comanda muy antigua sin estado claro (opcional, evita comandas huérfanas)
  const createdAt = comanda.createdAt ? new Date(comanda.createdAt).getTime() : 0;
  const doceHoras = 12 * 60 * 60 * 1000;
  if (createdAt > 0 && Date.now() - createdAt > doceHoras && !status) {
    console.warn('[comandaHelpers] Comanda sin status y >12h antigüedad, excluida como inactiva:', comanda._id);
    return false;
  }

  return true;
};

/**
 * Filtra un array de comandas y retorna solo las activas (sin boucher, no eliminadas, no pagadas).
 * Usar en todos los puntos donde se procesen listas de comandas (ComandaDetalle, Inicio, etc.).
 * @param {Array} comandas - Array de comandas
 * @returns {Array} Solo comandas activas
 */
export const filtrarComandasActivas = (comandas) => {
  if (!Array.isArray(comandas)) return [];
  return comandas.filter(esComandaActiva);
};

/** Acota comandas al pedido/ciclo actual cuando el API devuelve pedidoId. */
export const filtrarComandasPorPedido = (comandas, pedidoId) => {
  if (!pedidoId || !Array.isArray(comandas)) return comandas || [];
  const pid = String(pedidoId);
  return comandas.filter((c) => {
    const p = c.pedido?._id ?? c.pedido;
    return p != null && String(p) === pid;
  });
};

/**
 * Endpoints de ciclo según estado de mesa.
 * pendiente_aprobar / pendiente_pago: para-pagos (parciales) y fallbacks;
 * no usar solo /pagadas (tickets aprobados de otra visita vacían Ver pedido).
 * El cliente DEBE fusionar para-pagos+activas (ver cicloComandasMesa.js):
 * para-pagos omite comandas nuevas solo en pedido.
 */
export const rutasComandasSegunEstadoMesa = (estadoMesa) => {
  const st = (estadoMesa || '').toLowerCase();
  if (st === 'pendiente_aprobar' || st === 'pendiente_pago') {
    return ['para-pagos', 'activas', 'pagadas'];
  }
  if (st === 'pagado' || st === 'pagando') return ['activas', 'pagadas'];
  return ['activas'];
};

/** Filtra por pedidoId; si el filtro deja la lista vacía, conserva el original. */
export const aplicarPedidoSinVaciar = (comandas, pedidoId) => {
  if (!pedidoId || !Array.isArray(comandas) || comandas.length === 0) {
    return comandas || [];
  }
  const filtradas = filtrarComandasPorPedido(comandas, pedidoId);
  return filtradas.length > 0 ? filtradas : comandas;
};

/** Acota comandas a un subconjunto explícito de IDs (visita / pedido actual). */
export const filtrarComandasPorIds = (comandas, comandaIds) => {
  if (!Array.isArray(comandas)) return [];
  if (!Array.isArray(comandaIds) || comandaIds.length === 0) return comandas;
  const set = new Set(comandaIds.map((id) => String(id)));
  return comandas.filter((c) => {
    const id = c?._id?.toString?.() || c?._id;
    return id && set.has(String(id));
  });
};

const MS_HORA = 60 * 60 * 1000;

/**
 * Deja solo las comandas de la visita actual: pedido de la comanda más reciente.
 * Si ese pedido agrupa visitas de más de 8h (pedido reutilizado), recorta a 4h.
 */
export const acotarComandasAlCicloActual = (comandas) => {
  if (!Array.isArray(comandas) || comandas.length <= 1) return comandas || [];
  const meta = comandas.map((c) => ({
    c,
    t: new Date(c.createdAt || c.tiempoPagado || 0).getTime() || 0,
    pedido: String(c.pedido?._id ?? c.pedido ?? ''),
  }));
  const newest = meta.reduce((a, b) => (a.t >= b.t ? a : b));
  let pool = newest.pedido
    ? meta.filter((x) => x.pedido === newest.pedido)
    : meta;
  if (!pool.length) pool = meta;
  const maxT = Math.max(...pool.map((x) => x.t));
  const minT = Math.min(...pool.map((x) => x.t));
  if (maxT - minT > 8 * MS_HORA) {
    pool = pool.filter((x) => maxT - x.t <= 4 * MS_HORA);
  }
  const result = pool.map((x) => x.c);
  const tienePPA = (c) => (c.platos || []).some((p) => {
    if (!p?.pagoAdelantado) return false;
    if (p.pagoAdelantado.cobrado === true) return true;
    const et = p.pagoAdelantado.estadoTicket;
    return et === 'pendiente_aprobacion' || et === 'aprobado';
  });
  const conPPA = result.filter(tienePPA);
  if (!conPPA.length) return result;
  const minPPA = Math.min(...conPPA.map((c) => new Date(c.createdAt || 0).getTime() || 0));
  return result.filter((c) => tienePPA(c) || (new Date(c.createdAt || 0).getTime() || 0) >= minPPA - 5000);
};

/** Solo platos pagados (para Ver pedido en mesa pagada). */
export const filtrarSoloPlatosPagados = (comandas) => {
  if (!Array.isArray(comandas)) return [];
  return comandas
    .map((comanda) => {
      const platos = [];
      const cantidades = [];
      (comanda.platos || []).forEach((p, i) => {
        if (p.eliminado || p.anulado) return;
        if ((p.estado || '').toLowerCase() !== 'pagado') return;
        platos.push(p);
        cantidades.push(comanda.cantidades?.[i] ?? p.cantidad ?? 1);
      });
      if (platos.length === 0) return null;
      return { ...comanda, platos, cantidades };
    })
    .filter(Boolean);
};

/**
 * Filtra platos según estados permitidos
 * 
 * REGLA DE NEGOCIO - DIFERENCIA ENTRE ELIMINACIÓN Y EDICIÓN:
 * 
 * - PARA ELIMINACIÓN: Usar ['pedido'] (incluye en_espera y pendiente: primer paso sin pago).
 *   Los platos en recoger/salió/entregado ya están preparados y NO deben eliminarse.
 *   Esta función se usa en:
 *   - handleEliminarPlatos() → Solo muestra platos "Pedido"
 *   - handleEliminarComanda() → Solo permite eliminar si hay platos "Pedido"
 *   - confirmarEliminacionComanda() → Re-valida antes de enviar al backend
 * 
 * - PARA EDICIÓN DE CANTIDADES: Puede usar ['pedido', 'recoger'] para permitir
 *   cambiar cantidades de platos que aún no fueron entregados.
 *   Sin embargo, la REMOCIÓN de platos desde edición sigue la misma regla:
 *   solo se pueden remover platos en estado "Pedido".
 * 
 * @param {Array} comandas - Array de comandas
 * @param {Array} estadosPermitidos - Estados permitidos (ej: ['pedido'] para eliminación, ['pedido', 'recoger'] para edición de cantidades)
 * @returns {Array} Array de platos filtrados con información de comanda
 */
export const filtrarPlatosPorEstado = (comandas, estadosPermitidos) => {
  const platos = [];
  
  comandas.forEach(comanda => {
    if (!comanda.platos || !Array.isArray(comanda.platos)) return;
    
    comanda.platos.forEach((platoItem, index) => {
      const estado = platoItem.estado || 'pedido';
      const estadoNormalizado = normalizarEstadoPlatoAccion(estado);
      
      if (estadosPermitidos.includes(estadoNormalizado) && !platoItem.eliminado) {
        const cantidad = comanda.cantidades?.[index] || 1;
        platos.push({
          _id: platoItem._id, // 🔥 CRÍTICO: _id del subdocumento (único por instancia de plato)
          platoId: platoItem.platoId || platoItem.plato?._id || platoItem.plato,
          plato: platoItem.plato || { nombre: 'Plato desconocido', precio: 0 },
          cantidad: cantidad,
          estado: estadoNormalizado,
          precio: (platoItem.precioUnitario != null ? Number(platoItem.precioUnitario) : (platoItem.plato?.precio || 0)),
          comandaId: comanda._id,
          comandaNumber: comanda.comandaNumber,
          index: index,
          eliminado: false,
          complementosSeleccionados: platoItem.complementosSeleccionados || [], // 🔥 NUEVO: Complementos del plato
          notaEspecial: platoItem.notaEspecial || '', // 🔥 NUEVO: Nota especial del plato
          tipoServicio: platoItem.tipoServicio || 'mesa', // NUEVO: Mesa vs Para llevar
          tipoPedido: slugTipoPedido(platoItem.tipoPedido),
        });
      }
    });
  });
  
  return platos;
};

/**
 * Separa platos en editables y no editables según su estado
 * 
 * IMPORTANTE - Diferencia entre EDITABLES y ELIMINABLES:
 * - PLATOS EDITABLES: Incluyen estados 'pedido' y 'recoger' (pueden modificarse antes de entrega)
 * - PLATOS ELIMINABLES: Solo incluyen estado 'pedido' (no pueden eliminarse si ya están preparados/listos)
 * 
 * Esta función se usa para la funcionalidad de EDITAR comandas, donde se permite
 * modificar platos que aún no han sido entregados (pedido o recoger).
 * 
 * Para ELIMINAR platos, usar filtrarPlatosPorEstado(comandas, ['pedido']) que solo
 * incluye platos en estado 'pedido'.
 * 
 * @param {Array} comandas - Array de comandas
 * @returns {Object} { editables: [], noEditables: [] }
 */
export const separarPlatosEditables = (comandas) => {
  const editables = [];
  const noEditables = [];
  
  comandas.forEach(comanda => {
    if (!comanda.platos || !Array.isArray(comanda.platos)) return;
    
    comanda.platos.forEach((platoItem, index) => {
      const cantidad = comanda.cantidades?.[index] || 1;
      const estado = platoItem.estado || 'pedido';
      const estadoNormalizado = normalizarEstadoPlatoAccion(estado);
      
      if (platoItem.eliminado) return;
      
      const platoObj = {
        _id: platoItem._id, // 🔥 CRÍTICO: _id del subdocumento (único por instancia de plato)
        plato: platoItem.plato?._id || platoItem.plato,
        platoId: platoItem.platoId || platoItem.plato?._id,
        estado: estadoNormalizado,
        cantidad: cantidad,
        nombre: platoItem.plato?.nombre || 'Plato desconocido',
        precio: (platoItem.precioUnitario != null ? Number(platoItem.precioUnitario) : (platoItem.plato?.precio || 0)),
        index: index,
        comandaId: comanda._id,
        complementosSeleccionados: platoItem.complementosSeleccionados || [], // 🔥 NUEVO: Complementos del plato
        notaEspecial: platoItem.notaEspecial || '', // 🔥 NUEVO: Nota especial del plato
        tipoServicio: platoItem.tipoServicio || 'mesa', // NUEVO: Mesa vs Para llevar
        tipoPedido: slugTipoPedido(platoItem.tipoPedido)
      };
      
      if (estadoNormalizado === 'pedido' || estadoNormalizado === 'recoger' || estadoNormalizado === 'salio') {
        editables.push(platoObj);
      } else {
        noEditables.push(platoObj);
      }
    });
  });
  
  return { editables, noEditables };
};

/**
 * Validación de eliminación de platos (siempre permite continuar).
 * Se permite eliminar todos los platos de una comanda. Si todos los platos eliminados
 * están en estado pedido/en_espera, el backend eliminará automáticamente la comanda
 * completa (mismo efecto que "Eliminar comanda"). No se bloquea en el frontend.
 * @param {Array} platosActuales - Platos actuales de la comanda
 * @param {Array} platosAEliminar - Platos que se quieren eliminar
 * @returns {Object} { valido: boolean, mensaje: string }
 */
export const validarEliminacionCompleta = (platosActuales, platosAEliminar) => {
  return { valido: true, mensaje: '' };
};

/**
 * Calcula totales de una lista de platos
 * @param {Array} platos - Array de platos con precio y cantidad
 * @returns {Object} { subtotal, igv, total }
 */
export const calcularTotales = (platos, configMoneda = null) => {
  const subtotal = platos.reduce((sum, p) => {
    return sum + ((p.precio || 0) * (p.cantidad || 1));
  }, 0);

  const igvPorcentaje = configMoneda?.igvPorcentaje ?? 18;
  const igvFactor = igvPorcentaje / 100;
  let igv;
  let total;

  if (configMoneda?.preciosIncluyenIGV) {
    igv = subtotal * (igvFactor / (1 + igvFactor));
    total = subtotal;
  } else {
    igv = subtotal * igvFactor;
    total = subtotal + igv;
  }

  return {
    subtotal: subtotal.toFixed(2),
    igv: igv.toFixed(2),
    total: total.toFixed(2)
  };
};

/**
 * Detecta si hay platos en estado "recoger" en la selección
 * @param {Array} platosSeleccionados - Platos seleccionados
 * @returns {boolean}
 */
export const detectarPlatosPreparados = (platosSeleccionados) => {
  return platosSeleccionados.some(p => p.estado === 'recoger' || p.estado === 'salio');
};

/**
 * Obtiene el estado de una mesa basado en sus comandas
 * @param {Object} mesa - Objeto mesa
 * @param {Array} comandas - Array de comandas de la mesa
 * @returns {string} Estado de la mesa
 */
export const obtenerEstadoMesa = (mesa, comandas) => {
  if (!comandas || comandas.length === 0) {
    return mesa?.estado || 'libre';
  }
  
  // Verificar estados de platos individuales
  const todosLosPlatos = [];
  comandas.forEach(c => {
    if (c.platos && Array.isArray(c.platos)) {
      c.platos.forEach((p, idx) => {
        if (!p.eliminado) {
          todosLosPlatos.push({
            estado: p.estado || 'pedido',
            cantidad: c.cantidades?.[idx] || 1
          });
        }
      });
    }
  });
  
  if (todosLosPlatos.length === 0) {
    return 'libre';
  }
  
  // Determinar estado según prioridad: salio > recoger > pedido > entregado > pagado
  const haySalio = todosLosPlatos.some(p => p.estado === 'salio');
  const hayRecoger = todosLosPlatos.some(p => p.estado === 'recoger');
  const hayPedido = todosLosPlatos.some(p => p.estado === 'pedido' || p.estado === 'en_espera');
  const todosEntregados = todosLosPlatos.every(p => p.estado === 'entregado');
  const todosPagados = todosLosPlatos.every(p => p.estado === 'pagado');
  
  if (todosPagados) return 'pagado';
  if (todosEntregados) return 'entregado';
  if (haySalio || hayRecoger) return 'preparado';
  if (hayPedido) return 'pedido';
  
  return mesa?.estado || 'libre';
};

/**
 * Obtiene colores por estado del plato
 * @param {string} estado - Estado del plato ('pedido', 'recoger', 'entregado', 'pagado')
 * @param {boolean} isDark - Si está en modo oscuro
 * @returns {Object} Objeto con colores adaptados
 */
export const obtenerColoresPorEstado = (estado, isDark = false) => {
  const estadoNormalizado = estado === 'en_espera' ? 'pedido' : estado;
  
  const coloresBase = {
    pedido: {
      backgroundColor: '#DBEAFE',
      textColor: '#1E40AF',
      borderColor: '#3B82F6',
      badgeColor: '#3B82F6',
      badgeTextColor: '#FFFFFF',
      textoEstado: 'PEDIDO'
    },
    recoger: {
      backgroundColor: '#FEF3C7',
      textColor: '#92400E',
      borderColor: '#F59E0B',
      badgeColor: '#F59E0B',
      badgeTextColor: '#FFFFFF',
      textoEstado: 'RECOGER'
    },
    salio: {
      backgroundColor: '#D1FAE5',
      textColor: '#065F46',
      borderColor: '#10B981',
      badgeColor: '#10B981',
      badgeTextColor: '#FFFFFF',
      textoEstado: 'SALIÓ'
    },
    entregado: {
      backgroundColor: '#047857',
      textColor: '#FFFFFF',
      borderColor: '#065F46',
      badgeColor: '#065F46',
      badgeTextColor: '#FFFFFF',
      textoEstado: 'ENTREGADO'
    },
    pagado: {
      backgroundColor: '#F3F4F6',
      textColor: '#374151',
      borderColor: '#6B7280',
      badgeColor: '#6B7280',
      badgeTextColor: '#FFFFFF',
      textoEstado: 'PAGADO'
    }
  };
  
  const colores = coloresBase[estadoNormalizado] || coloresBase.pedido;
  
  // Ajustar para modo oscuro
  if (isDark) {
    // Convertir hex a rgba con opacidad
    const hexToRgba = (hex, alpha) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    
    return {
      ...colores,
      backgroundColor: hexToRgba(colores.backgroundColor, 0.3), // 30% opacidad en modo oscuro
      textColor: '#FFFFFF', // Texto blanco para mejor contraste
      borderColor: hexToRgba(colores.borderColor, 0.6), // Borde con 60% opacidad
    };
  }
  
  // Convertir hex a rgba con opacidad para modo claro
  const hexToRgba = (hex, alpha) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };
  
  return {
    ...colores,
    backgroundColor: hexToRgba(colores.backgroundColor, 0.8), // 80% opacidad en modo claro
  };
};

/**
 * Obtiene colores de estado adaptados según el tema
 * En modo oscuro: usa colores SATURADOS y VIVOS (no pastel)
 * En modo claro: usa colores pastel tradicionales
 * @param {string} estado - Estado del plato
 * @param {boolean} isDark - Si está en modo oscuro
 * @param {boolean} esEditable - Si el plato es editable
 * @returns {Object} Colores adaptados
 */
export const obtenerColoresEstadoAdaptados = (estado, isDark = false, esEditable = true) => {
  const estadoNormalizado = estado === 'en_espera' ? 'pedido' : estado === 'pendiente_pago' ? 'pendiente_pago' : estado === 'pendiente_entregar' ? 'pendiente_entregar' : estado;
  
  // ============================================
  // MODO CLARO - Colores pastel con texto oscuro
  // ============================================
  if (!isDark) {
    const coloresClaro = {
      pedido: {
        backgroundColor: '#DBEAFE', // Celeste pastel
        textColor: '#1E40AF', // Azul oscuro
        borderColor: '#93C5FD', // Azul claro
        badgeColor: '#3B82F6', // Azul medio
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'PEDIDO',
        priceColor: '#10B981', // Verde
      },
      recoger: {
        backgroundColor: '#FEF3C7', // Amarillo pastel
        textColor: '#92400E', // Marrón oscuro
        borderColor: '#FCD34D', // Amarillo claro
        badgeColor: '#F59E0B', // Naranja
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'RECOGER',
        priceColor: '#10B981', // Verde
      },
      salio: {
        backgroundColor: '#D1FAE5', // Verde pastel
        textColor: '#065F46', // Verde oscuro
        borderColor: '#10B981', // Verde medio
        badgeColor: '#10B981', // Verde
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'SALIÓ',
        priceColor: '#10B981', // Verde
      },
      entregado: {
        backgroundColor: '#047857', // Verde esmeralda oscuro
        textColor: '#FFFFFF', // Blanco
        borderColor: '#065F46', // Verde muy oscuro
        badgeColor: '#065F46', // Verde muy oscuro
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'ENTREGADO',
        priceColor: '#10B981', // Verde
      },
      pagado: {
        backgroundColor: '#F3F4F6', // Gris claro
        textColor: '#374151', // Gris oscuro
        borderColor: '#D1D5DB', // Gris medio
        badgeColor: '#6B7280', // Gris
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'PAGADO',
        priceColor: '#6B7280', // Gris
      },
      pendiente_pago: {
        backgroundColor: '#FFF3E0', // Naranja pastel
        textColor: '#E65100', // Naranja oscuro
        borderColor: '#FFB74D', // Naranja claro
        badgeColor: '#FF9800', // Naranja
        badgeTextColor: '#FFFFFF', // Blanco
        textoEstado: 'PENDIENTE',
        priceColor: '#FF9800', // Naranja
      },
      pendiente_entregar: {
        backgroundColor: '#F3E8FF',
        textColor: '#6B21A8',
        borderColor: '#D8B4FE',
        badgeColor: '#7E22CE',
        badgeTextColor: '#FFFFFF',
        textoEstado: 'PEND. A ENTREGAR',
        priceColor: '#7E22CE',
      },
    };
    
    const colores = coloresClaro[estadoNormalizado] || coloresClaro.pedido;
    
    // Si no es editable, aplicar opacity global al card
    if (!esEditable) {
      return {
        ...colores,
        opacity: 0.6, // Opacity global para indicar no editable
      };
    }
    
    return colores;
  }
  
  // ============================================
  // MODO OSCURO - Colores SATURADOS con texto blanco
  // ============================================
  const coloresOscuro = {
    pedido: {
      backgroundColor: '#1E40AF', // Azul saturado intenso
      textColor: '#FFFFFF', // Blanco puro para máximo contraste
      borderColor: '#3B82F6', // Azul brillante para borde
      badgeColor: '#60A5FA', // Azul brillante
      badgeTextColor: '#1E3A8A', // Azul muy oscuro para contraste
      textoEstado: 'PEDIDO',
      priceColor: '#6EE7B7', // Verde claro brillante
    },
    recoger: {
      backgroundColor: '#D97706', // Naranja saturado vibrante
      textColor: '#FFFFFF', // Blanco puro
      borderColor: '#F59E0B', // Naranja brillante
      badgeColor: '#FBBF24', // Amarillo brillante
      badgeTextColor: '#78350F', // Marrón oscuro para contraste
      textoEstado: 'RECOGER',
      priceColor: '#6EE7B7', // Verde claro brillante
    },
    salio: {
      backgroundColor: '#065F46', // Verde oscuro saturado
      textColor: '#FFFFFF', // Blanco puro
      borderColor: '#10B981', // Verde brillante
      badgeColor: '#10B981', // Verde brillante
      badgeTextColor: '#FFFFFF', // Blanco
      textoEstado: 'SALIÓ',
      priceColor: '#6EE7B7', // Verde claro brillante
    },
    entregado: {
      backgroundColor: '#047857', // Verde esmeralda oscuro
      textColor: '#FFFFFF', // Blanco puro
      borderColor: '#065F46', // Verde muy oscuro
      badgeColor: '#065F46', // Verde muy oscuro
      badgeTextColor: '#FFFFFF', // Blanco
      textoEstado: 'ENTREGADO',
      priceColor: '#6EE7B7', // Verde claro brillante
    },
    pagado: {
      backgroundColor: '#4B5563', // Gris medio saturado
      textColor: '#F9FAFB', // Casi blanco
      borderColor: '#6B7280', // Gris medio
      badgeColor: '#9CA3AF', // Gris claro
      badgeTextColor: '#1F2937', // Gris muy oscuro
      textoEstado: 'PAGADO',
      priceColor: '#9CA3AF', // Gris claro
    },
    pendiente_pago: {
      backgroundColor: '#E65100', // Naranja saturado
      textColor: '#FFFFFF', // Blanco puro
      borderColor: '#FF9800', // Naranja brillante
      badgeColor: '#FFB74D', // Naranja claro
      badgeTextColor: '#BF360C', // Naranja muy oscuro
      textoEstado: 'PENDIENTE',
      priceColor: '#FFB74D', // Naranja claro
    },
    pendiente_entregar: {
      backgroundColor: '#6B21A8',
      textColor: '#FFFFFF',
      borderColor: '#C084FC',
      badgeColor: '#E9D5FF',
      badgeTextColor: '#4A1D96',
      textoEstado: 'PEND. A ENTREGAR',
      priceColor: '#E9D5FF',
    },
  };
  
  const colores = coloresOscuro[estadoNormalizado] || coloresOscuro.pedido;
  
  // Si no es editable, aplicar opacity global al card
  if (!esEditable) {
    return {
      ...colores,
      opacity: 0.5, // Opacity global para indicar no editable
    };
  }
  
  return colores;
};

/**
 * Formatea los complementos seleccionados en un string legible para UI
 * v2.0: Ahora incluye cantidades cuando son > 1
 * Ejemplo: "Término: 3/4 • Acompañamiento: Papas fritas x2 • Salsa: Chimichurri"
 * @param {Array} complementosSeleccionados - Array de complementos con estructura { grupo/tipo, opcion, cantidad }
 * @param {number} maxLength - Longitud máxima del string (opcional, por defecto sin límite)
 * @returns {string} String formateado para mostrar en UI
 */
export const formatearComplementos = (complementosSeleccionados, maxLength = null) => {
  if (!complementosSeleccionados || !Array.isArray(complementosSeleccionados) || complementosSeleccionados.length === 0) {
    return '';
  }
  
  const partes = complementosSeleccionados.map(comp => {
    const tipo = comp.tipo || comp.grupo || '';
    const opcion = textoOpcionComplemento(comp);
    const cantidad = comp.cantidad || 1;
    
    // v2.0: Agregar cantidad si es mayor a 1
    const opcionConCantidad = cantidad > 1 ? `${opcion} x${cantidad}` : opcion;
    
    if (tipo && opcion) {
      return `${tipo}: ${opcionConCantidad}`;
    } else if (opcion) {
      return opcionConCantidad;
    }
    return null;
  }).filter(Boolean);
  
  let resultado = partes.join(' • ');
  
  // Aplicar truncamiento si se especifica maxLength
  if (maxLength && resultado.length > maxLength) {
    resultado = resultado.substring(0, maxLength - 3) + '...';
  }
  
  return resultado;
};

/**
 * Genera un resumen compacto de complementos para mostrar en una línea
 * v2.0: Ahora incluye cantidades cuando son > 1
 * Formato abreviado: "3/4 • Papas x2 • Chimichurri"
 * @param {Array} complementosSeleccionados - Array de complementos con estructura { opcion, cantidad }
 * @param {number} maxLength - Longitud máxima (por defecto 50 caracteres)
 * @returns {string} String compacto para UI
 */
export const formatearComplementosCompacto = (complementosSeleccionados, maxLength = 50) => {
  if (!complementosSeleccionados || !Array.isArray(complementosSeleccionados) || complementosSeleccionados.length === 0) {
    return '';
  }
  
  const partes = complementosSeleccionados.map(comp => {
    const opcion = textoOpcionComplemento(comp);
    const cantidad = comp.cantidad || 1;
    
    // v2.0: Agregar cantidad si es mayor a 1
    return cantidad > 1 ? `${opcion} x${cantidad}` : opcion;
  }).filter(Boolean);
  
  let resultado = partes.join(' • ');
  
  if (resultado.length > maxLength) {
    resultado = resultado.substring(0, maxLength - 3) + '...';
  }
  
  return resultado;
};

// ========== BLOQUEO COCINA: comandas/platos tomados por cocinero (procesandoPor) ==========

export const tieneProcesandoPorCocina = (procesandoPor) => {
  const id = procesandoPor?.cocineroId;
  if (id == null) return false;
  const str = String(id).trim();
  return str !== '' && str !== 'null' && str !== 'undefined';
};

export const comandaTomadaPorCocina = (comanda) =>
  tieneProcesandoPorCocina(comanda?.procesandoPor);

export const platoTomadoPorCocina = (platoItem) =>
  tieneProcesandoPorCocina(platoItem?.procesandoPor);

export const comandaTienePlatosTomadosPorCocina = (comanda) => {
  if (!comanda?.platos || !Array.isArray(comanda.platos)) return false;
  return comanda.platos.some((p) => !p?.eliminado && platoTomadoPorCocina(p));
};

/**
 * @param {boolean} permitirEditarEliminarTomadas - config mozos.permitirEditarEliminarTomadasPorCocina
 */
export const comandaBloqueadaPorCocina = (comanda, permitirEditarEliminarTomadas = false) => {
  if (permitirEditarEliminarTomadas || !comanda) return false;
  return comandaTomadaPorCocina(comanda) || comandaTienePlatosTomadosPorCocina(comanda);
};

export const platoBloqueadoPorCocina = (platoItem, comanda, permitirEditarEliminarTomadas = false) => {
  if (permitirEditarEliminarTomadas) return false;
  if (comandaTomadaPorCocina(comanda)) return true;
  return platoTomadoPorCocina(platoItem);
};

export const mensajeBloqueoCocina = (comanda, platoItem = null) => {
  if (comandaTomadaPorCocina(comanda)) {
    const alias = comanda.procesandoPor?.alias || comanda.procesandoPor?.nombre || 'cocina';
    return `La comanda está siendo preparada por ${alias}. No puedes modificarla.`;
  }
  const proc = platoItem?.procesandoPor;
  if (platoTomadoPorCocina(platoItem)) {
    const alias = proc?.alias || proc?.nombre || 'cocina';
    return `Este plato está siendo preparado por ${alias}. No puedes modificarlo.`;
  }
  return 'Esta comanda o plato está en preparación en cocina y no puede modificarse.';
};

/** Para llevar que aún no tiene ticket aprobado: no entra a cocina. */
export const comandaParaLlevarAntesDePagar = (comanda) => {
  const platos = (comanda?.platos || []).filter((p) => p && p.eliminado !== true && p.anulado !== true);
  if (!platos.length) return false;
  const soloLlevar = platos.every((p) => p.tipoServicio === 'para_llevar' || p.paraLlevar === true);
  if (!soloLlevar) return false;
  return platos.every((p) => String(p.pagoAdelantado?.estadoTicket || '').toLowerCase() !== 'aprobado');
};

export const MENSAJE_PARA_LLEVAR_SIN_PAGO = 'Este pedido para llevar aún no está pagado. Solo el backend puede eliminar platos o la comanda.';

export const obtenerErrorBloqueoCocina = (error) => {
  const data = error?.response?.data;
  if (data?.codigo === 'COMANDA_TOMADA_COCINA' || data?.message?.includes('preparad')) {
    return data.message || mensajeBloqueoCocina();
  }
  return null;
};
