import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  View, Text, StyleSheet, ScrollView, TouchableOpacity, 
  Alert, RefreshControl, ActivityIndicator, Modal, TextInput,
  Dimensions, FlatList, KeyboardAvoidingView, Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import axios from '../config/axiosConfig';
import AsyncStorage from '@react-native-async-storage/async-storage';
import moment from 'moment-timezone';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { notifyPlatoListoLocal } from '../services/pushNotifications';

// Componentes
import BadgeEstadoPlato from '../Components/BadgeEstadoPlato';
import FilaPlatoCompacta from '../Components/FilaPlatoCompacta';
import HeaderComandaDetalle from '../Components/HeaderComandaDetalle';
import ModalComplementos from '../Components/ModalComplementos';
import MenuPlatosSheet from '../Components/MenuPlatosSheet';
// Hook catálogo de tipos de plato (dinámico desde backend)
import useTiposPlato from '../hooks/useTiposPlato';
import { resolverSlugMenuPorHora } from '../utils/horaTipoMenu';
import { slugTipoPedido, mismoTipoPedido } from '../utils/tipoPedidoLinea';
import useKeyboardInset from '../hooks/useKeyboardInset';

// Contextos y configuración
import { useTheme } from '../context/ThemeContext';
import { useSocket } from '../context/SocketContext';
import { useCatalogoPlatos } from '../context/CatalogoPlatosContext';
import { themeLight } from '../constants/theme';
import { COMANDASEARCH_API_GET, COMANDA_API, apiConfig } from '../apiConfig';
import { getFallbackApiBase } from '../config/envDefaults';
import { separarPlatosEditables, filtrarPlatosPorEstado, detectarPlatosPreparados, validarEliminacionCompleta, obtenerColoresEstadoAdaptados, filtrarComandasActivas, acotarComandasAlCicloActual, rutasComandasSegunEstadoMesa, aplicarPedidoSinVaciar, comandaBloqueadaPorCocina, comandaTomadaPorCocina, platoBloqueadoPorCocina, mensajeBloqueoCocina, obtenerErrorBloqueoCocina, esEstadoPlatoPreCocina, esEstadoPlatoYaPreparados, estadoVisualPlatoDetalle, numeroComandaVisible, comandaParaLlevarAntesDePagar, MENSAJE_PARA_LLEVAR_SIN_PAGO } from '../utils/comandaHelpers';
import { reducirRespuestasCicloMesa } from '../utils/cicloComandasMesa';
import { extraerComandaDeEventoSocket } from '../utils/socketComandaPatch';
import { mesaOcupadaPorOtroMozo, mensajeMesaOtroMozo, mozoAsignadoEnComandas } from '../utils/accesoMesaMozo';
import { esMesaEspecial, esMesaInvitados } from '../utils/mesaEspecial';
import { resolverPlatoConGrupos, guarnicionesElegidas, idCatalogoPlato, cantidadGuarnicionEfectiva, preseleccionComplementosDePlato, mismasGuarniciones, platoEditableEnOrdenes, resolverPartesComplementos } from '../utils/platoGuarniciones';
import { hidratarUnidadesDesdeLineas, cantidadDeLinea, fusionarGuarnicionesPreseleccionadasEnLista } from '../utils/unidadesComplemento';
import { clampCantidadPlato, MAX_CANTIDAD_PLATO } from '../utils/cantidadPlato';
import { platoRequiereNumeroSerie, numeroSerieEsValido, normalizarNumeroSerie } from '../utils/numeroSeriePlato';
import { mismaVariantePlato, esSeleccionVariantePlato } from '../utils/variantePlato';
import { platoRequiereModalAlSumar, platoRequiereModalOp, ultimaLineaDelPlato, lineasDelPlatoEnCarrito, cantidadTotalDelPlato, platoCoincideBusqueda, expandirFilasBuscadorPlatos, ordenarPlatosPorCodigoBusqueda, categoriasDePlato, platoEsDeCategoria } from '../utils/platoBuscador';
import { ordenarCategoriasMozo, platoVisibleEnCarta, ordenarPlatosPorCategoriaYCodigo, cmpPlatosCategoriaYCodigo } from '../utils/ordenCategoriaMozo';
import { CAT_FAVORITOS, loadFavoritosLocal, saveFavoritosLocal, normalizeFavoritoIds } from '../helpers/platosFavoritosMozo';
import { CAT_TOP, cargarTopSemana, platosDelTop } from '../helpers/noticiasDia';
import { calcularPrecioUnitarioConComplementos, textoOpcionComplemento, camposSnapshotComplemento } from '../utils/precioComplementos';
import { verificarYActualizarEstadoComanda, verificarComandasEnLote, invalidarCacheComandasVerificadas } from '../utils/verificarEstadoComanda';
import configuracionService from '../services/configuracionService';
import { getReglasBotonesComandaDetalle, puedeLiberarMesaTrasPPA, platoCobradoViaPPA, puedeLiberarComandaCostoCero, filtrarComandasElegiblesPPA } from '../helpers/pagoAdelantadoHelpers';
import { desgloseAdelantoReservaMozo } from '../helpers/desgloseAdelantoReserva';
import { calcularSubtotalPlatosPagables } from '../utils/pagoParcialHelpers';
import { esSeleccionSinMesa, SELECCION_SIN_MESA } from '../utils/sinMesaOrden';
import { leerOcultarParaLlevar } from '../utils/ocultarParaLlevar';
import { esLlevarColor, normalizarTipoServicioLinea } from '../utils/tipoServicio';
import { msRestantesEntregaAutomatica, formatearCountdownEntrega, tiempoSalioRequiereAncla } from '../utils/entregaAutomatica';
import { brutoGrupoComandas, montoDescuentoGrupo, montosDescuentoPorComanda, pesoBrutoComanda, clampMontoDescuento, motivoDescuentoFinal, motivoDescuentoEsValido, comandaTieneDescuentoMozo, usuarioPuedeAplicarDescuentos } from '../utils/descuentoMozo';
import RasterTicketCocina from '../utils/ticketRasterCocina';
import { imprimirTicketsMozoYCocina, imprimirDatosTicketMozo, imprimirTicketAnulacionMozo, platosPlanosParaTicket } from '../utils/imprimirTicketsTermicos';
import { usuarioEsAdminMozo, MENSAJE_RESERVA_SOLO_ADMIN } from '../utils/reservaAdminMozo';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function sameId(a, b) {
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

function valorId(v) {
  if (v == null) return null;
  if (typeof v !== 'object') return v;
  if (v._id) return v._id;
  const s = typeof v.toString === 'function' ? v.toString() : '';
  if (s && s !== '[object Object]') return s;
  return null;
}

function extraerMesaIdEvento(data) {
  if (!data) return null;
  return valorId(data.mesaId)
    || valorId(data.mesa)
    || valorId(data.comanda?.mesas)
    || valorId(data.ticket?.mesa)
    || null;
}

function extraerComandaIdsEvento(data) {
  const ids = [];
  const push = (v) => {
    const id = valorId(v);
    if (id != null) ids.push(id);
  };
  push(data?.comandaId);
  push(data?.comanda?._id);
  (Array.isArray(data?.comandas) ? data.comandas : []).forEach(push);
  (Array.isArray(data?.comandasIds) ? data.comandasIds : []).forEach(push);
  (Array.isArray(data?.platosLiberados) ? data.platosLiberados : []).forEach((p) => push(p?.comandaId));
  return ids;
}

function esPagoForzadoEvento(data) {
  return data?.pagoForzado === true
    || data?.origen === 'forzado'
    || data?.ticket?.pagoForzado === true
    || data?.ticket?.origen === 'forzado';
}

function indicePlatoPorEventoId(platos, platoId) {
  const id = platoId == null ? '' : (platoId.toString ? platoId.toString() : String(platoId));
  if (!id || !Array.isArray(platos)) return -1;
  const bySubdoc = platos.findIndex((p) => sameId(p._id, id));
  if (bySubdoc !== -1) return bySubdoc;
  const byPlatoId = platos.findIndex((p) => p.platoId != null && sameId(p.platoId, id));
  if (byPlatoId !== -1) return byPlatoId;
  return platos.findIndex((p) => sameId(p.plato?._id || p.plato, id));
}

function timestampEstadoPlatoLocal(ts) {
  if (ts == null || ts === '') return new Date();
  const ms = new Date(ts).getTime();
  if (!Number.isFinite(ms) || ms > Date.now() + 2000) return new Date();
  return ts;
}

function mergePlatosPreservandoCatalogo(existentes, incoming) {
  const prev = Array.isArray(existentes) ? existentes : [];
  const next = Array.isArray(incoming) ? incoming : [];
  if (!next.length) return prev;
  return next.map((ip) => {
    const match = prev.find((p) => sameId(p._id, ip._id)
      || (p.platoId && ip.platoId && sameId(p.platoId, ip.platoId)));
    const platoCatalogo = (ip.plato && typeof ip.plato === 'object')
      ? ip.plato
      : (match?.plato && typeof match.plato === 'object' ? match.plato : ip.plato);
    return {
      ...(match || {}),
      ...ip,
      plato: platoCatalogo,
      pagoAdelantado: ip.pagoAdelantado !== undefined ? ip.pagoAdelantado : match?.pagoAdelantado,
    };
  });
}

// Función para obtener estilos por estado
// PLAN_PLANTILLA_COMANDAS: cuando la mesa está 'pagado' (cocina aprobó), los platos cobrados
// pueden seguir en estado 'pedido' o 'pendiente' en BD (porque el KDS los necesita en 'pedido').
// En ese caso, mostrarlos visualmente como 'PAGADO/COBRADO' si tienen tiempos.pagado registrado.
const obtenerEstilosPorEstado = (estado, opciones = {}) => {
  const estadoRaw = (estado || '').toString().toLowerCase();

  // Si la mesa está pagada y el plato fue cobrado (tiene tiempos.pagado), forzar vista PAGADO
  // para cualquier estado operativo (pedido/pendiente/en_espera/recoger/salio/entregado).
  if (opciones.mesaPagada && opciones.tieneTiempoPagado &&
      ['pendiente', 'pendiente_entregar', 'pedido', 'en_espera', 'recoger', 'salio', 'entregado', 'pagado'].includes(estadoRaw)) {
    estado = 'pagado';
  }

  const estadoNormalizado = estado === 'en_espera' ? 'pedido' : estado === 'pendiente_pago' ? 'pendiente_pago' : estado === 'pendiente_aprobar' ? 'pendiente_aprobar' : estado === 'pendiente_entregar' ? 'pendiente_entregar' : estado === 'pendiente' ? 'pendiente_aprobar' : estado;
  
  const estilos = {
    pendiente_aprobar: {
      fondo: '#FFF3E0',
      borde: '#FF9800',
      badgeFondo: '#FF9800',
      badgeTexto: '#FFFFFF',
      textoEstado: 'PENDIENTE'
    },
    pendiente_entregar: {
      fondo: '#F3E8FF',
      borde: '#7E22CE',
      badgeFondo: '#7E22CE',
      badgeTexto: '#FFFFFF',
      textoEstado: 'PEND. A ENTREGAR'
    },
    pedido: {
      fondo: '#DBEAFE',
      borde: '#3B82F6',
      badgeFondo: '#3B82F6',
      badgeTexto: '#FFFFFF',
      textoEstado: 'PEDIDO'
    },
    recoger: {
      fondo: '#FEF3C7',
      borde: '#F59E0B',
      badgeFondo: '#F59E0B',
      badgeTexto: '#FFFFFF',
      textoEstado: 'RECOGER'
    },
    salio: {
      fondo: '#D1FAE5',
      borde: '#10B981',
      badgeFondo: '#10B981',
      badgeTexto: '#FFFFFF',
      textoEstado: 'SALIÓ'
    },
    entregado: opciones.entregaAutomatica ? {
      fondo: '#DC2626',
      borde: '#991B1B',
      badgeFondo: '#B91C1C',
      badgeTexto: '#FFFFFF',
      textoEstado: 'ENTREGA AUTO'
    } : {
      fondo: '#047857',
      borde: '#065F46',
      badgeFondo: '#065F46',
      badgeTexto: '#FFFFFF',
      textoEstado: 'ENTREGADO'
    },
    pagado: {
      fondo: '#F3F4F6',
      borde: '#6B7280',
      badgeFondo: '#6B7280',
      badgeTexto: '#FFFFFF',
      textoEstado: 'PAGADO'
    },
    pendiente_pago: {
      fondo: '#FFF3E0',
      borde: '#FF9800',
      badgeFondo: '#FF9800',
      badgeTexto: '#FFFFFF',
      textoEstado: 'PENDIENTE'
    }
  };
  
  return estilos[estadoNormalizado] || estilos.pedido;
};

const ComandaDetalleScreen = ({ route, navigation }) => {
  // Recibir parámetros de navegación (clienteId / filterByCliente para filtrar por cliente)
  // Nota: onRefresh eliminado - useFocusEffect en InicioScreen maneja el refresh
  const { mesa, comandas: comandasIniciales, clienteId, filterByCliente, reserva } = route.params || {};
  const mesaIdRef = mesa?._id;
  const mesaNumRef = mesa?.nummesa;
  
  // Hooks
  const { theme, isDarkMode } = useTheme();
  const isDark = isDarkMode; // Alias para compatibilidad
  const themeColors = theme || themeLight;
  const insets = useSafeAreaInsets();
  const { inset: keyboardInset } = useKeyboardInset({ mode: 'modal', chrome: 220 });
  const { socket, connected, connectionStatus, reconnectAttempts, joinMesa, leaveMesa } = useSocket();
  const {
    platos,
    categoriasInfo,
    loaded: cartaLoaded,
    refreshing: cartaRefreshing,
    error: cartaError,
    refresh: refreshCatalogo,
  } = useCatalogoPlatos();
  
  // FASE 4.1: Estado para indicador online-active cuando recibe actualizaciones
  const [localConnectionStatus, setLocalConnectionStatus] = React.useState(connectionStatus || 'desconectado');
  
  // Estados
  const [comandas, setComandasState] = useState(() => acotarComandasAlCicloActual(comandasIniciales || []));
  const comandasRef = useRef(comandas);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [userInfo, setUserInfo] = useState(null);
  const [mesaEstadoOverride, setMesaEstadoOverride] = useState(null);
  const [cobroForzadoLocal, setCobroForzadoLocal] = useState(false);
  const mesaEstadoEfectivo = String(mesaEstadoOverride || mesa?.estado || '').toLowerCase();
  
  // Estados para todos los platos (ordenados)
  const [todosLosPlatos, setTodosLosPlatos] = useState([]);
  const [configMoneda, setConfigMoneda] = useState(null);
  // Regla cocina: por defecto bloqueo activo (config desmarcada)
  const [permitirEditarEliminarTomadas, setPermitirEditarEliminarTomadas] = useState(false);
  const [bloquearEliminarParaLlevar, setBloquearEliminarParaLlevar] = useState(true);
  const [minutosEntregaAuto, setMinutosEntregaAuto] = useState(15);
  const [tickEntrega, setTickEntrega] = useState(0);
  
  // Estados para modales
  const [modalEliminarVisible, setModalEliminarVisible] = useState(false);
  const [platosParaEliminar, setPlatosParaEliminar] = useState([]);
  const [platosSeleccionadosEliminar, setPlatosSeleccionadosEliminar] = useState([]);
  const [motivoEliminacion, setMotivoEliminacion] = useState('');
  
  const [modalEliminarComandaVisible, setModalEliminarComandaVisible] = useState(false);
  const [motivoEliminacionComanda, setMotivoEliminacionComanda] = useState('');
  const [platosEliminablesComanda, setPlatosEliminablesComanda] = useState([]);
  const [hayPlatosEnRecogerComanda, setHayPlatosEnRecogerComanda] = useState(false);
  
  // Estados para modal de edición
  const [modalEditarVisible, setModalEditarVisible] = useState(false);
  const [comandaEditando, setComandaEditando] = useState(null);
  const [platosEditables, setPlatosEditables] = useState([]);
  const [platosNoEditables, setPlatosNoEditables] = useState([]);
  const [searchPlato, setSearchPlato] = useState('');
  const [tipoPlatoFiltro, setTipoPlatoFiltro] = useState(null);
  const [eligiendoTipoMenu, setEligiendoTipoMenu] = useState(false);
  // Catálogo dinámico de tipos de plato desde el backend
  const { tipos: tiposPlatoCatalogo, labelFor: labelForTipo, refresh: refreshTiposPlato } = useTiposPlato();
  const [categoriaFiltro, setCategoriaFiltro] = useState(null);
  const [menuEditarVisible, setMenuEditarVisible] = useState(false);
  const [favoritoIds, setFavoritoIds] = useState([]);
  const [topPlatos, setTopPlatos] = useState([]);
  // Tipo de servicio para los platos que se agreguen desde esta pantalla:
  // 'mesa' (default, Switch OFF) o 'para_llevar' (Switch ON).
  const [tipoServicioModal, setTipoServicioModal] = useState('mesa');
  const [ocultarParaLlevar, setOcultarParaLlevar] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let vivo = true;
      leerOcultarParaLlevar().then((on) => {
        if (!vivo) return;
        setOcultarParaLlevar(on);
        if (on && !esSeleccionSinMesa(mesa)) setTipoServicioModal('mesa');
      }).catch(() => {});
      return () => { vivo = false; };
    }, [mesa])
  );
  
  // Estado para el modal de complementos (edición de comanda)
  const [platoParaComplementar, setPlatoParaComplementar] = useState(null);
  const [complementosInicialesModal, setComplementosInicialesModal] = useState(null);
  const [notaInicialModal, setNotaInicialModal] = useState('');
  const [editandoInstanceId, setEditandoInstanceId] = useState(null);
  const [focoComplementos, setFocoComplementos] = useState(null);
  const [ocultarSumarComplementos, setOcultarSumarComplementos] = useState(false);
  const [cantidadInicialModal, setCantidadInicialModal] = useState(1);
  const [unidadesInicialesModal, setUnidadesInicialesModal] = useState(null);
  const [editandoGrupoIds, setEditandoGrupoIds] = useState(null);
  const tipoServicioAlComplementarRef = useRef(null);
  const autoEntregaSalioRef = useRef(new Set());
  const inicioCountdownFallbackRef = useRef({});
  const [platosEditados, setPlatosEditados] = useState([]);
  const platosEditadosRef = useRef([]);
  platosEditadosRef.current = platosEditados;
  
  // Estados para selección de platos a entregar
  const [platosSeleccionadosEntregar, setPlatosSeleccionadosEntregar] = useState([]); // Platos seleccionados para entregar
  const [confirmandoEntrega, setConfirmandoEntrega] = useState(false); // 🔥 PARA LLEVAR: pantalla de carga al confirmar entrega
  
  // Estados para descuento (solo admin/supervisor)
  const rasterTicketRef = useRef(null);
  const [modalElegirImpresion, setModalElegirImpresion] = useState(false);
  const [idsImpresion, setIdsImpresion] = useState([]);
  const [modalDescuentoVisible, setModalDescuentoVisible] = useState(false);
  const [descuentoMontoInput, setDescuentoMontoInput] = useState('');
  const [motivoDescuento, setMotivoDescuento] = useState('');
  const [aplicandoDescuento, setAplicandoDescuento] = useState(false);
  const [reservaEfectiva, setReservaEfectiva] = useState(reserva || null);
  const [liberandoMesa, setLiberandoMesa] = useState(false);
  
  // Cargar usuario
  useEffect(() => {
    const loadUser = async () => {
      try {
        const userData = await AsyncStorage.getItem('user');
        if (userData) {
          setUserInfo(JSON.parse(userData));
        }
      } catch (error) {
        console.error('Error cargando usuario:', error);
      }
    };
    loadUser();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cargarReserva = async () => {
      const origen = (comandas || []).map((c) => c.origenReserva).find(Boolean);
      const reservaId = reserva?._id || origen?._id || origen;
      const esOrigenReserva = (comandas || []).some((c) => c.origenCreacion === 'reserva' || c.origenReserva);
      if (!reservaId && !(esOrigenReserva && mesaIdRef)) return;
      try {
        const base = apiConfig.isConfigured ? apiConfig.getEndpoint('/reservas') : `${getFallbackApiBase()}/reservas`;
        if (reservaId) {
          const res = await axios.get(`${base}/${reservaId}`, { timeout: 5000 });
          if (!cancelled && res.data) setReservaEfectiva(res.data);
        } else if (mesaIdRef) {
          const mozoQ = userInfo?._id ? `?mozoId=${encodeURIComponent(userInfo._id)}` : '';
          const res = await axios.get(`${base}/mesa/${mesaIdRef}/activa${mozoQ}`, { timeout: 5000 });
          if (!cancelled && res.data?.reserva) setReservaEfectiva(res.data.reserva);
        }
      } catch (e) {
        if (__DEV__) console.warn('[ComandaDetalle] No se pudo cargar reserva:', e?.message);
      }
    };
    cargarReserva();
    return () => { cancelled = true; };
  }, [comandas, mesaIdRef, reserva?._id, userInfo?._id]);
  
  // Cargar configuración de moneda
  useEffect(() => {
    const loadConfiguracion = async () => {
      try {
        const [config, permitirTomadas, minutosEntrega, bloquearLlevar] = await Promise.all([
          configuracionService.obtenerConfigMoneda(true),
          configuracionService.editarEliminarTomadasPorCocinaHabilitadoMozos(),
          configuracionService.minutosEntregaAutomaticaMozos(true),
          configuracionService.bloquearEliminarParaLlevarSinPagoMozos()
        ]);
        setConfigMoneda(config);
        setPermitirEditarEliminarTomadas(permitirTomadas);
        setMinutosEntregaAuto(minutosEntrega);
        setBloquearEliminarParaLlevar(bloquearLlevar);
      } catch (error) {
        console.error('Error cargando configuración de moneda:', error);
      }
    };
    loadConfiguracion();
    return configuracionService.subscribeCambio(async () => {
      try {
        const [config, minutosEntrega, bloquearLlevar] = await Promise.all([
          configuracionService.obtenerConfigMoneda(),
          configuracionService.minutosEntregaAutomaticaMozos(),
          configuracionService.bloquearEliminarParaLlevarSinPagoMozos()
        ]);
        setConfigMoneda(config);
        setMinutosEntregaAuto(minutosEntrega);
        setBloquearEliminarParaLlevar(bloquearLlevar);
      } catch (e) {
        console.warn('No se pudo refrescar configuración:', e?.message);
      }
    });
  }, []);
  
  // Preparar todos los platos ordenados por prioridad (sin logs en bucle para evitar loops)
  const prepararPlatosOrdenados = useCallback(() => {
    const platos = [];

    comandas.forEach((comanda, comandaIndex) => {
      if (!comanda.platos || !Array.isArray(comanda.platos)) return;

      comanda.platos.forEach((platoItem, index) => {
        // Validar que el plato tiene la estructura correcta
        if (!platoItem.plato || typeof platoItem.plato !== 'object') return;

        const cantidad = comanda.cantidades?.[index] || 1;
        const estado = platoItem.estado || 'pedido';
        const estadoNormalizado = estado === 'en_espera' ? 'pedido' : estado;
        
        // Verificar si el plato está eliminado o anulado
        const platoEliminado = platoItem.eliminado === true;
        const platoAnulado = platoItem.anulado === true;
        
        const platoObj = {
          _id: platoItem._id, // 🔥 CRÍTICO: _id del subdocumento (único por instancia de plato)
          platoId: platoItem.platoId || platoItem.plato?._id || platoItem.plato,
          plato: platoItem.plato || { nombre: 'Plato desconocido', precio: 0 },
          cantidad: cantidad,
          estado: estadoNormalizado,
          precio: (platoItem.precioUnitario != null ? Number(platoItem.precioUnitario) : (platoItem.plato?.precio || 0)),
          comandaId: comanda._id,
          comandaNumber: comanda.comandaNumber,
          eliminado: platoEliminado,
          anulado: platoAnulado, // 🔥 NUEVO: Campo para platos anulados
          anuladoRazon: platoItem.anuladoRazon, // Motivo de anulación
          anuladoAt: platoItem.anuladoAt, // Fecha de anulación
          index: index, // Índice en la comanda original
          complementosSeleccionados: platoItem.complementosSeleccionados || [],
          guarnicionesCambio: platoItem.guarnicionesCambio || null,
          // NUEVO: Tipo de servicio (Mesa vs Para llevar). Default 'mesa' para comandas antiguas.
          tipoServicio: platoItem.tipoServicio || 'mesa',
          clienteNombreLinea: platoItem.clienteNombreLinea || '',
          clienteNombreComanda: comanda.clienteNombre || comanda.clienteNombreParaLlevar || '',
          tipoPedido: slugTipoPedido(platoItem.tipoPedido),
          nombreCocinaPedido: platoItem.nombreCocinaPedido || '',
          variantePlato: platoItem.variantePlato || null,
          procesandoPor: platoItem.procesandoPor || null,
          tiempos: platoItem.tiempos || {},
          entregaAutomatica: platoItem.entregaAutomatica === true,
          // PPA: preservar info de pago adelantado para mostrar estado "PENDIENTE" (naranja)
          pagoAdelantado: platoItem.pagoAdelantado || null
        };
        
        // 🔥 NUEVO: Incluir platos anulados para mostrarlos visualmente (pero marcados)
        if (!platoEliminado && !platoAnulado) platos.push(platoObj);
      });
    });

    // SALIO: los platos listos para entregar (salio) van primero, luego recoger (aviso)
    const ordenPrioridad = { salio: 1, recoger: 2, pedido: 3, en_espera: 3, entregado: 4, pagado: 5 };
    platos.sort((a, b) => {
      const prioridadA = ordenPrioridad[a.estado] || 99;
      const prioridadB = ordenPrioridad[b.estado] || 99;
      return prioridadA - prioridadB;
    });

    setTodosLosPlatos(platos);
  }, [comandas]);
  
  useEffect(() => {
    prepararPlatosOrdenados();
  }, [comandas, prepararPlatosOrdenados]);
  
  // Coincide comanda con la mesa actual (ObjectId string vs objeto; nummesa número vs string)
  const comandaPerteneceAMesa = useCallback((c) => {
    if (!c) return false;
    const mesaIdComanda = c.mesas?._id ?? c.mesas;
    const coincideId =
      mesaIdRef != null &&
      mesaIdComanda != null &&
      String(mesaIdComanda) === String(mesaIdRef);
    const numMesa = c.mesas?.nummesa;
    const coincideNumero =
      mesaNumRef != null &&
      numMesa != null &&
      String(numMesa) === String(mesaNumRef);
    return coincideId || coincideNumero;
  }, [mesaIdRef, mesaNumRef]);

  // Refrescar comandas desde el servidor (estable para evitar loops; logs solo en error)
  // Importante: NO usar solo /comanda/fecha/hoy — comandas "antiguas" (creadas ayer u otro día)
  // siguen activas y no aparecen en el listado del día, lo que vaciaba el estado tras useFocusEffect.
  const refrescarComandas = useCallback(async () => {
    const sinMesa = esSeleccionSinMesa(mesa) || (mesaIdRef == null && (mesaNumRef == null || mesaNumRef === 'Sin mesa'));
    if (sinMesa) {
      const ids = [...new Set((comandasRef.current || []).map((c) => c._id).filter(Boolean))];
      if (!ids.length) return comandasRef.current || [];
      try {
        setRefreshing(true);
        const comandaBase = apiConfig.isConfigured
          ? apiConfig.getEndpoint('/comanda')
          : COMANDASEARCH_API_GET;
        const fetched = [];
        for (const id of ids) {
          try {
            const res = await axios.get(`${comandaBase}/${id}`, { timeout: 8000 });
            if (res.data?._id) fetched.push(res.data);
          } catch (_) { /* siguiente */ }
        }
        if (fetched.length) setComandasState(fetched);
        return fetched.length ? fetched : (comandasRef.current || []);
      } catch (error) {
        if (__DEV__) console.error('Error al refrescar comanda sin mesa:', error?.message);
        return comandasRef.current || [];
      } finally {
        setRefreshing(false);
      }
    }
    if (mesaIdRef == null && mesaNumRef == null) return [];
    try {
      setRefreshing(true);

      let comandasMesa = [];
      const comandaBase = apiConfig.isConfigured
        ? apiConfig.getEndpoint('/comanda')
        : COMANDASEARCH_API_GET;

      const mesaEstado = mesaEstadoEfectivo;
      let pedidoIdCiclo = null;
      if (mesaIdRef) {
        const rutas = rutasComandasSegunEstadoMesa(mesaEstado);
        const respuestas = [];
        for (const ruta of rutas) {
          try {
            const res = await axios.get(`${comandaBase}/mesa/${mesaIdRef}/${ruta}`, { timeout: 10000 });
            respuestas.push({ ruta, data: res.data });
          } catch (e) {
            if (__DEV__) console.warn(`[ComandaDetalle] /mesa/${ruta}:`, e?.message);
          }
        }
        const reducido = reducirRespuestasCicloMesa(respuestas, mesaEstado);
        if (reducido.pedidoId) pedidoIdCiclo = reducido.pedidoId;
        if (reducido.comandas.length > 0) {
          comandasMesa = acotarComandasAlCicloActual(
            aplicarPedidoSinVaciar(reducido.comandas, pedidoIdCiclo)
          );
        }
      }

      if (comandasMesa.length === 0 && mesaIdRef) {
        const cid = reservaEfectiva?.comandaGenerada?._id
          || reservaEfectiva?.comandaGenerada
          || reserva?.comandaGenerada?._id
          || reserva?.comandaGenerada;
        if (cid) {
          try {
            const resC = await axios.get(`${comandaBase}/${cid}`, { timeout: 8000 });
            if (resC.data?._id) comandasMesa = [resC.data];
            } catch (e) {
            if (__DEV__) console.warn('[ComandaDetalle] comanda de reserva:', e?.message);
          }
        }
      }

      if (comandasMesa.length === 0 && mesaIdRef
        && ['pedido', 'preparado', 'entregado', 'pagado', 'pagando', 'reservado'].includes(mesaEstado)) {
        try {
          const resPag = await axios.get(`${comandaBase}/mesa/${mesaIdRef}/pagadas`, { timeout: 10000 });
          if (resPag.data?.success && Array.isArray(resPag.data.comandas) && resPag.data.comandas.length > 0) {
            comandasMesa = acotarComandasAlCicloActual(
              aplicarPedidoSinVaciar(resPag.data.comandas, resPag.data.pedidoId || pedidoIdCiclo)
            );
          }
        } catch (e) {
          if (__DEV__) console.warn('[ComandaDetalle] /mesa/pagadas:', e?.message);
        }
      }

      const hayCicloCerrado = comandasMesa.some((c) =>
        c.IsActive === false
        || !!c.tiempoPagado
        || ['pagado', 'completado'].includes(String(c.status || '').toLowerCase())
      );
      let comandasFinales =
        mesaEstado === 'pagado' || mesaEstado === 'pagando' || mesaEstado === 'pendiente_aprobar' || mesaEstado === 'reservado' || hayCicloCerrado
          ? acotarComandasAlCicloActual(comandasMesa)
          : acotarComandasAlCicloActual(filtrarComandasActivas(comandasMesa));

      if (comandasFinales.length === 0) {
        const prev = comandasRef.current || [];
        const mesaSigueEnServicio = ['pedido', 'preparado', 'entregado', 'pendiente_pago', 'esperando', 'pendiente_aprobar', 'reservado'].includes(mesaEstado);
        if (mesaSigueEnServicio && prev.length > 0) {
          const prevCerradas = prev.some((c) => c.IsActive === false || !!c.tiempoPagado);
          comandasFinales = prevCerradas ? prev : filtrarComandasActivas(prev);
        }
      }

      if ((filterByCliente || clienteId) && comandasFinales.length > 0 && clienteId) {
        const idStr = typeof clienteId === 'string' ? clienteId : clienteId?.toString?.() || '';
        comandasFinales = comandasFinales.filter(c => {
          const cid = c.cliente?._id ?? c.cliente;
          const cidStr = cid != null ? (typeof cid === 'string' ? cid : cid.toString?.() || '') : '';
          return cidStr === idStr;
        });
      }

      setComandasState(comandasFinales);

      // Corrección automática de status: si todas las comandas de la mesa tienen todos los platos entregados pero status distinto de recoger/entregado, actualizar en backend (workaround).
      verificarComandasEnLote(comandasFinales, axios).catch(() => {});

      return comandasFinales;
    } catch (error) {
      if (__DEV__) console.error('Error al refrescar comandas:', error?.message);
      Alert.alert('Error', 'No se pudieron actualizar las comandas.');
      return [];
    } finally {
      setRefreshing(false);
    }
  }, [mesa, mesaIdRef, mesaNumRef, filterByCliente, clienteId, mesaEstadoEfectivo, reservaEfectiva?.comandaGenerada, reserva?.comandaGenerada]);

  // Marcar plato como entregado
  const handleMarcarPlatoEntregado = async (platoObj) => {
    // SALIO: el mozo solo puede entregar platos que ya salieron de cocina
    if (platoObj.estado !== 'salio') {
      Alert.alert(
        'Estado Inválido',
        'Solo se pueden entregar los platos que ya salieron de cocina (estado "Salió").',
        [{ text: 'Entendido' }]
      );
      return;
    }
    
            try {
              setLoading(true);
              
              const platoIdentifier = platoObj._id || platoObj.platoId || platoObj.plato?._id;
              
              const endpoint = apiConfig.isConfigured
                ? `${apiConfig.getEndpoint('/comanda')}/${platoObj.comandaId}/plato/${platoIdentifier}/estado`
                : `${getFallbackApiBase()}/comanda/${platoObj.comandaId}/plato/${platoIdentifier}/estado`;
              
              await axios.put(endpoint, { nuevoEstado: 'entregado' });
              await refrescarComandas();

              verificarYActualizarEstadoComanda(platoObj.comandaId, axios).catch(() => {});
            } catch (error) {
              console.error('Error al marcar plato como entregado:', error);
              const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
              Alert.alert('Error', `No se pudo confirmar la entrega: ${errorMsg}`);
            } finally {
              setLoading(false);
            }
  };
  
  // FASE 4: Integración WebSocket con manejo mejorado de rooms
  const mesaId = mesa?._id || null;

  // Refs para evitar loops: listeners leen estado actual sin estar en deps del effect
  const refrescarComandasRef = useRef(refrescarComandas);
  const prevConnectedRef = useRef(connected);
  const reservaIdRef = useRef(reservaEfectiva?._id || reserva?._id);

  useEffect(() => {
    comandasRef.current = comandas;
  }, [comandas]);
  useEffect(() => {
    setCobroForzadoLocal(false);
  }, [mesaId]);
  useEffect(() => {
    refrescarComandasRef.current = refrescarComandas;
  }, [refrescarComandas]);

  // Platos que ya salieron de cocina: entrega automática al instante (0 min)
  // o cuando se cumple la espera configurada.
  const hayPlatosSalio = todosLosPlatos.some((p) =>
    String(p.estado || '').toLowerCase() === 'salio' && !p.anulado && !p.eliminado
  );

  const msRestantesPlatoEntrega = (plato) => {
    if (!tiempoSalioRequiereAncla(plato)) {
      return msRestantesEntregaAutomatica(plato, minutosEntregaAuto);
    }
    const key = `${plato?.comandaId}-${plato?._id || plato?.platoId}`;
    if (!inicioCountdownFallbackRef.current[key]) {
      inicioCountdownFallbackRef.current[key] = Date.now();
    }
    return msRestantesEntregaAutomatica(
      { tiempos: { salio: inicioCountdownFallbackRef.current[key] } },
      minutosEntregaAuto
    );
  };

  useEffect(() => {
    if (!hayPlatosSalio) return undefined;
    const tickId = setInterval(() => setTickEntrega((t) => t + 1), 1000);
    return () => clearInterval(tickId);
  }, [hayPlatosSalio]);

  useEffect(() => {
    const pendientes = todosLosPlatos.filter((p) =>
      String(p.estado || '').toLowerCase() === 'salio' && !p.anulado && !p.eliminado
    );
    if (pendientes.length === 0) return;
    // Sin cronómetro (0 min) cocina ya encadena a Entregado verde. No marcar auto aquí.
    if (!(Number(minutosEntregaAuto) > 0)) return;
    let cancelled = false;
    (async () => {
      for (const plato of pendientes) {
        const rest = msRestantesPlatoEntrega(plato);
        if (rest > 0) continue;
        const platoIdentifier = plato._id;
        if (!platoIdentifier) continue;
        const key = `${plato.comandaId}-${platoIdentifier}`;
        if (autoEntregaSalioRef.current.has(key)) continue;
        autoEntregaSalioRef.current.add(key);
        try {
          const endpoint = apiConfig.isConfigured
            ? `${apiConfig.getEndpoint('/comanda')}/${plato.comandaId}/plato/${platoIdentifier}/estado`
            : `${getFallbackApiBase()}/comanda/${plato.comandaId}/plato/${platoIdentifier}/estado`;
          await axios.put(endpoint, { nuevoEstado: 'entregado', entregaAutomatica: true });
          setComandasState((prev) => prev.map((c) => {
            if (!sameId(c._id, plato.comandaId)) return c;
            return {
              ...c,
              platos: (c.platos || []).map((p) => {
                if (!sameId(p._id, platoIdentifier)) return p;
                return {
                  ...p,
                  estado: 'entregado',
                  entregaAutomatica: true,
                  tiempos: { ...(p.tiempos || {}), entregado: new Date().toISOString() },
                };
              }),
            };
          }));
        } catch (error) {
          const msg = String(error.response?.data?.error || error.response?.data?.message || error.message || '');
          const yaCerrado = /pagado|ya está entregado|ya esta entregado/i.test(msg);
          if (!yaCerrado) autoEntregaSalioRef.current.delete(key);
          else {
            setComandasState((prev) => prev.map((c) => {
              if (!sameId(c._id, plato.comandaId)) return c;
              return {
                ...c,
                platos: (c.platos || []).map((p) => {
                  if (!sameId(p._id, platoIdentifier)) return p;
                  return {
                    ...p,
                    estado: p.estado === 'salio' ? 'entregado' : p.estado,
                    entregaAutomatica: p.entregaAutomatica === true || String(p.estado || '').toLowerCase() === 'salio',
                  };
                }),
              };
            }));
          }
        }
        if (cancelled) return;
      }
    })();
    return () => { cancelled = true; };
  }, [todosLosPlatos, minutosEntregaAuto, tickEntrega]);
  useEffect(() => {
    reservaIdRef.current = reservaEfectiva?._id || reserva?._id;
  }, [reservaEfectiva?._id, reserva?._id]);

  // Re-fetch SOLO al reconectar (transición desconectado → conectado), no en cada mount
  useEffect(() => {
    const wasDisconnected = !prevConnectedRef.current;
    if (connected && wasDisconnected) {
      refrescarComandasRef.current?.().catch(() => {});
    }
    prevConnectedRef.current = connected;
  }, [connected]);

  // FASE 4.1: Sincronizar estado de conexión local con el del contexto
  useEffect(() => {
    setLocalConnectionStatus(connectionStatus || 'desconectado');
  }, [connectionStatus]);

  useEffect(() => {
    if (esSeleccionSinMesa(mesa)) setTipoServicioModal('para_llevar');
  }, [mesa]);

  // Effect único: join/leave room + listeners. Sin comandas/refrescarComandas en deps para evitar loop
  useEffect(() => {
    if (!socket || !connected) return;

    if (mesaId) {
    if (joinMesa) {
      joinMesa(mesaId);
    } else {
      socket.emit('join-mesa', mesaId);
    }
    }

    const eventoDeEstaPantalla = (data) => {
      if (sameId(extraerMesaIdEvento(data), mesaId)) return true;
      const actuales = comandasRef.current || [];
      return extraerComandaIdsEvento(data).some((id) => actuales.some((c) => sameId(c._id, id)));
    };

    const aplicarPayloadComanda = (data) => {
      const incoming = extraerComandaDeEventoSocket(data) || data?.comanda;
      if (!incoming?._id) return;
      setComandasState((prev) => {
        const idN = String(incoming._id);
        const idx = prev.findIndex((c) => String(c._id) === idN);
        if (idx === -1) {
          const mesaIncoming = extraerMesaIdEvento({ ...data, comanda: incoming }) || valorId(incoming.mesas);
          if (!mesaId || !mesaIncoming || String(mesaIncoming) !== String(mesaId)) return prev;
          return acotarComandasAlCicloActual([...prev, incoming]);
        }
        const next = [...prev];
        const existing = prev[idx];
        next[idx] = {
          ...existing,
          ...incoming,
          _id: existing._id,
          platos: mergePlatosPreservandoCatalogo(existing.platos, incoming.platos || existing.platos),
          ...(esPagoForzadoEvento(data) ? { pagoForzado: true } : {}),
        };
        return next;
      });
    };

    const aplicarCobroForzadoYRefrescar = (data) => {
      if (!eventoDeEstaPantalla(data)) return false;
      if (esPagoForzadoEvento(data)) setCobroForzadoLocal(true);
      aplicarPayloadComanda(data);
      refrescarComandasRef.current?.();
      return true;
    };

    const itemsEstadoPlatoDesdeEvento = (data) => {
      if (Array.isArray(data?.platos) && data.platos.length) {
        return data.platos
          .filter((p) => p?.platoId && p?.nuevoEstado)
          .map((p) => ({ platoId: p.platoId, nuevoEstado: p.nuevoEstado, pagoAdelantado: p.pagoAdelantado, entregaAutomatica: p.entregaAutomatica }));
      }
      if (data?.platoId && data?.nuevoEstado) {
        return [{ platoId: data.platoId, nuevoEstado: data.nuevoEstado, pagoAdelantado: data.pagoAdelantado, entregaAutomatica: data.entregaAutomatica }];
      }
      return [];
    };

    const aplicarEstadosPlatoLocal = (data) => {
      const esNuestraMesa = data.mesaId && mesaId && (
        data.mesaId.toString() === mesaId.toString() || data.mesaId === mesaId
      );
      const comandasActuales = comandasRef.current;
      const comandaIndex = comandasActuales.findIndex(c => {
        const cId = c._id?.toString ? c._id.toString() : c._id;
        const dataComandaId = data.comandaId?.toString ? data.comandaId.toString() : data.comandaId;
        return cId === dataComandaId;
      });
      
      if (comandaIndex === -1 && !esNuestraMesa) return;

      const items = itemsEstadoPlatoDesdeEvento(data);
      const comandaLocal = comandaIndex !== -1 ? comandasActuales[comandaIndex] : null;
      for (const item of items) {
        if (item.nuevoEstado !== 'recoger') continue;
        notifyPlatoListoLocal({
          ...data,
          platoId: item.platoId,
          nuevoEstado: item.nuevoEstado,
          comandaNumber: data.comandaNumber ?? comandaLocal?.comandaNumber,
          comanda: data.comanda || comandaLocal,
          mesaNumero: data.mesaNumero ?? mesa?.nummesa ?? mesa?.numero,
        });
      }

      if (comandaIndex !== -1 && items.length > 0) {
        setComandasState(prev => {
          const nuevasComandas = [...prev];
          const comanda = nuevasComandas[comandaIndex];
          if (!comanda || !comanda.platos) {
            setTimeout(() => refrescarComandasRef.current?.(), 100);
            return prev;
          }
          const nuevaComanda = { ...comanda };
          const nuevosPlatos = [...nuevaComanda.platos];
          let alguno = false;
          let faltaMatch = false;
          const ts = timestampEstadoPlatoLocal(data.timestamp);
          for (const item of items) {
            const platoIndex = indicePlatoPorEventoId(nuevosPlatos, item.platoId);
            if (platoIndex === -1) {
              faltaMatch = true;
              continue;
            }
          const platoActualizado = { ...nuevosPlatos[platoIndex] };
            platoActualizado.estado = item.nuevoEstado;
            if (item.pagoAdelantado !== undefined) {
              platoActualizado.pagoAdelantado = item.pagoAdelantado;
            }
            if (item.entregaAutomatica === true) {
              platoActualizado.entregaAutomatica = true;
            } else if (item.nuevoEstado === 'entregado' && item.entregaAutomatica === false) {
              platoActualizado.entregaAutomatica = false;
            }
          if (!platoActualizado.tiempos) platoActualizado.tiempos = {};
            platoActualizado.tiempos[item.nuevoEstado] = ts;
          nuevosPlatos[platoIndex] = platoActualizado;
            alguno = true;
          }
          if (faltaMatch) setTimeout(() => refrescarComandasRef.current?.(), 100);
          if (!alguno) {
            if (!faltaMatch) setTimeout(() => refrescarComandasRef.current?.(), 100);
            return prev;
          }
          nuevaComanda.platos = nuevosPlatos;
          nuevasComandas[comandaIndex] = nuevaComanda;
          try {
            const haySalioORecoger = items.some((it) => it.nuevoEstado === 'recoger' || it.nuevoEstado === 'salio');
            if (haySalioORecoger) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          } catch (_) {}
          return nuevasComandas;
        });
      } else {
        refrescarComandasRef.current?.();
      }
    };

    socket.on('plato-actualizado', aplicarEstadosPlatoLocal);
    socket.on('plato-actualizado-batch', aplicarEstadosPlatoLocal);

    const onPlatoAgregado = (data) => {
      if (eventoDeEstaPantalla(data)) refrescarComandasRef.current?.();
    };
    socket.on('plato-agregado', onPlatoAgregado);

    const onPlatoEntregado = () => {
      refrescarComandasRef.current?.();
    };
    socket.on('plato-entregado', onPlatoEntregado);

    const onComandaActualizadaLocal = (data) => {
      if (data?.comandaId) invalidarCacheComandasVerificadas(data.comandaId);
      aplicarCobroForzadoYRefrescar(data);
    };
    socket.on('comanda-actualizada', onComandaActualizadaLocal);

    const onNuevaComanda = (data) => {
      const incoming = extraerComandaDeEventoSocket(data) || (data?._id ? data : null);
      if (!incoming?._id) return;
      aplicarPayloadComanda({ comanda: incoming, mesaId: extraerMesaIdEvento({ comanda: incoming, mesaId: data?.mesaId }) });
      const mesaIncoming = extraerMesaIdEvento({ comanda: incoming, mesaId: data?.mesaId }) || valorId(incoming.mesas);
      if (mesaId && mesaIncoming && String(mesaIncoming) === String(mesaId)) {
        refrescarComandasRef.current?.();
      }
    };
    socket.on('nueva-comanda', onNuevaComanda);

    socket.on('comanda-aprobada', aplicarCobroForzadoYRefrescar);

    const refrescarSiReservaOTicket = (data) => {
      const rid = data?.reservaId?.toString?.() || data?.reservaId;
      const esNuestraReserva = rid && reservaIdRef.current && String(rid) === String(reservaIdRef.current);
      if (!eventoDeEstaPantalla(data) && !esNuestraReserva) return;
      if (esPagoForzadoEvento(data)) setCobroForzadoLocal(true);
      aplicarPayloadComanda(data);
        refrescarComandasRef.current?.();
    };
    socket.on('ticket-ppa-aprobado', refrescarSiReservaOTicket);
    socket.on('ticket-ppa-creado', refrescarSiReservaOTicket);
    socket.on('reserva-actualizada', refrescarSiReservaOTicket);
    const onMesaActualizadaLocal = (data) => {
      const mid = data?.mesaId || data?.mesa?._id;
      if (!mid || !mesaId || String(mid) !== String(mesaId)) return;
      const est = data.mesa?.estado || data.estado;
      if (est) setMesaEstadoOverride(est);
      refrescarComandasRef.current?.();
    };
    socket.on('mesa-actualizada', onMesaActualizadaLocal);

    const refrescarSiNuestraComanda = (data) => {
      const comandasActuales = comandasRef.current;
      const esNuestraComanda = data?.comandaId && comandasActuales.some(c => {
        const cId = c._id?.toString?.() || c._id;
        const dId = data.comandaId?.toString?.() || data.comandaId;
        return cId === dId;
      });
      if (esNuestraComanda) refrescarComandasRef.current?.();
    };

    socket.on('plato-procesando', refrescarSiNuestraComanda);
    socket.on('plato-liberado', refrescarSiNuestraComanda);
    socket.on('comanda-procesando', refrescarSiNuestraComanda);
    socket.on('comanda-liberada', refrescarSiNuestraComanda);

    const onComandaEliminada = (data) => {
      const comandasActuales = comandasRef.current;
      const esNuestraMesa = data.mesaId && mesaId && (data.mesaId.toString() === mesaId.toString() || data.mesaId === mesaId);
      const esNuestraComanda = data.comandaId && comandasActuales.some(c => (c._id || c._id?.toString()) === (data.comandaId?.toString?.() || data.comandaId));
      if (esNuestraMesa || esNuestraComanda) {
        refrescarComandasRef.current?.().then((actualizadas) => {
          if (Array.isArray(actualizadas) && actualizadas.length === 0) {
            if (navigation.canGoBack && navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('Inicio');
          }
        });
      }
    };
    socket.on('comanda-eliminada', onComandaEliminada);

    const onPlatoAnulado = (data) => {
      console.log('❌ [Mozos] Plato anulado por cocina:', data.platoAnulado?.nombre, 'Comanda:', data.comandaId);
      
      const comandasActuales = comandasRef.current;
      const esNuestraComanda = comandasActuales.some(c => c._id === data.comandaId);
      
      if (esNuestraComanda) {
        // Refrescar comandas para mostrar el plato anulado
        refrescarComandasRef.current?.();
        
        // Mostrar alerta al mozo
        Alert.alert(
          'Plato Anulado por Cocina',
          `El plato "${data.platoAnulado?.nombre}" fue anulado.\n\nMotivo: ${data.platoAnulado?.motivo || 'No especificado'}${data.platoAnulado?.observaciones ? `\n\nObservaciones: ${data.platoAnulado.observaciones}` : ''}`,
          [{ text: 'Entendido', style: 'default' }]
        );
        
        // Vibración para llamar la atención
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    };
    socket.on('plato-anulado', onPlatoAnulado);

    const onComandaAnulada = (data) => {
      console.log('❌ [Mozos] Comanda anulada por cocina:', data.comandaNumber, 'Total anulado:', data.totalAnulado);
      
      const comandasActuales = comandasRef.current;
      const esNuestraComanda = comandasActuales.some(c => c._id === data.comandaId);
      
      if (esNuestraComanda) {
        // Refrescar comandas
        refrescarComandasRef.current?.().then((actualizadas) => {
          // Si no quedan comandas activas, regresar a inicio
          if (Array.isArray(actualizadas) && actualizadas.length === 0) {
            Alert.alert(
              'Comanda Anulada por Cocina',
              `La comanda #${numeroComandaVisible(data.comanda) ?? data.numeroComandaDia ?? data.comandaNumber} fue anulada completamente.\n\nMotivo: ${data.motivoGeneral || 'No especificado'}\n\nTotal anulado: S/. ${data.totalAnulado?.toFixed(2) || '0.00'}`,
              [{ 
                text: 'Volver al Inicio', 
                style: 'default',
                onPress: () => {
                  if (navigation.canGoBack && navigation.canGoBack()) navigation.goBack();
                  else navigation.navigate('Inicio');
                }
              }]
            );
          } else {
            Alert.alert(
              'Comanda Anulada por Cocina',
              `La comanda #${numeroComandaVisible(data.comanda) ?? data.numeroComandaDia ?? data.comandaNumber} fue anulada.\n\nMotivo: ${data.motivoGeneral || 'No especificado'}\n\nPlatos anulados: ${data.platosAnulados?.length || 0}\nTotal anulado: S/. ${data.totalAnulado?.toFixed(2) || '0.00'}`,
              [{ text: 'Entendido', style: 'default' }]
            );
          }
        });
        
        // Vibración para llamar la atención
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    };
    socket.on('comanda-anulada', onComandaAnulada);

    return () => {
      if (mesaId) {
      if (leaveMesa) leaveMesa(mesaId);
      else socket.emit('leave-mesa', mesaId);
      }
      socket.off('plato-actualizado', aplicarEstadosPlatoLocal);
      socket.off('plato-actualizado-batch', aplicarEstadosPlatoLocal);
      socket.off('plato-agregado', onPlatoAgregado);
      socket.off('plato-entregado', onPlatoEntregado);
      socket.off('comanda-actualizada', onComandaActualizadaLocal);
      socket.off('nueva-comanda', onNuevaComanda);
      socket.off('comanda-aprobada', aplicarCobroForzadoYRefrescar);
      socket.off('ticket-ppa-aprobado', refrescarSiReservaOTicket);
      socket.off('ticket-ppa-creado', refrescarSiReservaOTicket);
      socket.off('reserva-actualizada', refrescarSiReservaOTicket);
      socket.off('mesa-actualizada', onMesaActualizadaLocal);
      socket.off('plato-procesando', refrescarSiNuestraComanda);
      socket.off('plato-liberado', refrescarSiNuestraComanda);
      socket.off('comanda-procesando', refrescarSiNuestraComanda);
      socket.off('comanda-liberada', refrescarSiNuestraComanda);
      socket.off('comanda-eliminada', onComandaEliminada);
      socket.off('plato-anulado', onPlatoAnulado);
      socket.off('comanda-anulada', onComandaAnulada);
    };
  }, [socket, connected, mesaId, joinMesa, leaveMesa, navigation]);

  useFocusEffect(
    useCallback(() => {
      refrescarComandas();
      configuracionService.obtenerConfigMoneda(true).then(setConfigMoneda).catch(() => {});
      configuracionService.minutosEntregaAutomaticaMozos(true).then(setMinutosEntregaAuto).catch(() => {});
    }, [refrescarComandas])
  );
  
  // Calcular totales usando configuración
  const calcularTotales = () => {
    let subtotal = 0;
    todosLosPlatos.forEach(plato => {
      subtotal += (plato.precio * plato.cantidad);
    });
    
    const igvPorcentaje = configMoneda?.igvPorcentaje || 18;
    const decimales = configMoneda?.decimales ?? 2;
    const preciosIncluyenIGV = configMoneda?.preciosIncluyenIGV || false;
    
    let igv, total, subtotalSinIGV;
    
    if (preciosIncluyenIGV) {
      // Los precios YA incluyen IGV - hay que desglosarlo
      // IGV = Precio * (tasa / (1 + tasa))
      total = subtotal;
      igv = subtotal * (igvPorcentaje / 100) / (1 + igvPorcentaje / 100);
      subtotalSinIGV = subtotal - igv;
    } else {
      // Los precios NO incluyen IGV - modo clásico
      subtotalSinIGV = subtotal;
      igv = subtotal * (igvPorcentaje / 100);
      total = subtotal + igv;
    }
    
    return {
      subtotal: subtotalSinIGV.toFixed(decimales),
      igv: igv.toFixed(decimales),
      total: total.toFixed(decimales),
      igvPorcentaje,
      nombreImpuesto: configMoneda?.nombreImpuestoPrincipal || 'IGV',
      simboloMoneda: configMoneda?.simboloMoneda || 'S/.'
    };
  };
  
  const totales = calcularTotales();
  
  // Validaciones para habilitación de botones
  const platosEnPedido = todosLosPlatos.filter(p => esEstadoPlatoPreCocina(p.estado));
  const platosEnPedidoSinBloqueoCocina = permitirEditarEliminarTomadas
    ? platosEnPedido
    : platosEnPedido.filter(p => !p.procesandoPor?.cocineroId && !comandas.some(c =>
      c._id === p.comandaId && comandaTomadaPorCocina(c)
    ));
  const hayBloqueoCocinaEnComandas = !permitirEditarEliminarTomadas && comandas.some(c => comandaBloqueadaPorCocina(c, false));
  const platosEnRecoger = todosLosPlatos.filter(p => p.estado === 'recoger');
  const platosEntregados = todosLosPlatos.filter(p => p.estado === 'entregado');
  
  const esReservaFlow = !!(reserva || reservaEfectiva)
    || comandas.some((c) => c.origenCreacion === 'reserva' || c.origenReserva || c.programadaPorReserva === true);
  const reservaSoloAdmin = esReservaFlow && !usuarioEsAdminMozo(userInfo);
  const puedeEditar = !reservaSoloAdmin && platosEnPedidoSinBloqueoCocina.length > 0;
  const detalleParaLlevarSinPago = bloquearEliminarParaLlevar
    && comandas.length > 0
    && comandas.every(comandaParaLlevarAntesDePagar);
  const puedeEliminarPlatos = !reservaSoloAdmin && platosEnPedidoSinBloqueoCocina.length > 0 && !detalleParaLlevarSinPago;
  const puedeEliminarComanda = !reservaSoloAdmin
    && comandas.length > 0
    && !detalleParaLlevarSinPago
    && !['pagado', 'completado', 'cancelado'].includes(String(comandas[0].status || '').toLowerCase())
    && !hayBloqueoCocinaEnComandas
    && todosLosPlatos.some(p => esEstadoPlatoPreCocina(p.estado))
    && !todosLosPlatos.some(p => esEstadoPlatoYaPreparados(p.estado));
  const cocinaPendienteDetalle = todosLosPlatos.some((p) => {
    if (p.eliminado || p.anulado) return false;
    const e = (p.estado || '').toLowerCase();
    return e === 'pedido' || e === 'en_espera' || e === 'recoger';
  });
  const platosActivosDetalle = todosLosPlatos.filter((p) => !p.eliminado && !p.anulado);
  const reservaConSaldo = esReservaFlow
    && String(reservaEfectiva?.pagoAdelantado?.estadoTicket || '').toLowerCase() === 'aprobado'
    && (Number(reservaEfectiva?.pagoAdelantado?.montoPendiente) || 0) > 0.009;
  const ppaComoPagado = (p) => platoCobradoViaPPA(p, { reservaConSaldo });
  const puedePagar = platosActivosDetalle.length > 0 && platosActivosDetalle.every((p) => {
    const e = (p.estado || '').toLowerCase();
    if (ppaComoPagado(p)) return true;
    return e === 'entregado' || e === 'pagado';
  }) && platosActivosDetalle.some((p) => !ppaComoPagado(p));
  
  // 🔥 PAGO ADELANTADO (PPA): Reglas de habilitación de botones
  const reglasPPA = getReglasBotonesComandaDetalle(todosLosPlatos);
  const cobroAdelantadoVigente = platosActivosDetalle.length > 0
    && platosActivosDetalle.every(ppaComoPagado);
  const abonoReservaMonto = Number(reservaEfectiva?.pagoAdelantado?.montoPagado) || 0;
  const subtotalPlatosReserva = todosLosPlatos.reduce((acc, p) => acc + ((Number(p.precio) || 0) * (Number(p.cantidad) || 1)), 0);
  const saldoReserva = esReservaFlow
    ? Math.max(0, subtotalPlatosReserva - abonoReservaMonto)
    : subtotalPlatosReserva;
  const desgloseReservaCuadro = desgloseAdelantoReservaMozo({
    totalCuenta: Number(totales.total) || 0,
    adelanto: abonoReservaMonto,
    estadoTicket: reservaEfectiva?.pagoAdelantado?.estadoTicket,
    esReserva: esReservaFlow,
  });
  const puedeLiberarReserva = esReservaFlow && puedePagar && saldoReserva <= 0.009;
  const puedeConfirmarEntrega = puedeLiberarMesaTrasPPA(todosLosPlatos);
  const netoCobroDetalle = Number(Math.max(0, brutoGrupoComandas(comandas) - montoDescuentoGrupo(comandas)).toFixed(2));
  const puedeLiberarCostoCero = puedeLiberarComandaCostoCero(todosLosPlatos, netoCobroDetalle);
  const comandaYaPagada = mesaEstadoEfectivo === 'pagado'
    || comandas.some((c) => ['pagado', 'completado'].includes(String(c.status || '').toLowerCase()));
  const todosEntregadosKds = platosActivosDetalle.length > 0
    && platosActivosDetalle.every((p) => {
      const e = (p.estado || '').toLowerCase();
      return e === 'salio' || e === 'entregado' || e === 'pagado';
    });
  const cobroHecho = cobroAdelantadoVigente
    || cobroForzadoLocal
    || comandas.some((c) => !!c.tiempoPagado || c.pagoForzado === true);
  const puedeLiberarTrasPagoForzado = cobroHecho && todosEntregadosKds;
  const puedeLiberarMesaPagada = (comandaYaPagada || puedeLiberarTrasPagoForzado) && todosEntregadosKds && !!mesa?._id;
  const mostrarLiberar = !!(mesa?._id && (puedeLiberarReserva || (puedeConfirmarEntrega && todosEntregadosKds) || puedeLiberarMesaPagada || puedeLiberarCostoCero));
  const mesaEnServicio = [
    'pedido', 'preparado', 'recoger', 'entregado', 'reservado',
    'esperando', 'pendiente_aprobar', 'pendiente_pago', 'pagando', 'en_espera',
  ].includes(mesaEstadoEfectivo);
  const tieneComandaActiva = comandas.length > 0 && !comandaYaPagada;
  const mesaEspecialDetalle = esMesaEspecial(mesa) || esMesaInvitados(mesa);
  // PLAN_METODO_PRUEBA_ADMIN: alguna comanda del ciclo es de prueba
  const esPruebaDetalle = comandas.some((c) => c?.esPrueba === true);
  const adminEnMesaEspecial = mesaEspecialDetalle && String(userInfo?.rol || '').toLowerCase() === 'admin';
  const esOtroMozo = !adminEnMesaEspecial
    && !((mesaEspecialDetalle && mozoAsignadoEnComandas(comandas, userInfo?._id)))
    && mesaOcupadaPorOtroMozo(comandas, userInfo?._id);
  const puedeNuevaComanda = !esOtroMozo && (
    esReservaFlow
    || mesaEnServicio
    || (mesaEstadoEfectivo === 'pagado' && cocinaPendienteDetalle)
    || tieneComandaActiva
    || mostrarLiberar
  );
  const mostrarBotonPagar = !cobroHecho && !comandaYaPagada && reglasPPA.composicion !== 'solo_para_llevar' && !reglasPPA.esCostoCero;
  const mostrarBotonPagoAdelantado = reglasPPA.mostrarPagoAdelantado && !cobroHecho && !comandaYaPagada;
  const puedePagarNormal = puedePagar && mostrarBotonPagar && !puedeLiberarReserva && !puedeConfirmarEntrega && !puedeLiberarCostoCero;
  const puedeExtraLlevar = puedeNuevaComanda && !esSeleccionSinMesa(mesa) && !!mesa?._id;
  
  // Con espera: el mozo puede adelantar la entrega. Al instante (0) no hace falta el botón.
  const puedeEntregar = minutosEntregaAuto > 0 && todosLosPlatos.some((p) =>
    String(p.estado || '').toLowerCase() === 'salio' && !p.anulado && !p.eliminado
  );
  
  // Obtener platos disponibles
  const obtenerPlatos = async () => {
    return refreshCatalogo({ force: false });
  };
  
  // Estado para observaciones editadas
  const [observacionesEditadas, setObservacionesEditadas] = useState('');
  
  // Funciones de edición
  const handleCambiarCantidad = (index, delta) => {
    const nuevosPlatos = [...platosEditados];
    const nuevaCantidad = Math.max(1, (nuevosPlatos[index].cantidad || 1) + delta);
    nuevosPlatos[index].cantidad = nuevaCantidad;
    setPlatosEditados(nuevosPlatos);
  };
  
  const handleIncrementarPlatoEditado = (platoLinea, index) => {
    if (!platoRequiereModalAlSumar(platoLinea, platos)) {
      handleCambiarCantidad(index, 1);
      return;
    }
    const resuelto = resolverPlatoConGrupos(platoLinea, platos);
    if (!resuelto?.complementos?.length && !platoRequiereNumeroSerie(resuelto || platoLinea)) {
      Alert.alert(
        'Guarniciones',
        'No se pueden cargar las guarniciones de este combo. Agrégalo otra vez desde el menú.'
      );
      return;
    }
    setFocoComplementos(null);
    setOcultarSumarComplementos(false);
    setEditandoInstanceId(null);
    setEditandoGrupoIds(null);
    setUnidadesInicialesModal(null);
    setCantidadInicialModal(1);
    tipoServicioAlComplementarRef.current = platoLinea.tipoServicio || 'mesa';
    setComplementosInicialesModal(guarnicionesElegidas(platoLinea));
    setNotaInicialModal(platoLinea.notaEspecial || '');
    setPlatoParaComplementar({
      ...resuelto,
      numeroSerie: platoLinea.numeroSerie || resuelto.numeroSerie || '',
    });
  };
  
  const tipoServicioMenuEdicion = () => (
    esSeleccionSinMesa(mesa) ? 'para_llevar' : (tipoServicioModal === 'para_llevar' ? 'para_llevar' : 'mesa')
  );

  const handleAgregarPlato = (plato, cantidadPlatos = 1) => {
    const n = clampCantidadPlato(cantidadPlatos);
    if (!platoRequiereModalAlSumar(plato) && platoRequiereModalOp(plato)) {
      const ultima = ultimaLineaDelPlato(platosEditados, plato, tipoServicioMenuEdicion(), { exacto: true });
      if (ultima) {
        const next = platosEditados.map((p) =>
          p === ultima ? { ...p, cantidad: Math.min(MAX_CANTIDAD_PLATO, (p.cantidad || 1) + n) } : p
        );
        platosEditadosRef.current = next;
        setPlatosEditados(next);
        return;
      }
    }
    if (platoRequiereModalAlSumar(plato)) {
      setFocoComplementos(null);
      setOcultarSumarComplementos(false);
      setEditandoInstanceId(null);
      setEditandoGrupoIds(null);
      setUnidadesInicialesModal(null);
      tipoServicioAlComplementarRef.current = null;
      setComplementosInicialesModal(null);
      setNotaInicialModal('');
      setCantidadInicialModal(n);
      setPlatoParaComplementar(plato);
      return;
    }
    if (platoRequiereModalOp(plato)) {
      setFocoComplementos('anexarNombre');
      setOcultarSumarComplementos(true);
      setEditandoInstanceId(null);
      setEditandoGrupoIds(null);
      setUnidadesInicialesModal(null);
      tipoServicioAlComplementarRef.current = null;
      setComplementosInicialesModal(null);
      setNotaInicialModal('');
      setCantidadInicialModal(n);
      setPlatoParaComplementar(plato);
      return;
    }
    if (plato?.complementos?.length > 0) {
      const comps = preseleccionComplementosDePlato(plato);
      const afectan = plato.complementosAfectanPrecio !== false;
      const calc = calcularPrecioUnitarioConComplementos(
        plato.precio || 0,
        comps,
        { afectanPrecio: afectan }
      );
      agregarPlatoSinComplementos(plato, comps, '', calc.precioUnitario, calc.extraComplementos, n);
      return;
    }
    agregarPlatoSinComplementos(plato, [], '', null, null, n);
  };

  const handleDecrementPlatoFromBuscador = (plato) => {
    const ultima = ultimaLineaDelPlato(platosEditados, plato, tipoServicioMenuEdicion(), { exacto: true });
    if (!ultima) return;
    if ((ultima.cantidad || 1) > 1) {
      const next = platosEditados.map((p) =>
        p === ultima ? { ...p, cantidad: (p.cantidad || 1) - 1 } : p
      );
      platosEditadosRef.current = next;
      setPlatosEditados(next);
      return;
    }
    if (platosEditados.length <= 1) return;
    const next = platosEditados.filter((p) => p !== ultima);
    platosEditadosRef.current = next;
    setPlatosEditados(next);
  };

  const abrirFocoDesdeBuscador = (plato, focoModo) => {
    const lineas = lineasDelPlatoEnCarrito(platosEditados, plato, tipoServicioMenuEdicion(), { exacto: true });
    if (!lineas.length && (platoRequiereModalAlSumar(plato) || (platoRequiereModalOp(plato) && focoModo === 'anexarNombre'))) {
      handleAgregarPlato(plato);
      return;
    }
    setFocoComplementos(focoModo);
    setOcultarSumarComplementos(true);
    if (lineas.length) {
      const ids = lineas.map((p) => p.instanceId || p._id);
      const resuelto = resolverPlatoConGrupos(lineas[0], platos);
      const seed = hidratarUnidadesDesdeLineas(resuelto || lineas[0], lineas);
      setEditandoInstanceId(ids[0]);
      setEditandoGrupoIds(ids);
      setUnidadesInicialesModal(seed);
      setCantidadInicialModal(Math.max(1, seed.length));
      tipoServicioAlComplementarRef.current = lineas[0].tipoServicio || 'mesa';
      setComplementosInicialesModal(guarnicionesElegidas(lineas[0]));
      setNotaInicialModal(lineas[0].notaEspecial || '');
      setPlatoParaComplementar({
        ...(resuelto || lineas[0]),
        numeroSerie: lineas[0].numeroSerie || resuelto?.numeroSerie || '',
      });
      return;
    }
    setEditandoInstanceId(null);
    setEditandoGrupoIds(null);
    setUnidadesInicialesModal(null);
    tipoServicioAlComplementarRef.current = null;
    setComplementosInicialesModal(null);
    setNotaInicialModal('');
    setCantidadInicialModal(1);
    setPlatoParaComplementar(plato);
  };

  // Función para agregar un plato sin complementos
  const agregarPlatoSinComplementos = (plato, complementosSeleccionados = [], notaEspecial = '', precioUnitarioV3 = null, extraComplementosV3 = null, cantidadPlatos = 1, tipoServicioOverride = null, metaVariante = null) => {
    const n = clampCantidadPlato(cantidadPlatos);
    const tipoServicio = (esMesaEspecial(mesa) || esMesaInvitados(mesa))
      ? 'mesa'
      : esSeleccionSinMesa(mesa)
      ? 'para_llevar'
      : (tipoServicioOverride || (tipoServicioModal === 'para_llevar' ? 'para_llevar' : 'mesa'));
    // Generar un instanceId único para diferenciar el mismo plato con distintos complementos
    const instanceId = `${plato._id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    // v2.0: Normalizar complementos seleccionados (asegurar que tengan cantidad)
    // v3.0: preservar precio del extra (snapshot) si vino del Modal
    const complementosNormalizados = complementosSeleccionados.map(camposSnapshotComplemento);

    const platoConComplementos = {
      ...plato,
      instanceId,
      plato: plato._id,
      platoId: plato.id || null,
      estado: 'pedido',
      cantidad: n,
      nombre: plato.nombre,
      precio: plato.precio,
      complementosSeleccionados: complementosNormalizados,
      notaEspecial,
      tipoServicio,
      tipoPedido: slugTipoPedido(plato.tipoPedido) || slugTipoPedido(tipoPlatoFiltro),
      // v3.0: precio unitario con extras (para mostrar subtotal correcto)
      ...(precioUnitarioV3 != null ? { precioUnitario: Number(precioUnitarioV3) } : {}),
      ...(extraComplementosV3 != null ? { extraComplementos: Number(extraComplementosV3) } : {}),
      ...(metaVariante?.nombreCocinaPedido ? { nombreCocinaPedido: metaVariante.nombreCocinaPedido } : {}),
      ...(metaVariante?.variantePlato ? { variantePlato: metaVariante.variantePlato } : {}),
      ...(metaVariante?.numeroSerie || plato.numeroSerie
        ? { numeroSerie: normalizarNumeroSerie(metaVariante?.numeroSerie || plato.numeroSerie) }
        : {}),
    };

    // Verificar si ya existe el mismo plato CON LOS MISMOS complementos Y mismo tipoServicio.
    // Si cambia tipoServicio (uno mesa y otro para llevar), debe ir en línea separada.
    const existsWithSameComplements = platosEditadosRef.current.find(p => {
      if (idCatalogoPlato(p) !== idCatalogoPlato(plato)) return false;

      // NUEVO: comparar tipo de servicio
      const pTipo = p.tipoServicio || 'mesa';
      if (pTipo !== tipoServicio) return false;
      const tipoPedidoNuevo = slugTipoPedido(plato.tipoPedido) || slugTipoPedido(tipoPlatoFiltro);
      if (!mismoTipoPedido(p.tipoPedido, tipoPedidoNuevo)) return false;
      if (!mismaVariantePlato(p, metaVariante || {})) return false;

      const pComps = p.complementosSeleccionados || [];
      const newComps = complementosNormalizados || [];
      const pNota = (p.notaEspecial || '').trim();
      const newNota = notaEspecial.trim();

      if (pComps.length === 0 && newComps.length === 0 && pNota === newNota) {
        return true;
      }

      if (pComps.length !== newComps.length) return false;
      if (pNota !== newNota) return false;

      // v2.0: Comparar incluyendo cantidad y variación
      return mismasGuarniciones(pComps, newComps);
    });

    if (existsWithSameComplements) {
      const index = platosEditadosRef.current.indexOf(existsWithSameComplements);
      const next = platosEditadosRef.current.map((p, i) =>
        i === index ? { ...p, cantidad: clampCantidadPlato((p.cantidad || 1) + n) } : p
      );
      platosEditadosRef.current = next;
      setPlatosEditados(next);
    } else {
      const next = [...platosEditadosRef.current, platoConComplementos];
      platosEditadosRef.current = next;
      setPlatosEditados(next);
    }
  };

  // Función para confirmar complementos desde el modal
  const handleEditarGuarnicionesLinea = (platoLinea) => {
    const resuelto = resolverPlatoConGrupos(platoLinea, platos);
    if (!resuelto?.complementos?.length && !platoRequiereNumeroSerie(resuelto || platoLinea)) {
      Alert.alert(
        'Guarniciones',
        'No se pueden cargar las guarniciones de este combo. Agrégalo otra vez desde el menú.'
      );
      return;
    }
    const id = platoLinea.instanceId || platoLinea._id;
    const n = cantidadDeLinea(platoLinea);
    const seed = hidratarUnidadesDesdeLineas(resuelto || platoLinea, [platoLinea]);
    setFocoComplementos(null);
    setOcultarSumarComplementos(false);
    setEditandoInstanceId(id);
    setEditandoGrupoIds([id]);
    setUnidadesInicialesModal(seed);
    setCantidadInicialModal(n);
    tipoServicioAlComplementarRef.current = platoLinea.tipoServicio || 'mesa';
    setComplementosInicialesModal(guarnicionesElegidas(platoLinea));
    setNotaInicialModal(platoLinea.notaEspecial || '');
    setPlatoParaComplementar({
      ...resuelto,
      numeroSerie: platoLinea.numeroSerie || resuelto.numeroSerie || '',
    });
  };

  const handleConfirmarComplementosEdicion = ({ complementosSeleccionados, notaEspecial, numeroSerie, _precioUnitario, _extraComplementos, _cantidadPlatos, _partes }) => {
    if (editandoInstanceId) {
      const linea = platosEditadosRef.current.find(
        (p) => (p.instanceId || p._id) === editandoInstanceId
      );
      if (linea) {
        const catalogo = resolverPlatoConGrupos(linea, platos);
        const compsIn = fusionarGuarnicionesPreseleccionadasEnLista(
          catalogo,
          Array.isArray(complementosSeleccionados) ? complementosSeleccionados : []
        );
        const partesIn = Array.isArray(_partes) && _partes.length
          ? _partes.map((p) => ({
              ...p,
              complementos: fusionarGuarnicionesPreseleccionadasEnLista(catalogo, p.complementos),
            }))
          : _partes;
        const n = clampCantidadPlato(Number(_cantidadPlatos) || linea.cantidad || 1);
        const partes = resolverPartesComplementos(linea, compsIn, n, partesIn);
        const parte = partes[0] || { complementos: compsIn, cantidad: n };
        const afectan = linea.complementosAfectanPrecio !== false;
        const calc = _precioUnitario != null
          ? { precioUnitario: _precioUnitario, extraComplementos: _extraComplementos }
          : calcularPrecioUnitarioConComplementos(
            linea.precio || 0,
            parte.complementos,
            { afectanPrecio: afectan }
          );
        const comps = (parte.complementos || []).map(camposSnapshotComplemento);
        const serie = normalizarNumeroSerie(numeroSerie || linea.numeroSerie);
        const cant0 = Math.max(1, Number(parte.cantidad) || 1);
        const idsGrupo = (editandoGrupoIds?.length ? editandoGrupoIds : [editandoInstanceId]).map(String);
        const idKeep = String(editandoInstanceId);
        const next = platosEditadosRef.current.filter((p) => {
          const id = String(p.instanceId || p._id);
          return !(idsGrupo.includes(id) && id !== idKeep);
        }).map((p) => {
          if ((p.instanceId || p._id) !== editandoInstanceId) return p;
          return {
            ...p,
            cantidad: cant0,
            complementosSeleccionados: comps,
            notaEspecial: notaEspecial || '',
            ...(calc.precioUnitario != null ? { precioUnitario: Number(calc.precioUnitario) } : {}),
            ...(calc.extraComplementos != null ? { extraComplementos: Number(calc.extraComplementos) } : {}),
            ...(parte.nombreCocinaPedido ? { nombreCocinaPedido: parte.nombreCocinaPedido } : {}),
            ...(parte.variantePlato ? { variantePlato: parte.variantePlato } : {}),
            ...(serie ? { numeroSerie: serie } : {}),
          };
        });
        platosEditadosRef.current = next;
        setPlatosEditados(next);
        partes.slice(1).forEach((pExtra) => {
          const calcE = calcularPrecioUnitarioConComplementos(
            linea.precio || 0,
            pExtra.complementos,
            { afectanPrecio: afectan }
          );
          agregarPlatoSinComplementos(
            linea,
            pExtra.complementos,
            notaEspecial,
            calcE.precioUnitario,
            calcE.extraComplementos,
            pExtra.cantidad,
            linea.tipoServicio,
            {
              nombreCocinaPedido: pExtra.nombreCocinaPedido,
              variantePlato: pExtra.variantePlato,
              ...(serie ? { numeroSerie: serie } : {}),
            }
          );
        });
      }
      setPlatoParaComplementar(null);
      setComplementosInicialesModal(null);
      setUnidadesInicialesModal(null);
      setNotaInicialModal('');
      setEditandoInstanceId(null);
      setEditandoGrupoIds(null);
      setFocoComplementos(null);
      setOcultarSumarComplementos(false);
      setCantidadInicialModal(1);
      tipoServicioAlComplementarRef.current = null;
      return;
    }
    if (platoParaComplementar) {
      const n = clampCantidadPlato(_cantidadPlatos);
      const partes = resolverPartesComplementos(platoParaComplementar, complementosSeleccionados, n, _partes);
      const afectan = platoParaComplementar.complementosAfectanPrecio !== false;
      const serie = normalizarNumeroSerie(numeroSerie);
      partes.forEach((parte) => {
        const calc = calcularPrecioUnitarioConComplementos(
          platoParaComplementar.precio || 0,
          parte.complementos,
          { afectanPrecio: afectan }
        );
        agregarPlatoSinComplementos(
          platoParaComplementar,
          parte.complementos,
          notaEspecial,
          calc.precioUnitario,
          calc.extraComplementos,
          parte.cantidad,
          tipoServicioAlComplementarRef.current,
          {
            nombreCocinaPedido: parte.nombreCocinaPedido,
            variantePlato: parte.variantePlato,
            ...(serie ? { numeroSerie: serie } : {}),
          }
        );
      });
      setPlatoParaComplementar(null);
      setComplementosInicialesModal(null);
      setUnidadesInicialesModal(null);
      setNotaInicialModal('');
      setEditandoInstanceId(null);
      setEditandoGrupoIds(null);
      setFocoComplementos(null);
      setOcultarSumarComplementos(false);
      setCantidadInicialModal(1);
      tipoServicioAlComplementarRef.current = null;
    }
  };

  const calcularTotalEdicion = () => {
    return platosEditados.reduce((total, p) => {
      // v3.0: usar precioUnitario (base + extras) si está disponible
      const precio = p.precioUnitario != null ? Number(p.precioUnitario) : (p.precio || 0);
      return total + precio * (p.cantidad || 1);
    }, 0);
  };
  
  // Función de normalización de tipos (igual que en OrdenesScreen)
  const tipoNormalizado = (t) => (t || '').trim().toLowerCase();

  // Devuelve true si el plato pertenece al tipo indicado, considerando
  // tanto el campo legacy `tipo` (string) como el array `tipos` (1 o más).
  const platoEsDeTipo = (p, slug) => {
    if (!slug) return true;
    const target = tipoNormalizado(slug);
    if (Array.isArray(p?.tipos) && p.tipos.length) {
      return p.tipos.some((t) => tipoNormalizado(t) === target);
    }
    return tipoNormalizado(p?.tipo) === target;
  };

  // Filtrar platos para el modal de edición (misma regla que Órdenes: categoría se conserva al buscar)
  const platosFiltrados = useMemo(() => {
    const search = String(searchPlato || '').trim();
    let list = platos.filter((p) => {
    if (!tipoPlatoFiltro) return false;
    if (!platoEsDeTipo(p, tipoPlatoFiltro)) return false;
    const disponible = (p.stock == null || p.stock === undefined || Number(p.stock) > 0);
    if (!disponible) return false;
      if (!platoVisibleEnCarta(p, categoriasInfo, tipoPlatoFiltro)) return false;
    return true;
  });
    if (!search) {
      if (categoriaFiltro === CAT_TOP) {
        return expandirFilasBuscadorPlatos(platosDelTop(platos, topPlatos));
      }
      if (categoriaFiltro === CAT_FAVORITOS) {
        list = list.filter((p) => favoritoIds.includes(String(p._id)));
      } else if (categoriaFiltro) {
        list = list.filter((p) => platoEsDeCategoria(p, categoriaFiltro));
      }
    }
    const ordenados = ordenarPlatosPorCategoriaYCodigo(list, categoriasInfo, tipoPlatoFiltro);
    const conAlias = expandirFilasBuscadorPlatos(ordenados);
    if (!search) return conAlias;
    const matched = conAlias.filter((p) => platoCoincideBusqueda(p, searchPlato));
    return ordenarPlatosPorCodigoBusqueda(matched, search, (a, b) =>
      cmpPlatosCategoriaYCodigo(a, b, categoriasInfo, tipoPlatoFiltro)
    );
  }, [platos, topPlatos, tipoPlatoFiltro, categoriasInfo, searchPlato, categoriaFiltro, favoritoIds]);

  const categorias = useMemo(() => {
    const names = [...new Set(
      platos.filter((p) => platoEsDeTipo(p, tipoPlatoFiltro)).flatMap((p) => categoriasDePlato(p))
    )].filter(Boolean);
    return ordenarCategoriasMozo(names, categoriasInfo, tipoPlatoFiltro);
  }, [platos, tipoPlatoFiltro, categoriasInfo]);

  useEffect(() => {
    if (!categoriaFiltro) return;
    if (categoriaFiltro === CAT_FAVORITOS || categoriaFiltro === CAT_TOP) return;
    if (!categorias.includes(categoriaFiltro)) setCategoriaFiltro(null);
  }, [categorias, categoriaFiltro]);

  useEffect(() => {
    if (!menuEditarVisible) return undefined;
    let cancel = false;
    cargarTopSemana().then((data) => {
      if (!cancel) setTopPlatos(data.platos || []);
    }).catch(() => {});
    return () => { cancel = true; };
  }, [menuEditarVisible]);

  useEffect(() => {
    const mozoId = userInfo?._id;
    if (!mozoId) return;
    let cancelled = false;
    (async () => {
      const local = await loadFavoritosLocal(mozoId);
      if (!cancelled && local.length) setFavoritoIds(local);
    })();
    return () => { cancelled = true; };
  }, [userInfo?._id]);

  const toggleFavoritoEdicion = useCallback((plato) => {
    const id = String(plato?._id || '');
    if (!id) return;
    const mozoId = userInfo?._id;
    setFavoritoIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (mozoId) saveFavoritosLocal(mozoId, next);
      return next;
    });
  }, [userInfo?._id]);

  const handleSearchChangeEdicion = useCallback((text) => {
    setSearchPlato(text);
  }, []);
  const handleClearSearchEdicion = useCallback(() => {
    setSearchPlato('');
  }, []);

  const handleSelectCategoriaEdicion = useCallback((cat) => {
    if ((searchPlato || '').trim().length > 0) setSearchPlato('');
    setCategoriaFiltro(cat === 'Todos' || cat === null ? null : cat);
  }, [searchPlato]);

  const platosEditadosParaMenu = useMemo(() => platosEditados.map((p) => {
    const catalogId = String(p.plato?._id || p.plato || p.platoId || '');
    return { ...p, _id: catalogId || idCatalogoPlato(p) || p._id };
  }), [platosEditados]);

  const cantidadesEditadas = useMemo(() => {
    const m = {};
    platosEditados.forEach((p) => {
      m[p.instanceId || p._id] = p.cantidad || 1;
    });
    return m;
  }, [platosEditados]);
  
  // Guardar edición
  const handleGuardarEdicion = async () => {
    if (!comandaEditando || platosEditados.length === 0) {
      Alert.alert('Error', 'Debe haber al menos un plato en la comanda');
      return;
    }
    
    // VALIDACIÓN DE SEGURIDAD: Detectar si se removieron platos en estado "Recoger"
    // Comparar platos originales (editables) con platos actuales (editados)
    const platosOriginales = platosEditables || [];
    const platosRemovidos = platosOriginales.filter(original => {
      // Buscar si el plato original ya no está en platosEditados
      return !platosEditados.some(editado => {
        const originalId = original.plato?.toString() || original.platoId?.toString();
        const editadoId = editado.plato?.toString() || editado.platoId?.toString();
        return originalId === editadoId;
      });
    });
    
    // Verificar si algún plato removido estaba en estado "Recoger"
    const platosRecogerRemovidos = platosRemovidos.filter(p => {
      const estado = (p.estado || 'pedido').toLowerCase();
      const estadoNormalizado = estado === 'en_espera' ? 'pedido' : estado;
      return estadoNormalizado === 'recoger';
    });
    
    if (platosRecogerRemovidos.length > 0) {
      Alert.alert(
        'Error de validación',
        'No se pueden eliminar platos en estado Recoger desde edición. Los platos ya están preparados. Por favor, refresca la comanda y solo cambia cantidades.',
        [
          {
            text: 'Refrescar',
            onPress: async () => {
              await refrescarComandas();
              setModalEditarVisible(false);
            }
          }
        ]
      );
      return;
    }
    
    try {
      setLoading(true);
      
      const platosData = platosEditados.map(p => {
        const platoCompleto = platos.find(pl => pl._id === p.plato || pl._id === p.plato?.toString());
        return {
          plato: p.plato,
          platoId: platoCompleto?.id || p.platoId || null,
          estado: p.estado || 'pedido',
          tipoServicio: normalizarTipoServicioLinea(p.tipoServicio),
          tipoPedido: slugTipoPedido(p.tipoPedido),
          complementosSeleccionados: fusionarGuarnicionesPreseleccionadasEnLista(
            resolverPlatoConGrupos(platoCompleto || p, platos),
            p.complementosSeleccionados || p.complementosElegidos || []
          ),
          notaEspecial: p.notaEspecial || '',
          nombreCocinaPedido: p.nombreCocinaPedido || '',
          variantePlato: p.variantePlato || undefined,
          ...(p.numeroSerie ? { numeroSerie: normalizarNumeroSerie(p.numeroSerie) } : {}),
        };
      });
      
      const cantidades = platosEditados.map(p => p.cantidad || 1);
      
      const updateData = {
        ...(esSeleccionSinMesa(mesa) || !mesa?._id
          ? { sinMesa: true }
          : { mesas: mesa._id }),
        platos: platosData,
        cantidades: cantidades,
        observaciones: observacionesEditadas || '',
        ...(platosEditados.map((p) => p.numeroSerie).find((s) => numeroSerieEsValido(s))
          || comandaEditando?.numeroSerie
          ? {
              numeroSerie: normalizarNumeroSerie(
                platosEditados.map((p) => p.numeroSerie).find((s) => numeroSerieEsValido(s))
                || comandaEditando?.numeroSerie
              ),
            }
          : {}),
      };
      
      const comandaUpdateURL = apiConfig.isConfigured 
        ? `${apiConfig.getEndpoint('/comanda')}/${comandaEditando._id}`
        : `${COMANDA_API}/${comandaEditando._id}`;
      
      const resEdicion = await axios.put(comandaUpdateURL, updateData, { timeout: 15000 });
      const ticketEdicion = resEdicion.data?.ticketEdicion;
      if (ticketEdicion?.datos && rasterTicketRef.current) {
        await imprimirDatosTicketMozo({
          rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
          datos: ticketEdicion.datos,
        });
      }

      Alert.alert(
        '✅',
        ticketEdicion?.letrero
          ? `Comanda actualizada. Ticket ${ticketEdicion.letrero}`
          : 'Comanda actualizada exitosamente'
      );
      setModalEditarVisible(false);
      setMenuEditarVisible(false);
      setComandaEditando(null);
      setTipoPlatoFiltro(null);
      setEligiendoTipoMenu(false);
      setSearchPlato('');
      setCategoriaFiltro(null);
      setPlatosEditados([]);
      setObservacionesEditadas('');
      
      await refrescarComandas();
      
    } catch (error) {
      console.error('Error actualizando comanda:', error);
      Alert.alert('Error', error.response?.data?.message || 'No se pudo actualizar la comanda');
    } finally {
      setLoading(false);
    }
  };
  
  // ==================== FUNCIÓN DE DESCUENTO (permiso aplicar-descuentos) ====================
  
  const puedeAplicarDescuento = usuarioPuedeAplicarDescuentos(userInfo);
  
  const handleAbrirDescuento = () => {
    if (!puedeAplicarDescuento) {
      Alert.alert('Acceso Denegado', 'No tienes permiso para aplicar descuentos.');
      return;
    }
    if (comandas.length === 0) {
      Alert.alert('Error', 'No hay comandas para aplicar descuento.');
      return;
    }
    setDescuentoMontoInput('');
    setMotivoDescuento(comandas.find((c) => c.motivoDescuento)?.motivoDescuento || '');
    setModalDescuentoVisible(true);
  };

  const urlDescuentoComanda = (id) => (
    apiConfig.isConfigured
      ? `${apiConfig.getEndpoint('/comanda')}/${id}/descuento`
      : `${COMANDA_API}/${id}/descuento`
  );

  const enviarDescuentoComanda = async ({ descuento, monto, motivo }) => {
    const targets = (comandas || []).filter((c) => c?._id);
    if (!targets.length) {
      Alert.alert('Error', 'No se encontró la comanda.');
      return;
    }
    if (!motivoDescuentoEsValido(motivo)) {
      Alert.alert('Motivo obligatorio', 'Escribe el motivo del descuento (mínimo 2 caracteres).');
      return;
    }
    const motivoFinal = String(motivo || '').trim();
    const bruto = brutoGrupoComandas(targets);
    const aplicar = monto > 0
      ? monto
      : (Number(descuento) > 0 ? bruto * Math.min(100, Number(descuento)) / 100 : 0);
    const montos = montosDescuentoPorComanda(targets, aplicar);
    setAplicandoDescuento(true);
    try {
      let exitosos = 0;
      let ahorro = 0;
      let nuevoTotal = 0;
      const orden = targets
        .map((c, i) => ({ c, i, peso: pesoBrutoComanda(c) }))
        .sort((a, b) => b.peso - a.peso || a.i - b.i);
      for (const item of orden) {
        const comanda = item.c;
        const montoLinea = montos[item.i];
        if (!(montoLinea > 0)) {
          if (comandaTieneDescuentoMozo(comanda)) {
            await axios.delete(urlDescuentoComanda(comanda._id), {
              timeout: 10000,
              data: {
                usuarioId: userInfo._id,
                usuarioRol: userInfo.rol,
                motivoEliminacion: 'Descuento del grupo pasado a la comanda de mayor monto',
                sourceApp: 'mozos',
              },
            });
          }
          continue;
        }
        const body = {
          motivo: motivoFinal,
          usuarioId: userInfo._id,
          usuarioRol: userInfo.rol,
          sourceApp: 'mozos',
          monto: Number(Number(montoLinea).toFixed(2)),
          descuento: 0,
        };
        const response = await axios.put(urlDescuentoComanda(comanda._id), body, {
          timeout: 10000,
          headers: { 'Content-Type': 'application/json' },
        });
        ahorro += Number(response.data?.descuentoAplicado?.montoDescuento) || 0;
        nuevoTotal += Number(response.data?.descuentoAplicado?.totalCalculado) || 0;
        exitosos += 1;
      }
      if (!exitosos) {
        Alert.alert('Error', 'No se pudo aplicar el descuento.');
        return;
      }
      setModalDescuentoVisible(false);
      setDescuentoMontoInput('');
      setMotivoDescuento('');
      const docsDescuento = await refrescarComandas();
      if (rasterTicketRef.current && Array.isArray(docsDescuento) && docsDescuento.length) {
        await imprimirTicketsMozoYCocina({
          rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
          comandas: docsDescuento,
          platos: platosPlanosParaTicket(docsDescuento),
          mesa,
          incluirPagados: false,
          configMoneda,
        });
      }
      const n = targets.length;
      Alert.alert(
        '✅ Descuento Aplicado',
        n > 1
          ? `Grupo: ${exitosos} comandas\nAhorro: S/. ${ahorro.toFixed(2)}\nNuevo total: S/. ${nuevoTotal.toFixed(2)}`
          : `Ahorro: S/. ${ahorro.toFixed(2)}\nNuevo total: S/. ${nuevoTotal.toFixed(2)}`
      );
    } catch (error) {
      console.error('Error aplicando descuento:', error);
      Alert.alert('Error', error.response?.data?.message || error.message || 'No se pudo aplicar el descuento');
    } finally {
      setAplicandoDescuento(false);
    }
  };

  const handleAplicarDescuentoMonto = async () => {
    if (!puedeAplicarDescuento) {
      Alert.alert('Error', 'No tienes permisos para aplicar descuentos.');
      return;
    }
    const bruto = brutoGrupoComandas(comandas);
    const m = clampMontoDescuento(descuentoMontoInput, bruto);
    if (!(m > 0)) {
      Alert.alert('Error', 'Ingresa un monto de descuento en soles.');
      return;
    }
    if (!motivoDescuentoEsValido(motivoDescuento)) {
      Alert.alert('Motivo obligatorio', 'Escribe el motivo del descuento (mínimo 2 caracteres).');
      return;
    }
    await enviarDescuentoComanda({ descuento: 0, monto: m, motivo: motivoDescuento });
  };

  const handleAplicarDescuento100 = async () => {
    if (!puedeAplicarDescuento) {
      Alert.alert('Error', 'No tienes permisos para aplicar descuentos.');
      return;
    }
    const bruto = brutoGrupoComandas(comandas);
    if (!(bruto > 0)) {
      Alert.alert('Error', 'No hay total para descontar.');
      return;
    }
    if (!motivoDescuentoEsValido(motivoDescuento)) {
      Alert.alert('Motivo obligatorio', 'Escribe el motivo del descuento (mínimo 2 caracteres).');
      return;
    }
    await enviarDescuentoComanda({ descuento: 100, monto: bruto, motivo: motivoDescuento });
  };

  const ejecutarQuitarDescuento = async () => {
    const targets = (comandas || []).filter((c) => c?._id && comandaTieneDescuentoMozo(c));
    if (!targets.length) return;
      setAplicandoDescuento(true);
    try {
      for (const comanda of targets) {
        await axios.delete(urlDescuentoComanda(comanda._id), {
        timeout: 10000,
          data: {
            usuarioId: userInfo._id,
            usuarioRol: userInfo.rol,
            motivoEliminacion: motivoDescuentoFinal(motivoDescuento),
            sourceApp: 'mozos',
          },
        });
      }
      setModalDescuentoVisible(false);
      setDescuentoMontoInput('');
      setMotivoDescuento('');
      await refrescarComandas();
      Alert.alert('Listo', targets.length > 1 ? 'Se quitó el descuento del grupo.' : 'Se quitó el descuento.');
    } catch (error) {
      Alert.alert('Error', error.response?.data?.message || error.message || 'No se pudo quitar el descuento');
    } finally {
      setAplicandoDescuento(false);
    }
  };

  const handleQuitarDescuento = () => {
    Alert.alert(
      'Quitar descuento',
      comandas.length > 1
        ? '¿Eliminar el descuento de todas las comandas del grupo?'
        : '¿Eliminar el descuento de esta comanda?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Quitar', style: 'destructive', onPress: ejecutarQuitarDescuento },
      ]
    );
  };
  
  // ==================== FIN FUNCIÓN DE DESCUENTO ====================
  
  // Funciones de acciones
  const handleEditarComanda = async () => {
    if (reservaSoloAdmin) {
      Alert.alert('Reserva', MENSAJE_RESERVA_SOLO_ADMIN, [{ text: 'Entendido' }]);
      return;
    }
    if (!puedeEditar) {
      const comandaBloq = comandas.find(c => comandaBloqueadaPorCocina(c, permitirEditarEliminarTomadas));
      Alert.alert('En preparación', mensajeBloqueoCocina(comandaBloq || comandas[0]), [{ text: 'Entendido' }]);
      return;
    }

    const { editables, noEditables } = separarPlatosEditables(comandas);
    const editablesFiltrados = permitirEditarEliminarTomadas
      ? editables
      : editables.filter((e) => {
          const comanda = comandas.find((c) => c._id === e.comandaId);
          const platoItem = comanda?.platos?.[e.index];
          return !platoBloqueadoPorCocina(platoItem, comanda, permitirEditarEliminarTomadas);
        });
    
    if (editablesFiltrados.length === 0) {
      Alert.alert(
        'Sin Platos Editables',
        hayBloqueoCocinaEnComandas
          ? mensajeBloqueoCocina(comandas.find(c => comandaBloqueadaPorCocina(c, false)) || comandas[0])
          : 'No hay platos que puedan editarse. Los platos entregados no pueden modificarse.',
        [{ text: 'Entendido' }]
      );
      return;
    }
    
    // Cargar todos los platos disponibles antes de abrir el modal
    // Esto permite que el selector de tipo funcione correctamente
    await obtenerPlatos();
    
    // Limpiar filtros al abrir modal
    setTipoPlatoFiltro(null);
    setEligiendoTipoMenu(false);
    setSearchPlato('');
    setCategoriaFiltro(null);
    setMenuEditarVisible(false);
    
    // Preparar platos editados (solo editables) con datos completos
    const platosEditadosPreparados = editablesFiltrados.map(e => {
      // Buscar el plato completo en la comanda original
      const comanda = comandas.find(c => c._id === e.comandaId);
      if (!comanda || !comanda.platos) return null;
      
      const platoItem = comanda.platos[e.index];
      if (!platoItem) return null;
      
      // Generar instanceId único para identificar esta instancia
      const instanceId = `${e.plato?._id || e.plato}_${e.comandaId}_${e.index}`;
      
      return {
        instanceId,
        plato: e.plato,
        platoId: e.platoId,
        estado: e.estado,
        cantidad: e.cantidad,
        nombre: e.nombre,
        precio: e.precio,
        index: e.index,
        comandaId: e.comandaId,
        complementosSeleccionados: platoItem.complementosSeleccionados || [],
        notaEspecial: platoItem.notaEspecial || '',
        tipoServicio: platoItem.tipoServicio || e.tipoServicio || 'mesa',
        tipoPedido: slugTipoPedido(platoItem.tipoPedido || e.tipoPedido),
        nombreCocinaPedido: platoItem.nombreCocinaPedido || '',
        variantePlato: platoItem.variantePlato || null,
        numeroSerie: platoItem.numeroSerie || comandas[0]?.numeroSerie || '',
      };
    }).filter(p => p !== null);
    
    setPlatosEditables(editablesFiltrados);
    setPlatosNoEditables(noEditables);
    setPlatosEditados(platosEditadosPreparados);
    setObservacionesEditadas(comandas[0]?.observaciones || '');
    setComandaEditando(comandas[0]);
    setModalEditarVisible(true);
  };
  
  const handleEliminarPlatos = () => {
    if (reservaSoloAdmin) {
      Alert.alert('Reserva', MENSAJE_RESERVA_SOLO_ADMIN, [{ text: 'Entendido' }]);
      return;
    }
    if (detalleParaLlevarSinPago) {
      Alert.alert('Para llevar sin pago', MENSAJE_PARA_LLEVAR_SIN_PAGO, [{ text: 'Entendido' }]);
      return;
    }
    if (!puedeEliminarPlatos) {
      const comandaBloq = comandas.find(c => comandaBloqueadaPorCocina(c, permitirEditarEliminarTomadas));
      Alert.alert('En preparación', mensajeBloqueoCocina(comandaBloq || comandas[0]), [{ text: 'Entendido' }]);
      return;
    }

    let platosEliminables = filtrarPlatosPorEstado(comandas, ['pedido']);
    if (!permitirEditarEliminarTomadas) {
      platosEliminables = platosEliminables.filter((p) => {
        const comanda = comandas.find((c) => c._id === p.comandaId);
        const platoItem = comanda?.platos?.[p.index];
        return !platoBloqueadoPorCocina(platoItem, comanda, false);
      });
    }
    
    if (platosEliminables.length === 0) {
      Alert.alert(
        'Sin Platos Eliminables',
        hayBloqueoCocinaEnComandas
          ? mensajeBloqueoCocina(comandas.find(c => comandaBloqueadaPorCocina(c, false)) || comandas[0])
          : 'No hay platos para eliminar. Solo se pueden quitar en el primer paso (mesa o para llevar, aún sin pago ni preparación).'
      );
      return;
    }
    
    setPlatosParaEliminar(platosEliminables);
    setPlatosSeleccionadosEliminar([]);
    setModalEliminarVisible(true);
  };
  
  const toggleSeleccionarPlatoEliminar = (plato) => {
    setPlatosSeleccionadosEliminar(prev => {
      // Usar _id como identificador único principal, fallback a platoId + index
      const platoKey = plato._id || `${plato.platoId}-${plato.index}`;
      const existe = prev.find(p => {
        const pKey = p._id || `${p.platoId}-${p.index}`;
        return pKey === platoKey && p.comandaId === plato.comandaId;
      });
      if (existe) {
        return prev.filter(p => {
          const pKey = p._id || `${p.platoId}-${p.index}`;
          return !(pKey === platoKey && p.comandaId === plato.comandaId);
        });
      } else {
        return [...prev, plato];
      }
    });
  };
  
  const confirmarEliminacionPlatos = async () => {
    // Validar que no se eliminen todos los platos
    const validacion = validarEliminacionCompleta(todosLosPlatos, platosSeleccionadosEliminar);
    if (!validacion.valido) {
      Alert.alert('Error', validacion.mensaje);
      return;
    }
    
    // Detectar si hay platos preparados
    const hayPlatosPreparados = detectarPlatosPreparados(platosSeleccionadosEliminar);
    
    if (hayPlatosPreparados) {
      Alert.alert(
        '⚠️ Platos Preparados',
        'Estás a punto de eliminar platos que ya están listos en cocina. Estos platos se desperdiciarán. ¿Estás seguro de continuar?',
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Sí, eliminar',
            style: 'destructive',
            onPress: () => {
              // Continuar con la eliminación después de confirmar
              procederConEliminacion();
            }
          }
        ]
      );
      return;
    }
    
    // Si no hay platos preparados, proceder directamente
    procederConEliminacion();
  };
  
  const procederConEliminacion = async () => {
    if (!motivoEliminacion || motivoEliminacion.trim() === '') {
      Alert.alert('Error', 'Debes indicar un motivo para la eliminación (mínimo 2 caracteres).');
      return;
    }
    
    if (motivoEliminacion.trim().length < 2) {
      Alert.alert('Error', 'El motivo debe tener al menos 2 caracteres.');
      return;
    }
    
    if (platosSeleccionadosEliminar.length === 0) {
      Alert.alert('Error', 'Debes seleccionar al menos un plato para eliminar.');
      return;
    }
    
    if (!userInfo?._id) {
      Alert.alert('Error', 'No se pudo identificar al usuario. Por favor, inicia sesión nuevamente.');
      return;
    }
    
    if (!comandas || comandas.length === 0 || !comandas[0]._id) {
      Alert.alert('Error', 'No se encontró la comanda.');
      return;
    }
    
    try {
      setLoading(true);
      
      const platosPorComanda = {};
      platosSeleccionadosEliminar.forEach(plato => {
        if (!platosPorComanda[plato.comandaId]) {
          platosPorComanda[plato.comandaId] = [];
        }
        const comanda = comandas.find(c => c._id === plato.comandaId);
        if (comanda && comanda.platos) {
          const platoIndex = comanda.platos.findIndex((p, idx) => {
            const pId = p.platoId || p.plato?._id || p.plato;
            return pId?.toString() === plato.platoId?.toString() && !p.eliminado;
          });
          if (platoIndex !== -1) {
            platosPorComanda[plato.comandaId].push(platoIndex);
          }
        }
      });
      
      const bajasImpresion = [];
      for (const [comandaId, indices] of Object.entries(platosPorComanda)) {
        if (indices.length === 0) continue;

        const endpoint = apiConfig.isConfigured
          ? `${apiConfig.getEndpoint('/comanda')}/${comandaId}/eliminar-platos`
          : `${COMANDA_API}/${comandaId}/eliminar-platos`;

        const dataAEnviar = {
          platosAEliminar: indices,
          motivo: motivoEliminacion.trim(),
          mozoId: userInfo._id,
          usuarioId: userInfo._id,
          usuarioNombre: userInfo?.name || userInfo?.nombres || ''
        };

        console.log('🗑️ Eliminando platos:', {
          endpoint,
          comandaId: comandaId?.slice(-6),
          indices,
          motivo: motivoEliminacion.trim().substring(0, 20) + '...',
          mozoId: userInfo._id
        });

        const resBaja = await axios.put(endpoint, dataAEnviar, {
          timeout: 15000,
          headers: {
            'Content-Type': 'application/json'
          }
        });
        if (resBaja?.data?.ticketsBaja?.eliminados?.datos) bajasImpresion.push(resBaja.data.ticketsBaja);
        if (resBaja?.data?.comandaEliminadaCompleta && resBaja?.data?.ticketAnulacion) {
          bajasImpresion.push({ anulacion: resBaja.data.ticketAnulacion, comanda: comandas.find((c) => String(c._id) === String(comandaId)) || comandas[0] });
        }
      }

      const comandasActualizadas = await refrescarComandas();
      const sinComandasActivas = Array.isArray(comandasActualizadas) && comandasActualizadas.length === 0;
      if (rasterTicketRef.current) {
        for (const tb of bajasImpresion) {
          if (tb?.anulacion) {
            await imprimirTicketAnulacionMozo({
              rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
              comanda: tb.comanda,
              ticketAnulacion: tb.anulacion,
              mesa,
            });
            continue;
          }
          await imprimirDatosTicketMozo({
            rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
            datos: tb.eliminados.datos,
          });
        }
      }
      if (!sinComandasActivas && rasterTicketRef.current && comandasActualizadas.length) {
        await imprimirTicketsMozoYCocina({
          rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
          comandas: comandasActualizadas,
          platos: platosPlanosParaTicket(comandasActualizadas),
          mesa,
          incluirPagados: false,
          configMoneda,
        });
      }

      if (sinComandasActivas) {
        Alert.alert(
          '✓ Comanda cancelada',
          'Todos los platos fueron eliminados. La comanda ha sido cancelada.',
          [{ text: 'Entendido' }]
        );
        setModalEliminarVisible(false);
        setMotivoEliminacion('');
        setPlatosSeleccionadosEliminar([]);
        if (navigation.canGoBack && navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigation.navigate('Inicio');
        }
      } else {
        Alert.alert('✓ Platos Eliminados', 'Los platos fueron eliminados correctamente.');
        setModalEliminarVisible(false);
        setMotivoEliminacion('');
        setPlatosSeleccionadosEliminar([]);
      }
      
    } catch (error) {
      console.error('❌ Error completo al eliminar platos:', error);
      console.error('Error response:', error.response);
      console.error('Error request:', error.request);
      console.error('Error message:', error.message);
      
      let errorMsg = 'No se pudieron eliminar los platos.';
      
      if (error.response) {
        // El servidor respondió con un código de estado fuera del rango 2xx
        console.error('Status:', error.response.status);
        console.error('Data:', error.response.data);
        const bloqueoCocina = obtenerErrorBloqueoCocina(error);
        errorMsg = bloqueoCocina || error.response.data?.message || error.response.data?.error || `Error del servidor (${error.response.status})`;
        Alert.alert(bloqueoCocina ? 'En preparación' : 'Error del Servidor', errorMsg);
      } else if (error.request) {
        // La petición fue hecha pero no se recibió respuesta
        console.error('Request hecho pero sin respuesta');
        Alert.alert(
          'Error de Conexión',
          'No se pudo conectar con el servidor. Verifica tu conexión a internet y que el servidor esté activo.'
        );
      } else {
        // Algo pasó al configurar la petición
        console.error('Error en configuración:', error.message);
        errorMsg = error.message || 'Error desconocido';
        Alert.alert('Error', errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };
  
  const handleEliminarComanda = () => {
    if (reservaSoloAdmin) {
      Alert.alert('Reserva', MENSAJE_RESERVA_SOLO_ADMIN, [{ text: 'Entendido' }]);
      return;
    }
    if (detalleParaLlevarSinPago) {
      Alert.alert('Para llevar sin pago', MENSAJE_PARA_LLEVAR_SIN_PAGO, [{ text: 'Entendido' }]);
      return;
    }
    if (!puedeEliminarComanda) {
      if (hayBloqueoCocinaEnComandas) {
        const comandaBloq = comandas.find(c => comandaBloqueadaPorCocina(c, false));
        Alert.alert('En preparación', mensajeBloqueoCocina(comandaBloq || comandas[0]), [{ text: 'Entendido' }]);
      } else {
        Alert.alert('Error', 'No se puede eliminar esta comanda.');
      }
      return;
    }
    
    const comandaAEliminar = comandas[0];
    
    // REGLA DE NEGOCIO: Solo se pueden eliminar comandas con platos exclusivamente en estado "Pedido"
    // Los platos en estado "Recoger" o "Entregado" ya están preparados/entregados y NO deben eliminarse
    const platosEliminables = filtrarPlatosPorEstado(comandas, ['pedido']);
    
    // Detectar platos en estados que bloquean eliminación: Recoger, Entregado, Pagado
    const hayPlatosEnRecoger = todosLosPlatos.some(p => 
      esEstadoPlatoYaPreparados(p.estado) && !p.eliminado
    );
    const hayPlatosEntregados = todosLosPlatos.some(p => 
      ['entregado', 'pagado'].includes(String(p.estado || '').toLowerCase()) && !p.eliminado
    );
    
    // Regla: No eliminar comandas con platos Recoger/Entregado (igual que Entregado existente)
    if (hayPlatosEnRecoger || hayPlatosEntregados) {
      Alert.alert(
        'No se puede eliminar esta comanda',
        'Contiene platos ya preparados o cobrados. Solo se pueden eliminar comandas en el primer paso (sin pago, platos aún en pedido).',
        [{ text: 'Entendido' }]
      );
      return;
    }
    
    // Validar que haya al menos un plato en estado "Pedido"
    if (platosEliminables.length === 0) {
      Alert.alert(
        'No se puede eliminar esta comanda',
        'No hay platos en el primer paso (pedido / pendiente, sin pago). Solo se pueden eliminar comandas que aún no fueron a cocina ni cobradas.',
        [{ text: 'Entendido' }]
      );
      return;
    }
    
    // Preparar datos para el modal
    setPlatosEliminablesComanda(platosEliminables);
    setHayPlatosEnRecogerComanda(false); // Ya no hay platos en recoger en eliminables
    
    Alert.alert(
      'Eliminar Comanda',
      '¿Estás seguro de eliminar esta comanda?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Continuar',
          onPress: () => {
            setModalEliminarComandaVisible(true);
          }
        }
      ]
    );
  };
  
  const confirmarEliminacionComanda = async () => {
    if (!motivoEliminacionComanda || motivoEliminacionComanda.trim() === '') {
      Alert.alert('Error', 'Debes indicar un motivo para la eliminación.');
      return;
    }
    
    if (!userInfo?._id) {
      Alert.alert('Error', 'No se pudo identificar al usuario. Por favor, inicia sesión nuevamente.');
      return;
    }
    
    if (!comandas || comandas.length === 0 || !comandas[0]._id) {
      Alert.alert('Error', 'No se encontró la comanda a eliminar.');
      return;
    }
    
    // VALIDACIÓN DE SEGURIDAD: Re-verificar antes de enviar al backend
    // Por si algún plato cambió de estado vía Socket mientras el usuario completaba el formulario
    const platosEliminablesActualizados = filtrarPlatosPorEstado(comandas, ['pedido']);
    
    // Detectar si hay platos en estados que bloquean eliminación
    const hayPlatosEnRecogerActualizados = todosLosPlatos.some(p => 
      esEstadoPlatoYaPreparados(p.estado) && !p.eliminado
    );
    const hayPlatosEntregadosActualizados = todosLosPlatos.some(p => 
      ['entregado', 'pagado'].includes(String(p.estado || '').toLowerCase()) && !p.eliminado
    );
    
    // Bloquear si no hay platos eliminables O si hay platos en Recoger/Entregado
    if (platosEliminablesActualizados.length === 0 || hayPlatosEnRecogerActualizados || hayPlatosEntregadosActualizados) {
      Alert.alert(
        'Error',
        'La comanda cambió. Contiene platos Recoger/Entregado. No se puede eliminar.',
        [
          {
            text: 'OK',
            onPress: async () => {
              await refrescarComandas();
              setModalEliminarComandaVisible(false);
            }
          }
        ]
      );
      return;
    }
    
    try {
      setLoading(true);
      
      const comandaId = comandas[0]._id;
      const endpoint = apiConfig.isConfigured
        ? `${apiConfig.getEndpoint('/comanda')}/${comandaId}/eliminar`
        : `${COMANDA_API}/${comandaId}/eliminar`;
      
      const dataAEnviar = {
        motivo: motivoEliminacionComanda.trim(),
        usuarioId: userInfo._id,
        mozoId: userInfo._id,
        usuarioNombre: userInfo?.name || userInfo?.nombres || ''
      };
      
      console.log('🗑️ Eliminando comanda:', {
        endpoint,
        comandaId: comandaId?.slice(-6),
        motivo: motivoEliminacionComanda.trim().substring(0, 20) + '...',
        usuarioId: userInfo._id
      });
      
      const resEliminar = await axios.put(endpoint, dataAEnviar, {
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (resEliminar?.data?.ticketAnulacion && rasterTicketRef.current) {
        try {
          await imprimirTicketAnulacionMozo({
            rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
            comanda: comandas[0],
            ticketAnulacion: resEliminar.data.ticketAnulacion,
            mesa,
          });
        } catch (printErr) {
          Alert.alert('Impresión', printErr?.message || 'La comanda se eliminó, pero no se imprimió el ticket de anulado.');
        }
      }
      
      Alert.alert('✓ Comanda Eliminada', 'La comanda fue eliminada correctamente.');
      setModalEliminarComandaVisible(false);
      setMotivoEliminacionComanda('');
      setPlatosEliminablesComanda([]);
      setHayPlatosEnRecogerComanda(false);
      
      // Volver al inicio - useFocusEffect refrescará los datos
      if (navigation.canGoBack && navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.navigate('Inicio');
      }
      
    } catch (error) {
      console.error('❌ Error completo al eliminar comanda:', error);
      console.error('Error response:', error.response);
      console.error('Error request:', error.request);
      console.error('Error message:', error.message);
      
      let errorMsg = 'No se pudo eliminar la comanda.';
      
      if (error.response) {
        // El servidor respondió con un código de estado fuera del rango 2xx
        console.error('Status:', error.response.status);
        console.error('Data:', error.response.data);
        const bloqueoCocina = obtenerErrorBloqueoCocina(error);
        errorMsg = bloqueoCocina || error.response.data?.message || error.response.data?.error || `Error del servidor (${error.response.status})`;
        Alert.alert(bloqueoCocina ? 'En preparación' : 'Error del Servidor', errorMsg);
      } else if (error.request) {
        // La petición fue hecha pero no se recibió respuesta
        console.error('Request hecho pero sin respuesta');
        Alert.alert(
          'Error de Conexión',
          'No se pudo conectar con el servidor. Verifica tu conexión a internet y que el servidor esté activo.'
        );
      } else {
        // Algo pasó al configurar la petición
        console.error('Error en configuración:', error.message);
        errorMsg = error.message || 'Error desconocido';
        Alert.alert('Error', errorMsg);
      }
    } finally {
      setLoading(false);
    }
  };
  
  const handleNuevaComanda = () => {
    if (esOtroMozo) {
      Alert.alert('Acceso Denegado', mensajeMesaOtroMozo(mesaEstadoEfectivo || 'Pendiente de aprobación'));
      return;
    }
    if (!puedeNuevaComanda) {
      Alert.alert('Error', 'No se puede crear una nueva comanda en esta mesa en su estado actual.');
      return;
    }
    
    // Guardar contexto y navegar a OrdenesScreen
    const estadoParaOrden = (mesaEstadoEfectivo && mesaEstadoEfectivo !== 'libre')
      ? mesaEstadoEfectivo
      : (tieneComandaActiva ? 'pedido' : (mesa?.estado || 'pedido'));
    const mesaParaOrden = {
      ...mesa,
      estado: estadoParaOrden,
    };
    AsyncStorage.setItem('mesaSeleccionada', JSON.stringify(mesaParaOrden));
    
    // Si hay reserva, guardarla también para asociar a la comanda
    if (reservaEfectiva) {
      AsyncStorage.setItem('reservaActiva', JSON.stringify(reservaEfectiva));
    }
    
    navigation.navigate('Ordenes', {
      mesa: mesaParaOrden,
      origen: 'ComandaDetalle',
      reserva: reservaEfectiva || reserva || null,
      modoExtraLlevar: false,
      abrirSelectorMesa: false,
    });
  };

  const handleNuevaComandaSinMesa = async () => {
    await AsyncStorage.multiRemove(['mesaSeleccionada', 'reservaActiva']);
    navigation.navigate('Ordenes', {
      mesa: null,
      origen: null,
      reserva: null,
      modoExtraLlevar: false,
      abrirSelectorMesa: true,
    });
  };

  const handleExtraLlevar = () => {
    if (!puedeNuevaComanda || esSeleccionSinMesa(mesa) || !mesa?._id) {
      Alert.alert('Error', 'No se puede agregar extra llevar en esta mesa.');
      return;
    }
    AsyncStorage.setItem('mesaSeleccionada', JSON.stringify(mesa));
    if (reservaEfectiva) {
      AsyncStorage.setItem('reservaActiva', JSON.stringify(reservaEfectiva));
    }
    navigation.navigate('Ordenes', {
      mesa: mesa,
      origen: 'ComandaDetalle',
      reserva: reservaEfectiva || reserva || null,
      modoExtraLlevar: true,
      abrirSelectorMesa: false,
    });
  };
  
  const handlePagar = async () => {
    if (!puedePagar) {
      const hayPlatosPendientes = todosLosPlatos.some(p => p.estado === 'pedido' || p.estado === 'recoger');
      if (hayPlatosPendientes) {
        Alert.alert(
          'Platos Pendientes',
          'Hay platos pendientes de entregar. Todos los platos deben estar entregados antes de pagar.',
          [{ text: 'Entendido' }]
        );
      }
      return;
    }
    
    try {
      // Corrección preventiva: asegurar que comandas con todos los platos entregados tengan status recoger/entregado antes de pedir comandas-para-pagar.
      if (comandas.length > 0) {
        await Promise.all(comandas.map((c) => verificarYActualizarEstadoComanda(c, axios)));
      }

      // Obtener comandas para pagar desde el backend.
      // Pasar solo los IDs de las comandas actuales para no incluir comandas de pedidos anteriores (mesa reutilizada).
      const idsQuery = comandas.length > 0
        ? '?comandaIds=' + comandas.map(c => c._id).filter(Boolean).join(',')
        : '';
      const endpoint = apiConfig.isConfigured
        ? `${apiConfig.getEndpoint('/comanda')}/comandas-para-pagar/${mesa._id}${idsQuery}`
        : `${getFallbackApiBase()}/comanda/comandas-para-pagar/${mesa._id}${idsQuery}`;
      
      const response = await axios.get(endpoint);
      
      if (!response.data || !response.data.comandas || response.data.comandas.length === 0) {
        Alert.alert('Error', 'No hay comandas para pagar en esta mesa.');
        return;
      }

      const idsSolicitados = new Set(comandas.map((c) => String(c._id)).filter(Boolean));
      const comandasParaPago = idsSolicitados.size > 0
        ? response.data.comandas.filter((c) => idsSolicitados.has(String(c._id)))
        : response.data.comandas;

      if (comandasParaPago.length === 0) {
        Alert.alert('Error', 'No hay comandas para pagar en esta mesa.');
        return;
      }
      
      // Navegar a PagosScreen
      const comandaIdsCiclo = comandas.map((c) => c._id).filter(Boolean);
      const reservaOrigenId = reservaEfectiva?._id
        || comandas.find((c) => c.origenReserva)?.origenReserva?._id
        || comandas.find((c) => c.origenReserva)?.origenReserva
        || null;
      navigation.navigate('Pagos', {
        mesa: response.data.mesa,
        comandasParaPagar: comandasParaPago,
        comandaIdsCiclo,
        totalPendiente: response.data.totalPendiente,
        origen: 'ComandaDetalle',
        ...(abonoReservaMonto > 0 && { abonoReserva: abonoReservaMonto, reservaOrigenId }),
      });
      
    } catch (error) {
      console.error('Error al obtener comandas para pagar:', error);
      Alert.alert('Error', 'No se pudieron obtener las comandas para pagar.');
    }
  };

  const handleLiberarMesaPagada = () => {
    if (!mesa?._id) return;
    Alert.alert(
      'Liberar mesa',
      `La comanda ya está pagada. ¿Liberar la mesa ${mesa.nummesa}? Quedará libre para otros mozos.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Liberar',
          onPress: async () => {
            setLiberandoMesa(true);
            try {
              const mesaId = mesa._id?.toString?.() || mesa._id;
              const mesaURL = apiConfig.isConfigured
                ? `${apiConfig.getEndpoint('/mesas')}/${mesaId}/estado`
                : `${getFallbackApiBase()}/mesas/${mesaId}/estado`;
              await axios.put(mesaURL, { estado: 'libre' }, { timeout: 5000 });
              try {
                await AsyncStorage.multiRemove(['ultimoBoucher', 'mesaPagada']);
              } catch (_) { /* ignorar */ }
              Alert.alert('Mesa liberada', `La mesa ${mesa.nummesa} está libre.`);
              navigation.navigate('Inicio', { refresh: true });
            } catch (error) {
              const msg = error.response?.data?.error || error.response?.data?.message || error.message;
              Alert.alert('Error', `No se pudo liberar la mesa.\n${msg}`);
            } finally {
              setLiberandoMesa(false);
            }
          },
        },
      ]
    );
  };

  const handleLiberarMesaReserva = () => {
    if (!puedeLiberarReserva || !mesa?._id) return;
    Alert.alert(
      'Liberar mesa',
      `La reserva está saldada (adelanto cubre el total). ¿Liberar la mesa ${mesa.nummesa}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Liberar',
          onPress: async () => {
            setLiberandoMesa(true);
            try {
              const mesaId = mesa._id?.toString?.() || mesa._id;
              const mesaURL = apiConfig.isConfigured
                ? `${apiConfig.getEndpoint('/mesas')}/${mesaId}/estado`
                : `${getFallbackApiBase()}/mesas/${mesaId}/estado`;
              await axios.put(mesaURL, { estado: 'libre' }, { timeout: 5000 });
              const reservaId = reservaEfectiva?._id;
              if (reservaId) {
                try {
                  const reservasBase = apiConfig.isConfigured
                    ? apiConfig.getEndpoint('/reservas')
                    : `${getFallbackApiBase()}/reservas`;
                  await axios.post(`${reservasBase}/${reservaId}/completar`, {}, { timeout: 5000 });
                } catch (_) { /* no bloquear liberación */ }
              }
              Alert.alert('Mesa liberada', `La mesa ${mesa.nummesa} está libre.`);
              navigation.goBack();
            } catch (error) {
              const msg = error.response?.data?.error || error.response?.data?.message || error.message;
              Alert.alert('Error', `No se pudo liberar la mesa.\n${msg}`);
            } finally {
              setLiberandoMesa(false);
            }
          },
        },
      ]
    );
  };
  
  // ============================================
  // PAGO ADELANTADO (PPA)
  // ============================================
  const handlePagoAdelantado = async () => {
    const platosElegibles = reglasPPA.platosElegibles;
    if (platosElegibles.length === 0) {
      Alert.alert('Sin platos elegibles', 'No hay platos disponibles para pago adelantado en esta comanda.');
      return;
    }
    try {
      // Corregir estados de comandas antes de consultar
      if (comandas.length > 0) {
        await Promise.all(comandas.map((c) => verificarYActualizarEstadoComanda(c, axios)));
      }
      const mesaId = mesa?._id || mesaIdRef;
      const sinMesa = esSeleccionSinMesa(mesa) || !mesaId;

      let comandasPPA = null;
      let mesaData = null;

      if (sinMesa) {
        comandasPPA = filtrarComandasElegiblesPPA(comandas);
      } else {
      try {
        const ppaEndpoint = apiConfig.isConfigured
          ? `${apiConfig.getEndpoint('/comanda')}/comandas-para-pago-adelantado/${mesaId}`
          : `${getFallbackApiBase()}/comanda/comandas-para-pago-adelantado/${mesaId}`;
        const idsQuery = comandas.length > 0
          ? '?' + comandas.map(c => `comandaIds=${c._id}`).filter(Boolean).join('&')
          : '';
        const authToken = await AsyncStorage.getItem('authToken');
        const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
        const ppaResponse = await axios.get(`${ppaEndpoint}${idsQuery}`, { headers, timeout: 5000 });
        if (ppaResponse.data?.success && ppaResponse.data?.comandas?.length > 0) {
          comandasPPA = ppaResponse.data.comandas;
          mesaData = ppaResponse.data.mesa;
        }
      } catch (ppaError) {
        console.warn('[PPA] Endpoint dedicado no disponible, usando comandas activas como fallback');
      }

      if (!comandasPPA) {
        const activasEndpoint = apiConfig.isConfigured
          ? apiConfig.getEndpoint('/comanda/mesa/' + mesaId + '/activas')
          : `${getFallbackApiBase()}/comanda/mesa/${mesaId}/activas`;
        const authToken = await AsyncStorage.getItem('authToken');
        const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
        const activasResponse = await axios.get(activasEndpoint, { headers, timeout: 8000 });
        if (activasResponse.data?.comandas?.length > 0) {
          comandasPPA = filtrarComandasElegiblesPPA(activasResponse.data.comandas);
        }
        }
      }

      if (!comandasPPA || comandasPPA.length === 0) {
        Alert.alert('Sin platos elegibles', 'No hay comandas con platos disponibles para pago adelantado.');
        return;
      }
      const esParaLlevar = sinMesa || comandasPPA.every((c) => {
        const platos = (c.platos || c.items || []).filter((p) => p && !p.eliminado && !p.anulado);
        return platos.length > 0 && platos.every((p) => p.tipoServicio === 'para_llevar' || p.tipoServicio === 'extra_llevar');
      });
      navigation.navigate('Pagos', {
        mesa: mesaData || mesa || SELECCION_SIN_MESA,
        comandasParaPagar: comandasPPA,
        totalPendiente: calcularSubtotalPlatosPagables(comandasPPA, true),
        origen: 'PagoAdelantado',
        ...(esParaLlevar ? { abrirInfoPago: true, abrirInfoPagoToken: Date.now() } : {}),
      });
    } catch (error) {
      console.error('Error al obtener comandas para pago adelantado:', error);
      Alert.alert('Error', 'No se pudieron obtener las comandas para pago adelantado.');
    }
  };
  
  // ============================================
  // CONFIRMAR ENTREGA (PARA LLEVAR)
  // ============================================
  const handleConfirmarEntrega = () => {
    const mesaId = mesa?._id || mesaIdRef;
    if (!mesaId) {
      Alert.alert('Error', 'No se pudo identificar la mesa.');
      return;
    }
    Alert.alert(
      'Liberar mesa',
      puedeLiberarCostoCero
        ? 'Esta comanda no tiene cobro. Al liberar pasará a pagado y la mesa quedará libre.'
        : 'El pedido ya está cobrado por adelantado y entregado. ¿Liberar la mesa? La comanda pasará a pagado y la mesa quedará libre.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Liberar',
          style: 'default',
          onPress: async () => {
            setConfirmandoEntrega(true);
            try {
              const endpoint = apiConfig.isConfigured
                ? `${apiConfig.getEndpoint('/pago-adelantado')}/confirmar-entrega`
                : `${getFallbackApiBase()}/pago-adelantado/confirmar-entrega`;
              const authToken = await AsyncStorage.getItem('authToken');
              const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
              const comandaIds = comandas.map(c => c._id).filter(Boolean);
              const response = await axios.put(
                endpoint,
                { mesaId, comandaIds },
                { headers, timeout: 15000 }
              );

              if (response.data?.success) {
                // Pequeña espera para que el usuario perciba la verificación
                await new Promise(resolve => setTimeout(resolve, 800));
                setConfirmandoEntrega(false);
                navigation.navigate('Inicio', { refresh: true });
              } else {
                setConfirmandoEntrega(false);
                Alert.alert('Error', response.data?.error || 'No se pudo confirmar la entrega.');
              }
            } catch (error) {
              setConfirmandoEntrega(false);
              const msg = error.response?.data?.error || 'No se pudo confirmar la entrega. Intenta nuevamente.';
              Alert.alert('Error', msg);
            }
          },
        },
      ]
    );
  };

  // ============================================
  // FUNCIONES PARA ENTREGA DE PLATOS
  // ============================================
  
  // Toggle selección de plato para entrega (desde la lista principal)
  // 🔥 CRÍTICO: Usar _id del subdocumento (único por instancia) para distinguir platos duplicados
  const toggleSeleccionarPlatoEntregar = (plato) => {
    setPlatosSeleccionadosEntregar(prev => {
      // Usar _id como identificador único principal, fallback a platoId + index
      const platoKey = plato._id || `${plato.platoId}-${plato.index}`;
      const yaSeleccionado = prev.some(p => {
        const pKey = p._id || `${p.platoId}-${p.index}`;
        return pKey === platoKey && p.comandaId === plato.comandaId;
      });
      
      if (yaSeleccionado) {
        return prev.filter(p => {
          const pKey = p._id || `${p.platoId}-${p.index}`;
          return !(pKey === platoKey && p.comandaId === plato.comandaId);
        });
      } else {
        return [...prev, plato];
      }
    });
  };
  
  // Entregar platos seleccionados sin diálogos de confirmación ni éxito
  const handleEntregarPlatos = async () => {
    if (platosSeleccionadosEntregar.length === 0) {
      Alert.alert('Sin Selección', 'Selecciona al menos un plato para entregar haciendo tap en el checkbox.');
      return;
    }
    await ejecutarEntregaPlatos();
  };
  
  // Ejecutar las peticiones PUT para entregar platos
  const ejecutarEntregaPlatos = async () => {
    // Guardar cantidad antes de limpiar
    const cantidadPlatos = platosSeleccionadosEntregar.length;
    const errores = [];
    let exitosos = 0;
    
    try {
      setLoading(true);
      
      // Procesar cada plato individualmente para manejar errores por separado
      for (const plato of platosSeleccionadosEntregar) {
        try {
          // 🔥 CRÍTICO: Usar _id del subdocumento (único por instancia) para distinguir platos duplicados
          // Prioridad: _id (subdocumento) > platoId (numérico) > plato._id (referencia)
          const platoIdentifier = plato._id || plato.platoId || plato.plato?._id;
          
          // Usar endpoint /estado (mismo que cocina) en lugar de /entregar
          const endpoint = apiConfig.isConfigured
            ? `${apiConfig.getEndpoint('/comanda')}/${plato.comandaId}/plato/${platoIdentifier}/estado`
            : `${getFallbackApiBase()}/comanda/${plato.comandaId}/plato/${platoIdentifier}/estado`;
          
          // Timeout de 5 segundos por plato
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);
          
          await axios.put(endpoint, 
            { nuevoEstado: 'entregado' }, 
            { signal: controller.signal }
          );
          
          clearTimeout(timeoutId);
          exitosos++;
          
        } catch (error) {
          const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
          console.error(`❌ Plato ${plato._id || plato.platoId}:`, error.response?.data || error.message);
          errores.push({
            plato: plato.plato?.nombre || plato.nombre || `Plato ${plato._id || plato.platoId}`,
            error: errorMsg
          });
        }
      }
      
      // Limpiar selección
      setPlatosSeleccionadosEntregar([]);
      
      // Refrescar comandas
      await refrescarComandas();
      
      // Feedback háptico
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
      
      if (errores.length > 0) {
        if (exitosos > 0) {
        const listaErrores = errores.map(e => `• ${e.plato}: ${e.error}`).join('\n');
        Alert.alert(
          'Entrega Parcial',
          `${exitosos} plato(s) entregado(s) correctamente.\n\nErrores:\n${listaErrores}`
        );
      } else {
        const listaErrores = errores.map(e => `• ${e.plato}: ${e.error}`).join('\n');
        Alert.alert(
          'Error en Entrega',
          `No se pudieron entregar los platos:\n${listaErrores}`
        );
        }
      }
      
    } catch (error) {
      console.error('Error general al entregar platos:', error);
      const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message;
      Alert.alert('Error', `No se pudieron entregar los platos: ${errorMsg}`);
    } finally {
      setLoading(false);
    }
  };
  
  // Obtener información de la comanda principal
  const comandaPrincipal = comandas[0] || {};
  const mozoNombre = comandaPrincipal.mozos?.name || 'Desconocido';
  const fechaComanda = comandaPrincipal.createdAt 
    ? moment(comandaPrincipal.createdAt).tz("America/Lima").format("DD/MM/YYYY, h:mm:ss a")
    : 'Fecha no disponible';
  
  const [nombreLineaEdit, setNombreLineaEdit] = useState(null);
  const [nombreLineaTexto, setNombreLineaTexto] = useState('');

  const abrirNombreLinea = (plato) => {
    setNombreLineaEdit(plato);
    setNombreLineaTexto(String(plato?.clienteNombreLinea || ''));
  };

  const guardarNombreLinea = async () => {
    const plato = nombreLineaEdit;
    if (!plato?._id || !plato?.comandaId) {
      setNombreLineaEdit(null);
      return;
    }
    try {
      const endpoint = apiConfig.isConfigured
        ? `${apiConfig.getEndpoint('/comanda')}/${plato.comandaId}/plato/${plato._id}/cliente-nombre`
        : `${getFallbackApiBase()}/comanda/${plato.comandaId}/plato/${plato._id}/cliente-nombre`;
      await axios.put(endpoint, { clienteNombreLinea: nombreLineaTexto });
      setNombreLineaEdit(null);
      await refrescarComandas();
    } catch (error) {
      const msg = error.response?.data?.message || error.message;
      Alert.alert('No se guardó', msg);
    }
  };

  // Renderizar fila de plato
  const renderFilaPlato = ({ item: plato, index }) => {
    // Si el plato tiene pago adelantado pendiente, mostrar estado PENDIENTE en naranja
    const estadoPlato = estadoVisualPlatoDetalle(plato);
    // PLAN_PLANTILLA_COMANDAS: si la mesa está pagada, mostrar el plato como COBRADO
    // aunque su estado BD sea 'pedido'/'pendiente' (KDS). Solo si tiene tiempos.pagado.
    const mesaEstado = mesaEstadoEfectivo;
    const estilos = obtenerEstilosPorEstado(estadoPlato, {
      mesaPagada: mesaEstado === 'pagado' || mesaEstado === 'pagando',
      tieneTiempoPagado: !!plato.tiempos?.pagado,
      entregaAutomatica: plato.entregaAutomatica === true,
    });
    // 🔥 CRÍTICO: Usar _id del subdocumento (único por instancia) para distinguir platos duplicados
    const platoKey = plato._id || `${plato.platoId}-${plato.index}`;
    const estaSeleccionado = platosSeleccionadosEntregar.some(p => {
      const pKey = p._id || `${p.platoId}-${p.index}`;
      return pKey === platoKey && p.comandaId === plato.comandaId;
    });
    return (
      <FilaPlatoCompacta
        plato={plato}
        estilos={estilos}
        onEditarCliente={abrirNombreLinea}
        onMarcarEntregado={handleMarcarPlatoEntregado}
        onToggleSeleccion={toggleSeleccionarPlatoEntregar}
        seleccionado={estaSeleccionado}
        puedeMarcarEntregado={minutosEntregaAuto > 0}
        countdownEntrega={
          minutosEntregaAuto > 0 && String(plato.estado || '').toLowerCase() === 'salio'
            ? formatearCountdownEntrega(
              Math.max(0, Math.min(180, Math.floor(minutosEntregaAuto)) * 60 * 1000 - msRestantesPlatoEntrega(plato))
            )
            : null
        }
      />
    );
  };
  
  // Separador entre filas
  const renderSeparador = () => null; // No mostrar separador, usar borde inferior
  
  // Key extractor - usar _id (único por instancia) para diferenciar platos idénticos con diferentes complementos
  const keyExtractor = (item, index) => item._id || `${item.comandaId}-${item.platoId}-${item.index}`;

  const brutoDescuento = brutoGrupoComandas(comandas);
  const montoDescuentoPreview = clampMontoDescuento(descuentoMontoInput, brutoDescuento);
  const totalDescuentoPreview = Number(Math.max(0, brutoDescuento - montoDescuentoPreview).toFixed(2));
  const hayDescuentoActual = (comandas || []).some((c) => comandaTieneDescuentoMozo(c));
  const motivoDescuentoOk = motivoDescuentoEsValido(motivoDescuento);
  const esGrupoDescuento = (comandas || []).length > 1;
  const montoDescuentoActualGrupo = montoDescuentoGrupo(comandas);
  const enviarTicketsMozoYCocina = (incluirPagados, listaComandas) => imprimirTicketsMozoYCocina({
    rasterizar: (payload) => rasterTicketRef.current?.rasterizar(payload),
    comandas: listaComandas,
    platos: todosLosPlatos,
    mesa,
    incluirPagados,
    configMoneda,
  });

  const continuarImpresion = (lista) => {
    const ids = new Set((lista || []).map((c) => String(c._id)));
    const hayPagados = (todosLosPlatos || []).some((p) => {
      if (p.eliminado || p.anulado) return false;
      if (String(p.estado || '').toLowerCase() !== 'pagado') return false;
      if (p.comandaId != null && !ids.has(String(p.comandaId))) return false;
      return true;
    });
    if (!hayPagados) {
      enviarTicketsMozoYCocina(false, lista);
      return;
    }
    Alert.alert(
      'Platos pagados',
      'Hay platos pagados. ¿Los incluyes en el ticket?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Sin pagados', onPress: () => enviarTicketsMozoYCocina(false, lista) },
        { text: 'Con pagados', onPress: () => enviarTicketsMozoYCocina(true, lista) },
      ]
    );
  };

  const confirmarImpresionElegida = () => {
    const lista = (comandas || []).filter((c) => idsImpresion.includes(String(c._id)));
    if (!lista.length) {
      Alert.alert('Elige una comanda', 'Marca al menos una comanda para imprimir.');
      return;
    }
    setModalElegirImpresion(false);
    continuarImpresion(lista);
  };
  
  return (
        <View style={[styles.container, { backgroundColor: themeColors.colors?.background || themeColors.background || '#FFFFFF' }]}>
      <RasterTicketCocina ref={rasterTicketRef} />
      {/* Header Personalizado - FASE 4.1: Con indicador online/offline */}
      <HeaderComandaDetalle
        mesa={mesa}
        comanda={comandaPrincipal}
        comandas={comandas}
        reserva={reservaEfectiva}
        onSync={refrescarComandas}
        navigation={navigation}
        connectionStatus={localConnectionStatus}
        isConnected={connected}
        reconnectAttempts={reconnectAttempts}
      />

      <Modal visible={modalElegirImpresion} transparent animationType="fade" onRequestClose={() => setModalElegirImpresion(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: themeColors.colors?.surface || '#fff', borderRadius: 16, padding: 16, maxHeight: '80%' }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: themeColors.colors?.text?.primary || '#111', marginBottom: 4 }}>
              ¿Qué comanda imprimes?
            </Text>
            <Text style={{ fontSize: 12, color: themeColors.colors?.text?.secondary || '#666', marginBottom: 12 }}>
              Sale un ticket de mozo y uno de cocina, con los platos y el total de lo marcado.
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {(comandas || []).map((c) => {
                const id = String(c._id);
                const on = idsImpresion.includes(id);
                const num = numeroComandaVisible(c);
                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => setIdsImpresion((prev) => (on ? prev.filter((x) => x !== id) : [...prev, id]))}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.06)' }}
                  >
                    <MaterialCommunityIcons name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={themeColors.colors?.primary || '#C41E3A'} />
                    <Text style={{ fontSize: 15, fontWeight: '700', color: themeColors.colors?.text?.primary || '#111' }}>
                      {num != null ? `#${num}` : 'Comanda'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <TouchableOpacity onPress={() => setModalElegirImpresion(false)} style={{ paddingVertical: 10, paddingHorizontal: 12 }}>
                <Text style={{ color: themeColors.colors?.text?.secondary || '#666', fontWeight: '700' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmarImpresionElegida} style={{ backgroundColor: themeColors.colors?.primary || '#C41E3A', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Imprimir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reserva: título + horario atención + envío KDS + seña/saldo */}
      {esReservaFlow && (
        <View style={{
          paddingHorizontal: 12, paddingVertical: 8,
          backgroundColor: (themeColors.colors?.reservado || '#7C3AED') + '14',
          borderBottomWidth: 1, borderBottomColor: (themeColors.colors?.reservado || '#7C3AED') + '30'
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <MaterialCommunityIcons name="calendar-clock" size={16} color={themeColors.colors?.reservado || '#7C3AED'} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: themeColors.colors?.reservado || '#7C3AED' }}>
                Reserva
            </Text>
          </View>
            {(abonoReservaMonto > 0 || saldoReserva > 0) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {abonoReservaMonto > 0 && (
            <Text style={{ fontSize: 11, color: themeColors.colors?.text?.secondary || '#6B7280' }}>
                    Adelanto: <Text style={{ fontWeight: '700', color: themeColors.colors?.reservado || '#7C3AED' }}>
                      S/. {abonoReservaMonto.toFixed(2)}
              </Text>
            </Text>
                )}
            <Text style={{ fontSize: 11, color: themeColors.colors?.text?.secondary || '#6B7280' }}>
              Saldo: <Text style={{ fontWeight: '700' }}>
                    S/. {saldoReserva.toFixed(2)}
                  </Text>
                </Text>
              </View>
            )}
          </View>
          <View style={{ marginTop: 4, gap: 2 }}>
            <Text style={{ fontSize: 11, color: themeColors.colors?.text?.secondary || '#6B7280' }}>
              Atención: <Text style={{ fontWeight: '600', color: themeColors.colors?.text?.primary || '#111827' }}>
                {reservaEfectiva?.fechaReserva
                  ? moment(reservaEfectiva.fechaReserva).tz('America/Lima').format('DD/MM HH:mm')
                  : '—'}
              </Text>
            </Text>
            <Text style={{ fontSize: 11, color: themeColors.colors?.text?.secondary || '#6B7280' }}>
              Envío a KDS: <Text style={{ fontWeight: '600', color: themeColors.colors?.text?.primary || '#111827' }}>
                {reservaEfectiva?.fechaCocina
                  ? moment(reservaEfectiva.fechaCocina).tz('America/Lima').format('DD/MM HH:mm')
                  : '—'}
              </Text>
            </Text>
            {!!reservaEfectiva?.clienteTelefono && (
              <Text style={{ fontSize: 11, color: themeColors.colors?.text?.secondary || '#6B7280' }}>
                Teléfono: <Text style={{ fontWeight: '700', color: themeColors.colors?.text?.primary || '#111827' }}>
                  {reservaEfectiva.clienteTelefono}
                </Text>
              </Text>
            )}
          </View>
        </View>
      )}
      
      {/* Nombre de cliente en el plato */}
      <Modal visible={!!nombreLineaEdit} transparent animationType="fade" onRequestClose={() => setNombreLineaEdit(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#111827', borderRadius: 16, padding: 16 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', marginBottom: 8 }}>Nombre del cliente</Text>
            <TextInput
              value={nombreLineaTexto}
              onChangeText={setNombreLineaTexto}
              placeholder="Nombre en este plato"
              placeholderTextColor="#9CA3AF"
              style={{ backgroundColor: '#1F2937', color: '#fff', borderRadius: 10, minHeight: 48, paddingHorizontal: 12, fontSize: 16 }}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity onPress={() => setNombreLineaEdit(null)} style={{ flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#374151' }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Cerrar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={guardarNombreLinea} style={{ flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#6D28D9' }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Layout de dos columnas */}
      <View style={styles.twoColumnLayout}>
        {/* Columna Izquierda: Tabla de Platos (70%) */}
        <View style={styles.leftColumn}>
          {todosLosPlatos.length === 0 ? (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons 
                name="silverware-fork-knife" 
                size={48} 
                color={themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280'} 
              />
              <Text style={[styles.emptyText, { color: themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280' }]}>
                No hay platos en esta comanda
              </Text>
            </View>
          ) : (
            <>
              <FlatList
                data={todosLosPlatos}
                renderItem={renderFilaPlato}
                keyExtractor={keyExtractor}
                ItemSeparatorComponent={renderSeparador}
                refreshControl={
                  <RefreshControl refreshing={refreshing} onRefresh={refrescarComandas} />
                }
                style={styles.platosList}
                contentContainerStyle={styles.platosListContent}
                extraData={`${tickEntrega}-${platosSeleccionadosEntregar.length}`}
                removeClippedSubviews={false}
              />
              
              {/* Totales */}
              <View style={[
                styles.totalesContainer,
                {
                  backgroundColor: isDark ? '#FFFFFF' : (themeColors.colors?.card || themeColors.card || '#FFFFFF'), // Blanco en modo oscuro para que el texto negro se vea
                  borderColor: isDark ? '#E5E7EB' : (themeColors.colors?.border || themeColors.border || '#E5E7EB'),
                }
              ]}>
                <View style={[styles.totalRow]}>
                  <Text style={[
                    styles.totalLabel, 
                    { 
                      color: isDark ? '#000000' : (themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280')
                    }
                  ]}>
                    Subtotal:
                  </Text>
                  <Text style={[styles.totalValue, { color: '#059669' }]}>
                    {totales.simboloMoneda} {totales.subtotal}
                  </Text>
                </View>
                <View style={[styles.totalRow, { borderBottomWidth: 0 }]}>
                  <Text style={[
                    styles.totalLabel, 
                    { 
                      color: isDark ? '#000000' : (themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280')
                    }
                  ]}>
                    {totales.nombreImpuesto} ({totales.igvPorcentaje}%):
                  </Text>
                  <Text style={[styles.totalValue, { color: '#059669' }]}>
                    {totales.simboloMoneda} {totales.igv}
                  </Text>
                </View>
                <View style={[styles.totalRow, styles.totalRowFinal, { borderTopColor: isDark ? '#374151' : (themeColors.colors?.border || themeColors.border || '#E5E7EB') }]}>
                  <Text style={[styles.totalLabel, styles.totalLabelFinal, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
                    {desgloseReservaCuadro.mostrar ? 'Total cuenta:' : 'TOTAL:'}
                  </Text>
                  <Text style={[styles.totalValue, styles.totalValueFinal, { color: '#059669' }]}>
                    {totales.simboloMoneda} {totales.total}
                  </Text>
                </View>
                {desgloseReservaCuadro.mostrar && (
                  <>
                    <View style={[styles.totalRow, { borderBottomWidth: 0 }]}>
                      <Text style={[styles.totalLabel, { color: '#7C3AED', fontWeight: '700' }]}>
                        Adelanto{desgloseReservaCuadro.cobrado ? ' cobrado' : ''}:
                      </Text>
                      <Text style={[styles.totalValue, { color: '#7C3AED', fontWeight: '800' }]}>
                        − {totales.simboloMoneda} {desgloseReservaCuadro.adelanto.toFixed(2)}
                      </Text>
                    </View>
                    <View style={[styles.totalRow, styles.totalRowFinal, { borderTopColor: isDark ? '#374151' : (themeColors.colors?.border || themeColors.border || '#E5E7EB') }]}>
                      <Text style={[styles.totalLabel, styles.totalLabelFinal, { color: '#B45309' }]}>
                        Pendiente:
                      </Text>
                      <Text style={[styles.totalValue, styles.totalValueFinal, { color: '#B45309' }]}>
                        {totales.simboloMoneda} {desgloseReservaCuadro.pendiente.toFixed(2)}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </>
          )}
        </View>
        
        {/* Columna Derecha: Opciones (30%) */}
        <View style={[
          styles.rightColumn,
          {
            backgroundColor: themeColors.colors?.background || themeColors.background || '#F9FAFB',
            borderRightColor: themeColors.colors?.border || themeColors.border || '#E5E7EB',
          }
        ]}>
          <ScrollView style={styles.optionsScrollView}>
            {esPruebaDetalle && (
            <View style={styles.bannerPruebaDetalle}>
              <MaterialCommunityIcons name="flask" size={18} color="#FFFFFF" />
              <Text style={styles.bannerPruebaDetalleTexto}>PRUEBA — monto 0, sin cobro</Text>
            </View>
            )}
            {puedeEditar && (
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#3B82F6' },
              ]}
              onPress={handleEditarComanda}
            >
              <MaterialCommunityIcons name="pencil" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Editar Comanda</Text>
            </TouchableOpacity>
            )}
            
            {puedeEliminarPlatos && (
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#EF4444' },
              ]}
              onPress={handleEliminarPlatos}
            >
              <MaterialCommunityIcons name="delete" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Eliminar Platos</Text>
            </TouchableOpacity>
            )}
            
            {puedeEliminarComanda && (
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#EF4444' },
              ]}
              onPress={handleEliminarComanda}
            >
              <MaterialCommunityIcons name="delete-forever" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Eliminar Comanda</Text>
            </TouchableOpacity>
            )}
            
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#10B981' },
                !puedeNuevaComanda && styles.actionButtonDisabled
              ]}
              onPress={handleNuevaComanda}
              disabled={!puedeNuevaComanda}
            >
              <MaterialCommunityIcons name="plus-circle" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Añadir comanda</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#0D9488' },
              ]}
              onPress={handleNuevaComandaSinMesa}
            >
              <MaterialCommunityIcons name="plus-circle" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Nueva comanda</Text>
            </TouchableOpacity>

            {puedeExtraLlevar && !mesaEspecialDetalle && (
            <TouchableOpacity
              style={[
                styles.actionButton,
                { backgroundColor: '#8B5CF6' },
              ]}
              onPress={handleExtraLlevar}
            >
              <MaterialCommunityIcons name="bag-personal-plus" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Extra Llevar</Text>
            </TouchableOpacity>
            )}
            
            {mostrarBotonPagar && (
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: '#059669' },
                !puedePagarNormal && styles.actionButtonDisabled
              ]}
              onPress={handlePagar}
              disabled={!puedePagarNormal}
            >
              <MaterialCommunityIcons name="cash" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Pagar</Text>
              {(userInfo?.rol === 'cajero' || userInfo?.rol === 'admin') && (
                <Text style={{ color: '#fff', fontSize: 10, fontWeight: '600' }}>Cobro directo (caja)</Text>
              )}
            </TouchableOpacity>
            )}

            {mostrarLiberar && (
              <TouchableOpacity
                style={[
                  styles.actionButton,
                  { backgroundColor: puedeLiberarReserva || comandaYaPagada || puedeLiberarTrasPagoForzado ? '#7C3AED' : '#0EA5E9' },
                  (liberandoMesa || confirmandoEntrega) && styles.actionButtonDisabled,
                ]}
                onPress={() => {
                  if (puedeLiberarReserva) handleLiberarMesaReserva();
                  else if (comandaYaPagada || puedeLiberarTrasPagoForzado) handleLiberarMesaPagada();
                  else handleConfirmarEntrega();
                }}
                disabled={liberandoMesa || confirmandoEntrega}
              >
                <MaterialCommunityIcons name="table-furniture" size={20} color="#fff" />
                <Text style={styles.actionButtonText}>
                  {(liberandoMesa || confirmandoEntrega) ? 'Liberando…' : 'Liberar'}
                </Text>
              </TouchableOpacity>
            )}
            
            {/* 🔥 Botón Pago Adelantado (PPA) */}
            {mostrarBotonPagoAdelantado && (
              <TouchableOpacity
                style={[
                  styles.actionButton,
                  { backgroundColor: '#7C3AED' }, // Violeta para PPA
                  reglasPPA.pagoAdelantadoDisabled && styles.actionButtonDisabled
                ]}
                onPress={handlePagoAdelantado}
                disabled={reglasPPA.pagoAdelantadoDisabled}
              >
                <MaterialCommunityIcons name="wallet-outline" size={20} color="#fff" />
                <Text style={styles.actionButtonText}>Pago Adelantado</Text>
              </TouchableOpacity>
            )}
            
            {/* Botón Descuento — solo con permiso aplicar-descuentos (o admin/supervisor) */}
            {puedeAplicarDescuento && (
              <TouchableOpacity
                style={[
                  styles.actionButton, 
                  { backgroundColor: '#8B5CF6' },
                ]}
                onPress={handleAbrirDescuento}
              >
                <MaterialCommunityIcons name="percent" size={20} color="#fff" />
                <Text style={styles.actionButtonText}>Descuento</Text>
              </TouchableOpacity>
            )}
            
            {/* SALIO: Botón Entregar - Solo visible si hay platos en estado "salio" */}
            {puedeEntregar && (
              <TouchableOpacity
                style={[
                  styles.actionButton, 
                  { backgroundColor: platosSeleccionadosEntregar.length > 0 ? '#065F46' : '#9CA3AF' }, // Verde oscuro si hay selección
                  platosSeleccionadosEntregar.length === 0 && styles.actionButtonDisabled,
                ]}
                onPress={handleEntregarPlatos}
                disabled={platosSeleccionadosEntregar.length === 0}
              >
                <MaterialCommunityIcons name="check-circle" size={20} color="#fff" />
                <Text style={styles.actionButtonText}>
                  Entregar {platosSeleccionadosEntregar.length > 0 ? `(${platosSeleccionadosEntregar.length})` : ''}
                </Text>
              </TouchableOpacity>
            )}
            
            <TouchableOpacity
              style={[
                styles.actionButton, 
                { backgroundColor: themeColors.colors?.text?.secondary || '#6B7280' }
              ]}
              onPress={() => navigation.goBack()}
            >
              <MaterialCommunityIcons name="close" size={20} color="#fff" />
              <Text style={styles.actionButtonText}>Cancelar</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
      
      {/* Loading Overlay */}
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={themeColors.colors.primary} />
          <Text style={styles.loadingText}>Procesando...</Text>
        </View>
      )}

      {/* 🔥 PARA LLEVAR: Pantalla de carga al confirmar entrega */}
      {confirmandoEntrega && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#0EA5E9" />
          <Text style={styles.loadingText}>Confirmando entrega...</Text>
          <Text style={[styles.loadingText, { fontSize: 13, opacity: 0.8, marginTop: 4 }]}>
            Verificando el pedido y liberando la mesa
          </Text>
        </View>
      )}
      
      {/* Modal Eliminar Platos */}
      <Modal
        visible={modalEliminarVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setModalEliminarVisible(false)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.modalOverlay, {
          backgroundColor: isDark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(0, 0, 0, 0.5)',
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 12),
        }]}>
          <View style={[
            styles.modalContent, 
            { 
              backgroundColor: isDark ? '#000000' : (themeColors.colors?.surface || themeColors.colors?.card || themeColors.card || '#FFFFFF'), // Negro puro en modo oscuro
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: isDark ? 0.5 : 0.25,
              shadowRadius: 8,
              elevation: 10,
            }
          ]}>
            <Text style={[styles.modalTitle, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
              Eliminar Platos
            </Text>
            <Text style={[styles.modalSubtitle, { color: isDark ? '#D1D5DB' : (themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280') }]}>
              Selecciona los platos a eliminar:
            </Text>
            
            <ScrollView style={styles.modalPlatosList}>
              {platosParaEliminar.map((plato, index) => {
                // Usar _id como identificador único principal
                const platoKey = plato._id || `${plato.platoId}-${plato.index}`;
                const seleccionado = platosSeleccionadosEliminar.some(p => {
                  const pKey = p._id || `${p.platoId}-${p.index}`;
                  return pKey === platoKey && p.comandaId === plato.comandaId;
                });
                const estilos = obtenerEstilosPorEstado(estadoVisualPlatoDetalle(plato));
                
                return (
                    <TouchableOpacity
                      key={plato._id || `${plato.comandaId}-${plato.platoId}-${index}`}
                      style={[
                        styles.modalPlatoItem,
                        {
                          // Fondo SATURADO directo según estado
                          backgroundColor: isDark
                            ? (plato.estado === 'pedido' 
                                ? '#1E40AF' // Azul saturado
                                : plato.estado === 'recoger'
                                ? '#D97706' // Naranja saturado
                                : plato.estado === 'entregado'
                                ? '#047857' // Verde saturado
                                : '#4B5563') // Gris para otros estados
                            : estilos.fondo, // En modo claro usar color pastel
                          borderColor: seleccionado ? '#EF4444' : (isDark 
                            ? (plato.estado === 'pedido' ? '#3B82F6' : 
                               plato.estado === 'recoger' ? '#F59E0B' : 
                               plato.estado === 'entregado' ? '#10B981' : '#6B7280')
                            : estilos.borde),
                          borderWidth: seleccionado ? 2 : 1,
                        },
                        seleccionado && {
                          backgroundColor: isDark 
                            ? 'rgba(239, 68, 68, 0.3)' // Rojo con opacity para selección
                            : '#FEF2F2',
                        }
                      ]}
                      onPress={() => toggleSeleccionarPlatoEliminar(plato)}
                    >
                    <MaterialCommunityIcons
                      name={seleccionado ? 'checkbox-marked' : 'checkbox-blank-outline'}
                      size={24}
                      color={seleccionado 
                        ? '#EF4444' // Rojo intenso en ambos modos
                        : (themeColors.colors?.border || themeColors.border || '#9CA3AF')
                      }
                    />
                    <View style={styles.modalPlatoInfo}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Text style={[
                          styles.modalPlatoNombre, 
                          { 
                            color: isDark ? '#FFFFFF' : estilos.textColor || '#1F2937', // Blanco en modo oscuro
                            flex: 1,
                          }
                        ]}>
                          {plato.plato.nombre}
                        </Text>
                        {esLlevarColor(plato.tipoServicio) && (
                          <View style={styles.paraLlevarBadge}>
                            <Text style={styles.paraLlevarBadgeText}>
                              {plato.tipoServicio === 'extra_llevar' ? 'Extra llevar' : '🥡 Para llevar'}
                            </Text>
                          </View>
                        )}
                        <View style={[
                          styles.badgeEstado,
                          {
                            backgroundColor: isDark
                              ? (plato.estado === 'pedido' ? '#60A5FA' :
                                 plato.estado === 'recoger' ? '#FBBF24' :
                                 plato.estado === 'entregado' ? '#34D399' :
                                 '#9CA3AF')
                              : estilos.badgeFondo,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 8,
                          }
                        ]}>
                          <Text style={[
                            styles.badgeEstadoText,
                            { 
                              color: isDark
                                ? (plato.estado === 'pedido' ? '#1E3A8A' :
                                   plato.estado === 'recoger' ? '#78350F' :
                                   plato.estado === 'entregado' ? '#064E3B' :
                                   '#1F2937')
                                : estilos.badgeTexto
                            }
                          ]}>
                            {estilos.textoEstado}
                          </Text>
                        </View>
                      </View>
                      {/* Mostrar complementos si existen */}
                      {plato.complementosSeleccionados && plato.complementosSeleccionados.length > 0 && (
                        <View style={{ marginTop: 2 }}>
                          {plato.complementosSeleccionados.filter((comp) => !esSeleccionVariantePlato(comp, plato)).map((comp, ci) => {
                            // v2.0: Mostrar cantidad si es mayor a 1
                            const cantidadComp = cantidadGuarnicionEfectiva(comp, plato);
                            const opcionTexto = textoOpcionComplemento(comp);
                            
                            return (
                              <Text
                                key={ci}
                                style={{
                                  fontSize: 11,
                                  color: isDark ? '#D1D5DB' : '#6B7280',
                                  fontStyle: 'italic',
                                  lineHeight: 16,
                                }}
                              >
                                · {opcionTexto} x{cantidadComp}
                              </Text>
                            );
                          })}
                        </View>
                      )}
                      {/* Mostrar nota especial si existe */}
                      {plato.notaEspecial && plato.notaEspecial.trim().length > 0 && (
                        <Text style={{
                          fontSize: 11,
                          color: isDark ? '#FCD34D' : '#D97706',
                          fontStyle: 'italic',
                          marginTop: 2,
                        }}>
                          📝 {plato.notaEspecial}
                        </Text>
                      )}
                      <Text style={[
                        styles.modalPlatoCantidad, 
                        { 
                          color: '#059669', // Verde intenso en ambos modos
                          marginTop: 4,
                        }
                      ]}>
                        x{plato.cantidad} - S/. {(plato.precio * plato.cantidad).toFixed(2)}
                      </Text>
                      {plato.estado === 'recoger' && (
                        <View style={{
                          marginTop: 6,
                          padding: 8,
                          borderRadius: 6,
                          backgroundColor: isDark ? 'rgba(251, 146, 60, 0.15)' : '#FEF3C7',
                          borderWidth: 1,
                          borderColor: isDark ? '#FB923C' : '#F59E0B',
                        }}>
                          <Text style={[
                            styles.modalPlatoAdvertencia, 
                            { 
                              color: isDark ? '#FED7AA' : '#92400E',
                              fontSize: 12,
                            }
                          ]}>
                            ⚠️ Plato preparado
                          </Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            
            <TextInput
              style={[
                {
                  borderWidth: 1,
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 14,
                  textAlignVertical: 'top',
                  marginBottom: 16,
                  minHeight: 80,
                  backgroundColor: isDark ? '#000000' : '#FFFFFF', // Negro puro en modo oscuro
                  borderColor: isDark ? '#4B5563' : '#D1D5DB', // Gris medio en modo oscuro para visibilidad
                  color: isDark ? '#FFFFFF' : '#111827', // Blanco en modo oscuro, gris muy oscuro en claro
                }
              ]}
              placeholder="Ej: Cliente cambió de opinión, error en el pedido, plato no disponible..."
              placeholderTextColor={isDark ? '#9CA3AF' : '#6B7280'} // Gris medio claro en oscuro, gris medio en claro
              value={motivoEliminacion}
              onChangeText={setMotivoEliminacion}
              multiline
              numberOfLines={3}
            />
            <Text style={{ fontSize: 12, marginBottom: 12, color: isDark ? '#9CA3AF' : '#6B7280' }}>
              Motivo obligatorio (mínimo 2 caracteres)
            </Text>
            
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalButton, 
                  styles.modalButtonCancel,
                  {
                    backgroundColor: isDark ? '#4B5563' : '#E5E7EB',
                  }
                ]}
                onPress={() => {
                  setModalEliminarVisible(false);
                  setMotivoEliminacion('');
                  setPlatosSeleccionadosEliminar([]);
                }}
              >
                <Text style={[
                  styles.modalButtonText,
                  { color: isDark ? '#F9FAFB' : '#374151' }
                ]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.modalButton, 
                  styles.modalButtonConfirm,
                  {
                    backgroundColor: '#EF4444',
                    opacity: motivoEliminacion.trim().length < 2 || platosSeleccionadosEliminar.length === 0 ? 0.5 : 1,
                  }
                ]}
                onPress={confirmarEliminacionPlatos}
                disabled={motivoEliminacion.trim().length < 2 || platosSeleccionadosEliminar.length === 0}
              >
                <Text style={[styles.modalButtonText, styles.modalButtonTextConfirm, { color: '#FFFFFF' }]}>
                  Eliminar ({platosSeleccionadosEliminar.length})
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
      </Modal>
      
      {/* Modal Editar Comanda */}
      <Modal
        visible={modalEditarVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => {
          setModalEditarVisible(false);
          setMenuEditarVisible(false);
          setComandaEditando(null);
          setTipoPlatoFiltro(null);
          setEligiendoTipoMenu(false);
          setSearchPlato('');
          setCategoriaFiltro(null);
        }}
      >
        <View style={[styles.modalOverlay, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(0, 0, 0, 0.5)', ...(keyboardInset > 0 ? { paddingBottom: keyboardInset } : null) }]}>
          <View style={[
            styles.modalContentEditar, 
            { 
              backgroundColor: isDark ? '#000000' : (themeColors.colors?.surface || themeColors.colors?.card || themeColors.card || '#FFFFFF'), // Negro puro en modo oscuro
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: isDark ? 0.5 : 0.25,
              shadowRadius: 8,
              elevation: 10,
            }
          ]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937'), flex: 1 }]}>
                Editar Comanda #{numeroComandaVisible(comandaEditando) || 'N/A'}
              </Text>
              <TouchableOpacity onPress={() => {
                setModalEditarVisible(false);
                setMenuEditarVisible(false);
                setComandaEditando(null);
                setTipoPlatoFiltro(null);
                setEligiendoTipoMenu(false);
                setSearchPlato('');
                setCategoriaFiltro(null);
              }}>
                <MaterialCommunityIcons name="close" size={24} color={isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937')} />
              </TouchableOpacity>
            </View>

            <>
            
            {/* Leyenda de colores */}
            <View style={[
              styles.leyendaColores,
              {
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : 'rgba(59, 130, 246, 0.1)',
              }
            ]}>
              <Text style={[styles.leyendaText, { color: isDark ? '#D1D5DB' : (themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280') }]}>
                🔵 Celeste: Pedido | 🟡 Amarillo: Recoger | 🟢 Verde: Salió (entregar) | 🟩 Verde oscuro: Entregado
              </Text>
            </View>
            
            <ScrollView style={styles.modalScrollView} keyboardShouldPersistTaps="handled">
              <View style={styles.editSection}>
                <Text style={[styles.editLabel, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
                  Mesa: {mesa?.nombreCombinado || `M${mesa?.nummesa}` || 'N/A'}
                </Text>
              </View>
              
              {/* Platos Editables */}
              {platosEditables.length > 0 && (
                <View style={styles.editSection}>
                  <Text style={[styles.editLabel, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
                    Platos Editables:
                  </Text>
                  {platosEditados.map((plato, index) => {
                    // Verificar si este plato es editable
                    const esEditable = platosEditables.some(e => {
                      const ePlatoId = e.plato?.toString() || e.platoId?.toString();
                      const pPlatoId = plato.plato?.toString() || plato.platoId?.toString();
                      return ePlatoId === pPlatoId;
                    });
                    
                    if (!esEditable) return null;
                    
                    // Obtener colores según estado
                    const coloresEstado = obtenerColoresEstadoAdaptados(plato.estado || 'pedido', isDark, true);
                    
                    return (
                      <View 
                        key={index} 
                        style={[
                          styles.platoEditItem,
                          {
                            // Fondo SATURADO directo (sin overlay, sin opacity)
                            backgroundColor: coloresEstado.backgroundColor,
                            borderLeftWidth: 4,
                            borderLeftColor: coloresEstado.borderColor,
                            borderColor: coloresEstado.borderColor,
                            opacity: coloresEstado.opacity || 1, // Solo para no editables
                          }
                        ]}
                      >
                        <View style={styles.platoEditInfo}>
                          <View style={styles.platoEditNombreContainer}>
                            <Text style={[
                              styles.platoEditNombre, 
                              { 
                                color: coloresEstado.textColor
                              }
                            ]}>
                              {plato.nombre}
                            </Text>
                            {esLlevarColor(plato.tipoServicio) && (
                              <View style={styles.paraLlevarBadge}>
                                <Text style={styles.paraLlevarBadgeText}>
                                  {plato.tipoServicio === 'extra_llevar' ? 'Extra llevar' : '🥡 Para llevar'}
                                </Text>
                              </View>
                            )}
                            {/* Mostrar complementos si existen */}
                            {plato.complementosSeleccionados && plato.complementosSeleccionados.length > 0 && (
                              <View style={{ marginTop: 2 }}>
                                {plato.complementosSeleccionados.filter((comp) => !esSeleccionVariantePlato(comp, plato)).map((comp, ci) => {
                                  // v2.0: Mostrar cantidad si es mayor a 1
                                  const cantidadComp = cantidadGuarnicionEfectiva(comp, plato);
                                  const opcionTexto = textoOpcionComplemento(comp);
                                  
                                  return (
                                    <Text
                                      key={ci}
                                      style={{
                                        fontSize: 11,
                                        color: coloresEstado.textColor,
                                        fontStyle: 'italic',
                                        lineHeight: 16,
                                        opacity: 0.8,
                                      }}
                                    >
                                      · {opcionTexto} x{cantidadComp}
                                    </Text>
                                  );
                                })}
                              </View>
                            )}
                            {/* Mostrar nota especial si existe */}
                            {plato.notaEspecial && plato.notaEspecial.trim().length > 0 && (
                              <Text style={{
                                fontSize: 11,
                                color: coloresEstado.textColor,
                                fontStyle: 'italic',
                                marginTop: 2,
                                opacity: 0.7,
                              }}>
                                📝 {plato.notaEspecial}
                              </Text>
                            )}
                            <View style={[styles.badgeEstado, { backgroundColor: coloresEstado.badgeColor }]}>
                              <Text style={[styles.badgeEstadoText, { color: coloresEstado.badgeTextColor }]}>
                                {coloresEstado.textoEstado}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.platoEditPrecio, { color: coloresEstado.priceColor }]}>
                            S/. {((plato.precio || 0) * (plato.cantidad || 1)).toFixed(2)}
                          </Text>
                        </View>
                        <View style={styles.platoEditActions}>
                          {platoEditableEnOrdenes(plato, platos) && (
                            <TouchableOpacity
                              onPress={() => handleEditarGuarnicionesLinea(plato)}
                              accessibilityLabel="Editar guarniciones o variaciones"
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                              <MaterialCommunityIcons
                                name="pencil-outline"
                                size={20}
                                color={isDark ? '#F9FAFB' : '#C41E3A'}
                              />
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            style={[
                              styles.cantidadButton, 
                              { 
                                backgroundColor: isDark ? '#4B5563' : '#E5E7EB'
                              }
                            ]}
                            onPress={() => handleCambiarCantidad(index, -1)}
                          >
                            <Text style={[
                              styles.cantidadButtonText, 
                              { 
                                color: isDark ? '#F9FAFB' : '#374151'
                              }
                            ]}>-</Text>
                          </TouchableOpacity>
                          <Text style={[
                            styles.cantidadText, 
                            { 
                              color: coloresEstado.textColor // Color específico del estado
                            }
                          ]}>
                            {plato.cantidad || 1}
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.cantidadButton, 
                              { 
                                backgroundColor: isDark ? '#4B5563' : '#E5E7EB'
                              }
                            ]}
                            onPress={() => handleIncrementarPlatoEditado(plato, index)}
                          >
                            <Text style={[
                              styles.cantidadButtonText, 
                              { 
                                color: isDark ? '#F9FAFB' : '#374151'
                              }
                            ]}>+</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
              
              {/* Platos No Editables */}
              {platosNoEditables.length > 0 && (
                <View style={styles.editSection}>
                  <Text style={[styles.editLabel, styles.editLabelNoEditable, { color: '#10B981' }]}>
                    ✓ Platos entregados (no editables):
                  </Text>
                  {platosNoEditables.map((plato, index) => {
                    // Obtener colores según estado (no editable)
                    const coloresEstado = obtenerColoresEstadoAdaptados(plato.estado || 'entregado', isDark, false);
                    
                    return (
                      <View 
                        key={index} 
                        style={[
                          styles.platoEditItem, 
                          styles.platoEditItemNoEditable,
                          {
                            // Fondo SATURADO directo (sin overlay)
                            backgroundColor: coloresEstado.backgroundColor,
                            borderLeftWidth: 4,
                            borderLeftColor: coloresEstado.borderColor,
                            borderColor: coloresEstado.borderColor,
                            opacity: coloresEstado.opacity || 0.6, // Opacity global para no editables
                          }
                        ]}
                      >
                        <View style={styles.platoEditInfo}>
                          <View style={styles.platoEditNombreContainer}>
                            <Text style={[
                              styles.platoEditNombre, 
                              styles.platoEditNombreNoEditable, 
                              { 
                                color: coloresEstado.textColor // Color específico del estado
                              }
                            ]}>
                              {plato.nombre}
                            </Text>
                            {esLlevarColor(plato.tipoServicio) && (
                              <View style={styles.paraLlevarBadge}>
                                <Text style={styles.paraLlevarBadgeText}>
                                  {plato.tipoServicio === 'extra_llevar' ? 'Extra llevar' : '🥡 Para llevar'}
                                </Text>
                              </View>
                            )}
                            <View style={[styles.badgeEstado, { backgroundColor: coloresEstado.badgeColor }]}>
                              <Text style={[styles.badgeEstadoText, { color: coloresEstado.badgeTextColor }]}>
                                {coloresEstado.textoEstado}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.platoEditPrecio, { color: coloresEstado.priceColor }]}>
                            S/. {((plato.precio || 0) * (plato.cantidad || 1)).toFixed(2)}
                          </Text>
                        </View>
                        <MaterialCommunityIcons 
                          name="lock" 
                          size={20} 
                          color={coloresEstado.textColor} 
                        />
                      </View>
                    );
                  })}
                </View>
              )}
              
              {/* Agregar Platos */}
              <View style={styles.editSection}>
                <TouchableOpacity
                  style={styles.addPlatoButton}
                  onPress={async () => {
                    await obtenerPlatos();
                    const autoSlug = await resolverSlugMenuPorHora(refreshTiposPlato, tiposPlatoCatalogo);
                    setTipoPlatoFiltro(autoSlug || null);
                    setSearchPlato('');
                    setCategoriaFiltro(null);
                    setTipoServicioModal(esSeleccionSinMesa(mesa) ? 'para_llevar' : 'mesa');
                    setMenuEditarVisible(true);
                  }}
                >
                  <MaterialCommunityIcons name="plus-circle" size={20} color="#fff" />
                  <Text style={styles.addPlatoButtonText}> Agregar Plato</Text>
                </TouchableOpacity>
              </View>
              
              <View style={styles.editSection}>
                <Text style={[styles.editLabel, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
                  Observaciones:
                </Text>
                <TextInput
                  style={[
                    {
                      padding: 12,
                      borderRadius: 8,
                      borderWidth: 1,
                      fontSize: 14,
                      minHeight: 80,
                      textAlignVertical: 'top',
                      backgroundColor: isDark ? '#000000' : '#FFFFFF', // Negro puro en modo oscuro
                      borderColor: isDark ? '#4B5563' : '#D1D5DB', // Gris medio en modo oscuro para visibilidad
                      color: isDark ? '#FFFFFF' : '#111827', // Blanco en modo oscuro, gris muy oscuro en claro
                    }
                  ]}
                  placeholder="Sin observaciones..."
                  placeholderTextColor={isDark ? '#9CA3AF' : '#6B7280'} // Gris medio claro en oscuro, gris medio en claro
                  value={observacionesEditadas}
                  onChangeText={setObservacionesEditadas}
                  multiline
                  numberOfLines={3}
                />
              </View>
              
              <View style={styles.editSection}>
                <Text style={[styles.totalText, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
                  TOTAL: S/. {calcularTotalEdicion().toFixed(2)}
                </Text>
              </View>
            </ScrollView>
            
            <View style={[
              styles.modalButtons,
              {
                borderTopColor: themeColors.colors?.border || themeColors.border || '#E5E7EB',
              }
            ]}>
              <TouchableOpacity
                style={[
                  styles.saveButton,
                  {
                    backgroundColor: '#059669', // Verde intenso en ambos modos
                  }
                ]}
                onPress={handleGuardarEdicion}
              >
                <MaterialCommunityIcons name="content-save" size={20} color="#FFFFFF" />
                <Text style={[styles.saveButtonText, { color: '#FFFFFF', marginLeft: 8 }]}>Guardar Cambios</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.cancelButton,
                  {
                    backgroundColor: isDark ? '#4B5563' : '#E5E7EB',
                  }
                ]}
                onPress={() => {
                  setModalEditarVisible(false);
                  setMenuEditarVisible(false);
                  setComandaEditando(null);
                  setTipoPlatoFiltro(null);
                  setEligiendoTipoMenu(false);
                  setSearchPlato('');
                  setCategoriaFiltro(null);
                  setPlatosEditados([]);
                  setObservacionesEditadas('');
                }}
              >
                <Text style={[
                  styles.cancelButtonText,
                  { color: isDark ? '#F9FAFB' : '#1F2937' }
                ]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </View>
            </>
          </View>
        </View>
      </Modal>

      <MenuPlatosSheet
        visible={menuEditarVisible}
        onClose={() => {
          setMenuEditarVisible(false);
          setSearchPlato('');
        }}
        tiposPlatoCatalogo={tiposPlatoCatalogo}
        tipoPlatoFiltro={tipoPlatoFiltro}
        onSelectTipo={setTipoPlatoFiltro}
        onClearTipo={() => {
          setTipoPlatoFiltro(null);
          setCategoriaFiltro(null);
          setSearchPlato('');
        }}
        labelForTipo={labelForTipo}
        tipoServicioModal={tipoServicioModal}
        onTipoServicioChange={(v) => {
          if (esSeleccionSinMesa(mesa)) return;
          setTipoServicioModal(v);
        }}
        tipoServicioFijo={esSeleccionSinMesa(mesa)}
        ocultarParaLlevar={ocultarParaLlevar || mesaEspecialDetalle}
        searchPlato={searchPlato}
        onSearchChange={handleSearchChangeEdicion}
        onSearchFocus={() => {}}
        onClearSearch={handleClearSearchEdicion}
        categorias={categorias}
        categoriasInfo={categoriasInfo}
        categoriaFiltro={categoriaFiltro}
        onSelectCategoria={handleSelectCategoriaEdicion}
        platosFiltrados={platosFiltrados}
        selectedPlatos={platosEditadosParaMenu}
        cantidades={cantidadesEditadas}
        onDecrementPlato={handleDecrementPlatoFromBuscador}
        onAddPlato={handleAgregarPlato}
        onPressG={(p) => abrirFocoDesdeBuscador(p, 'guarniciones')}
        onPressV={(p) => abrirFocoDesdeBuscador(p, 'anexarNombre')}
        favoritoIds={favoritoIds}
        onToggleFavorito={toggleFavoritoEdicion}
        numeroMesa={
          esSeleccionSinMesa(mesa)
            ? 'Sin mesa'
            : (mesa?.nombreCombinado || (mesa?.nummesa != null ? `Mesa ${mesa.nummesa}` : null))
        }
        cartaLoaded={cartaLoaded}
        cartaRefreshing={cartaRefreshing}
        cartaError={cartaError}
      />
      
      {/* Modal Eliminar Comanda */}
      <Modal
        visible={modalEliminarComandaVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setModalEliminarComandaVisible(false)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.modalOverlay, {
          backgroundColor: isDark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(0, 0, 0, 0.5)',
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 12),
        }]}>
          <View style={[
            styles.modalContent, 
            { 
              backgroundColor: isDark ? '#000000' : (themeColors.colors?.surface || themeColors.colors?.card || themeColors.card || '#FFFFFF'), // Negro puro en modo oscuro
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: isDark ? 0.5 : 0.25,
              shadowRadius: 8,
              elevation: 10,
            }
          ]}>
            <Text style={[styles.modalTitle, { color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937') }]}>
              Eliminar Comanda
            </Text>
            <Text style={[
              styles.modalSubtitle, 
              { 
                color: isDark ? '#FCA5A5' : '#DC2626',
                fontWeight: '500',
                marginBottom: 16,
              }
            ]}>
              Esta acción eliminará la comanda #{numeroComandaVisible(comandaPrincipal) || 'N/A'} permanentemente.
            </Text>
            
            {/* Advertencia si hay platos en recoger */}
            {hayPlatosEnRecogerComanda && (
              <View style={{
                padding: 12,
                borderRadius: 8,
                marginBottom: 16,
                backgroundColor: isDark ? 'rgba(251, 146, 60, 0.15)' : '#FEF3C7',
                borderWidth: 1,
                borderColor: isDark ? '#FB923C' : '#F59E0B',
              }}>
                <Text style={{
                  color: isDark ? '#FED7AA' : '#92400E',
                  fontSize: 14,
                  fontWeight: '600',
                }}>
                  ⚠️ Algunos platos ya están preparados en cocina y se desperdiciarán
                </Text>
              </View>
            )}
            
            {/* Lista de platos a eliminar */}
            {platosEliminablesComanda.length > 0 && (
              <View style={{ marginBottom: 16 }}>
                <Text style={[
                  styles.editLabel,
                  { 
                    color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937'),
                    marginBottom: 12,
                  }
                ]}>
                  ⚠️ Platos a eliminar:
                </Text>
                <ScrollView style={{ maxHeight: 200, marginBottom: 12 }}>
                  {platosEliminablesComanda.map((plato, index) => {
                    const estilos = obtenerEstilosPorEstado(estadoVisualPlatoDetalle(plato));
                    return (
                      <View
                        key={`${plato.comandaId}-${plato.platoId}-${index}`}
                        style={[
                          styles.modalPlatoItem,
                          {
                            // Fondo SATURADO directo según estado
                            backgroundColor: isDark
                              ? (plato.estado === 'pedido' 
                                  ? '#1E40AF' // Azul saturado
                                  : plato.estado === 'recoger'
                                  ? '#D97706' // Naranja saturado
                                  : plato.estado === 'entregado'
                                  ? '#047857' // Verde saturado
                                  : '#4B5563') // Gris para otros estados
                              : estilos.fondo, // En modo claro usar color pastel
                            borderColor: isDark
                              ? (plato.estado === 'pedido' ? '#3B82F6' : 
                                 plato.estado === 'recoger' ? '#F59E0B' : 
                                 plato.estado === 'entregado' ? '#10B981' : '#6B7280')
                              : estilos.borde,
                            borderWidth: 1,
                            marginBottom: 8,
                          }
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, flexWrap: 'wrap' }}>
                            <Text style={[
                              styles.modalPlatoNombre,
                              { 
                                color: isDark ? '#FFFFFF' : estilos.textColor || '#1F2937', // Blanco en modo oscuro
                                flex: 1,
                              }
                            ]}>
                              {plato.plato?.nombre || 'Plato desconocido'}
                            </Text>
                            {esLlevarColor(plato.tipoServicio) && (
                              <View style={styles.paraLlevarBadge}>
                                <Text style={styles.paraLlevarBadgeText}>
                                  {plato.tipoServicio === 'extra_llevar' ? 'Extra llevar' : '🥡 Para llevar'}
                                </Text>
                              </View>
                            )}
                            <View style={[
                              styles.badgeEstado,
                              {
                                backgroundColor: isDark
                                  ? (plato.estado === 'pedido' ? '#60A5FA' :
                                     plato.estado === 'recoger' ? '#FBBF24' :
                                     plato.estado === 'entregado' ? '#34D399' :
                                     '#9CA3AF')
                                  : estilos.badgeFondo,
                                paddingHorizontal: 6,
                                paddingVertical: 2,
                                borderRadius: 8,
                                marginLeft: 8,
                              }
                            ]}>
                              <Text style={[
                                styles.badgeEstadoText,
                                { 
                                  color: isDark
                                    ? (plato.estado === 'pedido' ? '#1E3A8A' :
                                       plato.estado === 'recoger' ? '#78350F' :
                                       plato.estado === 'entregado' ? '#064E3B' :
                                       '#1F2937')
                                    : estilos.badgeTexto
                                }
                              ]}>
                                {estilos.textoEstado}
                              </Text>
                            </View>
                          </View>
                          {/* Mostrar complementos si existen */}
                          {plato.complementosSeleccionados && plato.complementosSeleccionados.length > 0 && (
                            <View style={{ marginTop: 2 }}>
                              {plato.complementosSeleccionados.filter((comp) => !esSeleccionVariantePlato(comp, plato)).map((comp, ci) => {
                                // v2.0: Mostrar cantidad si es mayor a 1
                                const cantidadComp = cantidadGuarnicionEfectiva(comp, plato);
                                const opcionTexto = textoOpcionComplemento(comp);
                                
                                return (
                                  <Text
                                    key={ci}
                                    style={{
                                      fontSize: 11,
                                      color: isDark ? '#D1D5DB' : '#6B7280',
                                      fontStyle: 'italic',
                                      lineHeight: 16,
                                    }}
                                  >
                                    · {opcionTexto} x{cantidadComp}
                                  </Text>
                                );
                              })}
                            </View>
                          )}
                          {/* Mostrar nota especial si existe */}
                          {plato.notaEspecial && plato.notaEspecial.trim().length > 0 && (
                            <Text style={{
                              fontSize: 11,
                              color: isDark ? '#FCD34D' : '#D97706',
                              fontStyle: 'italic',
                              marginTop: 2,
                            }}>
                              📝 {plato.notaEspecial}
                            </Text>
                          )}
                          <Text style={[
                            styles.modalPlatoCantidad,
                            { 
                              color: '#059669', // Verde intenso en ambos modos
                              marginTop: 4,
                            }
                          ]}>
                            x{plato.cantidad} - S/. {(plato.precio * plato.cantidad).toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
                
                {/* Totales */}
                <View style={{
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderTopColor: themeColors.colors?.border || themeColors.border || '#E5E7EB',
                  marginTop: 8,
                }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={{
                      color: isDark ? '#D1D5DB' : (themeColors.colors?.text?.secondary || themeColors.text?.secondary || '#6B7280'),
                      fontSize: 14,
                    }}>
                      Subtotal:
                    </Text>
                    <Text style={{
                      color: isDark ? '#FCA5A5' : '#DC2626',
                      fontSize: 14,
                      fontWeight: '600',
                    }}>
                      S/. {platosEliminablesComanda.reduce((sum, p) => sum + (p.precio * p.cantidad), 0).toFixed(2)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{
                      color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937'),
                      fontSize: 16,
                      fontWeight: 'bold',
                    }}>
                      TOTAL GENERAL:
                    </Text>
                    <Text style={{
                      color: isDark ? '#FCA5A5' : '#DC2626',
                      fontSize: 16,
                      fontWeight: 'bold',
                    }}>
                      S/. {platosEliminablesComanda.reduce((sum, p) => sum + (p.precio * p.cantidad), 0).toFixed(2)}
                    </Text>
                  </View>
                </View>
              </View>
            )}
            
            <Text style={[
              styles.editLabel,
              { 
                color: isDark ? '#FFFFFF' : (themeColors.colors?.text?.primary || themeColors.text?.primary || '#1F2937'),
                marginBottom: 8,
                fontSize: 14,
              }
            ]}>
              Motivo de eliminación de todas las comandas: *
            </Text>
            <TextInput
              style={[
                {
                  borderWidth: 1,
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 14,
                  textAlignVertical: 'top',
                  marginBottom: 16,
                  minHeight: 80,
                  backgroundColor: isDark ? '#000000' : '#FFFFFF', // Negro puro en modo oscuro
                  borderColor: isDark ? '#4B5563' : '#D1D5DB', // Gris medio en modo oscuro para visibilidad
                  color: isDark ? '#FFFFFF' : '#111827', // Blanco en modo oscuro, gris muy oscuro en claro
                }
              ]}
              placeholder="Ej: Cliente canceló todo el pedido, error en todas las comandas, cambio de mesa..."
              placeholderTextColor={isDark ? '#9CA3AF' : '#6B7280'} // Gris medio claro en oscuro, gris medio en claro
              value={motivoEliminacionComanda}
              onChangeText={setMotivoEliminacionComanda}
              multiline
              numberOfLines={3}
            />
            
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalButton, 
                  styles.modalButtonCancel,
                  {
                    backgroundColor: isDark ? '#4B5563' : '#E5E7EB',
                  }
                ]}
                onPress={() => {
                  setModalEliminarComandaVisible(false);
                  setMotivoEliminacionComanda('');
                  setPlatosEliminablesComanda([]);
                  setHayPlatosEnRecogerComanda(false);
                }}
              >
                <Text style={[
                  styles.modalButtonText,
                  { color: isDark ? '#F9FAFB' : '#374151' }
                ]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.modalButton, 
                  styles.modalButtonConfirm,
                  {
                    backgroundColor: '#EF4444', // Rojo intenso en ambos modos
                  }
                ]}
                onPress={confirmarEliminacionComanda}
              >
                <Text style={[styles.modalButtonText, styles.modalButtonTextConfirm, { color: '#FFFFFF' }]}>
                  Eliminar Comanda
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
      </Modal>
      
      {/* Modal de Descuento — permiso aplicar-descuentos; monto S/. o 100% (igual que comandas.html) */}
      <Modal
        visible={modalDescuentoVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalDescuentoVisible(false)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.modalOverlayCenter, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={[styles.modalContainer, { backgroundColor: themeColors.colors?.surface || '#fff' }]}>
            <View style={[styles.modalHeaderDescuento, { backgroundColor: '#8B5CF6' }]}>
              <MaterialCommunityIcons name="percent" size={24} color="#fff" />
              <Text style={styles.modalTitleDescuento}>Aplicar Descuento</Text>
            </View>
            
            <ScrollView style={styles.modalContentDescuento} contentContainerStyle={{ paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
              <View style={[styles.infoBox, { backgroundColor: themeColors.colors?.background || '#f3f4f6' }]}>
                <Text style={[styles.infoText, { color: themeColors.colors?.text?.secondary || '#6B7280' }]}>
                  {esGrupoDescuento
                    ? `Grupo · ${comandas.length} comandas`
                    : `Comanda #${numeroComandaVisible(comandas[0]) || 'N/A'}`}
                </Text>
                <Text style={[styles.infoTextBold, { color: themeColors.colors?.text?.primary || '#111827' }]}>
                  Total: S/. {brutoDescuento.toFixed(2)}
                </Text>
              </View>
              
              {hayDescuentoActual && (
                <View style={[styles.currentDiscount, { backgroundColor: '#ECFDF5', marginBottom: 12, flexDirection: 'column', alignItems: 'stretch' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <MaterialCommunityIcons name="tag" size={16} color="#059669" />
                    <Text style={[styles.currentDiscountText, { color: '#047857' }]}>
                      Aplicado: -S/. {montoDescuentoActualGrupo.toFixed(2)}
                      {comandas.find((c) => c.motivoDescuento)?.motivoDescuento
                        ? ` · ${comandas.find((c) => c.motivoDescuento)?.motivoDescuento}`
                        : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={{ marginTop: 8, paddingVertical: 8, borderRadius: 8, backgroundColor: '#FEE2E2', alignItems: 'center' }}
                    onPress={handleQuitarDescuento}
                    disabled={aplicandoDescuento}
                  >
                    <Text style={{ color: '#B91C1C', fontWeight: '700', fontSize: 13 }}>Quitar descuento</Text>
                  </TouchableOpacity>
                </View>
              )}

              <Text style={[styles.labelText, { color: themeColors.colors?.text?.primary || '#111827' }]}>
                Monto a descontar (S/.)
              </Text>
              <View style={styles.descuentoMontoRow}>
                <TextInput
                  style={[styles.descuentoMontoInput, {
                    backgroundColor: themeColors.colors?.background || '#f3f4f6',
                    borderColor: themeColors.colors?.border || '#D1D5DB',
                    color: themeColors.colors?.text?.primary || '#111827',
                  }]}
                  placeholder="0.00"
                  placeholderTextColor={themeColors.colors?.text?.muted || '#9CA3AF'}
                  value={descuentoMontoInput}
                  onChangeText={setDescuentoMontoInput}
                  keyboardType="decimal-pad"
                />
                  <TouchableOpacity
                    style={[
                    styles.descuentoBtn100,
                    !(brutoDescuento > 0) && styles.buttonDisabled,
                    !motivoDescuentoOk && styles.buttonDisabled,
                  ]}
                  onPress={handleAplicarDescuento100}
                  disabled={aplicandoDescuento || !(brutoDescuento > 0) || !motivoDescuentoOk}
                >
                  <Text style={styles.descuentoBtn100Text}>100%</Text>
                  </TouchableOpacity>
              </View>
              
              <Text style={[styles.labelText, { color: themeColors.colors?.text?.primary || '#111827' }]}>
                Motivo (obligatorio)
              </Text>
              <TextInput
                style={[styles.motivoInput, { 
                  backgroundColor: themeColors.colors?.background || '#f3f4f6',
                  borderColor: motivoDescuentoOk || !String(motivoDescuento || '').trim()
                    ? (themeColors.colors?.border || '#D1D5DB')
                    : '#DC2626',
                  color: themeColors.colors?.text?.primary || '#111827'
                }]}
                placeholder="Mínimo 2 caracteres"
                placeholderTextColor={themeColors.colors?.text?.muted || '#9CA3AF'}
                value={motivoDescuento}
                onChangeText={setMotivoDescuento}
                multiline
                numberOfLines={2}
                maxLength={200}
              />
              
                <View style={[styles.ahorroPreview, { backgroundColor: '#ECFDF5' }]}>
                  <MaterialCommunityIcons name="tag" size={20} color="#059669" />
                  <View style={styles.ahorroTextContainer}>
                  <Text style={styles.ahorroLabel}>Descuento</Text>
                  <Text style={styles.ahorroValue}>-S/. {montoDescuentoPreview.toFixed(2)}</Text>
                    <Text style={styles.ahorroTotal}>
                    Total final: S/. {totalDescuentoPreview.toFixed(2)}
                    </Text>
                  </View>
                </View>

              {comandas[0]?.status === 'pagado' && (
                <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 8 }}>
                  Comanda pagada: el descuento ajusta el total y los tickets.
                  </Text>
              )}
            </ScrollView>
            
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton, { backgroundColor: '#DC2626' }]}
                onPress={() => {
                  setModalDescuentoVisible(false);
                  setDescuentoMontoInput('');
                  setMotivoDescuento('');
                }}
              >
                <Text style={[styles.cancelButtonText, { color: '#FFFFFF' }]}>Cancelar</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.modalButton, 
                  styles.confirmButton,
                  { backgroundColor: '#8B5CF6' },
                  (!(montoDescuentoPreview > 0) || !motivoDescuentoOk) && styles.buttonDisabled
                ]}
                onPress={handleAplicarDescuentoMonto}
                disabled={aplicandoDescuento || !(montoDescuentoPreview > 0) || !motivoDescuentoOk}
              >
                {aplicandoDescuento ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="check" size={18} color="#fff" />
                    <Text style={styles.confirmButtonText}>Aplicar</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
      </Modal>
      
      {/* Modal de Complementos para Edición de Comanda */}
      <ModalComplementos
        visible={platoParaComplementar !== null}
        plato={platoParaComplementar}
        onConfirm={handleConfirmarComplementosEdicion}
        onClose={() => {
          setPlatoParaComplementar(null);
          setComplementosInicialesModal(null);
          setUnidadesInicialesModal(null);
          setNotaInicialModal('');
          setEditandoInstanceId(null);
          setEditandoGrupoIds(null);
          setFocoComplementos(null);
          setOcultarSumarComplementos(false);
          setCantidadInicialModal(1);
          tipoServicioAlComplementarRef.current = null;
        }}
        complementosIniciales={complementosInicialesModal}
        unidadesIniciales={unidadesInicialesModal}
        notaInicial={notaInicialModal}
        modoEdicion={!!editandoInstanceId}
        ocultarSumar={ocultarSumarComplementos}
        focoModo={focoComplementos}
        cantidadLinea={
          Math.max(
            1,
            Number(
              (unidadesInicialesModal && unidadesInicialesModal.length)
              || (editandoInstanceId
                ? platosEditados.find((p) => (p.instanceId || p._id) === editandoInstanceId)?.cantidad
                : cantidadInicialModal)
            ) || 1
          )
        }
        numeroSerieInicial={
          (platoParaComplementar && platoParaComplementar.numeroSerie)
          || platosEditados.map((p) => p.numeroSerie).find((s) => numeroSerieEsValido(s))
          || comandaEditando?.numeroSerie
          || ''
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  twoColumnLayout: {
    flex: 1,
    flexDirection: 'row',
  },
  leftColumn: {
    width: '70%',
    borderRightWidth: 1,
  },
  rightColumn: {
    width: '30%',
  },
  platosList: {
    flex: 1,
  },
  platosListContent: {
    paddingBottom: 0,
  },
  optionsScrollView: {
    flex: 1,
    padding: 12,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyText: {
    fontSize: 16,
    marginTop: 16,
    textAlign: 'center',
  },
  totalesContainer: {
    margin: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  totalRowFinal: {
    borderBottomWidth: 0,
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 2,
  },
  totalLabel: {
    fontSize: 16,
  },
  totalLabelFinal: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '600',
  },
  totalValueFinal: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  actionButtonDisabled: {
    opacity: 0.5,
    shadowOpacity: 0,
    elevation: 0,
  },
  actionButtonEdit: {
    // Se aplica dinámicamente según isDark
  },
  actionButtonDelete: {
    // Se aplica dinámicamente según isDark
  },
  actionButtonAdd: {
    // Se aplica dinámicamente según isDark
  },
  actionButtonPay: {
    // Se aplica dinámicamente según isDark
  },
  actionButtonCancel: {
    // Se aplica dinámicamente según isDark
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    color: '#fff',
    fontSize: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  modalContent: {
    borderRadius: 16,
    padding: 20,
    maxHeight: '90%',
    width: '100%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 16,
  },
  modalPlatosList: {
    maxHeight: 300,
    marginBottom: 16,
  },
  modalPlatoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 2,
    gap: 12,
  },
  modalPlatoItemSelected: {
    // Se aplica dinámicamente según isDark
  },
  modalPlatoInfo: {
    flex: 1,
  },
  modalPlatoNombre: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1F2937',
  },
  modalPlatoCantidad: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 2,
  },
  modalPlatoAdvertencia: {
    fontSize: 12,
    color: '#F59E0B',
    marginTop: 4,
    fontWeight: '500',
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
    marginBottom: 16,
    minHeight: 80,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalButtonCancel: {
    // Se aplica dinámicamente según isDark
  },
  modalButtonConfirm: {
    // Se aplica dinámicamente según isDark
  },
  modalButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  modalButtonTextConfirm: {
    // Se aplica dinámicamente
  },
  // Estilos para modal de edición
  modalContentEditar: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '90%',
  },
  leyendaColores: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  leyendaText: {
    fontSize: 11,
    textAlign: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalScrollView: {
    maxHeight: 500,
  },
  editSection: {
    marginBottom: 16,
  },
  editLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  editLabelNoEditable: {
    color: '#10B981',
  },
  platoEditItem: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
  },
  platoEditNombreContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: 1,
    marginRight: 8,
  },
  badgeEstado: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 8,
  },
  badgeEstadoText: {
    fontSize: 9,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  // PLAN_METODO_PRUEBA_ADMIN: banner PRUEBA en el detalle de comanda
  bannerPruebaDetalle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 10,
    marginBottom: 10,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
  },
  bannerPruebaDetalleTexto: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // ===== NUEVO: Toggle Mesa / Para llevar y badge =====
  tipoServicioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
    marginTop: 4,
    flexGrow: 0,
    flexShrink: 0,
  },
  tipoServicioTipoMenu: {
    fontSize: 13,
    fontWeight: '700',
  },
  tipoServicioToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tipoServicioLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tipoServicioLabelActive: {
    fontWeight: '700',
  },
  paraLlevarBadge: {
    backgroundColor: '#8B5CF6', // Púrpura
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginLeft: 4,
  },
  paraLlevarBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  // ===== FIN NUEVO =====
  platoEditItemNoEditable: {
    backgroundColor: '#F3F4F6',
    opacity: 0.7,
  },
  platoEditInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  platoEditNombre: {
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  platoEditNombreNoEditable: {
    color: '#6B7280',
  },
  platoEditPrecio: {
    fontSize: 15,
    fontWeight: '600',
    color: '#059669',
  },
  platoEditActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cantidadButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cantidadButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  cantidadText: {
    fontSize: 16,
    fontWeight: '600',
    minWidth: 30,
    textAlign: 'center',
  },
  removeButton: {
    padding: 8,
  },
  removeButtonDisabled: {
    opacity: 0.5,
  },
  addPlatoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981', // Verde
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    gap: 8,
  },
  addPlatoButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  searchInput: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    fontSize: 14,
  },
  categoriasContainer: {
    marginBottom: 12,
    maxHeight: 50,
    flexGrow: 0,
    flexShrink: 0,
  },
  categoriaChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F9FAFB',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  categoriaChipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  categoriaChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1F2937',
  },
  categoriaChipTextActive: {
    color: '#fff',
  },
  platosScrollView: {
    maxHeight: 200,
    marginBottom: 12,
  },
  platoSelectItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  platoSelectInfo: {
    flex: 1,
  },
  platoSelectNombre: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1F2937',
  },
  platoSelectPrecio: {
    fontSize: 14,
    color: '#059669',
    fontWeight: '600',
    marginTop: 2,
  },
  cantidadBadge: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  cantidadBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  observacionesInput: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  totalText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
    textAlign: 'right',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  saveButton: {
    flex: 1,
    flexDirection: 'row',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  cancelButton: {
    flex: 1,
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  emptyPlatosText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    padding: 16,
  },
  // Estilos para el modal de descuento
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContainer: {
    borderRadius: 16,
    width: '100%',
    maxWidth: 400,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  modalHeaderDescuento: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 10,
  },
  modalTitleDescuento: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalContentDescuento: {
    padding: 16,
    maxHeight: 420,
  },
  infoBox: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 14,
  },
  infoTextBold: {
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 4,
  },
  labelText: {
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 8,
  },
  descuentoOptions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  descuentoOption: {
    flex: 1,
    paddingVertical: 12,
    marginHorizontal: 4,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  descuentoOptionSelected: {
    backgroundColor: 'rgba(139, 92, 246, 0.1)',
  },
  descuentoOptionText: {
    fontSize: 16,
    fontWeight: '600',
  },
  motivoInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    minHeight: 64,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  descuentoMontoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  descuentoMontoInput: {
    flex: 1,
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    fontWeight: '700',
  },
  descuentoBtn100: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  descuentoBtn100Text: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  ahorroPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    gap: 12,
    marginBottom: 16,
  },
  ahorroTextContainer: {
    flex: 1,
  },
  ahorroLabel: {
    fontSize: 12,
    color: '#059669',
  },
  ahorroValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#059669',
  },
  ahorroTotal: {
    fontSize: 14,
    color: '#059669',
    marginTop: 2,
  },
  currentDiscount: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    gap: 8,
  },
  currentDiscountText: {
    fontSize: 13,
    color: '#D97706',
    flex: 1,
  },
  confirmButton: {
    flex: 1,
    flexDirection: 'row',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});

export default ComandaDetalleScreen;
