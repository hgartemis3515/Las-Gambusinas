import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { cantidadGuarnicionEfectiva } from '../utils/platoGuarniciones';
import { textoOpcionComplemento } from '../utils/precioComplementos';
import { esSeleccionVariantePlato, nombreVisibleConVariante } from '../utils/variantePlato';
import { esLlevarColor, etiquetaLlevarMozo } from '../utils/tipoServicio';
import { useAlertaSalioPrefs } from '../context/AlertaSalioContext';
import { ALERTA_SALIO_COLORES } from '../utils/alertaSalioPrefs';
import { FilaDestelloCaja } from './AlertaSalioFondo';

/**
 * Componente para renderizar una fila compacta de plato en la tabla
 * Diseño: Fila continua sin espacios, fondo de color según estado
 * 🔥 NUEVO: Soporte para platos anulados por cocina
 * 🔥 NUEVO: Soporte para selección de platos a entregar
 */
const FilaPlatoCompacta = ({ 
  plato, 
  onMarcarEntregado,
  onToggleSeleccion,
  onEditarCliente,
  seleccionado = false,
  estilos,
  puedeMarcarEntregado = false,
  countdownEntrega = null,
}) => {
  const subtotal = ((plato.precioUnitario != null ? Number(plato.precioUnitario) : Number(plato.precio || 0)) * plato.cantidad).toFixed(2);
  // SALIO: El mozo solo puede entregar platos que ya salieron de cocina (estado 'salio').
  // 'recoger' pasa a ser solo aviso informativo (sin checkbox).
  const esSalio = String(plato.estado || '').toLowerCase() === 'salio' && !plato.anulado;
  const esSoloAviso = plato.estado === 'recoger' && !plato.anulado;
  const nombreBase = plato.plato?.nombre || plato.nombre || 'Plato desconocido';
  const nombrePlato = nombreVisibleConVariante(nombreBase, plato);
  
  // 🔥 NUEVO: Estilos especiales para plato anulado
  const esAnulado = plato.anulado === true;
  
  // Estilos anulados
  const estilosAnulado = {
    fondo: '#FEE2E2', // bg-red-100
    borde: '#EF4444', // border-red-500
    badgeFondo: '#EF4444',
    badgeTexto: '#FFFFFF',
    textoEstado: 'ANULADO'
  };
  
  const estilosAplicar = esAnulado ? estilosAnulado : (estilos || estilosAnulado);
  
  // 🔥 NUEVO: Handler para toggle de selección
  const handleToggle = () => {
    if (onToggleSeleccion && puedeMarcarEntregado) {
      onToggleSeleccion(plato);
    }
  };
  
  const { prefs } = useAlertaSalioPrefs();
  const pal = ALERTA_SALIO_COLORES[prefs?.color] || ALERTA_SALIO_COLORES.naranja;
  const alertaOn = esSalio && !esAnulado && prefs?.estilo !== 'apagado';
  const bordeAlerta = alertaOn ? pal.chip : estilosAplicar.borde;
  const esEntregaAuto = estilosAplicar.textoEstado === 'ENTREGA AUTO';
  const esEntregadoVisual = !esAnulado && (
    esEntregaAuto || String(estilosAplicar.textoEstado || '').startsWith('ENTREGADO')
  );

  return (
    <FilaDestelloCaja
      on={alertaOn}
      style={[
        styles.fila,
        {
          backgroundColor: estilosAplicar.fondo,
          borderLeftWidth: 4,
          borderLeftColor: bordeAlerta,
          opacity: esAnulado ? 0.6 : 1,
        }
      ]}
    >
      <View style={styles.filaContenido} collapsable={false}>
      {/* Nombre del plato (40%) */}
      <View style={styles.columnaNombre}>
        <Text 
          style={[
            styles.nombre, 
            esAnulado && styles.nombreAnulado
          ]}
        >
          {nombrePlato}
        </Text>
        {/* NUEVO: Badge Para llevar debajo del nombre */}
        {esLlevarColor(plato.tipoServicio) && (
          <View style={styles.paraLlevarBadge}>
            <MaterialCommunityIcons name="bag-personal" size={11} color="#FFFFFF" />
            <Text style={styles.paraLlevarBadgeText}>{etiquetaLlevarMozo(plato.tipoServicio)}</Text>
          </View>
        )}
        {/* Complementos seleccionados */}
        {plato.complementosSeleccionados && plato.complementosSeleccionados.length > 0 && !esAnulado && (
          <View style={{ marginTop: 2, paddingLeft: 0 }}>
            {plato.complementosSeleccionados.filter((comp) => !esSeleccionVariantePlato(comp, plato)).map((comp, i) => (
              <Text
                key={i}
                style={{
                  fontSize: 11,
                  color: esEntregadoVisual ? '#000000' : '#6B7280',
                  fontStyle: 'italic',
                  lineHeight: 16,
                }}
              >
                · {textoOpcionComplemento(comp)} x{cantidadGuarnicionEfectiva(comp, plato)}
              </Text>
            ))}
          </View>
        )}
        {/* 🔥 NUEVO: Mostrar razón de anulación */}
        {esAnulado && plato.anuladoRazon && (
          <Text style={styles.razonAnulacion}>
            ❌ {plato.anuladoRazon}
          </Text>
        )}
        <TouchableOpacity
          style={styles.nombreClientePegado}
          onPress={() => onEditarCliente && onEditarCliente(plato)}
          disabled={!onEditarCliente}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Text style={styles.nombreClientePegadoText} numberOfLines={1}>
            {(plato.clienteNombreLinea || plato.clienteNombreComanda || 'Cliente').toString()}
          </Text>
        </TouchableOpacity>
      </View>
      
      {/* Cantidad (10%) */}
      <View style={styles.columnaCantidad}>
        <Text style={[
          styles.cantidad,
          esAnulado && styles.textoTachado,
          !esAnulado && String(estilosAplicar.textoEstado || '').startsWith('ENTREGADO') && styles.cantidadEntregado,
        ]}>
          x{plato.cantidad || 1}
        </Text>
      </View>
      
      {/* Precio (25%) */}
      <View style={styles.columnaPrecio}>
        <Text style={[styles.precio, esAnulado && styles.textoTachado]}>
          S/. {subtotal}
        </Text>
      </View>
      
      {/* Badge y acción (25%) */}
      <View style={styles.columnaAccion}>
        {/* 🔥 NUEVO: Badge especial para plato anulado */}
        {esAnulado ? (
          <View style={styles.anuladoContainer}>
            <MaterialCommunityIcons name="close-circle" size={18} color="#EF4444" />
            <View style={[styles.badge, { backgroundColor: estilosAplicar.badgeFondo }]}>
              <Text style={[styles.badgeText, { color: estilosAplicar.badgeTexto }]}>
                ANULADO
              </Text>
            </View>
          </View>
        ) : esSalio && onToggleSeleccion && puedeMarcarEntregado ? (
          /* SALIO: Checkbox resaltante — el plato salió de cocina y puede entregarse */
          <TouchableOpacity
            style={[
              styles.checkboxButtonResaltante,
              seleccionado && styles.checkboxButtonResaltanteActivo,
            ]}
            onPress={handleToggle}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialCommunityIcons 
              name={seleccionado ? "checkbox-marked-circle" : "checkbox-blank-circle-outline"} 
              size={26} 
              color={seleccionado ? "#10B981" : "#065F46"} 
            />
            <View style={styles.salioAccionCol}>
              <View style={[styles.badge, { backgroundColor: estilosAplicar.badgeFondo }]}>
                <Text style={[styles.badgeText, { color: estilosAplicar.badgeTexto }]}>
                  {estilosAplicar.textoEstado}
                </Text>
              </View>
              {countdownEntrega ? (
                <Text style={styles.countdownEntrega}>⏱ {countdownEntrega}</Text>
              ) : null}
            </View>
          </TouchableOpacity>
        ) : esSoloAviso ? (
          /* RECOGER: Solo aviso informativo, sin checkbox (aún no salió de cocina) */
          <View style={styles.avisoContainer}>
            <MaterialCommunityIcons name="bell-outline" size={16} color="#F59E0B" />
            <View style={[styles.badge, { backgroundColor: estilosAplicar.badgeFondo }]}>
              <Text style={[styles.badgeText, { color: estilosAplicar.badgeTexto }]}>
                {estilosAplicar.textoEstado}
              </Text>
            </View>
          </View>
        ) : plato.estado === 'entregado' ? (
          <View style={styles.entregadoContainer}>
            <MaterialCommunityIcons name="check-circle" size={18} color={esEntregaAuto ? '#FFFFFF' : '#047857'} />
            <View style={[styles.badge, { backgroundColor: estilosAplicar.badgeFondo, maxWidth: '100%' }]}>
              <Text style={[styles.badgeText, { color: estilosAplicar.badgeTexto, fontSize: esEntregaAuto ? 8 : 10 }]} numberOfLines={2}>
                {estilosAplicar.textoEstado}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.badge, { backgroundColor: estilosAplicar.badgeFondo }]}>
            <Text style={[styles.badgeText, { color: estilosAplicar.badgeTexto }]}>
              {estilosAplicar.textoEstado}
            </Text>
          </View>
        )}
      </View>
      </View>
    </FilaDestelloCaja>
  );
};

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    overflow: 'hidden',
    position: 'relative',
  },
  filaContenido: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 1,
  },
  columnaNombre: {
    flex: 0.4,
    paddingRight: 8,
    paddingBottom: 16,
    position: 'relative',
  },
  columnaCantidad: {
    flex: 0.1,
    alignItems: 'center',
  },
  columnaPrecio: {
    flex: 0.25,
    alignItems: 'flex-end',
    paddingRight: 8,
  },
  columnaAccion: {
    flex: 0.25,
    alignItems: 'flex-end',
  },
  nombre: {
    fontSize: 15,
    fontWeight: '500',
    color: '#111827',
    flexWrap: 'wrap',
  },
  nombreClientePegado: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    maxWidth: '100%',
    backgroundColor: '#5B21B6',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  nombreClientePegadoText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  nombreAnulado: {
    textDecorationLine: 'line-through',
    color: '#991B1B',
  },
  textoTachado: {
    textDecorationLine: 'line-through',
    color: '#9CA3AF',
  },
  razonAnulacion: {
    fontSize: 11,
    color: '#DC2626',
    fontStyle: 'italic',
    marginTop: 2,
  },
  cantidad: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  cantidadEntregado: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  precio: {
    fontSize: 15,
    fontWeight: '700',
    color: '#065F46',
  },
  checkboxButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  // SALIO: Checkbox resaltante con halo verde para llamar la atención del mozo
  checkboxButtonResaltante: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.12)', // halo verde suave
  },
  checkboxButtonResaltanteActivo: {
    backgroundColor: 'rgba(16, 185, 129, 0.28)', // más saturado al seleccionar
  },
  salioAccionCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  countdownEntrega: {
    fontSize: 13,
    fontWeight: '800',
    color: '#047857',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.4,
  },
  avisoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  entregadoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  anuladoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  // NUEVO: Badge Para llevar (debajo del nombre del plato)
  paraLlevarBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#8B5CF6', // Púrpura
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    marginTop: 3,
    gap: 3,
    alignSelf: 'flex-start',
  },
  paraLlevarBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});

export default FilaPlatoCompacta;


