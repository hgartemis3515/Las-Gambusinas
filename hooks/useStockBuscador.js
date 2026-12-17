import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import axios from '../config/axiosConfig';
import apiConfig from '../config/apiConfig';
import { getFallbackApiBase } from '../config/envDefaults';

export const EVT_STOCK_ACTUALIZADO = 'inventario:stock-actualizado';
export const EVT_STOCK_CONEXION = 'inventario:stock-conexion';

/** Cartel inline. Con abreviatura: "Pe 0- Pie 0". Sin ella: "Stc:0". */
export function etiquetaStockInline(lineas, conAbreviatura) {
  const lista = Array.isArray(lineas) ? lineas : [];
  const conCorta = conAbreviatura === true && lista.some((l) => l && l.corta);
  if (!conCorta) {
    return lista.map((l, i) => (i === 0 ? `Stc:${l.texto}` : l.texto)).join(' · ');
  }
  return lista.map((l) => `${l.nombre} ${l.texto}`).join('- ');
}

function urlStockMozos() {
  const base = apiConfig.isConfigured && apiConfig.baseURL ? apiConfig.baseURL : getFallbackApiBase();
  return `${base}/inventario/stock-mozos`;
}

export function useStockBuscador(activo) {
  const [estado, setEstado] = useState({
    mostrar: false,
    porPlato: {},
    conectado: true,
    actualizado: '',
    listo: false,
  });
  const gen = useRef(0);
  const rev = useRef(0);

  const cargar = useCallback(async () => {
    const my = ++gen.current;
    const visto = rev.current;
    try {
      const { data } = await axios.get(urlStockMozos());
      if (my !== gen.current) return;
      if (rev.current !== visto) return cargar();
      const porClave = {};
      (data.items || []).forEach((it) => { porClave[it.clave] = it; });
      const modo = data.estilo === 'modal' ? 'modal' : 'inline';
      const conAbreviatura = data.conAbreviatura === true;
      const cero = data.cero === 'parpadeo' ? 'parpadeo' : 'rojo';
      const numeroDe = (it) => {
        if (!it) return '—';
        if (it.textoMozo != null && it.textoMozo !== '') return String(it.textoMozo);
        return it.texto != null && it.texto !== '' ? String(it.texto) : '—';
      };
      const porPlato = {};
      if (data.mostrar === true) {
        (data.vinculos || []).forEach((v) => {
          const id = String(v.platoId);
          const it = porClave[v.clave];
          const enCero = !!(it && (it.enCero || numeroDe(it) === '0'));
          const quedaNum = it && it.quedaMozo != null ? Number(it.quedaMozo) : Number(numeroDe(it));
          const bajo = !enCero && !!(
            (it && it.bajo === true)
            || (Number.isFinite(quedaNum) && quedaNum > 0.0004 && quedaNum <= 2.0004)
          );
          const linea = {
            clave: v.clave,
            nombre: (v.abreviatura || (it && it.nombre) || v.clave),
            corta: !!v.abreviatura,
            texto: numeroDe(it),
            enCero,
            bajo,
            unidad: it && it.unidad ? it.unidad : '',
          };
          if (!porPlato[id]) porPlato[id] = { lineas: [] };
          porPlato[id].lineas.push(linea);
        });
        Object.keys(porPlato).forEach((id) => {
          const lineas = porPlato[id].lineas;
          porPlato[id].texto = lineas.map((l) => `${l.nombre} ${l.texto}`).join(' · ');
          porPlato[id].nombre = lineas.map((l) => l.nombre).join(' · ');
          porPlato[id].modo = modo;
          porPlato[id].cero = cero;
          porPlato[id].enCero = lineas.some((l) => l.enCero);
          porPlato[id].bajo = !porPlato[id].enCero && lineas.some((l) => l.bajo);
          porPlato[id].etiqueta = modo === 'inline' ? etiquetaStockInline(lineas, conAbreviatura) : '';
          porPlato[id].unidad = lineas.length === 1 ? lineas[0].unidad : '';
        });
      }
      setEstado({
        mostrar: data.mostrar === true,
        porPlato,
        conectado: true,
        actualizado: data.actualizado || '',
        listo: true,
      });
    } catch (error) {
      if (my !== gen.current) return;
      setEstado((s) => ({ ...s, conectado: false }));
    }
  }, []);

  useEffect(() => {
    if (!activo) return undefined;
    cargar();
    const subStock = DeviceEventEmitter.addListener(EVT_STOCK_ACTUALIZADO, (payload) => {
      if (payload && payload.revision) rev.current = payload.revision;
      cargar();
    });
    const subRed = DeviceEventEmitter.addListener(EVT_STOCK_CONEXION, (payload) => {
      const conectado = !!(payload && payload.conectado);
      setEstado((s) => ({ ...s, conectado }));
      if (conectado) cargar();
    });
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') cargar();
    });
    return () => {
      subStock.remove();
      subRed.remove();
      app.remove();
    };
  }, [activo, cargar]);

  return estado;
}
