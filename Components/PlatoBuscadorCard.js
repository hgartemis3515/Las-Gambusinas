import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAprovechadorMenuPlatos } from '../context/AprovechadorMenuPlatosContext';
import { useBotonCantidadPlato } from '../context/BotonCantidadPlatoContext';
import { themeLight } from '../constants/theme';
import { platoMuestraBotonG, platoMuestraBotonV, codigoMozoVisible } from '../utils/platoBuscador';
import { resumenMarcasGuarnicion } from '../utils/platoGuarniciones';
import { ESTILO_CANTIDAD_AGREGAR } from '../utils/botonCantidadPlato';
import { clampCantidadPlato, MAX_CANTIDAD_PLATO } from '../utils/cantidadPlato';

/**
 * Cuadro de plato en buscadores de mozos: SUMAR es - # +, G guarniciones, OP opciones de nombre.
 */
function platoBuscadorCardPropsIguales(prev, next) {
  return prev.plato?._id === next.plato?._id
    && prev.plato?.nombreMostrado === next.plato?.nombreMostrado
    && prev.plato?.nombre === next.plato?.nombre
    && prev.plato?.precio === next.plato?.precio
    && prev.plato?.codigoMozo === next.plato?.codigoMozo
    && prev.plato?._puesto === next.plato?._puesto
    && prev.plato?.complementos === next.plato?.complementos
    && prev.cantidadTotal === next.cantidadTotal
    && prev.cantidadMesa === next.cantidadMesa
    && prev.cantidadLlevar === next.cantidadLlevar
    && prev.esLlevar === next.esLlevar
    && prev.esFav === next.esFav
    && prev.onToggleFavorito === next.onToggleFavorito
    && prev.onAdd === next.onAdd
    && prev.onDecrement === next.onDecrement
    && prev.onPressG === next.onPressG
    && prev.onPressV === next.onPressV
    && prev.stockTexto === next.stockTexto
    && prev.stockEtiqueta === next.stockEtiqueta
    && prev.stockModo === next.stockModo
    && prev.stockEnCero === next.stockEnCero
    && prev.stockBajo === next.stockBajo
    && prev.stockCero === next.stockCero;
}

