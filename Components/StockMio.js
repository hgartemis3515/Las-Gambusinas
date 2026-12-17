import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSequence, withTiming,
} from 'react-native-reanimated';
import { themeLight } from '../constants/theme';
import { armarFranja, cambioStock } from '../utils/stockMio.cjs';

const ESTADOS = {
  suficiente: { forma: '●', palabra: 'Suficiente' },
  bajo: { forma: '▲', palabra: 'Bajo' },
  agotado: { forma: '✕', palabra: 'Agotado' },
  sinDato: { forma: '—', palabra: 'Sin dato' },
  desconectado: { forma: '⚠', palabra: 'Sin conexión' },
};

function useReducirMovimiento() {
  const [reducir, setReducir] = useState(true);
  useEffect(() => {
    let vigente = true;
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (valor) => {
      vigente = false;
      setReducir(valor);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((valor) => {
      if (vigente) setReducir(valor);
    }).catch(() => {});
    return () => {
      vigente = false;
      sub.remove();
    };
  }, []);
  return reducir;
}

function Boton({ label, icono, onPress, disabled, styles }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.boton, (pressed || disabled) && styles.atenuado]}
    >
      {icono ? <MaterialCommunityIcons name={icono} size={20} style={styles.texto} /> : <Text style={styles.texto}>{label}</Text>}
    </Pressable>
  );
}

function StockChip({ chip, styles, compacto = false, cantidadAnimada, reposicion, reducir }) {
  const { forma, palabra } = ESTADOS[chip.estado];
  const color = styles[chip.estado];
  const saldo = `${chip.texto}${chip.texto !== '—' && chip.unidad ? ` ${chip.unidad}` : ''}`;
  return (
    <View
      accessible={!compacto}
      accessibilityLabel={`${chip.nombre}, ${palabra}, ${chip.texto === '—' ? 'saldo sin dato' : saldo}`}
      style={[styles.chip, !compacto && styles.chipFranja, styles[`borde_${chip.estado}`]]}
    >
      {!compacto && (
        <View style={styles.tituloChip}>
          <Text numberOfLines={1} style={styles.nombreChip}>{chip.nombre}</Text>
          {reposicion && (
            <Animated.Text
              entering={reducir ? undefined : FadeIn.duration(200)}
              exiting={reducir ? undefined : FadeOut.duration(150)}
              style={[styles.estado, styles.suficiente]}
            >
              +{reposicion.cantidad}
            </Animated.Text>
          )}
        </View>
      )}
      <View style={styles.saldo}>
        <Text importantForAccessibility="no" style={[styles.estado, color]}>{forma} {palabra}</Text>
        <Animated.Text style={[styles.cantidad, cantidadAnimada]}>{saldo}</Animated.Text>
      </View>
    </View>
  );
}

const EASE_SALIDA = Easing.out(Easing.cubic);
const pasoPulso = { duration: 200, easing: EASE_SALIDA };

