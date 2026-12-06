import React, { useState, useEffect } from "react";
import {
  Text,
  View,
  TextInput,
  TouchableOpacity,
  Alert,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  useWindowDimensions,
  ActivityIndicator,
  DeviceEventEmitter,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "../../config/axiosConfig";
import { useNavigation } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { MotiView, MotiText } from "moti";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
  withRepeat,
  interpolate,
  FadeIn,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import * as Device from "expo-device";
import { LOGIN_AUTH_API } from "../../apiConfig";
import { colors } from "../../constants/colors";
import { useOrientation } from "../../hooks/useOrientation";
import SettingsModal from "../../Components/SettingsModal";
import apiConfig from "../../config/apiConfig";
import { getFallbackApiBase } from "../../config/envDefaults";
import { registerPushAfterLogin } from "../../services/pushNotifications";
import { useSocket } from "../../context/SocketContext";
import PosLogo from "../../Components/PosLogo";
import {
  isJwtExpired,
  clearAuthSession,
  getLastLoginNombre,
  saveLastLoginNombre,
  clearLastLoginNombre,
  LAST_REMEMBER_ME_KEY,
} from "../../utils/authSession";
import { EVT_MOZO_SESSION } from "../../context/DensidadOrdenesContext";
import { useCatalogoPlatos } from "../../context/CatalogoPlatosContext";

const DEVICE_ID_KEY = "gambusinasDeviceId";

async function datosDispositivoMozos() {
  try {
    let deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) {
      deviceId = `moz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      await AsyncStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
    const deviceName = [Device.brand, Device.modelName].filter(Boolean).join(" ") || Platform.OS;
    return { deviceId, deviceName, plataforma: Platform.OS };
  } catch {
    return { plataforma: Platform.OS };
  }
}

// Componente de partículas flotantes
const FloatingParticle = ({ delay = 0, screenHeight, screenWidth }) => {
  const translateY = useSharedValue(screenHeight || 800);
  const opacity = useSharedValue(0);
  const translateX = useSharedValue(Math.random() * (screenWidth || 400));

  useEffect(() => {
    if (!screenHeight || !screenWidth) return;
    
    translateY.value = withRepeat(
      withTiming(-100, {
        duration: 3000 + Math.random() * 2000,
      }),
      -1,
      false
    );
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.6, { duration: 1000 }),
        withTiming(0.2, { duration: 2000 }),
        withTiming(0.6, { duration: 1000 })
      ),
      -1,
      false
    );
  }, [screenHeight, screenWidth]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { translateX: translateX.value },
    ],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: 4,
          height: 4,
          borderRadius: 2,
          backgroundColor: colors.primary,
        },
        animatedStyle,
      ]}
    />
  );
};

// Componente de Bienvenida Elegante
const SuccessWelcomeModal = ({ visible, userName, onClose }) => {
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  const checkScale = useSharedValue(0);
  const checkRotation = useSharedValue(-45);
  const progressWidth = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      // Animación de entrada
      opacity.value = withTiming(1, { duration: 300 });
      scale.value = withSpring(1, { damping: 12, stiffness: 100 });
      
      // Animación del check con delay
      setTimeout(() => {
        checkScale.value = withSpring(1, { damping: 10, stiffness: 150 });
        checkRotation.value = withSpring(0, { damping: 10, stiffness: 150 });
      }, 200);

      // Animación del progreso
      progressWidth.value = withTiming(100, { duration: 2000 });
    } else {
      opacity.value = 0;
      scale.value = 0;
      checkScale.value = 0;
      checkRotation.value = -45;
      progressWidth.value = 0;
    }
  }, [visible]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const checkStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: checkScale.value },
      { rotate: `${checkRotation.value}deg` }
    ],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0, 0, 0, 0.7)",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 1000,
        },
        containerStyle,
      ]}
    >
      <MotiView
        from={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{
          type: "spring",
          damping: 15,
          stiffness: 200,
        }}
        style={{
          backgroundColor: "rgba(26, 26, 26, 0.95)",
          borderRadius: 24,
          padding: 32,
          alignItems: "center",
          justifyContent: "center",
          width: "85%",
          maxWidth: 400,
          borderWidth: 2,
          borderColor: colors.primary,
          shadowColor: colors.primary,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.6,
          shadowRadius: 20,
          elevation: 20,
        }}
      >
        {/* Icono de check animado */}
        <Animated.View style={checkStyle}>
          <View
            style={{
              width: 80,
              height: 80,
              borderRadius: 40,
              backgroundColor: colors.success,
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 24,
              shadowColor: colors.success,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.5,
              shadowRadius: 12,
              elevation: 12,
            }}
          >
            <MaterialCommunityIcons
              name="check"
              size={48}
              color="#FFFFFF"
            />
          </View>
        </Animated.View>

        {/* Título */}
        <Text
          style={{
            fontSize: 24,
            fontWeight: "900",
            color: colors.textPrimary,
            marginBottom: 12,
            textAlign: "center",
            letterSpacing: 1,
          }}
        >
          ¡Bienvenido!
        </Text>

        {/* Nombre del usuario */}
        <Text
          style={{
            fontSize: 20,
            fontWeight: "700",
            color: colors.primary,
            marginBottom: 8,
            textAlign: "center",
          }}
        >
          {userName}
        </Text>

        {/* Mensaje */}
        <Text
          style={{
            fontSize: 16,
            fontWeight: "500",
            color: colors.textSecondary,
            textAlign: "center",
            lineHeight: 22,
          }}
        >
          Sesión iniciada correctamente
        </Text>

        {/* Indicador de progreso animado */}
        <View
          style={{
            marginTop: 24,
            width: "100%",
            height: 4,
            backgroundColor: "rgba(255, 255, 255, 0.1)",
            borderRadius: 2,
            overflow: "hidden",
          }}
        >
          <Animated.View
            style={[
              {
                height: "100%",
                backgroundColor: colors.primary,
                borderRadius: 2,
              },
              progressStyle,
            ]}
          />
        </View>
      </MotiView>
    </Animated.View>
  );
};

// Input con animaciones
const AnimatedInput = ({ label, icon, placeholder, value, onChangeText, error, delay = 0, screenWidth, isLandscape = false, ...props }) => {
  const [isFocused, setIsFocused] = useState(false);
  const shakeX = useSharedValue(0);
  const glowOpacity = useSharedValue(0);

  useEffect(() => {
    if (error) {
      shakeX.value = withSequence(
        withTiming(-5, { duration: 50 }),
        withRepeat(withTiming(5, { duration: 50 }), 3, true),
        withTiming(0, { duration: 50 })
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [error]);

  useEffect(() => {
    glowOpacity.value = withTiming(isFocused ? 1 : 0, { duration: 200 });
  }, [isFocused]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    shadowColor: colors.primary,
    shadowOpacity: interpolate(glowOpacity.value, [0, 1], [0, 0.8]),
    shadowRadius: interpolate(glowOpacity.value, [0, 1], [0, 12]),
    shadowOffset: { width: 0, height: 0 },
    elevation: interpolate(glowOpacity.value, [0, 1], [0, 8]),
  }));

  return (
    <MotiView
      from={{ opacity: 0, translateY: 30 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{
        type: "spring",
        damping: 15,
        delay: delay,
      }}
      style={{ 
        marginBottom: isLandscape ? 20 : 28, 
        width: isLandscape ? "100%" : screenWidth * 0.88, 
        maxWidth: 340, 
        alignSelf: "center" 
      }}
    >
      <Text
        style={{
          fontSize: 14,
          fontWeight: "700",
          marginBottom: 8,
          color: colors.textPrimary,
          textTransform: "uppercase",
          letterSpacing: 1,
        }}
      >
        {label}
      </Text>
      <Animated.View style={[shakeStyle, glowStyle]}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            height: isLandscape 
              ? (screenWidth < 390 ? 48 : 52) 
              : (screenWidth < 390 ? 52 : 56),
            borderWidth: 2,
            borderColor: isFocused ? colors.primary : error ? colors.danger : "rgba(255,255,255,0.2)",
            borderRadius: 16,
            backgroundColor: "rgba(255,255,255,0.1)",
            paddingHorizontal: 16,
          }}
        >
          <MaterialCommunityIcons
            name={icon}
            size={isLandscape ? 20 : 22}
            color={isFocused ? colors.primary : colors.textSecondary}
            style={{ marginRight: 12 }}
          />
          <TextInput
            style={{
              flex: 1,
              height: isLandscape 
                ? (screenWidth < 390 ? 48 : 52) 
                : (screenWidth < 390 ? 52 : 56),
              fontSize: isLandscape ? 15 : 16,
              color: colors.textPrimary,
              fontWeight: "600",
              textAlignVertical: "center",
            }}
            placeholder={placeholder}
            placeholderTextColor="rgba(255,255,255,0.5)"
            onChangeText={onChangeText}
            value={value}
            onFocus={() => {
              setIsFocused(true);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }}
            onBlur={() => setIsFocused(false)}
            {...props}
          />
        </View>
      </Animated.View>
    </MotiView>
  );
};

const Login = () => {
  const navigation = useNavigation();
  const { updateToken } = useSocket();
  const { warm: warmCatalogoPlatos } = useCatalogoPlatos();
  const { width, height } = useWindowDimensions();
  const { isLandscape, isTablet: isTabletOrientation } = useOrientation();
  const isTablet = width > 500;
  const isSmallScreen = width < 390;
  const [nombre, setNombre] = useState("");
  const [dni, setDni] = useState("");
  const [error, setError] = useState({ nombre: false, dni: false });
  const [loading, setLoading] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeUserName, setWelcomeUserName] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [isConfigured, setIsConfigured] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [savedUser, setSavedUser] = useState(false);
  /** Mientras comprobamos AsyncStorage: no mostrar el formulario de login */
  const [restoringSession, setRestoringSession] = useState(true);
  const buttonScale = useSharedValue(1);
  const titlePulse = useSharedValue(1);

  // Sesión válida → entrar. Token vencido → login con el nombre guardado.
  useEffect(() => {
    let alive = true;
    (async () => {
      let didNavigate = false;
      try {
        const [userJson, token, lastNombre, rememberPref] = await Promise.all([
          AsyncStorage.getItem("user"),
          AsyncStorage.getItem("authToken"),
          getLastLoginNombre(),
          AsyncStorage.getItem(LAST_REMEMBER_ME_KEY),
        ]);
        if (!alive) return;
        if (lastNombre) {
          setNombre(lastNombre);
          setSavedUser(true);
        }
        if (rememberPref === "1") setRememberMe(true);
        if (userJson && token && !isJwtExpired(token)) {
          const user = JSON.parse(userJson);
          if (user?._id && user?.name) {
            didNavigate = true;
            updateToken(token);
            warmCatalogoPlatos();
            navigation.replace("Navbar", { username: user.name });
            return;
          }
        }
        if (token && isJwtExpired(token)) {
          await clearAuthSession();
        }
      } catch (e) {
        console.warn("No se pudo restaurar sesión:", e);
      } finally {
        if (alive && !didNavigate) setRestoringSession(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [navigation, updateToken]);

  // Verificar estado de configuración
  useEffect(() => {
    const checkConfig = () => {
      setIsConfigured(apiConfig.isConfigured);
    };
    
    checkConfig();
    const interval = setInterval(checkConfig, 2000); // Verificar cada 2 segundos
    
    return () => clearInterval(interval);
  }, []);

  const handleLogin = async () => {
    // Validación
    if (!nombre.trim()) {
      setError({ nombre: true, dni: false });
      return;
    }
    const dniDigits = dni.replace(/\D/g, "");
    if (!/^\d{6,8}$/.test(dniDigits)) {
      setError({ nombre: false, dni: true });
      return;
    }

    setError({ nombre: false, dni: false });
    setLoading(true);

    // Animación del botón al presionar
    buttonScale.value = withSequence(
      withSpring(1.1, { damping: 10 }),
      withTiming(1, { duration: 200 })
    );

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      // Test de conexión antes de guardar y navegar (evita guardar con IP incorrecta)
      const baseForLogin = apiConfig.baseURL || getFallbackApiBase();
      const testResult = await apiConfig.testConnection(baseForLogin);
      if (!testResult.success) {
        Alert.alert(
          'Error de Conexión',
          testResult.message || 'No se pudo conectar con el servidor. Revisa la IP en Ajustes.'
        );
        setLoading(false);
        return;
      }

      // Usar endpoint que genera JWT: /api/admin/mozos/auth
      const loginURL = apiConfig.isConfigured
        ? apiConfig.getEndpoint('/admin/mozos/auth')
        : apiConfig.baseURL + '/admin/mozos/auth';

      const device = await datosDispositivoMozos();
      const response = await axios.post(
        loginURL,
        {
          username: nombre.trim(),
          password: dni.trim(),
          rememberMe,
          ...device,
        },
        {
          timeout: 15000,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
        }
      );

      const { token, usuario } = response.data;
      console.log("✅ Login exitoso, usuario:", usuario.name, "rol:", usuario.rol);

      // Limpiar datos anteriores
      await AsyncStorage.removeItem("user");
      await AsyncStorage.removeItem("authToken");

      // Guardar usuario Y token JWT
      const userData = {
        _id: usuario.id,
        name: usuario.name,
        rol: usuario.rol,
        permisos: usuario.permisos,
      };

      await AsyncStorage.setItem("user", JSON.stringify(userData));
      await AsyncStorage.setItem("authToken", token);
      await saveLastLoginNombre(usuario.name);
      await AsyncStorage.setItem(LAST_REMEMBER_ME_KEY, rememberMe ? "1" : "0");
      DeviceEventEmitter.emit(EVT_MOZO_SESSION);
      console.log("💾 Usuario y token guardados en AsyncStorage", rememberMe ? "(7d)" : "(12h)");
      updateToken(token);
      warmCatalogoPlatos();

      registerPushAfterLogin(userData._id).catch(() => {});

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Animación de éxito
      buttonScale.value = withSequence(
        withSpring(1.2, { damping: 8 }),
        withTiming(1, { duration: 200 })
      );

      // Mostrar modal de bienvenida elegante
      setWelcomeUserName(usuario.name);
      setShowWelcome(true);
      
      // Auto-cierre y navegación después de 2 segundos
      setTimeout(() => {
        setShowWelcome(false);
        setTimeout(() => {
          // PLAN: Panel es un tab dentro de Navbar (admins lo ven a la izq. de Inicio)
          navigation.replace("Navbar", { username: usuario.name });
        }, 300);
      }, 2000);
    } catch (error) {
      console.error("❌ Error de conexión:", error.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      if (error.code === "ECONNREFUSED" || error.message.includes("Network Error")) {
        Alert.alert(
          "Error de Conexión",
          "No se pudo conectar con el servidor. Verifica que:\n\n1. El backend esté corriendo\n2. Tu teléfono y computadora estén en la misma red WiFi\n3. La IP en apiConfig.js sea correcta"
        );
      } else if (error.response?.status === 401) {
        Alert.alert("Error", "Nombre o DNI incorrectos.");
        setError({ nombre: true, dni: true });
      } else {
        Alert.alert(
          "Error",
          error.response?.data?.message || "Error al conectar con el servidor."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const buttonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  // Animación pulse infinito para marco POS
  useEffect(() => {
    titlePulse.value = withRepeat(
      withSequence(
        withTiming(1.02, { duration: 2000 }),
        withTiming(1, { duration: 2000 })
      ),
      -1,
      true
    );
  }, []);

  // Generar partículas (reducido para mejor rendimiento)
  const particles = Array.from({ length: 8 }, (_, i) => (
    <FloatingParticle key={`particle-${i}`} delay={i * 200} screenHeight={height} screenWidth={width} />
  ));

  const titlePulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: titlePulse.value }],
  }));

  if (restoringSession) {
    return (
      <LinearGradient
        colors={["#C41E3A", "#1A1A1A", "#121212"]}
        style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <ActivityIndicator size="large" color="#FFFFFF" />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={["#C41E3A", "#1A1A1A", "#121212"]}
      style={{ flex: 1 }}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
    >
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        {/* Header con botón de configuración */}
        <View style={{
          position: 'absolute',
          top: 0,
          right: 0,
          left: 0,
          zIndex: 1000,
          paddingTop: Platform.OS === 'ios' ? 10 : 20,
          paddingHorizontal: 20,
          paddingBottom: 10,
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'center',
        }}>
          <TouchableOpacity
            onPress={() => setShowSettings(true)}
            style={{
              padding: 10,
              borderRadius: 20,
              backgroundColor: isConfigured 
                ? 'rgba(34, 197, 94, 0.2)' 
                : 'rgba(239, 68, 68, 0.2)',
              borderWidth: 2,
              borderColor: isConfigured ? '#22C55E' : '#EF4444',
              position: 'relative',
            }}
          >
            <MaterialCommunityIcons 
              name="cog-outline" 
              size={24} 
              color={isConfigured ? '#22C55E' : '#EF4444'} 
            />
            {!isConfigured && (
              <View style={{
                position: 'absolute',
                top: -2,
                right: -2,
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: '#EF4444',
                borderWidth: 2,
                borderColor: '#FFFFFF',
                justifyContent: 'center',
                alignItems: 'center',
              }}>
                <Text style={{
                  color: '#FFFFFF',
                  fontSize: 10,
                  fontWeight: '900',
                }}>!</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              paddingVertical: isLandscape ? height * 0.05 : height * 0.1,
              flexDirection: isLandscape ? "row" : "column",
              paddingHorizontal: isLandscape ? 40 : 0,
            }}
          >
            {/* Partículas flotantes */}
            {particles}

            {/* Título POS - Hero Center con Marco Premium */}
            <MotiView
              from={{ opacity: 0, scale: 1.05 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                type: "spring",
                damping: 15,
                delay: 200,
              }}
              style={{
                marginTop: isLandscape ? 0 : 140,
                marginBottom: isLandscape ? 0 : 32,
                marginRight: isLandscape ? 40 : 0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Animated.View style={titlePulseStyle}>
                <PosLogo
                  width={isLandscape ? 100 : 120}
                  height={isLandscape ? 50 : 60}
                  variant="svg"
                />
              </Animated.View>
            </MotiView>

            {/* Card flotante con inputs */}
            <MotiView
              from={{ opacity: 0, translateY: isLandscape ? 0 : 50 }}
              animate={{ opacity: 1, translateY: 0 }}
              transition={{
                type: "spring",
                damping: 15,
                delay: 300,
              }}
              style={{
                backgroundColor: "rgba(26,26,26,0.6)",
                borderRadius: 32,
                padding: isLandscape ? 28 : (isTablet ? 40 : 32),
                width: isLandscape ? Math.min(width * 0.45, 400) : width * 0.9,
                maxWidth: isLandscape ? 400 : 360,
                alignSelf: "center",
                borderWidth: 1,
                borderColor: "rgba(196,30,58,0.2)",
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 20 },
                shadowOpacity: 0.5,
                shadowRadius: 30,
                elevation: 20,
              }}
            >
              {savedUser ? (
                <Text
                  style={{
                    color: "rgba(255,255,255,0.7)",
                    fontSize: 13,
                    marginBottom: 8,
                    textAlign: "center",
                  }}
                >
                  Hola, {nombre.trim() || "mozo"}. Solo ingresa tu DNI.
                </Text>
              ) : null}

              <AnimatedInput
                label="Nombre Mozo"
                icon="account"
                placeholder="Juan Pérez"
                value={nombre}
                onChangeText={(text) => {
                  setNombre(text);
                  setSavedUser(false);
                  setError(prev => ({ ...prev, nombre: false }));
                }}
                error={error.nombre}
                delay={400}
                screenWidth={width}
                isLandscape={isLandscape}
                autoCapitalize="words"
              />

              {savedUser ? (
                <TouchableOpacity
                  onPress={async () => {
                    setNombre("");
                    setDni("");
                    setSavedUser(false);
                    await clearLastLoginNombre();
                  }}
                  style={{ alignSelf: "flex-end", marginTop: -8, marginBottom: 8 }}
                >
                  <Text style={{ color: "#E8B4B8", fontSize: 13, fontWeight: "600" }}>
                    Cambiar usuario
                  </Text>
                </TouchableOpacity>
              ) : null}

              <AnimatedInput
                label="DNI"
                icon="card-account-details"
                placeholder="DNI o clave"
                value={dni}
                onChangeText={(text) => {
                  setDni(text);
                  setError(prev => ({ ...prev, dni: false }));
                }}
                error={error.dni}
                delay={600}
                screenWidth={width}
                isLandscape={isLandscape}
                keyboardType="numeric"
                maxLength={8}
              />

              <TouchableOpacity
                onPress={() => setRememberMe((v) => !v)}
                activeOpacity={0.8}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginTop: 4,
                  paddingVertical: 8,
                }}
              >
                <MaterialCommunityIcons
                  name={rememberMe ? "checkbox-marked" : "checkbox-blank-outline"}
                  size={24}
                  color={rememberMe ? colors.primary : "rgba(255,255,255,0.55)"}
                />
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "700" }}>
                    Recordarme
                  </Text>
                  <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 2 }}>
                    Mantiene la sesión 1 semana en este dispositivo
                  </Text>
                </View>
              </TouchableOpacity>

              {/* Botón INGRESAR */}
              <Animated.View style={buttonAnimatedStyle}>
                <MotiView
                  from={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    type: "spring",
                    damping: 10,
                    delay: 800,
                  }}
                >
                  <TouchableOpacity
                    style={{
                      backgroundColor: colors.primary,
                      borderRadius: 16,
                      height: isLandscape ? 52 : 60,
                      paddingHorizontal: 32,
                      alignItems: "center",
                      justifyContent: "center",
                      flexDirection: "row",
                      marginTop: isLandscape ? 16 : 24,
                      shadowColor: colors.primary,
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: 0.5,
                      shadowRadius: 16,
                      elevation: 12,
                    }}
                    onPress={handleLogin}
                    disabled={loading}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons
                      name="login"
                      size={28}
                      color="#FFFFFF"
                      style={{ marginRight: 12 }}
                    />
                    <Text
                      style={{
                        color: "#FFFFFF",
                        fontSize: 20,
                        fontWeight: "800",
                        letterSpacing: 2,
                        textTransform: "uppercase",
                      }}
                    >
                      {loading ? "Ingresando..." : "Ingresar"}
                    </Text>
                  </TouchableOpacity>
                </MotiView>
              </Animated.View>
            </MotiView>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
      
      {/* Modal de Bienvenida Elegante */}
      <SuccessWelcomeModal
        visible={showWelcome}
        userName={welcomeUserName}
        onClose={() => setShowWelcome(false)}
      />

      {/* Modal de Configuración del Servidor */}
      <SettingsModal
        visible={showSettings}
        onClose={() => {
          setShowSettings(false);
          // Recargar estado de configuración después de cerrar
          setIsConfigured(apiConfig.isConfigured);
        }}
      />
    </LinearGradient>
  );
};

export default Login;
