import { getNombreOpcion, textoOpcionComplemento } from './precioComplementos';
import {
  partirLineaPorVariante,
  grupoEsVariantePlato,
  grupoAnexaNombre,
  gruposVarianteDePlato,
  platoVarianteSumaDeshabilitada,
  platoOpCantidades,
} from './variantePlato';
import { clampCantidadPlato } from './cantidadPlato.js';

/**
 * Grupos de complementos del plato.
 * En el buscador de mozos, SUMAR (- # +) aplica preselección (marcados / fijos).
 * El modal al sumar solo es obligatorio para MIX o número de serie.
 */

export function gruposGuarnicion(plato) {
  const grupos = plato?.complementos;
  return Array.isArray(grupos) ? grupos : [];
}

export function guarnicionesElegidas(plato) {
  const elegidos = plato?.complementosElegidos || plato?.complementosSeleccionados;
  return Array.isArray(elegidos) ? elegidos : [];
}

/** True si el plato es combo (definición de grupos, guarniciones ya elegidas, o catálogo). */
export function platoRequiereGuarniciones(plato, catalogo) {
  if (!plato) return false;
  if (gruposGuarnicion(plato).length > 0 || guarnicionesElegidas(plato).length > 0) return true;
  if (catalogo) return gruposGuarnicion(resolverPlatoConGrupos(plato, catalogo)).length > 0;
  return false;
}

export function idCatalogoPlato(plato) {
  if (!plato) return '';
  const raw = plato._id || plato.plato || plato.platoId;
  if (raw && typeof raw === 'object') return String(raw._id || raw.id || '');
  return raw ? String(raw) : '';
}

/** Guarniciones se guardan por unidad de plato: 1 zarza × 3 platos = 3 zarzas. */
export function cantidadGuarnicionEfectiva(comp, plato) {
  const porUnidad = Math.max(1, Number(comp?.cantidad) || 1);
  const nPlatos = Math.max(1, Number(plato?.cantidad) || 1);
  return porUnidad * nPlatos;
}

function claveGuarnicion(comp) {
  const grupo = String(comp?.grupo || '').trim().toLowerCase();
  const raw = Array.isArray(comp?.opcion) ? comp.opcion.join(',') : (comp?.opcion || comp?.nombre || '');
  const opcion = String(raw).trim().toLowerCase();
  const variacion = String(comp?.variacion || '').trim().toLowerCase();
  const cant = Math.max(1, Number(comp?.cantidad) || 1);
  return `${grupo}|${opcion}|${variacion}|${cant}`;
}

/** True si dos snapshots son la misma receta (grupo + opción + cantidad por unidad). */
export function mismasGuarniciones(a, b) {
  const ca = (Array.isArray(a) ? a : []).filter((c) => c && !c.eliminado);
  const cb = (Array.isArray(b) ? b : []).filter((c) => c && !c.eliminado);
  if (ca.length !== cb.length) return false;
  const sa = ca.map(claveGuarnicion).sort();
  const sb = cb.map(claveGuarnicion).sort();
  return sa.every((k, i) => k === sb[i]);
}

/** Textos de total: 1 zarza × 3 platos → "Zarza criolla ×3". */
export function textosGuarnicionesTotales(comps, nPlatos) {
  const n = Math.max(1, Number(nPlatos) || 1);
  return (Array.isArray(comps) ? comps : [])
    .filter((c) => c && (c.opcion || c.nombre))
    .map((c) => {
      const opcion = textoOpcionComplemento(c);
      const total = cantidadGuarnicionEfectiva(c, { cantidad: n });
      return total > 1 ? `${opcion} ×${total}` : opcion;
    })
    .filter(Boolean);
}

/** Marcas de guarnición del catálogo (para distinguir variantes del mismo plato). */
export function resumenMarcasGuarnicion(plato) {
  try {
    const comps = [];
    for (const grupo of gruposGuarnicion(plato)) {
      if (grupoEsVariantePlato(grupo) || grupoAnexaNombre(grupo)) continue;
      comps.push(...snapshotOpcionesGrupo(grupo, opcionesAAplicarDeGrupo(grupo)));
    }
    return textosGuarnicionesTotales(comps, 1).join(' · ');
  } catch {
    return '';
  }
}

/**
 * Recupera los grupos del catálogo si la línea del carrito no los trae.
 * Sin grupos el modal de guarniciones no puede abrirse.
 */
export function resolverPlatoConGrupos(plato, catalogo = []) {
  if (!plato) return plato;
  if (gruposGuarnicion(plato).length > 0) return plato;

  const id = idCatalogoPlato(plato);
  if (!id) return plato;

  const found = (catalogo || []).find((p) => {
    const pid = idCatalogoPlato(p);
    return pid && pid === id;
  });
  if (found && gruposGuarnicion(found).length > 0) {
    return { ...found, ...plato, _id: found._id, complementos: found.complementos };
  }
  return plato;
}