function ChipEnFranja({ chip, styles, reducir }) {
  const anterior = useRef(null);
  const [reposicion, setReposicion] = useState(null);
  const escala = useSharedValue(1);
  const anillo = useSharedValue(0);
  const opacidad = useSharedValue(1);
  const desplazamiento = useSharedValue(0);
  const pulso = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  const aviso = useAnimatedStyle(() => ({
    opacity: anillo.value <= 1 ? anillo.value : 2 - anillo.value,
    transform: [{ scale: 1 + anillo.value * 0.035 }],
  }));
  const numero = useAnimatedStyle(() => ({ opacity: opacidad.value, transform: [{ translateY: desplazamiento.value }] }));

  useEffect(() => {
    const previo = anterior.current;
    anterior.current = { cantidad: chip.cantidad };
    if (chip.estado === 'desconectado' || previo?.cantidad == null || chip.cantidad == null || previo.cantidad === chip.cantidad) return;
    const cambio = cambioStock(previo, chip);
    if (cambio?.reposicion) setReposicion({ cantidad: cambio.reposicion });
    if (cambio?.agotado) setReposicion(null);
    if (cambio?.agotado && !reducir) {
      anillo.value = 0;
      anillo.value = withSequence(
        withTiming(1, pasoPulso), withTiming(2, pasoPulso), withTiming(0, { duration: 0 }),
        withTiming(1, pasoPulso), withTiming(2, pasoPulso),
      );
    } else if (!cambio?.agotado) {
      const timing = { duration: reducir ? 120 : 180, easing: EASE_SALIDA };
      opacidad.value = 0.45;
      opacidad.value = withTiming(1, timing);
      if (!reducir) {
        desplazamiento.value = 6;
        desplazamiento.value = withTiming(0, timing);
      }
      if (chip.estado === 'bajo' && previo.cantidad > 2.0004 && !reducir) {
        escala.value = withSequence(withTiming(1.05, { duration: 120 }), withTiming(1, { duration: 120 }));
      }
    }
  }, [chip.cantidad, chip.estado, reducir, escala, anillo, opacidad, desplazamiento]);

  useEffect(() => {
    if (!reducir && chip.estado === 'agotado') return;
    cancelAnimation(anillo);
    anillo.value = 0;
  }, [reducir, chip.estado, anillo]);

  useEffect(() => {
    if (!reducir && chip.estado !== 'desconectado') return;
    cancelAnimation(escala);
    cancelAnimation(desplazamiento);
    escala.value = 1;
    desplazamiento.value = 0;
    if (chip.estado === 'desconectado') setReposicion(null);
  }, [reducir, chip.estado, escala, desplazamiento]);

  useEffect(() => {
    if (!reposicion) return undefined;
    const tiempo = setTimeout(() => setReposicion(null), 3000);
    return () => clearTimeout(tiempo);
  }, [reposicion]);

  return (
    <Animated.View style={pulso}>
      <Animated.View pointerEvents="none" style={[styles.anillo, aviso]} />
      <StockChip {...{ chip, styles, reposicion, reducir }} cantidadAnimada={numero} />
    </Animated.View>
  );
}

