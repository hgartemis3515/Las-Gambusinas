const test = require('node:test');
const assert = require('node:assert/strict');
const { armarFranja, cambioStock } = require('../utils/stockMio.cjs');

test('usa el saldo de mozos y distingue los cinco estados sin confundir cero con falta de dato', () => {
  const claves = ['pulpo', 'pollo', 'lomo', 'papa'];
  const items = [
    { clave: 'lomo', quedaMozo: 12, textoMozo: '12', queda: 28 },
    { clave: 'pollo', quedaMozo: 2, textoMozo: '2' },
    { clave: 'pulpo', quedaMozo: 0, textoMozo: '0', queda: 8 },
    { clave: 'papa', disponible: false, queda: 0 },
  ];
  const franja = armarFranja(claves, items);
  assert.deepEqual(franja.map(({ estado, texto }) => [estado, texto]), [
    ['agotado', '0'], ['bajo', '2'], ['suficiente', '12'], ['sinDato', '—'],
  ]);
  const sinRed = armarFranja(claves, items, [], false);
  assert.deepEqual(sinRed.map(({ estado, texto }) => [estado, texto]), [
    ['desconectado', '0'], ['desconectado', '2'], ['desconectado', '12'], ['desconectado', '—'],
  ]);
});

test('respeta el orden elegido, usa el catálogo para ítems sin dato y reconstruye nombres con solo claves', () => {
  const claves = ['pure-de-papa', 'lomo', 'pure-de-papa', 'aji-amarillo'];
  const items = [{ clave: 'pure-de-papa', nombre: 'pure-de-papa', disponible: false }];
  const catalogo = [{ clave: 'pure-de-papa', nombre: 'Puré de papa' }];
  assert.deepEqual(armarFranja(claves, items, catalogo).map(({ nombre }) => nombre), [
    'Puré de papa', 'Lomo', 'Aji amarillo',
  ]);
  assert.deepEqual(armarFranja(['pure-de-papa'], [], [], false).map(({ nombre, texto }) => [nombre, texto]), [
    ['Pure de papa', '—'],
  ]);
  const catalogoAmplio = Array.from({ length: 13 }, (_, i) => `producto-${i}`);
  assert.equal(armarFranja(catalogoAmplio).length, 12);
  assert.equal(armarFranja(catalogoAmplio, [], [], true, catalogoAmplio.length).at(-1).nombre, 'Producto 12');
});

test('avisa una vez al llegar a cero y calcula cuánto subió el saldo, incluso desde cero', () => {
  const saldo = (quedaMozo, conectado = true) =>
    armarFranja(['pulpo'], [{ clave: 'pulpo', quedaMozo }], [], conectado)[0];
  assert.deepEqual(cambioStock(saldo(2), saldo(0)), { agotado: true, reposicion: 0 });
  assert.equal(cambioStock(saldo(0), saldo(0)), null);
  assert.deepEqual(cambioStock(saldo(0), saldo(5)), { agotado: false, reposicion: 5 });
  assert.deepEqual(cambioStock(saldo(1.2, false), saldo(1.35)), { agotado: false, reposicion: 0.15 });
  assert.equal(cambioStock(undefined, saldo(0)), null);
  assert.equal(cambioStock(saldo(1), saldo(2, false)), null);
  assert.equal(cambioStock(saldo(5), saldo(3)), null);
});
