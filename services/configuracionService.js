/**
 * Servicio de Configuración - App Mozos Las Gambusinas
 * 
 * Gestiona la configuración del sistema con caché en AsyncStorage
 * Centraliza los cálculos de IGV y formateo de moneda
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { apiConfig } from '../apiConfig';
import { getFallbackApiBase } from '../config/envDefaults';

const CONFIG_CACHE_KEY = '@lasgambusinas_config';
const CONFIG_CACHE_TTL = 5 * 60 * 1000; // 5 minutos

let cachedConfig = null;
let lastFetchTime = 0;
const configChangeListeners = new Set();

/** Headers para endpoints que el backend puede proteger con el mismo JWT que el login de mozos */
export const getMozoAuthHeaders = async () => {
    const token = await AsyncStorage.getItem('authToken');
    return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Obtiene la configuración del sistema desde el backend
 * Utiliza caché para evitar múltiples llamadas
 * 
 * @param {boolean} forceRefresh - Forzar recarga desde el servidor
 * @returns {Promise<Object>} Configuración del sistema
 */
export const obtenerConfiguracion = async (forceRefresh = false) => {
    try {
        const now = Date.now();
        
        // Usar caché en memoria si está disponible y no expiró
        if (!forceRefresh && cachedConfig && (now - lastFetchTime) < CONFIG_CACHE_TTL) {
            return cachedConfig;
        }
        
        // Intentar obtener de AsyncStorage primero
        if (!forceRefresh) {
            const cachedData = await AsyncStorage.getItem(CONFIG_CACHE_KEY);
            if (cachedData) {
                const parsed = JSON.parse(cachedData);
                if (parsed && parsed.timestamp && (now - parsed.timestamp) < CONFIG_CACHE_TTL) {
                    cachedConfig = parsed.config;
                    lastFetchTime = parsed.timestamp;
                    return cachedConfig;
                }
            }
        }
        
        // Obtener del servidor
        const url = apiConfig.isConfigured 
            ? apiConfig.getEndpoint('/configuracion')
            : `${apiConfig.baseURL || getFallbackApiBase()}/configuracion`;
        
        const headers = await getMozoAuthHeaders();
        const response = await axios.get(url, { timeout: 5000, headers });
        
        if (response.data && response.data.success && response.data.configuracion) {
            const config = response.data.configuracion;
            
            // Guardar en caché
            cachedConfig = config;
            lastFetchTime = now;
            
            await AsyncStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify({
                config,
                timestamp: now
            }));
            
            console.log('✅ Configuración cargada desde servidor:', {
                moneda: config.moneda,
                igvPorcentaje: config.igvPorcentaje,
                preciosIncluyenIGV: config.preciosIncluyenIGV
            });
            
            return config;
        }
        
        throw new Error('Respuesta inválida del servidor');
    } catch (error) {
        console.error('Error al obtener configuración:', error.message);
        
        // Intentar usar caché aunque esté expirado
        if (cachedConfig) {
            console.log('⚠️ Usando configuración en caché (error de red)');
            return cachedConfig;
        }
        
        // Retornar configuración por defecto
        return getConfiguracionPorDefecto();
    }
};

/**
 * Obtiene solo la configuración de moneda y precios
 * Útil para cálculos rápidos
 */
export const obtenerConfigMoneda = async (forceRefresh = false) => {
    const config = await obtenerConfiguracion(forceRefresh);
    
    return {
        moneda: config.moneda || 'PEN',
        simboloMoneda: config.simboloMoneda || 'S/.',
        decimales: config.decimales ?? 2,
        posicionSimbolo: config.posicionSimbolo || 'antes',
        // Permitir cobro en USD (llave maestra del toggle de moneda en el modal de pago)
        permitirUsd: config.permitirUsd === true,
        // Tipo de cambio USD (PEN por 1 USD). null si no está configurado.
        tipoCambioUsd: config.tipoCambioUsd ?? null,
        igvPorcentaje: config.igvPorcentaje ?? 18,
        preciosIncluyenIGV: config.preciosIncluyenIGV || false,
        nombreImpuestoPrincipal: config.nombreImpuestoPrincipal || 'IGV',
        politicaRedondeo: config.politicaRedondeo || 'total',
        redondearA: config.redondearA || 0.01,
        cobroPorCantidad: config.cobroPorCantidad !== false,
    };
};