function horaDe(valor) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? '' : fecha.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function StockMioFranja({ stock, theme, onElegir }) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const reducir = useReducirMovimiento();
  const chips = useMemo(() => armarFranja(stock.claves, stock.items, stock.catalogo || [], stock.conectado),
    [stock.claves, stock.items, stock.catalogo, stock.conectado]);
  const anteriores = useRef(new Map());
  useEffect(() => {
    const avisos = chips.flatMap((chip) => {
      const cambio = cambioStock(anteriores.current.get(chip.clave), chip);
      if (cambio?.agotado) return [`${chip.nombre} agotado`];
      if (cambio?.reposicion) return [`${chip.nombre}, reposición de ${cambio.reposicion} ${chip.unidad}`.trim()];
      return [];
    });
    anteriores.current = new Map(chips.map((chip) => [chip.clave, chip]));
    if (avisos.length) AccessibilityInfo.announceForAccessibility(avisos.join('. '));
  }, [chips]);

  const hora = horaDe(stock.actualizado);
  const estado = !stock.conectado ? `Sin conexión${hora ? ` · ${hora}` : ''}` : stock.error;
  const opacidad = useSharedValue(estado ? 0.55 : 1);
  const estiloConexion = useAnimatedStyle(() => ({ opacity: opacidad.value }));
  useEffect(() => {
    opacidad.value = withTiming(estado ? 0.55 : 1, { duration: estado ? 300 : 200 });
  }, [estado, opacidad]);
  return (
    <View style={styles.franja}>
      <View style={styles.cabecera}>
        <View style={styles.encabezado}>
          <Text accessibilityRole="header" style={styles.titulo}>Mi stock</Text>
          {estado ? (
            <Text style={styles.secundario}>
              {!stock.conectado && <MaterialCommunityIcons name="wifi-off" size={14} />} {estado}
            </Text>
          ) : null}
        </View>
        <Boton label="Elegir" onPress={onElegir} styles={styles} />
      </View>
      {chips.length > 0 && (
        <Animated.View style={estiloConexion}>
          <ScrollView horizontal contentContainerStyle={styles.filaChips}>
            {chips.map((chip) => <ChipEnFranja key={chip.clave} {...{ chip, styles, reducir }} />)}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

function normalizar(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function StockMioSelector({ stock, theme, onClose }) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { catalogo, conectado, max } = stock;
  const [claves, setClaves] = useState(() => stock.claves);
  const [busqueda, setBusqueda] = useState('');
  const [familia, setFamilia] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const fichas = catalogo || [];
  const familias = [...new Map(fichas.filter((f) => f.familiaId).map((f) => [f.familiaId, f.familia || f.familiaId]))];
  const filtro = normalizar(busqueda);
  const resultados = fichas.filter((f) => (!familia || familia === f.familiaId) && normalizar(f.nombre || f.clave).includes(filtro));
  const elegidos = armarFranja(claves, stock.items, fichas, conectado);
  const fichaChip = new Map(armarFranja(resultados.map((f) => f.clave), stock.items, fichas, conectado, resultados.length)
    .map((chip) => [chip.clave, chip]));
  const limite = claves.length >= max;
  const bloqueado = !conectado || guardando;
  const cambio = claves.length !== stock.claves.length || claves.some((clave, i) => clave !== stock.claves[i]);

  const marcar = (clave) => setClaves((s) => (s.includes(clave) ? s.filter((k) => k !== clave) : s.length < max ? [...s, clave] : s));
  const mover = (i, paso) => setClaves((s) => {
    const orden = [...s];
    [orden[i], orden[i + paso]] = [orden[i + paso], orden[i]];
    return orden;
  });

  async function guardar() {
    setGuardando(true);
    setError('');
    try {
      if (await stock.guardar(claves)) onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View style={styles.panel}>
        <View style={styles.cabecera}>
          <Boton label="Cerrar selector" icono="close" onPress={onClose} styles={styles} />
          <Text accessibilityRole="header" style={[styles.titulo, styles.encabezado]}>Elegir productos</Text>
          <Boton label={guardando ? 'Guardando…' : 'Guardar'} onPress={guardar} disabled={bloqueado || !cambio || claves.length > max} styles={styles} />
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.texto}>{error}</Text> : null}
        {!conectado && <Text style={styles.texto}>Sin conexión. La selección se puede cambiar cuando vuelva la red.</Text>}
        <FlatList
          data={resultados}
          keyExtractor={(f) => f.clave}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={(
            <View>
              <Text accessibilityRole="header" style={styles.titulo}>Elegidos ({claves.length} de {max})</Text>
              {limite && <Text style={styles.secundario}>Máximo de {max}. Quita un producto para agregar otro.</Text>}
              {elegidos.length === 0 && <Text style={styles.secundario}>Marca los productos que quieres ver.</Text>}
              {elegidos.map((chip, i) => (
                <View key={chip.clave} style={styles.fila}>
                  <View style={styles.encabezado}>
                    <Text style={styles.texto}>{chip.nombre}</Text>
                    <StockChip compacto {...{ chip, styles }} />
                  </View>
                  <Boton label={`Subir ${chip.nombre}`} icono="arrow-up" onPress={() => mover(i, -1)} disabled={bloqueado || i === 0} styles={styles} />
                  <Boton label={`Bajar ${chip.nombre}`} icono="arrow-down" onPress={() => mover(i, 1)} disabled={bloqueado || i === claves.length - 1} styles={styles} />
                  <Boton label={`Quitar ${chip.nombre}`} icono="close" onPress={() => marcar(chip.clave)} disabled={bloqueado} styles={styles} />
                </View>
              ))}
              <TextInput style={styles.buscador} placeholder="Buscar producto…" accessibilityLabel="Buscar producto" value={busqueda} onChangeText={setBusqueda} placeholderTextColor={theme.colors.text.secondary} />
              <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filaChips}>
                {[[null, 'Todas'], ...familias].map(([id, nombre]) => (
                  <Pressable key={id ?? ''} onPress={() => setFamilia(id)} accessibilityRole="button" accessibilityState={{ selected: familia === id }} style={[styles.boton, familia === id && styles.familiaActiva]}>
                    <Text style={styles.texto}>{nombre}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}
          ListEmptyComponent={
            catalogo ? <Text style={styles.secundario}>{filtro || familia ? 'No hay productos con esos filtros.' : 'No hay productos para elegir.'}</Text>
              : conectado && stock.error ? <Boton label="Volver a cargar el catálogo" onPress={stock.cargarCatalogo} styles={styles} />
                : conectado ? <ActivityIndicator accessibilityLabel="Cargando catálogo" color={theme.colors.primary} /> : null
          }
          renderItem={({ item }) => {
            const marcado = claves.includes(item.clave);
            const disabled = bloqueado || (limite && !marcado);
            const chip = fichaChip.get(item.clave);
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: marcado, disabled }}
                accessibilityLabel={`${chip.nombre}, ${item.familia || 'sin familia'}, ${ESTADOS[chip.estado].palabra}${chip.cantidad == null ? '' : `, ${chip.texto} ${chip.unidad}`}`}
                disabled={disabled}
                onPress={() => marcar(item.clave)}
                style={({ pressed }) => [styles.fila, (pressed || disabled) && styles.atenuado]}
              >
                <MaterialCommunityIcons name={marcado ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={theme.colors.text.primary} />
                <View style={styles.encabezado}>
                  <Text style={styles.texto}>{chip.nombre}</Text>
                  {!!item.familia && <Text style={styles.secundario}>{item.familia}</Text>}
                </View>
                <StockChip compacto {...{ chip, styles }} />
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
}

const makeStyles = (theme) => {
  const { colors, borderRadius, spacing } = theme;
  const oscuro = themeLight.colors.text.primary;
  return StyleSheet.create({
    franja: { marginBottom: spacing.sm },
    cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    encabezado: { flex: 1 },
    titulo: { fontSize: 16, color: colors.text.primary, fontWeight: '700' },
    texto: { fontSize: 16, color: colors.text.primary },
    secundario: { fontSize: 14, color: colors.text.secondary },
    boton: { minWidth: 48, minHeight: 48, paddingHorizontal: spacing.sm, justifyContent: 'center', alignItems: 'center' },
    familiaActiva: { borderBottomWidth: 2, borderColor: colors.primary },
    filaChips: { gap: spacing.sm, paddingVertical: spacing.xs },
    fila: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingVertical: spacing.xs },
    chip: { alignSelf: 'flex-start', maxWidth: '56%', padding: spacing.xs, borderWidth: 1, borderRadius: borderRadius.sm, borderColor: colors.border, backgroundColor: colors.surface },
    chipFranja: { width: 160, maxWidth: '100%', paddingHorizontal: spacing.sm },
    tituloChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    nombreChip: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text.primary },
    saldo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
    estado: { fontSize: 12, fontWeight: '700', borderRadius: borderRadius.sm, paddingHorizontal: spacing.xs },
    cantidad: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'], color: colors.text.primary },
    suficiente: { backgroundColor: colors.secondary, color: oscuro },
    bajo: { backgroundColor: colors.warning, color: oscuro },
    agotado: { backgroundColor: colors.primary, color: colors.text.white },
    sinDato: { color: colors.text.secondary },
    desconectado: { color: colors.text.secondary },
    borde_suficiente: { borderColor: colors.secondary },
    borde_bajo: { borderColor: colors.warning },
    borde_agotado: { borderColor: colors.primary },
    borde_sinDato: { borderStyle: 'dashed', borderColor: colors.text.secondary },
    anillo: { ...StyleSheet.absoluteFillObject, borderRadius: borderRadius.sm, borderWidth: 2, borderColor: colors.primary },
    atenuado: { opacity: 0.55 },
    overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', backgroundColor: colors.shadow, zIndex: 8, elevation: 8 },
    panel: { height: '88%', backgroundColor: colors.surface, borderTopLeftRadius: borderRadius.xl, borderTopRightRadius: borderRadius.xl, padding: spacing.md },
    buscador: { minHeight: 48, marginTop: spacing.sm, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.text.secondary, borderRadius: borderRadius.sm, fontSize: 16, color: colors.text.primary },
  });
};