function PlatoBuscadorCard({
  plato,
  cantidadTotal = 0,
  cantidadMesa = 0,
  cantidadLlevar = 0,
  esLlevar = false,
  esFav = false,
  onToggleFavorito,
  onAdd,
  onDecrement,
  onPressG,
  onPressV,
  stockTexto = '',
  stockEtiqueta = '',
  stockModo = 'modal',
  stockEnCero = false,
  stockBajo = false,
  stockCero = 'rojo',
  onPressStock,
}) {
  const themeContext = useTheme();
  const theme = themeContext?.theme || themeLight;
  const styles = makeStyles(theme);
  const { estilo: estiloQty, iconSize: iconSizeQty, estiloAgregar } = useBotonCantidadPlato();
  const { aprovechador } = useAprovechadorMenuPlatos();
  const muestraG = platoMuestraBotonG(plato);
  const muestraV = platoMuestraBotonV(plato);
  const modoAgregar = estiloAgregar === ESTILO_CANTIDAD_AGREGAR;
  const [qtyAdd, setQtyAdd] = useState(1);
  const [agregarFlash, setAgregarFlash] = useState(false);
  useEffect(() => {
    setQtyAdd(1);
    setAgregarFlash(false);
  }, [plato?._id, plato?.nombreMostrado]);
  useEffect(() => {
    if (!agregarFlash) return undefined;
    const t = setTimeout(() => setAgregarFlash(false), 1400);
    return () => clearTimeout(t);
  }, [agregarFlash]);
  const pulsoStock = useRef(new Animated.Value(1)).current;
  const stockInline = stockModo === 'inline' && !!stockTexto;
  const stockRojo = stockInline && stockEnCero;
  const stockAmarillo = !!stockTexto && !stockEnCero && stockBajo;
  const stockParpadea = stockRojo && stockCero === 'parpadeo';
  useEffect(() => {
    if (!stockParpadea) {
      pulsoStock.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulsoStock, { toValue: 0.45, duration: 420, useNativeDriver: true }),
      Animated.timing(pulsoStock, { toValue: 1, duration: 420, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [stockParpadea, pulsoStock]);
  const nQty = Math.max(0, Number(cantidadTotal) || 0);
  const precioUnit = Number(plato?.precio || 0);
  const nPrecio = nQty > 0 ? nQty : 1;
  const precioMostrar = precioUnit * nPrecio;
  const agregarHecho = modoAgregar && (nQty > 0 || agregarFlash);
  const nombreVisible = plato?.nombreMostrado || plato?.nombre;
  const codigoMozo = codigoMozoVisible(plato);
  const marcasGuar = resumenMarcasGuarnicion(plato);

  return (
    <View style={[styles.card, aprovechador && styles.cardPegada, esLlevar && styles.cardLlevar]}>
      <View style={[styles.topRow, marcasGuar ? styles.topRowConMarcas : null]}>
        <View style={styles.nombreWrap}>
          <Text style={styles.nombre} numberOfLines={2}>
            {plato?._puesto ? `${plato._puesto}. ` : ''}{nombreVisible}
          </Text>
          {codigoMozo ? (
            <Text style={styles.codigo}>{codigoMozo}</Text>
          ) : null}
          {onToggleFavorito ? (
            <TouchableOpacity
              style={styles.fav}
              onPress={() => onToggleFavorito(plato)}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={esFav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
            >
              <MaterialCommunityIcons
                name={esFav ? 'star' : 'star-outline'}
                size={22}
                color={esFav ? '#FFC107' : '#9E9E9E'}
              />
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.precioRow}>
          <Text style={styles.precio}>S/. {precioMostrar.toFixed(2)}</Text>
          {nQty > 0 ? <Text style={styles.precioMult}>{nQty}x</Text> : null}
        </View>
      </View>
      {marcasGuar ? (
        <Text style={styles.marcas} numberOfLines={2}>{marcasGuar}</Text>
      ) : null}
      <View style={styles.bottomRow}>
        <View style={styles.gvRow}>
          {muestraG ? (
            <TouchableOpacity
              style={styles.btnG}
              onPress={() => onPressG?.(plato)}
              accessibilityRole="button"
              accessibilityLabel="Guarniciones"
            >
              <Text style={styles.gvLetter}>G</Text>
            </TouchableOpacity>
          ) : null}
          {stockTexto ? (
            stockInline ? (
              <Animated.View
                style={[styles.btnStock, stockRojo && styles.btnStockCero, stockAmarillo && styles.btnStockBajo, stockParpadea && { opacity: pulsoStock }]}
                accessibilityLabel={stockEtiqueta || 'Stock'}
              >
                <Text
                  style={[styles.stockLetter, stockAmarillo && styles.stockLetterBajo]}
                  numberOfLines={3}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >{stockEtiqueta || 'Stc:0'}</Text>
              </Animated.View>
            ) : (
              <TouchableOpacity
                style={[styles.btnStock, stockEnCero && styles.btnStockCero, stockAmarillo && styles.btnStockBajo]}
                onPress={() => onPressStock?.(plato)}
                accessibilityRole="button"
                accessibilityLabel={`Stock ${stockTexto}`}
              >
                <Text style={[styles.stockLetter, stockAmarillo && styles.stockLetterBajo]} numberOfLines={1}>Stock</Text>
              </TouchableOpacity>
            )
          ) : null}
          {muestraV ? (
            <TouchableOpacity
              style={styles.btnV}
              onPress={() => onPressV?.(plato)}
              accessibilityRole="button"
              accessibilityLabel="OP, opciones de nombre"
            >
              <Text style={styles.gvLetterOp}>OP</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.qtyRow}>
          {modoAgregar ? (
            <>
              <TouchableOpacity
                style={[styles.qtyBtn, estiloQty]}
                onPress={() => {
                  if (qtyAdd > 1) {
                    setQtyAdd((n) => Math.max(1, n - 1));
                    return;
                  }
                  if (nQty > 0) onDecrement?.(plato);
                }}
                accessibilityLabel="Quitar un plato"
              >
                <MaterialCommunityIcons name="minus" size={iconSizeQty} color={theme.colors.text.white} />
              </TouchableOpacity>
              <Text style={styles.qtyText}>{qtyAdd}</Text>
              <TouchableOpacity
                style={[styles.qtyBtn, estiloQty]}
                onPress={() => setQtyAdd((n) => Math.min(MAX_CANTIDAD_PLATO, n + 1))}
                accessibilityLabel="Sumar uno a agregar"
              >
                <MaterialCommunityIcons name="plus" size={iconSizeQty} color={theme.colors.text.white} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnAgregar, agregarHecho && styles.btnAgregarHecho]}
                onPress={() => {
                  const n = clampCantidadPlato(qtyAdd);
                  setAgregarFlash(true);
                  onAdd?.(plato, n);
                  setQtyAdd(1);
                }}
                accessibilityLabel={`Agregar ${qtyAdd} a la orden`}
              >
                <Text style={styles.btnAgregarText}>Agregar</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.qtyBtn, estiloQty]}
                onPress={() => onDecrement?.(plato)}
                accessibilityLabel="Quitar un plato"
              >
                <MaterialCommunityIcons name="minus" size={iconSizeQty} color={theme.colors.text.white} />
              </TouchableOpacity>
              {cantidadLlevar > 0 ? (
                <View style={styles.qtySplit}>
                  <Text style={styles.qtyText}>{cantidadMesa}</Text>
                  <Text style={styles.qtyLlevar}>+{cantidadLlevar}</Text>
                </View>
              ) : (
                <Text style={styles.qtyText}>{cantidadTotal || 0}</Text>
              )}
              <TouchableOpacity
                style={[styles.qtyBtn, estiloQty]}
                onPress={() => onAdd?.(plato, 1)}
                accessibilityLabel="Sumar un plato"
              >
                <MaterialCommunityIcons name="plus" size={iconSizeQty} color={theme.colors.text.white} />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const makeStyles = (theme) => StyleSheet.create({
  card: {
    backgroundColor: theme.colors.background,
    padding: 12,
    borderRadius: theme.borderRadius?.md || 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardPegada: {
    marginBottom: 0,
    borderRadius: 0,
  },
  cardLlevar: {
    borderWidth: 2,
    borderColor: '#8B5CF6',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  topRowConMarcas: {
    marginBottom: 2,
  },
  marcas: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.text.secondary,
    marginBottom: 8,
  },
  nombreWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingRight: 8,
  },
  nombre: {
    flex: undefined,
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text.primary,
  },
  codigo: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: theme.colors.primary,
    fontVariant: ['tabular-nums'],
  },
  precioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  precio: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  precioMult: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text.secondary,
    fontVariant: ['tabular-nums'],
  },
  btnAgregarHecho: {
    backgroundColor: '#00C851',
  },
  fav: {
    paddingVertical: 2,
    paddingRight: 2,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  gvRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  btnG: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnStock: {
    flexShrink: 1,
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#0f766e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnStockCero: {
    backgroundColor: '#dc2626',
  },
  btnStockBajo: {
    backgroundColor: '#EAB308',
  },
  stockLetter: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 16,
    flexShrink: 1,
  },
  stockLetterBajo: {
    color: '#111827',
  },
  btnV: {
    width: 44,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gvLetter: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 22,
  },
  gvLetterOp: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  btnAgregar: {
    backgroundColor: '#0EA5E9',
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnAgregarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  qtyBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    fontSize: 18,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'center',
    color: theme.colors.text.primary,
  },
  qtySplit: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  qtyLlevar: {
    fontSize: 18,
    fontWeight: '700',
    color: '#8B5CF6',
    marginLeft: 2,
  },
});

export default React.memo(PlatoBuscadorCard, platoBuscadorCardPropsIguales);
