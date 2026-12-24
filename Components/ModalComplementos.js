import React, { useState, useMemo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { themeLight } from "../constants/theme";
import {
  normalizarOpcion,
  getPrecioOpcion,
  getPrecioVariacion,
  variacionesDeOpcion,
  calcularPrecioUnitarioConComplementos,
} from "../utils/precioComplementos";
import { textosGuarnicionesTotales, grupoSeleccionFija, preseleccionComplementosFijosDePlato, preseleccionComplementosDePlato } from "../utils/platoGuarniciones";
import { cloneUnidadEstado, hashUnidadEstado, hidratarUnidadesEstado, fusionarUnidadesComplementos, claveGrupoNombre, aplicarGuarnicionesAUnidadOp, mezclarOpEnSelecciones, fusionarGuarnicionesPreseleccionadasEnLista } from "../utils/unidadesComplemento";
import { grupoEsVariantePlato, grupoAnexaNombre, gruposVarianteDePlato, gruposAnexarNombreDePlato, grupoVarianteSumaDeshabilitada, platoVarianteSumaDeshabilitada, grupoOpCantidades, platoOpCantidades, grupoOpCantidadesDePlato, saboresPorUnidadDePlato, etiquetaNOp, textosOpDeEstado, ordenOpDesdeUnidades, unidadesOpDesdeOrden } from "../utils/variantePlato";
import BotonEnviarOrden from "./BotonEnviarOrden";
import { useBotonCantidadPlato } from "../context/BotonCantidadPlatoContext";
import { useNUnidadMozo } from "../context/NUnidadMozoContext";
import { nUnidadColWidth, estiloNUnidadBox, nUnidadFontSize } from "../utils/nUnidadMozo";
import { useLogicaPachamanca } from "../context/LogicaPachamancaContext";
import { normalizarNumeroSerie, numeroSerieEsValido, platoRequiereNumeroSerie } from "../utils/numeroSeriePlato";
import { grupoVisibleEnFoco } from "../utils/platoBuscador";
import { LOGICA_PACHAMANCA_MISMA, slotsOpNecesarios } from "../utils/logicaPachamanca";
import { clampCantidadPlato, MAX_CANTIDAD_PLATO } from "../utils/cantidadPlato";

const findGrupoModal = (grupos, nombre) => {
  const key = String(nombre || "").trim().toLowerCase();
  return (grupos || []).find((g) => String(g.grupo || "").trim().toLowerCase() === key) || null;
};

/**
 * Modal para seleccionar complementos/variantes de un plato
 * v2.0 - Soporte para cantidades por opción
 * 
 * @param {boolean} visible - Si el modal está visible
 * @param {object} plato - El plato que se está agregando
 * @param {function} onConfirm - Callback cuando se confirman los complementos
 * @param {function} onClose - Callback para cerrar el modal sin guardar
 * @param {array} complementosIniciales - Complementos ya seleccionados (para edición)
 */
const ModalComplementos = ({ visible, plato, onConfirm, onClose, complementosIniciales = null, unidadesIniciales = null, notaInicial = "", numeroSerieInicial = "", modoEdicion = false, cantidadLinea = 1, ocultarSumar = false, focoModo = null, onEnviarOrden = null, enviandoOrden = false }) => {
  const themeContext = useTheme();
  const theme = themeContext?.theme || themeLight;
  const styles = modalComplementosStyles(theme);
  const { estilo: estiloQty, iconSize: iconSizeQty } = useBotonCantidadPlato();
  const { size: nUnidadSize } = useNUnidadMozo();
  const nColW = nUnidadColWidth(nUnidadSize);
  const nBoxEstilo = estiloNUnidadBox(nUnidadSize);
  const nFont = nUnidadFontSize(nUnidadSize);
  const { logicaPachamanca } = useLogicaPachamanca();

  // Estado local para las selecciones del mozo
  // Estructura: { "Proteína": { "Pollo": 2, "Res": 1 }, "Guarnición": { "Ensalada": 1 } }
  const [seleccionesPorGrupo, setSeleccionesPorGrupo] = useState({});
  const [variacionesPorGrupo, setVariacionesPorGrupo] = useState({});
  const [notaEspecial, setNotaEspecial] = useState("");
  const [cantidadClones, setCantidadClones] = useState(1);
  const [qtyDraft, setQtyDraft] = useState(null);
  const [ordenSabores, setOrdenSabores] = useState([]);
  const [numeroSerie, setNumeroSerie] = useState("");
  const [kbH, setKbH] = useState(0);
  const [unidadActiva, setUnidadActiva] = useState(0);
  const serieInputRef = useRef(null);
  const initKeyRef = useRef("");
  const unidadesRef = useRef([]);
  const plantillaDefaultRef = useRef(null);
  const unidadActivaRef = useRef(0);
  const seleccionesRef = useRef({});
  const variacionesRef = useRef({});
  const ordenSaboresRef = useRef([]);
  const cantidadClonesRef = useRef(1);

  // Los complementos del plato (array de grupos)
  const complementos = plato?.complementos || [];

  // Normalizar grupo legacy al nuevo formato
  const normalizarGrupo = useCallback((grupo) => {
    if (grupo.modoSeleccion) return grupo; // Ya normalizado
    
    return {
      ...grupo,
      modoSeleccion: grupo.seleccionMultiple ? 'cantidades' : 'opciones',
      maxUnidadesGrupo: grupo.maxUnidadesGrupo ?? (grupo.seleccionMultiple ? null : 1),
      minUnidadesGrupo: grupo.minUnidadesGrupo ?? (grupo.obligatorio ? 1 : 0),
      maxUnidadesPorOpcion: grupo.maxUnidadesPorOpcion ?? (grupo.seleccionMultiple ? null : 1),
      permiteRepetirOpcion: grupo.permiteRepetirOpcion ?? grupo.seleccionMultiple,
      _esLegacy: true
    };
  }, []);

  const platoKey = plato?._id || plato?.id || '';
  seleccionesRef.current = seleccionesPorGrupo;
  variacionesRef.current = variacionesPorGrupo;
  ordenSaboresRef.current = ordenSabores;
  unidadActivaRef.current = unidadActiva;
  cantidadClonesRef.current = cantidadClones;

  const seedLen = Array.isArray(unidadesIniciales) ? unidadesIniciales.length : 0;

  // Hidratar antes del paint para que N1…Nn coincidan con la cantidad ya pedida.
  useLayoutEffect(() => {
    if (!visible) {
      initKeyRef.current = "";
      setQtyDraft(null);
      return;
    }
    const nInit = clampCantidadPlato(Number(cantidadLinea) || seedLen || 1);
    const baseKey = `${platoKey}|${modoEdicion ? "edicion" : "nuevo"}|${focoModo || ""}|${ocultarSumar ? 1 : 0}`;
    const initKey = `${baseKey}|${nInit}|${seedLen}`;
    if (initKeyRef.current === initKey) return;

    const mismaSesion = String(initKeyRef.current || "").startsWith(`${baseKey}|`);
    initKeyRef.current = initKey;
    const sumaLibreInit = platoVarianteSumaDeshabilitada(plato);

    if (mismaSesion && !sumaLibreInit && unidadesRef.current.length) {
      const esOpSes = gruposAnexarNombreDePlato(plato).length > 0 && gruposVarianteDePlato(plato).length === 0;
      if (esOpSes && saboresPorUnidadDePlato(plato) <= 1 && focoModo === 'anexarNombre') return;
      const list = unidadesRef.current;
      if (nInit > list.length) {
        const plantilla = cloneUnidadEstado(plantillaDefaultRef.current || list[0]);
        while (list.length < nInit) list.push(cloneUnidadEstado(plantilla));
      } else if (nInit < list.length) {
        list.length = nInit;
        if (unidadActivaRef.current >= nInit) {
          const i = nInit - 1;
          unidadActivaRef.current = i;
          setUnidadActiva(i);
          const u = list[i] || { selecciones: {}, variaciones: {}, ordenSabores: [] };
          setSeleccionesPorGrupo(u.selecciones || {});
          setVariacionesPorGrupo(u.variaciones || {});
          setOrdenSabores(u.ordenSabores || []);
        }
      }
      setCantidadClones(nInit);
      return;
    }

    const nUnidades = sumaLibreInit ? 1 : nInit;
    let unidades;
    if (!sumaLibreInit && seedLen > 0) {
      unidades = unidadesIniciales.map((u) =>
        aplicarGuarnicionesAUnidadOp(plato, cloneUnidadEstado(u), u)
      );
      const plantilla = cloneUnidadEstado(unidades[0] || { selecciones: {}, variaciones: {}, ordenSabores: [] });
      while (unidades.length < nUnidades) {
        unidades.push(aplicarGuarnicionesAUnidadOp(plato, cloneUnidadEstado(plantilla), plantilla));
      }
      if (unidades.length > nUnidades) unidades.length = nUnidades;
    } else {
      unidades = hidratarUnidadesEstado(
        plato,
        Array.isArray(complementosIniciales) ? complementosIniciales : null,
        nUnidades
      ).map((u) => aplicarGuarnicionesAUnidadOp(plato, u, u));
    }
    unidadesRef.current = unidades.map(cloneUnidadEstado);
    plantillaDefaultRef.current = cloneUnidadEstado(unidades[0] || { selecciones: {}, variaciones: {}, ordenSabores: [] });
    const gOpInit = grupoOpCantidadesDePlato(plato);
    const sabInit = saboresPorUnidadDePlato(plato);
    if (focoModo === 'anexarNombre' && sabInit <= 1 && gOpInit && gruposAnexarNombreDePlato(plato).length && !gruposVarianteDePlato(plato).length) {
      const orden = ordenOpDesdeUnidades(unidades, gOpInit.grupo);
      const nOp = Math.max(1, orden.length);
      const opUnits = unidadesOpDesdeOrden(gOpInit.grupo, orden, 1, nOp, false);
      unidadesRef.current = opUnits.map((u, i) =>
        aplicarGuarnicionesAUnidadOp(plato, u, unidades[i] || unidades[0] || plantillaDefaultRef.current)
      );
      plantillaDefaultRef.current = cloneUnidadEstado(unidadesRef.current[0] || plantillaDefaultRef.current);
      const u0 = unidadesRef.current[0] || { selecciones: {}, variaciones: {}, ordenSabores: [] };
      setSeleccionesPorGrupo(u0.selecciones || {});
      setVariacionesPorGrupo(u0.variaciones || {});
      setOrdenSabores(orden);
      setCantidadClones(nOp);
      cantidadClonesRef.current = nOp;
    } else {
      const u0 = unidades[0] || { selecciones: {}, variaciones: {}, ordenSabores: [] };
      setSeleccionesPorGrupo(u0.selecciones || {});
      setVariacionesPorGrupo(u0.variaciones || {});
      setOrdenSabores(u0.ordenSabores || []);
      setCantidadClones(nInit);
    }
    setUnidadActiva(0);
    unidadActivaRef.current = 0;
    setNotaEspecial(typeof notaInicial === 'string' ? notaInicial : "");
    setNumeroSerie(normalizarNumeroSerie(numeroSerieInicial));
  }, [visible, complementosIniciales, seedLen, notaInicial, numeroSerieInicial, platoKey, modoEdicion, cantidadLinea, ocultarSumar, focoModo, logicaPachamanca]);

  useEffect(() => {
    if (!visible) {
      setKbH(0);
      return undefined;
    }
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subShow = Keyboard.addListener(showEvt, (e) => {
      setKbH(e?.endCoordinates?.height ?? 0);
    });
    const subHide = Keyboard.addListener(hideEvt, () => setKbH(0));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, [visible]);

  // Obtener cantidad actual de una opción
  const getCantidadOpcion = useCallback((grupoNombre, opcion) => {
    return seleccionesPorGrupo[grupoNombre]?.[opcion] || 0;
  }, [seleccionesPorGrupo]);

  // Obtener total de unidades en un grupo
  const getTotalUnidadesGrupo = useCallback((grupoNombre) => {
    const grupo = seleccionesPorGrupo[grupoNombre] || {};
    return Object.values(grupo).reduce((sum, cant) => sum + cant, 0);
  }, [seleccionesPorGrupo]);

  const syncUnidadesOpDesdeOrden = useCallback((orden, nPach) => {
    const g = grupoOpCantidadesDePlato(plato);
    if (!g) return Math.max(1, Number(nPach) || 1);
    const sab = saboresPorUnidadDePlato(plato);
    const misma = logicaPachamanca === LOGICA_PACHAMANCA_MISMA;
    const n = sab <= 1
      ? Math.max(1, (Array.isArray(orden) ? orden.length : 0) || 1)
      : clampCantidadPlato(nPach);
    const prevUnits = (unidadesRef.current || []).map((u) => cloneUnidadEstado(u));
    const opUnits = unidadesOpDesdeOrden(g.grupo, orden, sab, n, misma);
    unidadesRef.current = opUnits.map((u, i) =>
      aplicarGuarnicionesAUnidadOp(plato, u, prevUnits[i] || prevUnits[0] || plantillaDefaultRef.current)
    );
    return n;
  }, [plato, logicaPachamanca]);

  // Incrementar cantidad de una opción
  const incrementarOpcion = useCallback((grupoNombre, opcion, grupoNormalizado) => {
    const cantidadActual = getCantidadOpcion(grupoNombre, opcion);
    const totalActual = getTotalUnidadesGrupo(grupoNombre);
    const grupoCfg = findGrupoModal(complementos, grupoNombre) || grupoNormalizado;
    const esVar = grupoEsVariantePlato(grupoCfg);
    const esOpCant = grupoOpCantidades(grupoCfg);
    const sumaLibre = grupoVarianteSumaDeshabilitada(grupoCfg);
    const n = clampCantidadPlato(cantidadClones);
    const totGarn = false;
    const nSab = saboresPorUnidadDePlato(plato);
    const esAnexar = grupoAnexaNombre(grupoCfg) || esOpCant;
    const flujoCantidadPieza = esAnexar && nSab <= 1;
    const maxSlotsOp = esAnexar
      ? (nSab <= 1 ? MAX_CANTIDAD_PLATO : nSab)
      : 1;

    // Validar límites
    let maxUnidadesGrupo = grupoNormalizado.maxUnidadesGrupo;
    if (esAnexar) maxUnidadesGrupo = maxSlotsOp;
    else if (esVar && !sumaLibre) maxUnidadesGrupo = n > 1 ? 1 : n;
    else if (!esVar && !esOpCant && !grupoAnexaNombre(grupoCfg) && totGarn) {
      if (maxUnidadesGrupo != null) maxUnidadesGrupo = maxUnidadesGrupo * n;
      else if (grupoNormalizado.modoSeleccion !== 'cantidades') maxUnidadesGrupo = n;
    }
    let maxUnidadesPorOpcion = grupoNormalizado.maxUnidadesPorOpcion;
    if (esAnexar) maxUnidadesPorOpcion = null;
    else if (!esVar && !esOpCant && !grupoAnexaNombre(grupoCfg) && totGarn && maxUnidadesPorOpcion != null) {
      maxUnidadesPorOpcion = maxUnidadesPorOpcion * n;
    }
    
    // Verificar máximo del grupo
    if (maxUnidadesGrupo !== null && totalActual >= maxUnidadesGrupo) {
      return; // No puede agregar más
    }
    
    // Verificar máximo por opción
    if (maxUnidadesPorOpcion !== null && cantidadActual >= maxUnidadesPorOpcion) {
      return; // No puede agregar más de esta opción
    }

    if (esAnexar) {
      setOrdenSabores((prev) => {
        if (prev.length >= maxSlotsOp) return prev;
        const next = [...prev, opcion];
        if (flujoCantidadPieza) {
          const nSync = syncUnidadesOpDesdeOrden(next, n);
          if (nSync !== cantidadClonesRef.current) {
            cantidadClonesRef.current = nSync;
            setCantidadClones(nSync);
          }
        }
        setSeleccionesPorGrupo((selPrev) => mezclarOpEnSelecciones(selPrev, grupoNombre, next));
        return next;
      });
      return;
    }

    setSeleccionesPorGrupo(prev => ({
      ...prev,
      [grupoNombre]: {
        ...(prev[grupoNombre] || {}),
        [opcion]: cantidadActual + 1
      }
    }));
  }, [getCantidadOpcion, getTotalUnidadesGrupo, cantidadClones, complementos, plato, logicaPachamanca, syncUnidadesOpDesdeOrden]);

  // Decrementar cantidad de una opción
  const decrementarOpcion = useCallback((grupoNombre, opcion) => {
    const cantidadActual = getCantidadOpcion(grupoNombre, opcion);
    
    if (cantidadActual <= 0) return;

    const grupoCfg = findGrupoModal(complementos, grupoNombre);
    const esAnexar = grupoOpCantidades(grupoCfg) || grupoAnexaNombre(grupoCfg);
    if (esAnexar) {
      setOrdenSabores((prev) => {
        const i = prev.lastIndexOf(opcion);
        if (i < 0) return prev;
        const next = [...prev.slice(0, i), ...prev.slice(i + 1)];
        const nSab = saboresPorUnidadDePlato(plato);
        if (nSab <= 1) {
          const nSync = syncUnidadesOpDesdeOrden(next, cantidadClonesRef.current);
          if (nSync !== cantidadClonesRef.current) {
            cantidadClonesRef.current = nSync;
            setCantidadClones(nSync);
          }
        }
        setSeleccionesPorGrupo((selPrev) => mezclarOpEnSelecciones(selPrev, grupoNombre, next));
        return next;
      });
      if (cantidadActual === 1) {
        setVariacionesPorGrupo(prev => {
          const g = { ...(prev[grupoNombre] || {}) };
          delete g[opcion];
          return { ...prev, [grupoNombre]: g };
        });
      }
      return;
    }

    setSeleccionesPorGrupo(prev => {
      const nuevoGrupo = { ...(prev[grupoNombre] || {}) };
      
      if (cantidadActual === 1) {
        delete nuevoGrupo[opcion];
      } else {
        nuevoGrupo[opcion] = cantidadActual - 1;
      }
      
      return {
        ...prev,
        [grupoNombre]: nuevoGrupo
      };
    });
    if (cantidadActual === 1) {
      setVariacionesPorGrupo(prev => {
        const g = { ...(prev[grupoNombre] || {}) };
        delete g[opcion];
        return { ...prev, [grupoNombre]: g };
      });
    }
  }, [getCantidadOpcion, complementos, plato, syncUnidadesOpDesdeOrden]);

  // Toggle para modo opciones (legacy - sin cantidades)
  const toggleOpcion = useCallback((grupoNombre, opcion, grupoNormalizado) => {
    const cantidadActual = getCantidadOpcion(grupoNombre, opcion);
    
    if (cantidadActual > 0) {
      // Quitar selección
      setSeleccionesPorGrupo(prev => {
        const nuevoGrupo = { ...(prev[grupoNombre] || {}) };
        delete nuevoGrupo[opcion];
        return {
          ...prev,
          [grupoNombre]: nuevoGrupo
        };
      });
      setVariacionesPorGrupo(prev => {
        const g = { ...(prev[grupoNombre] || {}) };
        delete g[opcion];
        return { ...prev, [grupoNombre]: g };
      });
    } else {
      // Agregar selección (verificando límites)
      const totalActual = getTotalUnidadesGrupo(grupoNombre);
      const maxUnidadesGrupo = grupoNormalizado.maxUnidadesGrupo;
      
      // Si solo permite 1 y ya hay una seleccionada, reemplazar
      if (maxUnidadesGrupo === 1 && totalActual === 1) {
        setSeleccionesPorGrupo(prev => {
          const nuevoGrupo = { [opcion]: 1 };
          return {
            ...prev,
            [grupoNombre]: nuevoGrupo
          };
        });
        setVariacionesPorGrupo(prev => ({ ...prev, [grupoNombre]: {} }));
        return;
      }
      
      // Verificar si puede agregar
      if (maxUnidadesGrupo !== null && totalActual >= maxUnidadesGrupo) {
        return;
      }
      
      // Agregar
      setSeleccionesPorGrupo(prev => ({
        ...prev,
        [grupoNombre]: {
          ...(prev[grupoNombre] || {}),
          [opcion]: 1
        }
      }));
    }
  }, [getCantidadOpcion, getTotalUnidadesGrupo, seleccionesPorGrupo]);

  const elegirVariacion = useCallback((grupoNombre, opcion, variacionNombre, grupoNormalizado) => {
    const next = String(variacionNombre || "").trim();
    if (!next) return;
    const cant = getCantidadOpcion(grupoNombre, opcion);
    const actual = String(variacionesPorGrupo[grupoNombre]?.[opcion] || "").trim();
    if (cant > 0 && actual.toLowerCase() === next.toLowerCase()) {
      setVariacionesPorGrupo((prev) => {
        const g = { ...(prev[grupoNombre] || {}) };
        delete g[opcion];
        return { ...prev, [grupoNombre]: g };
      });
      return;
    }
    if (cant <= 0) {
      if (grupoOpCantidades(grupoNormalizado) || grupoNormalizado?.modoSeleccion === "cantidades") {
        incrementarOpcion(grupoNombre, opcion, grupoNormalizado);
      } else {
        toggleOpcion(grupoNombre, opcion, grupoNormalizado);
      }
    }
    setVariacionesPorGrupo((prev) => ({
      ...prev,
      [grupoNombre]: { ...(prev[grupoNombre] || {}), [opcion]: next },
    }));
  }, [getCantidadOpcion, variacionesPorGrupo, incrementarOpcion, toggleOpcion]);

  const nClones = clampCantidadPlato(cantidadClones);
  const hayVarianteMix = gruposVarianteDePlato(plato).length > 0;
  const hayAnexarNombre = gruposAnexarNombreDePlato(plato).length > 0;
  const sumaMixLibre = platoVarianteSumaDeshabilitada(plato);
  const opCantidades = platoOpCantidades(plato) || hayAnexarNombre;
  const nSaboresOp = saboresPorUnidadDePlato(plato);
  const logicaMismaCombo = logicaPachamanca === LOGICA_PACHAMANCA_MISMA;
  const opFlujoCantidad = hayAnexarNombre && !hayVarianteMix && focoModo === 'anexarNombre' && nSaboresOp <= 1;
  const editarPorUnidad = !sumaMixLibre && nClones > 1 && !opFlujoCantidad;
  const mostrarNOp = opFlujoCantidad;
  const unidadResaltadaOp = !opFlujoCantidad
    ? unidadActiva
    : (logicaMismaCombo && nSaboresOp > 1
      ? 0
      : Math.min(nClones - 1, Math.floor((ordenSabores.length || 0) / Math.max(1, nSaboresOp))));
  const maxSlotsOp = opFlujoCantidad
    ? (nSaboresOp <= 1 ? MAX_CANTIDAD_PLATO : slotsOpNecesarios(logicaPachamanca, nClones, nSaboresOp))
    : (editarPorUnidad ? nSaboresOp : slotsOpNecesarios(logicaPachamanca, nClones, nSaboresOp));
  const usarTotalesGarn = false;
  const mixSum = useMemo(() => {
    return gruposVarianteDePlato(plato).reduce((s, g) => s + getTotalUnidadesGrupo(g.grupo), 0);
  }, [plato, getTotalUnidadesGrupo, seleccionesPorGrupo]);
  const factorPedido = sumaMixLibre ? clampCantidadPlato(mixSum) : nClones;
  const mostrarOpEnGuarnicion = hayAnexarNombre && focoModo !== 'anexarNombre';
  const mostrarBadgeOpN = mostrarOpEnGuarnicion || (focoModo === 'anexarNombre' && nSaboresOp > 1);
  const textosOpActiva = mostrarBadgeOpN
    ? textosOpDeEstado(plato, { selecciones: seleccionesPorGrupo, ordenSabores })
    : [];
  const gruposVarianteDePlatoHint = sumaMixLibre
    ? "Las cantidades de TÉ / CAFÉ son lo que se pide. Las fijas se multiplican por ese total."
    : hayVarianteMix
    ? (editarPorUnidad
      ? "Cada N es un MIX. Tocá N5 para cambiar solo ese (TÉ / CAFÉ y guarniciones)."
      : (nClones === 1
      ? "Elegí 1 opción de la variante (TÉ, CAFÉ…). Las otras guarniciones van con cada MIX."
      : `Repartí ${nClones} MIX entre TÉ / CAFÉ / etc. Cada uno lleva las demás guarniciones.`))
    : hayAnexarNombre && opCantidades
    ? (nSaboresOp <= 1
      ? 'Sumá pechos / piernas (u otras OP): se crean N1, N2… con esa pieza. Guardar Cambios.'
      : (editarPorUnidad
        ? `N${unidadActiva + 1}: elegí ${nSaboresOp} sabor(es) y CONTINUAR al siguiente.`
        : `Agregar Cantidad y elegí ${nSaboresOp} sabor(es) por pachamanca.`))
    : hayAnexarNombre
    ? (nSaboresOp <= 1
      ? 'Sumá la cantidad de cada OP. Se crean N1, N2… automáticamente.'
      : `Elegí ${nSaboresOp} sabor(es) OP. Se aplica a ${nClones} plato(s).`)
    : (editarPorUnidad
      ? "Cada N es un plato con sus guarniciones. Tocá N5, restá una y sumá otra."
      : (nClones === 1
      ? "Las cantidades de abajo son por cada plato"
      : `Total de ${nClones} platos: restá de a 1 (ej. 2 papas → 1 papa y 1 frejol)`));

  // Calcular estado de validación para cada grupo
  const estadoGrupos = useMemo(() => {
    const estados = {};
    complementos.forEach(grupoOriginal => {
      if (!grupoVisibleEnFoco(grupoOriginal, focoModo)) return;
      if (!modoEdicion && grupoSeleccionFija(grupoOriginal)) return;
      const grupo = normalizarGrupo(grupoOriginal);
      const totalUnidades = getTotalUnidadesGrupo(grupo.grupo);
      const esVar = grupoEsVariantePlato(grupoOriginal);
      const esOpCant = grupoOpCantidades(grupoOriginal);
      const sumaLibre = grupoVarianteSumaDeshabilitada(grupoOriginal);
      const totGarn = !esVar && !esOpCant && !grupoAnexaNombre(grupoOriginal) && usarTotalesGarn;
      const minBase = grupo.minUnidadesGrupo || (grupo.obligatorio ? 1 : 0);
      const minUnidades = esOpCant
        ? (nSaboresOp <= 1 ? 1 : maxSlotsOp)
        : esVar
        ? (sumaLibre ? (grupo.minUnidadesGrupo || (grupo.obligatorio ? 1 : 0) || 1) : (editarPorUnidad ? 1 : nClones))
        : minBase * (totGarn ? nClones : 1);
      const maxUnidades = esOpCant
        ? (nSaboresOp <= 1 ? MAX_CANTIDAD_PLATO : maxSlotsOp)
        : esVar
        ? (sumaLibre ? grupo.maxUnidadesGrupo : (editarPorUnidad ? 1 : nClones))
        : (grupo.maxUnidadesGrupo == null
          ? (totGarn && grupo.modoSeleccion !== 'cantidades' ? nClones : null)
          : grupo.maxUnidadesGrupo * (totGarn ? nClones : 1));
      
      let esValido = true;
      let mensaje = '';
      
      if (totalUnidades < minUnidades) {
        esValido = false;
        mensaje = esOpCant
          ? (nSaboresOp <= 1
            ? `Elegí cantidades de OP (N1, N2…). Falta ${minUnidades - totalUnidades}`
            : `Elegí ${nSaboresOp} sabor(es) para este plato (faltan ${minUnidades - totalUnidades})`)
          : esVar
          ? (sumaLibre
            ? `Elegí al menos ${minUnidades} (TÉ, CAFÉ…)`
            : (editarPorUnidad
              ? 'Elegí 1 opción MIX para este plato'
              : `Repartí ${nClones} entre las opciones (faltan ${minUnidades - totalUnidades})`))
          : `Faltan ${minUnidades - totalUnidades} unidad(es)`;
      } else if (maxUnidades !== null && totalUnidades > maxUnidades) {
        esValido = false;
        mensaje = (esVar && !sumaLibre) || esOpCant
          ? `Suma ${totalUnidades}, debe ser ${minUnidades}`
          : `Excedido (máx: ${maxUnidades})`;
      } else if (maxUnidades !== null && totalUnidades === maxUnidades) {
        mensaje = esOpCant
          ? (nSaboresOp <= 1
            ? `✓ ${totalUnidades} pieza(s) · N1…N${totalUnidades}`
            : `✓ ${nSaboresOp} sabor(es) listos`)
          : `✓ Máximo alcanzado`;
      } else if (esVar && sumaLibre && totalUnidades > 0) {
        mensaje = `${totalUnidades} pedida(s) · las fijas ×${totalUnidades}`;
      } else if (totalUnidades >= minUnidades && minUnidades > 0) {
        mensaje = `✓ Mínimo cumplido`;
      } else if (totalUnidades > 0) {
        mensaje = `${totalUnidades} seleccionada(s)`;
      }
      
      estados[grupo.grupo] = {
        esValido,
        totalUnidades,
        minUnidades,
        maxUnidades,
        mensaje,
        modoSeleccion: grupo.modoSeleccion,
        obligatorio: grupo.obligatorio
      };
    });
    return estados;
  }, [complementos, seleccionesPorGrupo, getTotalUnidadesGrupo, normalizarGrupo, nClones, modoEdicion, focoModo, usarTotalesGarn, maxSlotsOp, nSaboresOp, logicaMismaCombo, editarPorUnidad]);

  // Verificar si todos los grupos obligatorios tienen selección
  const obligatoriosCompletos = useMemo(() => {
    return complementos.every(grupoOriginal => {
      if (!grupoVisibleEnFoco(grupoOriginal, focoModo)) return true;
      if (grupoSeleccionFija(grupoOriginal)) return true;
      const grupo = normalizarGrupo(grupoOriginal);
      if (!grupo.obligatorio && !grupoEsVariantePlato(grupoOriginal) && !grupoOpCantidades(grupoOriginal)) return true;
      
      const totalUnidades = getTotalUnidadesGrupo(grupo.grupo);
      const minUnidades = grupoOpCantidades(grupoOriginal)
        ? (nSaboresOp <= 1 ? 1 : maxSlotsOp)
        : grupoEsVariantePlato(grupoOriginal)
        ? (grupoVarianteSumaDeshabilitada(grupoOriginal)
          ? (grupo.minUnidadesGrupo || 1)
          : (editarPorUnidad ? 1 : nClones))
        : (grupo.minUnidadesGrupo || 1) * (usarTotalesGarn && !grupoEsVariantePlato(grupoOriginal) ? nClones : 1);
      
      return totalUnidades >= minUnidades;
    });
  }, [complementos, seleccionesPorGrupo, getTotalUnidadesGrupo, normalizarGrupo, nClones, focoModo, usarTotalesGarn, editarPorUnidad, nSaboresOp, maxSlotsOp]);

  // Verificar si hay algún error de validación
  const hayErrores = useMemo(() => {
    return Object.values(estadoGrupos).some(e => !e.esValido);
  }, [estadoGrupos]);

  const snapshotUnidadActual = useCallback(() => ({
    selecciones: JSON.parse(JSON.stringify(seleccionesRef.current || {})),
    variaciones: JSON.parse(JSON.stringify(variacionesRef.current || {})),
    ordenSabores: [...(ordenSaboresRef.current || [])],
  }), []);

  const persistirUnidadActiva = useCallback(() => {
    const list = unidadesRef.current;
    const snap = snapshotUnidadActual();
    if (!list.length) {
      unidadesRef.current = [snap];
      return;
    }
    const i = Math.max(0, Math.min(unidadActivaRef.current, list.length - 1));
    list[i] = snap;
  }, [snapshotUnidadActual]);

  const aplicarUnidadEstado = useCallback((u) => {
    const next = u || { selecciones: {}, variaciones: {}, ordenSabores: [] };
    setSeleccionesPorGrupo(next.selecciones || {});
    setVariacionesPorGrupo(next.variaciones || {});
    setOrdenSabores(next.ordenSabores || []);
  }, []);

  const seleccionarUnidad = useCallback((i) => {
    persistirUnidadActiva();
    const list = unidadesRef.current;
    if (i < 0 || i >= list.length) return;
    unidadActivaRef.current = i;
    setUnidadActiva(i);
    aplicarUnidadEstado(list[i]);
  }, [persistirUnidadActiva, aplicarUnidadEstado]);

  const unidadSeleccionValida = useCallback((estado) => {
    const sel = estado?.selecciones || {};
    const totalG = (grupoNombre) => Object.values(sel[grupoNombre] || {}).reduce((s, c) => s + (Number(c) || 0), 0);
    return complementos.every((grupoOriginal) => {
      if (!grupoVisibleEnFoco(grupoOriginal, focoModo)) return true;
      if (!modoEdicion && grupoSeleccionFija(grupoOriginal)) return true;
      const grupo = normalizarGrupo(grupoOriginal);
      const esVar = grupoEsVariantePlato(grupoOriginal);
      const esOpCant = grupoOpCantidades(grupoOriginal);
      const sumaLibre = grupoVarianteSumaDeshabilitada(grupoOriginal);
      const total = esOpCant
        ? (estado.ordenSabores || []).length
        : totalG(grupo.grupo);
      const minUnidades = esOpCant
        ? nSaboresOp
        : esVar
        ? (sumaLibre ? (grupo.minUnidadesGrupo || 1) : 1)
        : (grupo.minUnidadesGrupo || (grupo.obligatorio ? 1 : 0));
      const maxUnidades = esOpCant
        ? nSaboresOp
        : esVar
        ? (sumaLibre ? grupo.maxUnidadesGrupo : 1)
        : grupo.maxUnidadesGrupo;
      if ((grupo.obligatorio || esVar || esOpCant || minUnidades > 0) && total < minUnidades) return false;
      if (maxUnidades != null && total > maxUnidades) return false;
      return true;
    });
  }, [complementos, focoModo, modoEdicion, normalizarGrupo, nSaboresOp]);

  const hayErroresOtrasUnidades = editarPorUnidad && unidadesRef.current.some((u, i) => (
    i !== unidadActiva && !unidadSeleccionValida(u)
  ));

  const aplicarCantidadClones = (target) => {
    const oldN = clampCantidadPlato(cantidadClones);
    const newN = clampCantidadPlato(target);
    if (newN === oldN) return;
    cambiarClonesDesdeHasta(oldN, newN);
  };

  const cambiarClones = (delta) => {
    aplicarCantidadClones(clampCantidadPlato(cantidadClones) + delta);
  };

  const cambiarClonesDesdeHasta = (oldN, newN) => {
    if (newN === oldN) return;
    if (opFlujoCantidad) {
      const sab = saboresPorUnidadDePlato(plato);
      cantidadClonesRef.current = newN;
      setCantidadClones(newN);
      if (sab > 1) {
        const maxSlots = slotsOpNecesarios(logicaPachamanca, newN, sab);
        const ordenRaw = ordenSaboresRef.current || [];
        const orden = logicaPachamanca === LOGICA_PACHAMANCA_MISMA
          ? ordenRaw.slice(0, sab)
          : ordenRaw.slice(0, maxSlots);
        setOrdenSabores(orden);
        const g = grupoOpCantidadesDePlato(plato);
        if (g) setSeleccionesPorGrupo((selPrev) => mezclarOpEnSelecciones(selPrev, g.grupo, orden));
        syncUnidadesOpDesdeOrden(orden, newN);
      } else {
        syncUnidadesOpDesdeOrden(ordenSaboresRef.current, newN);
      }
      return;
    }
    persistirUnidadActiva();
    const list = unidadesRef.current;
    if (!list.length) list.push(snapshotUnidadActual());
    if (newN > list.length) {
      const plantilla = cloneUnidadEstado(plantillaDefaultRef.current || list[0] || snapshotUnidadActual());
      while (list.length < newN) list.push(cloneUnidadEstado(plantilla));
    } else if (newN < list.length) {
      list.length = newN;
      if (unidadActivaRef.current >= newN) {
        const i = newN - 1;
        unidadActivaRef.current = i;
        setUnidadActiva(i);
        aplicarUnidadEstado(list[i]);
      }
    }
    cantidadClonesRef.current = newN;
    setCantidadClones(newN);
  };

  const totalesGuarnicion = useMemo(() => {
    const comps = [];
    Object.entries(seleccionesPorGrupo).forEach(([grupo, opciones]) => {
      const grupoCfg = findGrupoModal(complementos, grupo);
      if (grupoEsVariantePlato(grupoCfg)) return;
      Object.entries(opciones).forEach(([opcion, cantidad]) => {
        if (cantidad > 0) comps.push({
          grupo,
          opcion,
          cantidad,
          variacion: variacionesPorGrupo[grupo]?.[opcion] || '',
        });
      });
    });
    return textosGuarnicionesTotales(comps, usarTotalesGarn ? 1 : factorPedido);
  }, [seleccionesPorGrupo, variacionesPorGrupo, factorPedido, complementos, usarTotalesGarn]);

  // v3.0: Cálculo de precios en tiempo real
  // - Si plato.complementosAfectanPrecio === false, los extras son informativos (no suman).
  // - El footer muestra base + extras = unitario.
  const afectanPrecio = plato?.complementosAfectanPrecio !== false;
  const basePlato = Number(plato?.precio) || 0;

  const preciosResumen = useMemo(() => {
    const seleccionesParaCalc = [];
    Object.entries(seleccionesPorGrupo).forEach(([grupoNombre, opciones]) => {
      const grupoConfig = findGrupoModal(complementos, grupoNombre);
      Object.entries(opciones).forEach(([opcion, cantidad]) => {
        if (cantidad > 0) {
          const varNom = variacionesPorGrupo[grupoNombre]?.[opcion];
          const precioOpcion = grupoConfig ? getPrecioOpcion(grupoConfig, opcion) : 0;
          const precioVar = grupoConfig ? getPrecioVariacion(grupoConfig, opcion, varNom) : 0;
          seleccionesParaCalc.push({
            grupo: grupoNombre,
            opcion,
            cantidad,
            precio: afectanPrecio ? precioOpcion + precioVar : 0,
          });
        }
      });
    });
    const calc = calcularPrecioUnitarioConComplementos(
      basePlato,
      seleccionesParaCalc,
      { afectanPrecio }
    );
    if (opFlujoCantidad) {
      const extraSel = calc.extraComplementos;
      const extraTotal = (logicaMismaCombo && nSaboresOp > 1) ? extraSel * nClones : extraSel;
      const extraUnit = extraTotal / nClones;
      return {
        extra: extraUnit,
        unitario: basePlato + extraUnit,
        tieneExtras: extraTotal > 0,
        extraTotal,
      };
    }
    if (usarTotalesGarn && nClones > 1) {
      const extraTotal = calc.extraComplementos;
      const extraUnit = extraTotal / nClones;
      return {
        extra: extraUnit,
        unitario: basePlato + extraUnit,
        tieneExtras: extraTotal > 0,
        extraTotal,
      };
    }
    return {
      extra: calc.extraComplementos,
      unitario: calc.precioUnitario,
      tieneExtras: calc.extraComplementos > 0,
      extraTotal: calc.extraComplementos * nClones,
    };
  }, [seleccionesPorGrupo, variacionesPorGrupo, complementos, basePlato, afectanPrecio, usarTotalesGarn, nClones, opFlujoCantidad, logicaMismaCombo, nSaboresOp]);

  const totalOrdenMostrar = useMemo(() => {
    if (usarTotalesGarn) {
      return basePlato * nClones + (Number(preciosResumen.extraTotal) || 0);
    }
    if (opFlujoCantidad) {
      return basePlato * nClones + (Number(preciosResumen.extraTotal) || 0);
    }
    if (!sumaMixLibre) return preciosResumen.unitario * nClones;
    let extraMix = 0;
    let extraGarn = 0;
    Object.entries(seleccionesPorGrupo).forEach(([grupoNombre, opciones]) => {
      const grupoConfig = findGrupoModal(complementos, grupoNombre);
      const esVar = grupoEsVariantePlato(grupoConfig);
      Object.entries(opciones).forEach(([opcion, cantidad]) => {
        if (cantidad <= 0) return;
        const p = afectanPrecio && grupoConfig
          ? getPrecioOpcion(grupoConfig, opcion) + getPrecioVariacion(grupoConfig, opcion, variacionesPorGrupo[grupoNombre]?.[opcion])
          : 0;
        if (esVar) extraMix += p * cantidad;
        else extraGarn += p * cantidad;
      });
    });
    const f = Math.max(1, mixSum);
    return basePlato * f + extraMix + extraGarn * f;
  }, [sumaMixLibre, preciosResumen.unitario, preciosResumen.extraTotal, nClones, seleccionesPorGrupo, variacionesPorGrupo, complementos, afectanPrecio, mixSum, basePlato, usarTotalesGarn, opFlujoCantidad]);

  // Confirmar y agregar el plato con complementos
  const requiereSerie = platoRequiereNumeroSerie(plato);
  const serieValida = !!focoModo || !requiereSerie || numeroSerieEsValido(numeroSerie);

  const handleConfirmar = () => {
    const nAhora = qtyDraft != null && qtyDraft !== ""
      ? clampCantidadPlato(qtyDraft)
      : clampCantidadPlato(cantidadClonesRef.current);
    if (nAhora !== clampCantidadPlato(cantidadClonesRef.current)) {
      aplicarCantidadClones(nAhora);
    }
    setQtyDraft(null);
    if (!obligatoriosCompletos || hayErrores || hayErroresOtrasUnidades || !serieValida) return false;

    if (opFlujoCantidad && grupoOpCantidadesDePlato(plato)) {
      syncUnidadesOpDesdeOrden(ordenSaboresRef.current, cantidadClonesRef.current);
    } else {
      persistirUnidadActiva();
    }
    const list = unidadesRef.current;
    if (!list.length) list.push(snapshotUnidadActual());
    if (!opFlujoCantidad) {
      if (nAhora > list.length) {
        const plantilla = cloneUnidadEstado(plantillaDefaultRef.current || list[0] || snapshotUnidadActual());
        while (list.length < nAhora) list.push(cloneUnidadEstado(plantilla));
      } else if (nAhora < list.length) {
        list.length = nAhora;
      }
    }

    const complementosDeEstado = (estado) => {
      const sel = estado?.selecciones || {};
      const varsMap = estado?.variaciones || {};
      const orden = estado?.ordenSabores || [];
      const fijos = preseleccionComplementosFijosDePlato(plato).map((c) => ({
        ...c,
        precio: afectanPrecio ? (Number(c.precio) || 0) : 0,
      }));
      const nombresFijos = new Set(fijos.map((c) => claveGrupoNombre(c.grupo)));
      const out = modoEdicion ? [] : [...fijos];
      const gOpConfirm = grupoOpCantidadesDePlato(plato);
      const claveOpConfirm = gOpConfirm ? claveGrupoNombre(gOpConfirm.grupo) : '';
      const ordenEmit = orden;

      Object.entries(sel).forEach(([grupoNombre, opciones]) => {
        if (!modoEdicion && nombresFijos.has(claveGrupoNombre(grupoNombre))) return;
        if (claveOpConfirm && claveGrupoNombre(grupoNombre) === claveOpConfirm) return;
        const grupoConfig = findGrupoModal(complementos, grupoNombre);
        Object.entries(opciones || {}).forEach(([opcion, cantidad]) => {
          if (cantidad > 0) {
            const opDoc = (grupoConfig?.opciones || []).find((o) =>
              String(o?.nombre || '').trim().toLowerCase() === String(opcion).trim().toLowerCase()
            );
            const variacion = String(varsMap[grupoNombre]?.[opcion] || '').trim();
            const precioOpcion = grupoConfig ? getPrecioOpcion(grupoConfig, opcion) : 0;
            const precioVar = grupoConfig ? getPrecioVariacion(grupoConfig, opcion, variacion) : 0;
            out.push({
              grupo: grupoNombre,
              opcion,
              cantidad,
              precio: afectanPrecio ? precioOpcion + precioVar : 0,
              pronombre: String(opDoc?.pronombre || '').trim(),
              ...(variacion ? { variacion } : {}),
            });
          }
        });
      });

      const hayGarnSel = Object.entries(sel).some(([gn, ops]) => {
        const gCfg = findGrupoModal(complementos, gn);
        if (!gCfg || grupoEsVariantePlato(gCfg) || grupoAnexaNombre(gCfg)) return false;
        return Object.values(ops || {}).some((q) => q > 0);
      });
      if (!hayGarnSel) {
        const ya = new Set(out.map((c) => claveGrupoNombre(c.grupo)));
        preseleccionComplementosDePlato(plato).forEach((c) => {
          const gCfg = findGrupoModal(complementos, c.grupo);
          if (!gCfg || grupoEsVariantePlato(gCfg) || grupoAnexaNombre(gCfg)) return;
          if (ya.has(claveGrupoNombre(c.grupo))) return;
          out.push({
            ...c,
            precio: afectanPrecio ? (Number(c.precio) || 0) : 0,
          });
          ya.add(claveGrupoNombre(c.grupo));
        });
      }

      if (gOpConfirm && ordenEmit.length) {
        ordenEmit.forEach((opcion) => {
          const opDoc = (gOpConfirm?.opciones || []).find((o) =>
            String(o?.nombre || '').trim().toLowerCase() === String(opcion).trim().toLowerCase()
          );
          const precioOpcion = getPrecioOpcion(gOpConfirm, opcion);
          out.push({
            grupo: gOpConfirm.grupo,
            opcion,
            cantidad: 1,
            precio: afectanPrecio ? precioOpcion : 0,
            pronombre: String(opDoc?.pronombre || '').trim(),
          });
        });
      }
      return fusionarGuarnicionesPreseleccionadasEnLista(plato, out);
    };

    const unidadesComps = (unidadesRef.current.length ? unidadesRef.current : [snapshotUnidadActual()])
      .map(complementosDeEstado);

    let complementosSeleccionados;
    let nPedido;
    let partes;
    if (sumaMixLibre) {
      complementosSeleccionados = unidadesComps[0] || [];
      nPedido = clampCantidadPlato(mixSum);
      partes = null;
    } else {
      partes = fusionarUnidadesComplementos(plato, unidadesComps);
      complementosSeleccionados = partes[0]?.complementos || [];
      nPedido = partes.reduce((s, p) => s + (Number(p.cantidad) || 1), 0);
    }

    const calc = calcularPrecioUnitarioConComplementos(
      basePlato,
      complementosSeleccionados,
      { afectanPrecio }
    );

    onConfirm({
      complementosSeleccionados,
      notaEspecial: notaEspecial.trim(),
      numeroSerie: requiereSerie ? normalizarNumeroSerie(numeroSerie) : "",
      _precioUnitario: calc.precioUnitario,
      _extraComplementos: calc.extraComplementos,
      _cantidadPlatos: clampCantidadPlato(nPedido),
      ...(partes ? { _partes: partes } : {}),
    });

    setSeleccionesPorGrupo({});
    setOrdenSabores([]);
    setNotaEspecial("");
    setCantidadClones(1);
    setQtyDraft(null);
    setNumeroSerie("");
    setUnidadActiva(0);
    unidadesRef.current = [];
    return true;
  };

  const handleEnviarDesdeModal = () => {
    if (enviandoOrden) return;
    if (!handleConfirmar()) return;
    onEnviarOrden?.();
  };

  // Cerrar sin guardar
  const handleCancelar = () => {
    setSeleccionesPorGrupo({});
    setOrdenSabores([]);
    setNotaEspecial("");
    setCantidadClones(1);
    setQtyDraft(null);
    setNumeroSerie("");
    setUnidadActiva(0);
    unidadesRef.current = [];
    onClose();
  };

  const puedeContinuarUnidad = editarPorUnidad && unidadActiva < nClones - 1;
  const bloqueadoUnidadActual = !obligatoriosCompletos || hayErrores || !serieValida;
  const bloqueadoConfirmar = bloqueadoUnidadActual || hayErroresOtrasUnidades;
  const bloqueadoFooter = puedeContinuarUnidad ? bloqueadoUnidadActual : bloqueadoConfirmar;

  const handleFooterPrincipal = () => {
    if (puedeContinuarUnidad) {
      if (bloqueadoUnidadActual) return;
      seleccionarUnidad(unidadActiva + 1);
      return;
    }
    handleConfirmar();
  };

  const textoFooterPrincipal = puedeContinuarUnidad
    ? "CONTINUAR"
    : (opFlujoCantidad || editarPorUnidad || modoEdicion)
      ? "Guardar Cambios"
      : (factorPedido > 1 ? `Agregar ${factorPedido} a la orden` : "Agregar a la orden");

  // Si no hay plato, o no hay complementos ni número de serie, no mostrar
  if (!plato || (complementos.length === 0 && !requiereSerie)) return null;

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleCancelar}
      presentationStyle={Platform.OS === "ios" ? "overFullScreen" : undefined}
    >
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <View style={[styles.modalOverlay, kbH > 0 && Platform.OS === "android" && { paddingBottom: kbH }]}>
        <View style={styles.modalContent}>
          {/* Header con nombre del plato */}
          <View style={styles.modalHeader}>
            {/* X a la izquierda: cierra sin agregar el plato, aunque falten opciones. */}
            <TouchableOpacity
              onPress={handleCancelar}
              style={styles.closeButton}
              accessibilityLabel="Cerrar sin agregar"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <MaterialCommunityIcons
                name="close"
                size={24}
                color={theme.colors.text.primary}
              />
            </TouchableOpacity>
            <View style={styles.headerTitleContainer}>
              <MaterialCommunityIcons
                name="food"
                size={24}
                color={theme.colors.primary}
              />
              <Text style={styles.modalTitle} numberOfLines={2}>
                {focoModo === 'anexarNombre' ? `OP · ${plato.nombre}` : plato.nombre}
              </Text>
            </View>
            <View style={styles.headerActions}>
              <BotonEnviarOrden
                onPress={onEnviarOrden ? handleEnviarDesdeModal : undefined}
                disabled={enviandoOrden || bloqueadoConfirmar}
              />
            </View>
          </View>

          {requiereSerie && !focoModo && (
            <View style={styles.serieContainer} collapsable={false}>
              <Text style={styles.serieLabel}>Número de serie (obligatorio)</Text>
              <Text style={styles.serieHint}>Escríbelo primero. Luego elige TÉ / CAFÉ y cantidades MIX.</Text>
              <TextInput
                ref={serieInputRef}
                style={[styles.serieInput, !serieValida && numeroSerie.length > 0 && styles.serieInputError]}
                placeholder="Ej: 07"
                placeholderTextColor={theme.colors.text.light}
                value={numeroSerie}
                onChangeText={(t) => setNumeroSerie(normalizarNumeroSerie(t))}
                keyboardType="number-pad"
                maxLength={4}
                showSoftInputOnFocus
                selectTextOnFocus={false}
                blurOnSubmit={false}
                autoCorrect={false}
                autoComplete="off"
                editable
              />
            </View>
          )}

          {!modoEdicion && !ocultarSumar && focoModo !== 'anexarNombre' && (
          <View style={styles.cloneBar}>
            <View style={styles.cloneBarText}>
              <View style={styles.cloneTitleRow}>
                <MaterialCommunityIcons
                  name={sumaMixLibre ? "cup" : "plus-box-multiple"}
                  size={18}
                  color={theme.colors.primary}
                />
                <Text style={styles.cloneTitle}>{sumaMixLibre ? "CANTIDAD MIX" : "SUMAR"}</Text>
              </View>
              <Text style={styles.cloneHint}>
                {gruposVarianteDePlatoHint}
              </Text>
            </View>
          </View>
          )}

          {focoModo === 'anexarNombre' && (
          <View style={styles.cloneBar}>
            <View style={styles.cloneBarText}>
              <View style={styles.cloneTitleRow}>
                <MaterialCommunityIcons
                  name="plus-minus"
                  size={18}
                  color={theme.colors.primary}
                />
                <Text style={styles.cloneTitle}>
                  {nSaboresOp > 1 ? `OP · ${nSaboresOp} sabores por plato` : 'OP · por cantidad'}
                </Text>
              </View>
              <Text style={styles.cloneHint}>
                {gruposVarianteDePlatoHint}
              </Text>
            </View>
          </View>
          )}

          {(focoModo === 'anexarNombre' ? !sumaMixLibre : ((!sumaMixLibre) || totalesGuarnicion.length > 0)) && (
            <View style={styles.totalesBar}>
              <View style={styles.totalesBarTextWrap}>
                <View style={styles.totalesBarTitleRow}>
                  <Text style={styles.totalesBarTitle} numberOfLines={1}>
                    {focoModo === 'anexarNombre'
                      ? (opFlujoCantidad
                        ? (nClones > 1 ? `OP · ${nClones} piezas (N1…N${nClones})` : 'OP · cantidades')
                        : (editarPorUnidad
                          ? `OP · N${unidadActiva + 1} de ${nClones}`
                          : (nClones > 1 ? `Agregar Cantidad (${nClones})` : 'Agregar Cantidad')))
                      : (editarPorUnidad
                        ? `Guarniciones · N${unidadActiva + 1} de ${nClones}`
                        : (factorPedido > 1 ? `Guarniciones a agregar (${factorPedido} platos)` : 'Guarniciones a agregar'))}
                  </Text>
                  {textosOpActiva.map((t, ti) => (
                    <View key={`${t}-${ti}`} style={styles.opGarnBadge}>
                      <Text style={styles.opGarnBadgeText}>{t}</Text>
                    </View>
                  ))}
                </View>
                {focoModo === 'anexarNombre' && opCantidades ? (
                  <Text style={styles.totalesBarText} numberOfLines={2}>
                    {opFlujoCantidad
                      ? `${nClones} pieza(s) · + / − en cada OP`
                      : (editarPorUnidad
                        ? `${nSaboresOp} sabor(es) · CONTINUAR al siguiente N`
                        : `${nSaboresOp} sabor(es) por pachamanca`)}
                  </Text>
                ) : totalesGuarnicion.length > 0 ? (
                  <Text style={styles.totalesBarText} numberOfLines={2}>
                    {totalesGuarnicion.join(" · ")}
                  </Text>
                ) : null}
              </View>
              {!sumaMixLibre && !(focoModo === 'anexarNombre' && nSaboresOp <= 1) && (
                <View style={styles.qtyRow}>
                  <TouchableOpacity
                    style={[styles.qtyBtn, estiloQty, nClones <= 1 && styles.cantidadButtonDisabled]}
                    onPress={() => cambiarClones(-1)}
                    disabled={nClones <= 1}
                    accessibilityLabel="Quitar uno"
                  >
                    <MaterialCommunityIcons name="minus" size={iconSizeQty} color={theme.colors.text.white} />
                  </TouchableOpacity>
                  <TextInput
                    style={styles.qtyText}
                    value={qtyDraft != null ? qtyDraft : String(nClones)}
                    onChangeText={(t) => setQtyDraft(String(t || "").replace(/\D/g, "").slice(0, 4))}
                    onBlur={() => {
                      if (qtyDraft != null && qtyDraft !== "") aplicarCantidadClones(qtyDraft);
                      setQtyDraft(null);
                    }}
                    onSubmitEditing={() => {
                      if (qtyDraft != null && qtyDraft !== "") aplicarCantidadClones(qtyDraft);
                      setQtyDraft(null);
                    }}
                    keyboardType="number-pad"
                    maxLength={4}
                    selectTextOnFocus
                    accessibilityLabel={`Cantidad ${nClones}`}
                  />
                  <TouchableOpacity
                    style={[styles.qtyBtn, estiloQty, nClones >= MAX_CANTIDAD_PLATO && styles.cantidadButtonDisabled]}
                    onPress={() => cambiarClones(1)}
                    disabled={nClones >= MAX_CANTIDAD_PLATO}
                    accessibilityLabel="Sumar uno"
                  >
                    <MaterialCommunityIcons name="plus" size={iconSizeQty} color={theme.colors.text.white} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          <View style={styles.bodyRow}>
          {editarPorUnidad || mostrarNOp ? (
            <ScrollView
              style={[styles.nList, { width: (mostrarNOp || mostrarBadgeOpN) ? Math.max(nColW, 56) : nColW }]}
              contentContainerStyle={styles.nListContent}
              nestedScrollEnabled
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="always"
            >
              {Array.from({ length: nClones }, (_, i) => {
                const activa = mostrarNOp ? i === unidadResaltadaOp : unidadActiva === i;
                const u = mostrarNOp
                  ? unidadesRef.current[i]
                  : (i === unidadActiva
                    ? { selecciones: seleccionesPorGrupo, variaciones: variacionesPorGrupo, ordenSabores }
                    : unidadesRef.current[i]);
                const base = mostrarNOp
                  ? unidadesRef.current[0]
                  : (unidadActiva === 0
                    ? { selecciones: seleccionesPorGrupo, variaciones: variacionesPorGrupo, ordenSabores }
                    : unidadesRef.current[0]);
                const distinta = !!(u && base && hashUnidadEstado(u) !== hashUnidadEstado(base));
                const saboresN = nSaboresOp <= 1
                  ? (ordenSabores[i] ? [ordenSabores[i]] : [])
                  : (logicaMismaCombo
                    ? ordenSabores.slice(0, nSaboresOp)
                    : ordenSabores.slice(i * nSaboresOp, i * nSaboresOp + nSaboresOp));
                const textosN = (!mostrarNOp && hayAnexarNombre) ? textosOpDeEstado(plato, u) : [];
                const etiqueta = mostrarNOp ? etiquetaNOp(saboresN) : etiquetaNOp(textosN);
                return (
                  <TouchableOpacity
                    key={i}
                    onPress={editarPorUnidad ? () => seleccionarUnidad(i) : undefined}
                    disabled={!editarPorUnidad}
                    style={[
                      styles.nBox,
                      mostrarNOp || mostrarBadgeOpN
                        ? { width: nBoxEstilo.width, minHeight: nUnidadSize, borderRadius: nBoxEstilo.borderRadius, paddingVertical: 4, paddingHorizontal: 2 }
                        : nBoxEstilo,
                      (mostrarNOp || mostrarBadgeOpN) && styles.nBoxOp,
                      activa && styles.nBoxActive,
                      distinta && styles.nBoxChanged,
                    ]}
                    accessibilityLabel={`Plato N${i + 1}${etiqueta ? ` ${etiqueta}` : ''}${textosN.length ? ` ${textosN.join(' ')}` : ''}`}
                    accessibilityState={{ selected: activa }}
                  >
                    <Text style={[styles.nBoxText, { fontSize: nFont }, activa && styles.nBoxTextActive]}>{`N${i + 1}`}</Text>
                    {!!etiqueta && (
                      mostrarBadgeOpN ? (
                        <View style={styles.opGarnBadgeN}>
                          <Text style={styles.opGarnBadgeTextN} numberOfLines={1}>{etiqueta}</Text>
                        </View>
                      ) : (
                        <Text style={[styles.nBoxSub, activa && styles.nBoxTextActive]} numberOfLines={1}>{etiqueta}</Text>
                      )
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
          <ScrollView
            style={[styles.modalScrollView, kbH > 0 && styles.modalScrollViewTeclado]}
            contentContainerStyle={styles.modalScrollContent}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="none"
            nestedScrollEnabled
            removeClippedSubviews={false}
          >
            {/* Grupos de complementos */}
            {complementos.map((complemento, index) => {
              if (!grupoVisibleEnFoco(complemento, focoModo)) return null;
              if (!modoEdicion && grupoSeleccionFija(complemento) && focoModo !== 'guarniciones') return null;
              const grupoNormalizado = normalizarGrupo(complemento);
              const estado = estadoGrupos[grupoNormalizado.grupo] || {};
              const esModoCantidad = grupoNormalizado.modoSeleccion === 'cantidades';
              const esVarGrupo = grupoEsVariantePlato(complemento);
              const esAnexarGrupo = grupoAnexaNombre(complemento);
              const esOpCantGrupo = grupoOpCantidades(complemento);
              const totEsteGrupo = !esVarGrupo && !esAnexarGrupo && usarTotalesGarn;
              let maxGrupoEfectivo = esOpCantGrupo
                ? maxSlotsOp
                : esVarGrupo
                ? (sumaMixLibre ? grupoNormalizado.maxUnidadesGrupo : (editarPorUnidad ? 1 : nClones))
                : grupoNormalizado.maxUnidadesGrupo;
              if (totEsteGrupo) {
                if (maxGrupoEfectivo != null) maxGrupoEfectivo = maxGrupoEfectivo * nClones;
                else if (grupoNormalizado.modoSeleccion !== 'cantidades') maxGrupoEfectivo = nClones;
              }
              const maxPorOpcionEfectivo = esOpCantGrupo
                ? null
                : (totEsteGrupo && grupoNormalizado.maxUnidadesPorOpcion != null
                  ? grupoNormalizado.maxUnidadesPorOpcion * nClones
                  : grupoNormalizado.maxUnidadesPorOpcion);
              const mostrarStepper = esModoCantidad || totEsteGrupo || esOpCantGrupo;
              
              return (
                <View key={index} style={styles.grupoContainer}>
                  <View style={styles.grupoHeader}>
                    <Text style={styles.grupoTitle}>
                      {esVarGrupo
                        ? `${grupoNormalizado.grupo} · nombre en cocina`
                        : esAnexarGrupo
                          ? `${grupoNormalizado.grupo} · OP`
                          : grupoSeleccionFija(complemento)
                            ? `${grupoNormalizado.grupo} · fijo`
                            : grupoNormalizado.grupo}
                    </Text>
                    {grupoNormalizado.obligatorio && (
                      <View style={styles.requeridoBadge}>
                        <Text style={styles.requeridoBadgeText}>Requerido</Text>
                      </View>
                    )}
                    {mostrarStepper && !(esOpCantGrupo && nSaboresOp <= 1) && (
                      <Text style={styles.cantidadHint}>
                        (máx: {maxGrupoEfectivo == null ? '∞' : maxGrupoEfectivo})
                      </Text>
                    )}
                  </View>
                  
                  {/* Estado del grupo */}
                  {estado.mensaje && (
                    <View style={[
                      styles.estadoBadge,
                      !estado.esValido && styles.estadoBadgeError,
                      estado.esValido && estado.totalUnidades > 0 && styles.estadoBadgeSuccess
                    ]}>
                      <Text style={[
                        styles.estadoBadgeText,
                        !estado.esValido && styles.estadoBadgeTextError
                      ]}>
                        {estado.mensaje}
                      </Text>
                    </View>
                  )}

                  {/* Chips de opciones */}
                  <View style={styles.opcionesContainer}>
                    {grupoNormalizado.opciones.map((opcionRaw, optIndex) => {
                      // v3.0: normalizar opción (string u objeto) a { nombre, precio }
                      const opcion = normalizarOpcion(opcionRaw);
                      const opcionNombre = opcion.nombre;
                      const opcionPrecio = opcion.precio || 0;
                      const cantidad = getCantidadOpcion(grupoNormalizado.grupo, opcionNombre);
                      const isSelected = cantidad > 0;
                      const puedeIncrementar = 
                        (maxGrupoEfectivo === null || getTotalUnidadesGrupo(grupoNormalizado.grupo) < maxGrupoEfectivo) &&
                        (maxPorOpcionEfectivo === null || cantidad < maxPorOpcionEfectivo);
                      const mostrarVars = !esVarGrupo && !esAnexarGrupo && !esOpCantGrupo;
                      const varsOpcion = mostrarVars ? variacionesDeOpcion(opcionRaw) : [];
                      const varActual = String(variacionesPorGrupo[grupoNormalizado.grupo]?.[opcionNombre] || '').trim();
                      const chipsVars = varsOpcion.map((vr) => {
                        const activa = isSelected && varActual.toLowerCase() === vr.nombre.toLowerCase();
                        const pVar = vr.precio || 0;
                        return (
                          <TouchableOpacity
                            key={vr.nombre}
                            style={[styles.variacionChip, activa && styles.variacionChipSelected]}
                            onPress={() => elegirVariacion(grupoNormalizado.grupo, opcionNombre, vr.nombre, grupoNormalizado)}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.variacionText, activa && styles.variacionTextSelected]}>
                              {vr.nombre}
                              {afectanPrecio && pVar > 0 ? ` +S/. ${pVar.toFixed(2)}` : ''}
                            </Text>
                          </TouchableOpacity>
                        );
                      });

                      // Modo cantidad: mostrar +/- buttons
                      if (mostrarStepper) {
                        return (
                          <View key={optIndex} style={styles.opcionCantidadRow}>
                            <View style={styles.opcionConVariacionesRow}>
                              <TouchableOpacity
                                style={[
                                  styles.opcionChip,
                                  isSelected && styles.opcionChipSelected,
                                ]}
                                onPress={() => {
                                  if (esOpCantGrupo || totEsteGrupo) {
                                    if (esOpCantGrupo || cantidad === 0) incrementarOpcion(grupoNormalizado.grupo, opcionNombre, grupoNormalizado);
                                    return;
                                  }
                                  toggleOpcion(grupoNormalizado.grupo, opcionNombre, grupoNormalizado);
                                }}
                                activeOpacity={0.7}
                              >
                                <Text
                                  style={[
                                    styles.opcionText,
                                    isSelected && styles.opcionTextSelected,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {opcionNombre}
                                  {afectanPrecio && opcionPrecio > 0 ? `  +S/. ${opcionPrecio.toFixed(2)}` : ''}
                                </Text>
                              </TouchableOpacity>
                              {chipsVars}
                            </View>
                            
                            <View style={styles.cantidadControls}>
                              <TouchableOpacity
                                style={[styles.cantidadButton, cantidad === 0 && styles.cantidadButtonDisabled]}
                                onPress={() => decrementarOpcion(grupoNormalizado.grupo, opcionNombre)}
                                disabled={cantidad === 0}
                              >
                                <MaterialCommunityIcons name="minus" size={16} color={cantidad > 0 ? theme.colors.text.white : theme.colors.text.light} />
                              </TouchableOpacity>
                              
                              <Text style={styles.cantidadText}>{cantidad}</Text>
                              <TouchableOpacity
                                style={[styles.cantidadButton, !puedeIncrementar && styles.cantidadButtonDisabled]}
                                onPress={() => incrementarOpcion(grupoNormalizado.grupo, opcionNombre, grupoNormalizado)}
                                disabled={!puedeIncrementar}
                              >
                                <MaterialCommunityIcons name="plus" size={16} color={puedeIncrementar ? theme.colors.text.white : theme.colors.text.light} />
                              </TouchableOpacity>
                            </View>
                            {!esVarGrupo && !esOpCantGrupo && factorPedido > 1 && cantidad > 0 && !usarTotalesGarn && (
                              <Text style={styles.cantidadTotalHint}>={cantidad * factorPedido}</Text>
                            )}
                          </View>
                        );
                      }

                      // Modo opciones (legacy): chip + variaciones a la derecha
                      return (
                        <View key={optIndex} style={styles.opcionConVariacionesRow}>
                          <TouchableOpacity
                            style={[
                              styles.opcionChip,
                              isSelected && styles.opcionChipSelected,
                            ]}
                            onPress={() => toggleOpcion(grupoNormalizado.grupo, opcionNombre, grupoNormalizado)}
                            activeOpacity={0.7}
                          >
                            <MaterialCommunityIcons
                              name={isSelected ? "checkbox-marked" : "checkbox-blank-outline"}
                              size={18}
                              color={
                                isSelected
                                  ? theme.colors.text.white
                                  : theme.colors.text.secondary
                              }
                              style={styles.checkboxIcon}
                            />
                            <Text
                              style={[
                                styles.opcionText,
                                isSelected && styles.opcionTextSelected,
                              ]}
                            >
                              {opcionNombre}
                              {afectanPrecio && opcionPrecio > 0 ? `  +S/. ${opcionPrecio.toFixed(2)}` : ''}
                            </Text>
                          </TouchableOpacity>
                          {chipsVars}
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            {/* Campo de nota especial */}
            <View style={styles.notaContainer}>
              <Text style={styles.notaLabel}>Nota especial (opcional)</Text>
              <TextInput
                style={styles.notaInput}
                placeholder="Ej: Sin sal, extra limón..."
                placeholderTextColor={theme.colors.text.light}
                value={notaEspecial}
                onChangeText={setNotaEspecial}
                multiline
                numberOfLines={2}
                maxLength={200}
              />
            </View>
          </ScrollView>
          </View>

          {/* v3.0: Footer con desglose de precios */}
          {afectanPrecio && preciosResumen.tieneExtras && (
            <View style={styles.precioResumenContainer}>
              <View style={styles.precioResumenRow}>
                <Text style={styles.precioResumenLabel}>Precio base</Text>
                <Text style={styles.precioResumenValor}>S/. {basePlato.toFixed(2)}</Text>
              </View>
              <View style={styles.precioResumenRow}>
                <Text style={styles.precioResumenLabel}>Complementos</Text>
                <Text style={styles.precioResumenValor}>+S/. {preciosResumen.extra.toFixed(2)}</Text>
              </View>
              <View style={[styles.precioResumenRow, styles.precioResumenTotalRow]}>
                <Text style={styles.precioResumenTotalLabel}>Total unitario</Text>
                <Text style={styles.precioResumenTotalValor}>S/. {preciosResumen.unitario.toFixed(2)}</Text>
              </View>
              {(nClones > 1 || (sumaMixLibre && mixSum > 1)) && (
                <View style={[styles.precioResumenRow, styles.precioResumenTotalRow]}>
                  <Text style={styles.precioResumenTotalLabel}>Total × {factorPedido}</Text>
                  <Text style={styles.precioResumenTotalValor}>
                    S/. {totalOrdenMostrar.toFixed(2)}
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* Footer con botones */}
          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleCancelar}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="close"
                size={20}
                color={theme.colors.text.secondary}
              />
              <Text style={styles.cancelButtonText}>Cancelar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.confirmButton,
                bloqueadoFooter && styles.confirmButtonDisabled,
              ]}
              onPress={handleFooterPrincipal}
              disabled={bloqueadoFooter}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name={puedeContinuarUnidad ? "arrow-right" : "check"}
                size={20}
                color={theme.colors.text.white}
              />
              <Text style={styles.confirmButtonText}>
                {textoFooterPrincipal}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Mensaje si faltan obligatorios */}
          {requiereSerie && !serieValida && (
            <View style={styles.warningContainer}>
              <MaterialCommunityIcons
                name="alert-circle"
                size={16}
                color={theme.colors.warning}
              />
              <Text style={styles.warningText}>
                Ingresa el número de serie (2 a 4 dígitos)
              </Text>
            </View>
          )}
          {!obligatoriosCompletos && (
            <View style={styles.warningContainer}>
              <MaterialCommunityIcons
                name="alert-circle"
                size={16}
                color={theme.colors.warning}
              />
              <Text style={styles.warningText}>
                Completa las opciones requeridas
              </Text>
            </View>
          )}
          {hayErroresOtrasUnidades && !puedeContinuarUnidad && (
            <View style={styles.warningContainer}>
              <MaterialCommunityIcons
                name="alert-circle"
                size={16}
                color={theme.colors.warning}
              />
              <Text style={styles.warningText}>
                Completa las variaciones de N1 a N{nClones}
              </Text>
            </View>
          )}
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const modalComplementosStyles = (theme) =>
  StyleSheet.create({
    keyboardWrap: {
      flex: 1,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.6)",
      justifyContent: "flex-end",
    },
    modalContent: {
      backgroundColor: theme.colors.surface,
      borderTopLeftRadius: theme.borderRadius.xl,
      borderTopRightRadius: theme.borderRadius.xl,
      maxHeight: "85%",
      paddingBottom: 24,
    },
    modalHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: theme.spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    headerTitleContainer: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      gap: theme.spacing.sm,
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginLeft: 8,
    },
    modalTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: theme.colors.text.primary,
      flex: 1,
    },
    closeButton: {
      padding: theme.spacing.xs,
    },
    cloneBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      backgroundColor: theme.colors.background,
    },
    cloneBarText: {
      flex: 1,
      minWidth: 0,
    },
    cloneTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.xs,
    },
    cloneTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: theme.colors.text.primary,
    },
    cloneHint: {
      fontSize: 11,
      color: theme.colors.text.secondary,
      marginTop: 2,
    },
    totalesBar: {
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: theme.spacing.lg,
      paddingRight: 2,
      paddingVertical: 4,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    totalesBarTextWrap: {
      flex: 1,
      minWidth: 0,
      marginRight: 6,
    },
    totalesBarTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
      marginBottom: 2,
    },
    totalesBarTitle: {
      fontSize: 11,
      fontWeight: "700",
      color: theme.colors.primary,
    },
    opGarnBadge: {
      backgroundColor: "#FFC107",
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 4,
    },
    opGarnBadgeText: {
      color: "#1A1A1A",
      fontSize: 12,
      fontWeight: "800",
    },
    opGarnBadgeN: {
      backgroundColor: "#FFC107",
      paddingHorizontal: 3,
      paddingVertical: 1,
      borderRadius: 3,
      marginTop: 2,
      maxWidth: "100%",
    },
    opGarnBadgeTextN: {
      color: "#1A1A1A",
      fontSize: 8,
      fontWeight: "800",
    },
    totalesBarText: {
      fontSize: 13,
      fontWeight: "600",
      color: theme.colors.text.primary,
    },
    qtyRow: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      gap: 4,
    },
    comboPreview: {
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      backgroundColor: theme.colors.background,
      gap: 2,
    },
    comboPreviewLine: {
      fontSize: 12,
      color: theme.colors.text.secondary,
      fontWeight: "600",
    },
    comboPreviewOk: {
      color: theme.colors.text.primary,
    },
    qtyBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: theme.colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    qtyText: {
      fontSize: 18,
      fontWeight: "700",
      minWidth: 40,
      paddingVertical: 0,
      textAlign: "center",
      color: theme.colors.text.primary,
    },
    cloneControls: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: theme.colors.surface,
      borderRadius: 12,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    cloneBtn: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.colors.primary,
    },
    cloneCount: {
      fontSize: 16,
      fontWeight: "700",
      color: theme.colors.text.primary,
      minWidth: 36,
      textAlign: "center",
    },
    bodyRow: {
      flexDirection: "row",
      alignItems: "stretch",
      flexGrow: 1,
      flexShrink: 1,
      minHeight: 220,
      maxHeight: 520,
    },
    nList: {
      flexGrow: 0,
      flexShrink: 0,
      alignSelf: "stretch",
      borderRightWidth: 1,
      borderRightColor: theme.colors.border,
      backgroundColor: theme.colors.background,
    },
    nListContent: {
      paddingVertical: 8,
      paddingLeft: 6,
      paddingRight: 6,
      gap: 6,
      alignItems: "flex-start",
    },
    nBox: {
      borderWidth: 2,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    nBoxActive: {
      borderColor: theme.colors.primary,
      backgroundColor: theme.colors.primary,
    },
    nBoxChanged: {
      borderColor: theme.colors.secondary || theme.colors.primary,
    },
    nBoxOp: {
      paddingVertical: 4,
      paddingHorizontal: 2,
    },
    nBoxSub: {
      fontSize: 8,
      fontWeight: "700",
      color: theme.colors.text.secondary,
      marginTop: 1,
      maxWidth: "100%",
    },
    nBoxText: {
      fontSize: 12,
      fontWeight: "800",
      color: theme.colors.text.primary,
    },
    nBoxTextActive: {
      color: theme.colors.text.white,
    },
    modalScrollView: {
      flex: 1,
      minWidth: 0,
    },
    modalScrollContent: {
      padding: theme.spacing.lg,
    },
    grupoContainer: {
      marginBottom: theme.spacing.lg,
    },
    grupoHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: theme.spacing.sm,
      flexWrap: "wrap",
      gap: theme.spacing.xs,
    },
    grupoTitle: {
      fontSize: 16,
      fontWeight: "600",
      color: theme.colors.text.primary,
    },
    requeridoBadge: {
      backgroundColor: theme.colors.primary,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 2,
      borderRadius: 12,
    },
    requeridoBadgeText: {
      color: theme.colors.text.white,
      fontSize: 11,
      fontWeight: "600",
    },
    cantidadHint: {
      fontSize: 12,
      color: theme.colors.text.light,
      fontStyle: "italic",
    },
    estadoBadge: {
      backgroundColor: theme.colors.background,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: 4,
      borderRadius: 8,
      marginBottom: theme.spacing.sm,
    },
    estadoBadgeError: {
      backgroundColor: theme.colors.primary + "30",
    },
    estadoBadgeSuccess: {
      backgroundColor: theme.colors.secondary + "30",
    },
    estadoBadgeText: {
      fontSize: 11,
      color: theme.colors.text.secondary,
      fontWeight: "500",
    },
    estadoBadgeTextError: {
      color: theme.colors.primary,
    },
    opcionesContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "flex-start",
      gap: theme.spacing.sm,
      width: "100%",
    },
    opcionChip: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      backgroundColor: theme.colors.background,
      borderRadius: 24,
      borderWidth: 2,
      borderColor: theme.colors.border,
      minHeight: 44,
      flexShrink: 1,
      maxWidth: "100%",
    },
    opcionChipSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    checkboxIcon: {
      marginRight: theme.spacing.xs,
    },
    opcionText: {
      fontSize: 14,
      fontWeight: "500",
      color: theme.colors.text.primary,
    },
    opcionTextSelected: {
      color: theme.colors.text.white,
      fontWeight: "600",
    },
    opcionCantidadRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "nowrap",
      width: "100%",
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xs,
    },
    opcionConVariacionesRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 6,
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
    },
    variacionChip: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.background,
      minHeight: 36,
      justifyContent: "center",
    },
    variacionChipSelected: {
      backgroundColor: theme.colors.secondary,
      borderColor: theme.colors.secondary,
    },
    variacionText: {
      fontSize: 12,
      fontWeight: "500",
      color: theme.colors.text.primary,
    },
    variacionTextSelected: {
      color: theme.colors.text.white,
      fontWeight: "600",
    },
    cantidadControls: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 0,
      alignSelf: "center",
      backgroundColor: theme.colors.background,
      borderRadius: 12,
      overflow: "hidden",
    },
    cantidadButton: {
      width: 32,
      height: 32,
      flexGrow: 0,
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.colors.primary,
    },
    cantidadButtonDisabled: {
      backgroundColor: theme.colors.text.light + "40",
    },
    cantidadText: {
      fontSize: 14,
      fontWeight: "600",
      color: theme.colors.text.primary,
      minWidth: 32,
      textAlign: "center",
    },
    cantidadTotalHint: {
      fontSize: 12,
      fontWeight: "700",
      color: theme.colors.primary,
      minWidth: 28,
      flexShrink: 0,
    },
    serieContainer: {
      marginHorizontal: theme.spacing.lg,
      marginTop: theme.spacing.md,
      marginBottom: theme.spacing.sm,
      padding: theme.spacing.md,
      backgroundColor: theme.colors.background,
      borderRadius: theme.borderRadius.md,
      borderWidth: 2,
      borderColor: theme.colors.primary,
    },
    modalScrollViewTeclado: {
      maxHeight: 160,
    },
    serieLabel: {
      fontSize: 15,
      fontWeight: "700",
      color: theme.colors.text.primary,
      marginBottom: 4,
    },
    serieHint: {
      fontSize: 12,
      color: theme.colors.text.secondary,
      marginBottom: theme.spacing.sm,
    },
    serieInput: {
      backgroundColor: theme.colors.surface,
      borderWidth: 2,
      borderColor: theme.colors.primary,
      borderRadius: theme.borderRadius.md,
      paddingVertical: 10,
      paddingHorizontal: theme.spacing.md,
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: 4,
      color: theme.colors.text.primary,
      textAlign: "center",
    },
    serieInputError: {
      borderColor: theme.colors.warning || "#f59e0b",
    },
    notaContainer: {
      marginTop: theme.spacing.md,
      marginBottom: theme.spacing.md,
    },
    notaLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: theme.colors.text.primary,
      marginBottom: theme.spacing.sm,
    },
    notaInput: {
      backgroundColor: theme.colors.background,
      borderWidth: 2,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadius.md,
      padding: theme.spacing.md,
      fontSize: 14,
      color: theme.colors.text.primary,
      minHeight: 60,
      textAlignVertical: "top",
    },
    modalFooter: {
      flexDirection: "row",
      justifyContent: "space-between",
      padding: theme.spacing.lg,
      paddingTop: theme.spacing.md,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      gap: theme.spacing.md,
    },
    cancelButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: theme.spacing.md,
      backgroundColor: theme.colors.background,
      borderRadius: theme.borderRadius.md,
      borderWidth: 2,
      borderColor: theme.colors.border,
      gap: theme.spacing.xs,
    },
    cancelButtonText: {
      fontSize: 14,
      fontWeight: "600",
      color: theme.colors.text.secondary,
    },
    confirmButton: {
      flex: 2,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: theme.spacing.md,
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadius.md,
      gap: theme.spacing.xs,
      ...theme.shadows.medium,
    },
    confirmButtonDisabled: {
      backgroundColor: theme.colors.text.light,
      opacity: 0.6,
    },
    confirmButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: theme.colors.text.white,
    },
    warningContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      backgroundColor: theme.colors.warning + "20",
      marginHorizontal: theme.spacing.lg,
      marginBottom: theme.spacing.md,
      borderRadius: theme.borderRadius.sm,
      gap: theme.spacing.xs,
    },
    warningText: {
      fontSize: 12,
      color: theme.colors.warning,
      fontWeight: "500",
    },
    // v3.0: estilos para el resumen de precios en el footer
    precioResumenContainer: {
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.xs,
      backgroundColor: theme.colors.background,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    precioResumenRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 2,
    },
    precioResumenLabel: {
      fontSize: 12,
      color: theme.colors.text.secondary,
    },
    precioResumenValor: {
      fontSize: 12,
      color: theme.colors.text.primary,
      fontWeight: "500",
    },
    precioResumenTotalRow: {
      marginTop: 4,
      paddingTop: 4,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    precioResumenTotalLabel: {
      fontSize: 14,
      fontWeight: "700",
      color: theme.colors.text.primary,
    },
    precioResumenTotalValor: {
      fontSize: 14,
      fontWeight: "700",
      color: theme.colors.secondary,
    },
  });

export default ModalComplementos;