/** Grupo que el mozo no elige: las cantidades de platos.html se aplican solas. MIX / variación de nombre no pueden ser fijo. */
export function grupoSeleccionFija(grupo) {
  return grupo?.seleccionFija === true && grupo?.esVariantePlato !== true && grupo?.anexarVarianteAlNombre !== true;
}

/** True si queda algún grupo que el mozo debe elegir (no fijo). */
export function platoRequiereEleccionComplementos(plato, catalogo) {
  const p = catalogo ? resolverPlatoConGrupos(plato, catalogo) : plato;
  return gruposGuarnicion(p).some((g) => !grupoSeleccionFija(g));
}

/**
 * Lápiz en la lista de seleccionados: guarniciones (G) o variaciones (OP).
 * `platoEditable === false` lo apaga.
 */
export function platoEditableEnOrdenes(plato, catalogo) {
  const p = catalogo ? resolverPlatoConGrupos(plato, catalogo) : plato;
  if (!p) return false;
  if (p.platoEditable === false) return false;
  return gruposGuarnicion(p).length > 0;
}

export function resolverPartesComplementos(plato, complementosSeleccionados, cantidadPlatos, partesExplicitas) {
  if (Array.isArray(partesExplicitas) && partesExplicitas.length > 0) {
    return partesExplicitas.map((p) => ({
      complementos: Array.isArray(p.complementos) ? p.complementos : [],
      cantidad: clampCantidadPlato(p.cantidad),
      nombreCocinaPedido: p.nombreCocinaPedido || '',
      variantePlato: p.variantePlato || null,
    }));
  }
  return expandirLineaComplementos(plato, complementosSeleccionados, cantidadPlatos);
}

export function opcionEstaPreseleccionada(op) {
  if (!op || typeof op !== 'object') return false;
  return op.preseleccionada === true || op.preseleccionada === 1 || op.preseleccionada === 'true';
}

function opcionesAAplicarDeGrupo(grupo) {
  const ops = Array.isArray(grupo?.opciones) ? grupo.opciones : [];
  const named = ops.filter((op) => getNombreOpcion(op));
  if (grupoSeleccionFija(grupo)) {
    const marked = named.filter(opcionEstaPreseleccionada);
    return marked.length ? marked : named;
  }
  return named.filter(opcionEstaPreseleccionada);
}

function snapshotOpcionesGrupo(grupo, opciones) {
  const out = [];
  const grupoNombre = String(grupo?.grupo || '').trim();
  if (!grupoNombre) return out;
  const fija = grupoSeleccionFija(grupo);
  const modoCant = grupo.modoSeleccion === 'cantidades' || fija;
  const maxGrupoRaw = Number(grupo.maxUnidadesGrupo);
  const maxGrupo = !fija && Number.isFinite(maxGrupoRaw) && maxGrupoRaw > 0 ? maxGrupoRaw : null;
  const maxOpRaw = Number(grupo.maxUnidadesPorOpcion);
  const maxOp = !fija && Number.isFinite(maxOpRaw) && maxOpRaw > 0 ? maxOpRaw : null;
  const soloUna = !fija && !grupo.seleccionMultiple && grupo.modoSeleccion !== 'cantidades';
  let unidadesGrupo = 0;
  for (const op of opciones) {
    const nombre = getNombreOpcion(op);
    if (!nombre) continue;
    let cant = modoCant ? Number(op?.cantidadPreseleccion) : 1;
    if (!Number.isFinite(cant) || cant < 1) cant = 1;
    cant = Math.floor(cant);
    if (maxOp != null && cant > maxOp) cant = maxOp;
    if (maxGrupo != null && unidadesGrupo + cant > maxGrupo) cant = maxGrupo - unidadesGrupo;
    if (cant < 1) break;
    const precio = Number(op?.precio);
    out.push({
      grupo: grupoNombre,
      opcion: nombre,
      cantidad: cant,
      precio: Number.isFinite(precio) && precio > 0 ? precio : 0,
      pronombre: typeof op === 'object' ? String(op.pronombre || '').trim() : '',
    });
    unidadesGrupo += cant;
    if (soloUna) break;
    if (maxGrupo != null && unidadesGrupo >= maxGrupo) break;
  }
  return out;
}

/**
 * Guarniciones marcadas en platos.html para Órdenes.
 * Grupos fijos: las marcadas (o todas, si ninguna está marcada) con su cantidad.
 */
