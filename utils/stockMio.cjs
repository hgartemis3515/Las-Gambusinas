const MAX_STOCK_MIO = 12;

function cantidadMozo(item, texto) {
  const valor = item.quedaMozo ?? texto;
  if (valor === '' || !['string', 'number'].includes(typeof valor)) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0 ? numero : null;
}

function stockChip(item) {
  if (!item || item.disponible === false) return { estado: 'sinDato', texto: '—', cantidad: null };
  const texto = String(item.textoMozo ?? '').trim();
  const cantidad = cantidadMozo(item, texto);
  if (item.enCero === true || cantidad === 0) return { estado: 'agotado', texto: texto || '0', cantidad: 0 };
  if (cantidad === null) return { estado: 'sinDato', texto: '—', cantidad: null };
  const bajo = item.bajo === true || cantidad <= 2.0004;
  return { estado: bajo ? 'bajo' : 'suficiente', texto: texto || String(cantidad), cantidad };
}

function armarFranja(claves, items = [], catalogo = [], conectado = true, limite = MAX_STOCK_MIO) {
  const porClave = new Map(items.map((item) => [item.clave, item]));
  const fichaPorClave = new Map(catalogo.map((ficha) => [ficha.clave, ficha]));
  return [...new Set(claves)].slice(0, limite).map((clave) => {
    const item = porClave.get(clave);
    const ficha = fichaPorClave.get(clave);
    const nombreClave = clave.charAt(0).toUpperCase() + clave.slice(1).replace(/-/g, ' ');
    const stock = stockChip(item);
    return {
      clave,
      ...stock,
      estado: conectado ? stock.estado : 'desconectado',
      nombre: (item?.nombre !== clave && item?.nombre) || ficha?.nombre || nombreClave,
      unidad: item?.unidad || ficha?.unidad || '',
    };
  });
}

function cambioStock(anterior, actual) {
  if (anterior?.cantidad == null || actual.cantidad == null || actual.estado === 'desconectado') return null;
  if (actual.estado === 'agotado' && anterior.cantidad > 0) return { agotado: true, reposicion: 0 };
  const reposicion = Math.round((actual.cantidad - anterior.cantidad) * 1000) / 1000;
  return reposicion > 0 ? { agotado: false, reposicion } : null;
}

module.exports = { armarFranja, cambioStock, MAX_STOCK_MIO };