/**
 * PLAN_PLANTILLA_COMANDAS: indica si el botón/acciones de imprimir comanda están
 * habilitados para los mozos. Por defecto false (configuración desmarcada).
 * Backend: configuracionSistema.mozos.botonImprimirComanda.
 *
 * @returns {Promise<boolean>} true si imprimir comanda está habilitado para mozos
 */
export const imprimirComandaHabilitadoMozos = async () => {
    try {
        const config = await obtenerConfiguracion();
        return config?.mozos?.botonImprimirComanda === true;
    } catch (e) {
        // Ante error de configuración, mantener el comportamiento por defecto: deshabilitado.
        return false;
    }
};

/**
 * Si true, los mozos pueden editar/eliminar comandas o platos tomados por cocina.
 * Por defecto false (config desmarcada): protección activa — mozo bloqueado si hay procesandoPor.
 * Backend: configuracionSistema.mozos.permitirEditarEliminarTomadasPorCocina.
 *
 * @returns {Promise<boolean>}
 */
/** Para llevar sin pago: el mozo no elimina plato ni comanda. Default activo. */
export const bloquearEliminarParaLlevarSinPagoMozos = async () => {
    try {
        const config = await obtenerConfiguracion();
        return config?.mozos?.bloquearEliminarParaLlevarSinPago !== false;
    } catch (e) {
        return true;
    }
};

export const editarEliminarTomadasPorCocinaHabilitadoMozos = async () => {
    try {
        const config = await obtenerConfiguracion();
        return config?.mozos?.permitirEditarEliminarTomadasPorCocina === true;
    } catch (e) {
        return false;
    }
};

/** Minutos de espera salió → entregado. 0 = al instante. Default 15. */
export const minutosEntregaAutomaticaMozos = async (forceRefresh = false) => {
    try {
        const config = await obtenerConfiguracion(forceRefresh);
        const n = Number(config?.mozos?.entregaAutomaticaMinutos);
        if (!Number.isFinite(n) || n < 0) return 15;
        return Math.min(180, Math.floor(n));
    } catch (e) {
        return 15;
    }
};

/**
 * PLAN_RESERVAS_MOZOS_CAJA_KDS v1.1
 * Si true, los mozos verán el botón "Reservar" en la barra de Inicio.
 * Por defecto true (config marcada): botón visible. Si false, el botón se oculta
 * y las reservas solo se crean desde el dashboard. Requiere además el permiso
 * 'crear-reservas-mozos' en el rol del mozo.
 * Backend: configuracionSistema.reservas.permitirCrearDesdeMozos.
 *
 * @returns {Promise<boolean>}
 */
export const permitirCrearReservasMozos = async () => {
    try {
        const config = await obtenerConfiguracion();
        return config?.reservas?.permitirCrearDesdeMozos !== false;
    } catch (e) {
        // Ante error, permitir por defecto (no bloquear la operativa por un fallo de config).
        return true;
    }
};

export const entregarPlatoEnteroAbsolutoCocina = async () => {
    try {
        const config = await obtenerConfiguracion();
        return config?.cocina?.entregarPlatoEnteroAbsoluto !== false;
    } catch (e) {
        return true;
    }
};

/**
 * Configuración por defecto (fallback)
 */
export const getConfiguracionPorDefecto = () => ({
    moneda: 'PEN',
    simboloMoneda: 'S/.',
    decimales: 2,
    posicionSimbolo: 'antes',
    igvPorcentaje: 18,
    preciosIncluyenIGV: false,
    nombreImpuestoPrincipal: 'IGV',
    politicaRedondeo: 'total',
    redondearA: 0.01,
    zonaHoraria: 'America/Lima',
    cocina: {
        entregarPlatoEnteroAbsoluto: true
    },
    mozos: {
        entregaAutomaticaMinutos: 15
    },
    datosFiscales: {
        nombreComercial: 'Las Gambusinas',
        razonSocial: '',
        ruc: '',
        direccionFiscal: '',
        telefono: '',
        email: ''
    },
    metodosPago: {
        efectivo: { activo: true },
        tarjeta: { activo: true },
        yape: { activo: true },
        plin: { activo: true },
        transferencia: { activo: false }
    }
});

/**
 * Calcula los totales de un boucher usando la configuración
 * 
 * @param {number} subtotalPlatos - Suma de precio * cantidad
 * @param {Object} config - Configuración de moneda (opcional)
 * @returns {Object} Totales calculados
 */
