import React, { useState } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  StyleSheet, 
  ScrollView, 
  Alert, 
  Switch,
  ActivityIndicator,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import { MapPin, Crosshair, AlertTriangle, Settings, Send, ChevronDown, ChevronUp, HeartPulse, Car, Activity, Bone } from 'lucide-react-native';
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';

// Common afflictions for easy selection
const AFFLICTIONS = [
  { id: 'inconsciente', label: 'Paciente Inconsciente', icon: <HeartPulse color="#FF3B30" size={24} /> },
  { id: 'accidente', label: 'Accidente de Tránsito', icon: <Car color="#FF9500" size={24} /> },
  { id: 'pecho', label: 'Dolor de Pecho', icon: <Activity color="#FF3B30" size={24} /> },
  { id: 'fractura', label: 'Fractura / Caída', icon: <Bone color="#FFCC00" size={24} /> },
];

const SIMULATED_POINTS = [
  { id: '1', name: 'El Cable', lat: 5.0560, lon: -75.4859 },
  { id: '2', name: 'Plaza de Bolívar', lat: 5.0678, lon: -75.5173 },
  { id: '3', name: 'Terminal', lat: 5.0423, lon: -75.5012 },
];

export const EmergencyScreen = () => {
  // 1. Location Block State
  const [address, setAddress] = useState('');
  const [coordinates, setCoordinates] = useState<{lat: number, lon: number} | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  // 2. Incident Block State
  const [selectedAffliction, setSelectedAffliction] = useState<string | null>(null);
  const [details, setDetails] = useState('');

  // 3. Technical Block State
  const [showTechConfig, setShowTechConfig] = useState(false);
  const [backendEngine, setBackendEngine] = useState<'N8N' | 'LANGCHAIN'>('N8N');

  // 4. Success Modal State
  const [isSending, setIsSending] = useState(false);
  const [successData, setSuccessData] = useState<{
    reportId: string;
    timestamp: string;
    description: string;
    address: string;
    engine: string;
  } | null>(null);

  const handleGetLocation = async () => {
    setIsLocating(true);
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permiso Denegado', 'Se necesita acceso a la ubicación para encontrar emergencias.');
        setIsLocating(false);
        return;
      }

      let location = await Location.getCurrentPositionAsync({});
      setCoordinates({
        lat: location.coords.latitude,
        lon: location.coords.longitude
      });
      
      // Reverse Geocoding
      const geocode = await Location.reverseGeocodeAsync({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude
      });

      if (geocode && geocode.length > 0) {
        const place = geocode[0];
        const streetInfo = [place.street, place.streetNumber].filter(Boolean).join(' ');
        const cityInfo = place.city || place.subregion || place.district;
        const formattedAddress = [streetInfo, cityInfo, place.region].filter(Boolean).join(', ');
        setAddress(formattedAddress);
      } else {
        setAddress('');
      }

    } catch (error) {
      Alert.alert('Error', 'No se pudo obtener la ubicación o la dirección.');
    } finally {
      setIsLocating(false);
    }
  };

  const setSimulatedLocation = (point: {name: string, lat: number, lon: number}) => {
    setCoordinates({ lat: point.lat, lon: point.lon });
    setAddress(point.name);
  };

  const handleAfflictionSelect = (label: string) => {
    setSelectedAffliction(label);
  };

  const handleDispatch = async () => {
    if (!coordinates) {
      Alert.alert('Ubicación Requerida', 'Debes usar el GPS o seleccionar un punto específico para continuar.');
      return;
    }
    if (!details.trim()) {
      Alert.alert('Descripción Requerida', 'Por favor describe brevemente la emergencia antes de enviar el reporte.');
      return;
    }

    // Prepare JSON exactly as N8N expects
    const date = new Date();
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const reportId = `REP-${yyyy}${mm}${dd}-${uuidv4().substring(0,4).toUpperCase()}`;
    
    let fullDescription = selectedAffliction ? selectedAffliction : '';
    if (details.trim()) {
      fullDescription += fullDescription ? `. ${details.trim()}` : details.trim();
    }

    const payload = {
      reportId: reportId,
      timestamp: date.toISOString(),
      description: fullDescription,
      location: {
        address: address || 'No proporcionada',
        latitude: coordinates?.lat || 0,
        longitude: coordinates?.lon || 0
      }
    };

    setIsSending(true);
    try {
      const n8nUrl = process.env.EXPO_PUBLIC_WEBHOOK_URL
        || 'https://project-sw3.app.n8n.cloud/webhook/emergency_report';
      const langchainUrl = process.env.EXPO_PUBLIC_LANGCHAIN_URL
        || 'https://phantom-posture-aluminum.ngrok-free.dev/emergency_report';

      const webhookUrl = backendEngine === 'LANGCHAIN' ? langchainUrl : n8nUrl;

      console.log(`Enviando a [${backendEngine}]: ${webhookUrl}`);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      // ngrok free tier requires this header to skip the browser warning page
      if (backendEngine === 'LANGCHAIN') {
        headers['ngrok-skip-browser-warning'] = 'true';
      }

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Error del servidor [${response.status}]:`, errorText);
        throw new Error(`Error ${response.status}: ${errorText.substring(0, 100)}`);
      }

      setSuccessData({
        reportId,
        timestamp: date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'medium' }),
        description: fullDescription,
        address: payload.location.address,
        engine: backendEngine,
      });
    } catch (error: any) {
      Alert.alert(
        'Error de Red Detallado',
        `No se pudo enviar. Detalle: ${error?.message || String(error)}`
      );
      console.error(error);
    } finally {
      setIsSending(false);
    }
  };

  const handleCloseModal = () => {
    setSuccessData(null);
    setSelectedAffliction(null);
    setDetails('');
    setCoordinates(null);
    setAddress('');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <AlertTriangle color="#FF3B30" size={28} />
        <Text style={styles.headerTitle}>Emergencia Médica</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        
        {/* BLOQUE DE UBICACIÓN */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>1. ¿Dónde es la emergencia?</Text>
          
          <TouchableOpacity 
            style={[styles.gpsButton, isLocating && styles.gpsButtonDisabled]} 
            onPress={handleGetLocation}
            disabled={isLocating}
          >
            {isLocating ? <ActivityIndicator color="#fff" /> : <Crosshair color="#fff" size={20} />}
            <Text style={styles.gpsButtonText}>Usar mi GPS Actual</Text>
          </TouchableOpacity>

          {(coordinates) && (
            <Text style={styles.coordText}>
              Lat: {coordinates.lat.toFixed(6)}, Lon: {coordinates.lon.toFixed(6)}
            </Text>
          )}

          <View style={styles.inputContainer}>
            <MapPin color="#8E8E93" size={20} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Dirección o Punto de Referencia"
              placeholderTextColor="#8E8E93"
              value={address}
              onChangeText={setAddress}
            />
          </View>

          <Text style={styles.subLabel}>Puntos Específicos:</Text>
          <View style={styles.tagsContainer}>
            {SIMULATED_POINTS.map(point => (
              <TouchableOpacity 
                key={point.id} 
                style={styles.tag}
                onPress={() => setSimulatedLocation(point)}
              >
                <Text style={styles.tagText}>{point.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* BLOQUE DEL INCIDENTE */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>2. ¿Qué Sucedió?</Text>
          <Text style={styles.subLabel}>Selecciona la opción más cercana:</Text>
          
          <View style={styles.afflictionGrid}>
            {AFFLICTIONS.map((item) => {
              const isSelected = selectedAffliction === item.label;
              return (
                <TouchableOpacity 
                  key={item.id}
                  style={[styles.afflictionCard, isSelected && styles.afflictionCardSelected]}
                  onPress={() => handleAfflictionSelect(item.label)}
                >
                  {item.icon}
                  <Text style={[styles.afflictionText, isSelected && styles.afflictionTextSelected]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>

          <Text style={styles.subLabel}>Detalles adicionales (Opcional):</Text>
          <TextInput
            style={styles.textArea}
            placeholder="Ej: El paciente tiene unos 50 años, respira con dificultad..."
            placeholderTextColor="#8E8E93"
            multiline
            numberOfLines={3}
            value={details}
            onChangeText={setDetails}
          />
        </View>

        {/* BLOQUE TÉCNICO OCULTO */}
        <View style={[styles.card, { backgroundColor: '#F2F2F7', elevation: 0, borderWidth: 1, borderColor: '#E5E5EA' }]}>
          <TouchableOpacity 
            style={styles.techHeader} 
            onPress={() => setShowTechConfig(!showTechConfig)}
            activeOpacity={0.7}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Settings color="#8E8E93" size={20} />
              <Text style={styles.techTitle}>Configuración Técnica (Dev)</Text>
            </View>
            {showTechConfig ? <ChevronUp color="#8E8E93" size={20}/> : <ChevronDown color="#8E8E93" size={20}/>}
          </TouchableOpacity>
          
          {showTechConfig && (
            <View style={styles.techContent}>
              <Text style={styles.techDescription}>
                Envío de JSON a N8n. (Visualiza la consola de Expo)
              </Text>
              <View style={styles.switchContainer}>
                <Text style={[styles.switchLabel, backendEngine === 'N8N' && styles.switchLabelActive]}>N8n (Flujo 15)</Text>
                <Switch
                  value={backendEngine === 'LANGCHAIN'}
                  onValueChange={(val) => setBackendEngine(val ? 'LANGCHAIN' : 'N8N')}
                  trackColor={{ false: '#D1D1D6', true: '#0A84FF' }}
                  thumbColor="#fff"
                />
                <Text style={[styles.switchLabel, backendEngine === 'LANGCHAIN' && styles.switchLabelActive]}>LangChain</Text>
              </View>
            </View>
          )}
        </View>

      </ScrollView>

      {/* FOOTER ACTIONS */}
      <View style={styles.footer}>
        <TouchableOpacity 
          style={[styles.dispatchButton, isSending && styles.dispatchButtonDisabled]} 
          onPress={handleDispatch}
          disabled={isSending}
        >
          {isSending 
            ? <ActivityIndicator color="#fff" style={{ marginRight: 8 }} />
            : <Send color="#fff" size={22} style={{ marginRight: 8 }} />
          }
          <Text style={styles.dispatchButtonText}>
            {isSending ? 'ENVIANDO REPORTE...' : 'SOLICITAR AMBULANCIA'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* SUCCESS MODAL */}
      <Modal
        visible={!!successData}
        transparent
        animationType="slide"
        onRequestClose={handleCloseModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalIconBadge}>
                <Text style={styles.modalIconText}>✅</Text>
              </View>
              <Text style={styles.modalTitle}>Reporte Enviado</Text>
              <Text style={styles.modalSubtitle}>La central está coordinando la ayuda</Text>
            </View>

            {/* Divider */}
            <View style={styles.modalDivider} />

            {/* Data Rows */}
            <View style={styles.modalRow}>
              <Text style={styles.modalRowLabel}>ID del Reporte</Text>
              <Text style={styles.modalRowValue}>{successData?.reportId}</Text>
            </View>
            <View style={styles.modalRow}>
              <Text style={styles.modalRowLabel}>Fecha y Hora</Text>
              <Text style={styles.modalRowValue}>{successData?.timestamp}</Text>
            </View>
            <View style={styles.modalRow}>
              <Text style={styles.modalRowLabel}>Ubicación</Text>
              <Text style={styles.modalRowValue} numberOfLines={2}>{successData?.address}</Text>
            </View>
            <View style={styles.modalRow}>
              <Text style={styles.modalRowLabel}>Descripción</Text>
              <Text style={styles.modalRowValue} numberOfLines={3}>{successData?.description}</Text>
            </View>
            <View style={styles.modalRow}>
              <Text style={styles.modalRowLabel}>Motor</Text>
              <View style={styles.modalBadge}>
                <Text style={styles.modalBadgeText}>{successData?.engine}</Text>
              </View>
            </View>

            {/* Close Button */}
            <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseModal}>
              <Text style={styles.modalCloseText}>Cerrar y Nuevo Reporte</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F2F7', // iOS Light Gray Background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  headerTitle: {
    color: '#1C1C1E',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginLeft: 10,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 120,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  sectionTitle: {
    color: '#1C1C1E',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 16,
  },
  gpsButton: {
    backgroundColor: '#0A84FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
  gpsButtonDisabled: {
    backgroundColor: '#0A84FF80',
  },
  gpsButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  coordText: {
    color: '#34C759',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F2F2F7',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    color: '#1C1C1E',
    fontSize: 16,
    paddingVertical: 14,
  },
  subLabel: {
    color: '#8E8E93',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    backgroundColor: '#E5E5EA',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
  },
  tagText: {
    color: '#1C1C1E',
    fontSize: 13,
    fontWeight: '500',
  },
  afflictionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  afflictionCard: {
    width: '48%',
    backgroundColor: '#F2F2F7',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  afflictionCardSelected: {
    backgroundColor: '#E5F1FF',
    borderColor: '#0A84FF',
  },
  afflictionText: {
    color: '#1C1C1E',
    fontWeight: '600',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  afflictionTextSelected: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  textArea: {
    backgroundColor: '#F2F2F7',
    borderRadius: 12,
    color: '#1C1C1E',
    fontSize: 16,
    padding: 14,
    minHeight: 80,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  techHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  techTitle: {
    color: '#8E8E93',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  techContent: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#D1D1D6',
  },
  techDescription: {
    color: '#8E8E93',
    fontSize: 13,
    marginBottom: 16,
  },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  switchLabel: {
    color: '#8E8E93',
    fontSize: 14,
    fontWeight: '600',
  },
  switchLabelActive: {
    color: '#1C1C1E',
    fontWeight: '700',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    paddingBottom: 30,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 10,
  },
  dispatchButton: {
    backgroundColor: '#FF3B30', // Urgent Red
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    borderRadius: 14,
    shadowColor: '#FF3B30',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 8,
  },
  dispatchButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dispatchButtonDisabled: {
    backgroundColor: '#FF3B3080',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 20,
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  modalIconBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E8F9EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalIconText: {
    fontSize: 36,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1C1C1E',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#8E8E93',
    fontWeight: '500',
  },
  modalDivider: {
    height: 1,
    backgroundColor: '#F2F2F7',
    marginBottom: 16,
  },
  modalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F2F2F7',
  },
  modalRowLabel: {
    color: '#8E8E93',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  modalRowValue: {
    color: '#1C1C1E',
    fontSize: 13,
    fontWeight: '600',
    flex: 2,
    textAlign: 'right',
  },
  modalBadge: {
    backgroundColor: '#E5F1FF',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modalBadgeText: {
    color: '#0A84FF',
    fontWeight: '700',
    fontSize: 13,
  },
  modalCloseButton: {
    marginTop: 24,
    backgroundColor: '#1C1C1E',
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  modalCloseText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
});
