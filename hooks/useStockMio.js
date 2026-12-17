import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from '../config/axiosConfig';
import apiConfig from '../config/apiConfig';
import { getFallbackApiBase } from '../config/envDefaults';
import { useSocket } from '../context/SocketContext';
import { MAX_STOCK_MIO } from '../utils/stockMio.cjs';
import { EVT_STOCK_ACTUALIZADO, EVT_STOCK_CONEXION } from './useStockBuscador';

const EVENTO_VISIBLE = 'inventario:stock-visible';
const SUPERFICIE = 'mozos';
const VACIO = {
  habilitado: false,
  max: MAX_STOCK_MIO,
  claves: [],
  items: [],
  catalogo: null,
  actualizado: '',
  revisado: false,
  sinRed: false,
  error: '',
};

function clavesValidas(claves) {
  return Array.isArray(claves)
    ? [...new Set(claves.filter((clave) => typeof clave === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+){0,12}$/.test(clave)))].slice(0, MAX_STOCK_MIO)
    : [];
}

export function useStockMio(activo) {
  const { authToken, connected } = useSocket() || {};
  const [base, setBase] = useState(() => apiConfig.baseURL || getFallbackApiBase());
  const [estado, setEstado] = useState(VACIO);
  const operaciones = useRef(null);
  const escritura = useRef(null);

  useEffect(() => {
    const actualizar = () => setBase(apiConfig.baseURL || getFallbackApiBase());
    actualizar();
    return apiConfig.subscribe(actualizar);
  }, []);

  useEffect(() => {
    if (!activo || !authToken) return undefined;
    const url = `${base}/inventario/stock-mio`;
    const abortar = new AbortController();
    const headers = { Authorization: `Bearer ${authToken}` };
    let vivo = true;
    let cargando = false;
    let version = 0;
    let revision = null;
    let pendiente = false;
    let conCatalogo = false;
    let catalogoConsultado = false;
    const mismaSesion = (s) => s.authToken === authToken && s.base === base;
    const actualizar = (cambio) => setEstado((s) => ({ ...(mismaSesion(s) ? s : VACIO), ...cambio, authToken, base }));

    const respaldo = AsyncStorage.multiGet(['user', 'authToken']).then((pares) => {
      const local = Object.fromEntries(pares);
      const user = JSON.parse(local.user);
      return user?._id && local.authToken === authToken ? `stockMio:mozos:${encodeURIComponent(base)}:${user._id}` : null;
    }).catch(() => null);
    const persistir = (claves) => respaldo.then((key) => {
      if (!key) return undefined;
      return claves.length ? AsyncStorage.setItem(key, JSON.stringify(claves)) : AsyncStorage.removeItem(key);
    }).catch(() => {});
    const ocultar = () => {
      actualizar({ ...VACIO, revisado: true });
      persistir([]);
    };

    async function cargar() {
      pendiente = true;
      if (cargando) return;
      cargando = true;
      pendiente = false;
      const actual = version;
      const catalogoSolicitado = conCatalogo;
      try {
        const enCurso = escritura.current;
        if (enCurso?.url === url && enCurso.authToken === authToken) await enCurso.fin;
        if (!vivo || actual !== version) return;
        const { data, status } = await axios.get(url, {
          params: { superficie: SUPERFICIE, ...(catalogoSolicitado ? { catalogo: 1 } : {}) },
          headers,
          signal: abortar.signal,
          validateStatus: (codigo) => codigo === 200 || codigo === 403 || codigo === 404,
        });
        if (!vivo || actual !== version) return;
        if (status === 403 || status === 404 || data?.habilitado === false) {
          ocultar();
          return;
        }
        if (data?.success !== true || data.habilitado !== true) throw new Error('Respuesta de stock inválida');
        revision = data.revision ?? null;
        const claves = clavesValidas(data.claves);
        const max = Number.isInteger(data.max) && data.max > 0 ? Math.min(data.max, MAX_STOCK_MIO) : MAX_STOCK_MIO;
        actualizar({
          habilitado: true,
          revisado: true,
          max,
          claves,
          items: Array.isArray(data.items) ? data.items : [],
          actualizado: data.actualizado || '',
          sinRed: false,
          error: '',
          ...(catalogoSolicitado ? { catalogo: Array.isArray(data.catalogo) ? data.catalogo : [] } : {}),
        });
        if (catalogoSolicitado) {
          catalogoConsultado = true;
          conCatalogo = false;
        }
        persistir(claves);
      } catch (error) {
        if (!vivo || actual !== version) return;
        const sinRed = !error.response && !!error.request;
        const key = sinRed ? await respaldo : null;
        const guardadas = key ? await AsyncStorage.getItem(key).then(JSON.parse).catch(() => []) : [];
        if (!vivo || actual !== version) return;
        setEstado((s) => {
          const previo = mismaSesion(s) ? s : VACIO;
          const claves = sinRed && !previo.revisado ? clavesValidas(guardadas) : [];
          return {
            ...previo,
            ...(claves.length ? { claves, habilitado: true } : {}),
            authToken,
            base,
            sinRed,
            error: sinRed ? '' : 'No se pudo leer el stock',
          };
        });
      } finally {
        cargando = false;
        if (vivo && pendiente) cargar();
      }
    }

    operaciones.current = {
      catalogo() {
        conCatalogo = true;
        cargar();
      },
      async guardar(claves) {
        if (!vivo || escritura.current) return false;
        version += 1;
        let terminar;
        const fin = new Promise((resolve) => { terminar = resolve; });
        escritura.current = { url, authToken, fin };
        try {
          const { data } = await axios.put(url, { superficie: SUPERFICIE, claves }, { headers });
          if (data?.success !== true || !Array.isArray(data?.claves)) throw new Error('Respuesta de stock inválida');
          const guardadas = clavesValidas(data.claves);
          await persistir(guardadas);
          if (vivo) actualizar({ claves: guardadas });
          return true;
        } catch (error) {
          const status = error.response?.status;
          if (vivo && (status === 403 || status === 404)) ocultar();
          throw new Error(error.response?.data?.message || error.response?.data?.mensaje || 'No se pudo guardar la selección');
        } finally {
          escritura.current = null;
          terminar();
          if (vivo) cargar();
        }
      },
    };

    const subStock = DeviceEventEmitter.addListener(EVT_STOCK_ACTUALIZADO, (data) => {
      if (data?.revision != null && data.revision === revision) return;
      version += 1;
      cargar();
    });
    const subVisible = DeviceEventEmitter.addListener(EVENTO_VISIBLE, () => {
      version += 1;
      if (catalogoConsultado) conCatalogo = true;
      cargar();
    });
    const subRed = DeviceEventEmitter.addListener(EVT_STOCK_CONEXION, (data) => {
      if (data?.conectado) cargar();
    });
    const app = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp === 'active') cargar();
    });
    cargar();

    return () => {
      vivo = false;
      abortar.abort();
      operaciones.current = null;
      subStock.remove();
      subVisible.remove();
      subRed.remove();
      app.remove();
    };
  }, [activo, authToken, base]);

  const cargarCatalogo = useCallback(() => operaciones.current?.catalogo(), []);
  const guardar = useCallback((claves) => operaciones.current?.guardar(claves), []);
  const actual = activo && authToken && estado.authToken === authToken && estado.base === base ? estado : VACIO;
  return { ...actual, conectado: !!connected && !actual.sinRed, cargarCatalogo, guardar };
}