export const calcularTotales = (subtotalPlatos, config = null) => {
    // Usar valores por defecto si no hay configuración
    const cfg = config || {
        igvPorcentaje: 18,
        preciosIncluyenIGV: false,
        decimales: 2,
        politicaRedondeo: 'total'
    };
    
    const igvFactor = (cfg.igvPorcentaje || 18) / 100;
    let subtotalSinIGV, subtotalConIGV, igv, total;
    
    if (cfg.preciosIncluyenIGV) {
        // Los precios YA incluyen IGV
        subtotalConIGV = subtotalPlatos;
        // Fórmula para extraer IGV: IGV = Precio * (tasa / (1 + tasa))
        igv = subtotalConIGV * (igvFactor / (1 + igvFactor));
        subtotalSinIGV = subtotalConIGV - igv;
        total = subtotalConIGV;
    } else {
        // Los precios NO incluyen IGV (modo clásico)
        subtotalSinIGV = subtotalPlatos;
        igv = subtotalSinIGV * igvFactor;
        total = subtotalSinIGV + igv;
        subtotalConIGV = total;
    }
    
    // Función de redondeo
    const redondear = (valor) => {
        const factor = Math.pow(10, cfg.decimales || 2);
        return Math.round(valor * factor) / factor;
    };
    
    return {
        subtotalSinIGV: redondear(subtotalSinIGV),
        subtotalConIGV: redondear(subtotalConIGV),
        igv: redondear(igv),
        total: redondear(total),
        igvPorcentaje: cfg.igvPorcentaje || 18,
        preciosIncluyenIGV: cfg.preciosIncluyenIGV || false,
        nombreImpuesto: cfg.nombreImpuestoPrincipal || 'IGV'
    };
};

/**
 * Formatea un monto según la configuración
 * 
 * @param {number} monto - Monto a formatear
 * @param {Object} config - Configuración de moneda (opcional)
 * @returns {string} Monto formateado
 */
export const formatearMonto = (monto, config = null) => {
    const cfg = config || {
        simboloMoneda: 'S/.',
        decimales: 2,
        posicionSimbolo: 'antes'
    };
    
    const montoNum = Number(monto) || 0;
    const decimales = cfg.decimales ?? 2;
    const montoFormateado = montoNum.toFixed(decimales);
    
    return cfg.posicionSimbolo === 'despues'
        ? `${montoFormateado} ${cfg.simboloMoneda || 'S/.'}`
        : `${cfg.simboloMoneda || 'S/.'} ${montoFormateado}`;
};

/**
 * Formatea un monto de forma asíncrona usando la configuración del sistema
 */
export const formatearMontoAsync = async (monto) => {
    try {
        const config = await obtenerConfigMoneda();
        return formatearMonto(monto, config);
    } catch (error) {
        return `S/. ${Number(monto || 0).toFixed(2)}`;
    }
};

/**
 * Invalida el caché de configuración
 */
export const invalidarCache = async () => {
    cachedConfig = null;
    lastFetchTime = 0;
    await AsyncStorage.removeItem(CONFIG_CACHE_KEY);
    console.log('🗑️ Caché de configuración invalidado');
};

/**
 * Suscribe un listener a cambios de moneda/IGV (socket o recarga forzada).
 * @returns {Function} unsubscribe
 */
export const subscribeCambio = (listener) => {
    if (typeof listener !== 'function') return () => {};
    configChangeListeners.add(listener);
    return () => configChangeListeners.delete(listener);
};

const emitirCambioLocal = (config) => {
    configChangeListeners.forEach((fn) => {
        try {
            fn(config);
        } catch (e) {
            console.warn('⚠️ Listener de configuración:', e?.message || e);
        }
    });
};

/**
 * Invalida caché, recarga del servidor y notifica pantallas (Pagos, Órdenes, detalle).
 */
export const aplicarConfigRemota = async () => {
    await invalidarCache();
    const config = await obtenerConfiguracion(true);
    emitirCambioLocal(config);
    return config;
};

export default {
    obtenerConfiguracion,
    obtenerConfigMoneda,
    getConfiguracionPorDefecto,
    imprimirComandaHabilitadoMozos,
    editarEliminarTomadasPorCocinaHabilitadoMozos,
    bloquearEliminarParaLlevarSinPagoMozos,
    minutosEntregaAutomaticaMozos,
    permitirCrearReservasMozos,
    entregarPlatoEnteroAbsolutoCocina,
    calcularTotales,
    formatearMonto,
    formatearMontoAsync,
    invalidarCache,
    subscribeCambio,
    aplicarConfigRemota,
    getMozoAuthHeaders
};