export function preseleccionComplementosDePlato(plato) {
  const out = [];
  for (const grupo of gruposGuarnicion(plato)) {
    out.push(...snapshotOpcionesGrupo(grupo, opcionesAAplicarDeGrupo(grupo)));
  }
  return out;
}

export function preseleccionComplementosFijosDePlato(plato) {
  const out = [];
  for (const grupo of gruposGuarnicion(plato)) {
    if (!grupoSeleccionFija(grupo)) continue;
    out.push(...snapshotOpcionesGrupo(grupo, opcionesAAplicarDeGrupo(grupo)));
  }
  return out;
}

function claveGrupoNombre(v) {
  return String(v || '').trim().toLowerCase();
}

/** @deprecated El modal edita por unidad (N1…Nn). Se conserva por si llega un payload legado. */
export function usaCantidadesTotalesGuarnicion(plato, nPlatos) {
  const n = Math.max(1, Number(nPlatos) || 1);
  if (n <= 1) return false;
  if (platoVarianteSumaDeshabilitada(plato)) return false;
  if (gruposVarianteDePlato(plato).length > 0) return false;
  if (platoOpCantidades(plato)) return false;
  return true;
}

/**
 * El modal manda totales (2 papas para 2 leñas). Si el mix no es uniforme
 * (1 papa + 1 frejol), se parte en líneas de 1 plato.
 */
export function partirLineaPorGuarniciones(plato, complementosSeleccionados, cantidadPlatos) {
  const n = Math.max(1, Number(cantidadPlatos) || 1);
  const comps = (Array.isArray(complementosSeleccionados) ? complementosSeleccionados : [])
    .filter((c) => c && !c.eliminado);
  if (!usaCantidadesTotalesGuarnicion(plato, n)) {
    return [{ complementos: comps, cantidad: n }];
  }

  const skip = new Set(
    (plato?.complementos || [])
      .filter((g) => grupoEsVariantePlato(g) || grupoAnexaNombre(g))
      .map((g) => claveGrupoNombre(g.grupo))
  );
  const extras = comps.filter((c) => skip.has(claveGrupoNombre(c.grupo)));
  const garnishes = comps.filter((c) => !skip.has(claveGrupoNombre(c.grupo)));
  if (!garnishes.length) {
    return [{ complementos: comps, cantidad: n }];
  }

  const uniform = garnishes.every((c) => {
    const q = Math.max(0, Number(c.cantidad) || 0);
    return q === 0 || q % n === 0;
  });
  if (uniform) {
    const perUnit = garnishes
      .map((c) => ({
        ...c,
        cantidad: Math.max(0, Math.round((Number(c.cantidad) || 0) / n)),
      }))
      .filter((c) => (Number(c.cantidad) || 0) > 0);
    return [{ complementos: [...perUnit, ...extras], cantidad: n }];
  }

  // Cantidades ya son por plato (1 papa × 5 leñas). Round-robin rompía cocina al editar un solo N.
  return [{ complementos: comps, cantidad: n }];
}

function platoJuntaGuarniciones(plato) {
  if (!plato) return false;
  if (plato.juntarGuarnicionesEntreVariantes === true) return true;
  const cat = plato.plato;
  return !!(cat && typeof cat === 'object' && cat.juntarGuarnicionesEntreVariantes === true);
}

/** Con junta: las guarniciones van en la primera variante (pecho/pierna no duplican papa). */
function stripGuarnicionTrasPrimeraVariante(plato, parts) {
  if (!platoJuntaGuarniciones(plato) || !Array.isArray(parts) || parts.length < 2) return parts;
  const keys = new Set(
    gruposGuarnicion(plato)
      .filter((g) => grupoEsVariantePlato(g) || grupoAnexaNombre(g))
      .map((g) => claveGrupoNombre(g.grupo))
  );
  if (!keys.size) return parts;
  return parts.map((p, i) => {
    if (i === 0) return p;
    return {
      ...p,
      complementos: (p.complementos || []).filter((c) => keys.has(claveGrupoNombre(c.grupo))),
    };
  });
}

export function expandirLineaComplementos(plato, complementosSeleccionados, cantidadPlatos) {
  const n = Math.max(1, Number(cantidadPlatos) || 1);
  const gParts = partirLineaPorGuarniciones(plato, complementosSeleccionados, n);
  const out = [];
  gParts.forEach((g) => {
    const vars = partirLineaPorVariante(plato, g.complementos, g.cantidad);
    vars.forEach((v) => out.push(v));
  });
  const parts = out.length
    ? out
    : [{ complementos: complementosSeleccionados || [], cantidad: n, nombreCocinaPedido: '', variantePlato: null }];
  return stripGuarnicionTrasPrimeraVariante(plato, parts);
}
