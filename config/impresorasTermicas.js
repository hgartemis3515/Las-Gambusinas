import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import apiConfig from './apiConfig';
import { getFallbackApiBase } from './envDefaults';

const STORAGE_KEY = 'impresorasTermicas';

export const IMPRESORAS_DEFAULT = {
  cocina: { modelo: 'TM-m30III', ip: '192.168.50.228' },
  caja: { modelo: 'TM-m30II', ip: '192.168.50.150' },
};

const PAR_ANTERIOR = { cocina: '192.168.50.150', caja: '192.168.50.228' };

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d)$/;

export function ipImpresoraValida(ip) {
  const s = String(ip ?? '').trim();
  if (!s) return true;
  return IPV4.test(s);
}

function normalizar(raw) {
  if (raw?.origen === 'servidor') {
    return {
      cocina: { modelo: 'TM-m30III', ip: String(raw?.cocina?.ip ?? '').trim() },
      caja: { modelo: 'TM-m30II', ip: String(raw?.caja?.ip ?? '').trim() },
      origen: 'servidor',
    };
  }
  let cocinaIp = String(raw?.cocina?.ip == null ? IMPRESORAS_DEFAULT.cocina.ip : raw.cocina.ip).trim();
  let cajaIp = String(raw?.caja?.ip == null ? IMPRESORAS_DEFAULT.caja.ip : raw.caja.ip).trim();
  if (cocinaIp === PAR_ANTERIOR.cocina && cajaIp === PAR_ANTERIOR.caja) {
    cocinaIp = IMPRESORAS_DEFAULT.cocina.ip;
    cajaIp = IMPRESORAS_DEFAULT.caja.ip;
  }
  return {
    cocina: { modelo: 'TM-m30III', ip: cocinaIp },
    caja: { modelo: 'TM-m30II', ip: cajaIp },
  };
}

export async function leerImpresorasTermicas() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizar(null);
    return normalizar(JSON.parse(raw));
  } catch {
    return normalizar(null);
  }
}

export async function guardarImpresorasTermicas(cfg) {
  const next = normalizar(cfg);
  if (!ipImpresoraValida(next.cocina.ip) || !ipImpresoraValida(next.caja.ip)) {
    const err = new Error('Escribe una IPv4 válida o deja el campo vacío.');
    err.code = 'IP_INVALIDA';
    throw err;
  }
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

/** IP de Configuración → Pagos. Si el servidor no responde, quedan las del teléfono. */
export async function ipsParaImprimir() {
  const local = await leerImpresorasTermicas();
  let ipCocina = String(local?.cocina?.ip || '').trim();
  let ipCaja = String(local?.caja?.ip || '').trim();
  let detenerCocina = false;
  let detenerCaja = false;
  let desdeServidor = false;
  try {
    const url = apiConfig.isConfigured && apiConfig.getEndpoint
      ? apiConfig.getEndpoint('/configuracion/impresion-automatica')
      : `${getFallbackApiBase()}/configuracion/impresion-automatica`;
    const res = await axios.get(url, { timeout: 5000, validateStatus: () => true });
    if (res.status === 200 && res.data) {
      detenerCocina = res.data.detenerImpresionCocina === true;
      detenerCaja = res.data.detenerImpresionCaja === true;
      if (typeof res.data.ipCocina === 'string') {
        ipCocina = res.data.ipCocina.trim();
        desdeServidor = true;
      }
      if (typeof res.data.ipCaja === 'string') {
        ipCaja = res.data.ipCaja.trim();
        desdeServidor = true;
      }
    }
  } catch {
    desdeServidor = false;
  }
  if (desdeServidor) {
    const distinta = ipCocina !== String(local?.cocina?.ip || '').trim()
      || ipCaja !== String(local?.caja?.ip || '').trim()
      || local?.origen !== 'servidor';
    if (distinta) {
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
          origen: 'servidor',
          cocina: { modelo: 'TM-m30III', ip: ipCocina },
          caja: { modelo: 'TM-m30II', ip: ipCaja },
        }));
      } catch { /* la impresión sigue con la IP del servidor */ }
    }
  }
  return { ipCocina, ipCaja, detenerCocina, detenerCaja, desdeServidor };
}
