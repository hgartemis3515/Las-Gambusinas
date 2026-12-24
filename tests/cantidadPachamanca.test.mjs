import test from 'node:test';
import assert from 'node:assert/strict';
import { slotsOpNecesarios, LOGICA_PACHAMANCA_SECUENCIA, LOGICA_PACHAMANCA_MISMA } from '../utils/logicaPachamanca.js';
import { clampCantidadPlato, MAX_CANTIDAD_PLATO } from '../utils/cantidadPlato.js';

test('135 pachamancas de 3 sabores piden 405 slots, no 99', () => {
  assert.equal(slotsOpNecesarios(LOGICA_PACHAMANCA_SECUENCIA, 135, 3), 405);
  assert.equal(slotsOpNecesarios(LOGICA_PACHAMANCA_MISMA, 135, 3), 3);
});

test('el tope de cantidad permite 135 y 1000, y corta en 1000', () => {
  assert.equal(MAX_CANTIDAD_PLATO, 1000);
  assert.equal(clampCantidadPlato(135), 135);
  assert.equal(clampCantidadPlato(1000), 1000);
  assert.equal(clampCantidadPlato(1001), 1000);
  assert.equal(clampCantidadPlato(0), 1);
});
