import { SafeAreaProvider } from 'react-native-safe-area-context';
import { EmergencyScreen } from './src/screens/EmergencyScreen';
import { StatusBar } from 'expo-status-bar';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <EmergencyScreen />
    </SafeAreaProvider>
  );
}
