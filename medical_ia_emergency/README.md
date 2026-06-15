# Medical IA Emergency

Aplicación móvil para el Despacho y Enrutamiento Crítico de Ambulancias (Logística de Alta Prioridad). Esta interfaz captura las emergencias y se conecta al flujo orquestador de N8n y LangChain.

## Distribución y Pruebas (APK)

El proyecto está configurado para distribuirse internamente sin necesidad de las tiendas oficiales de Android/iOS mediante EAS Build.

### Descargar el APK (Preview)
*Enlace al último APK generado:* **[Descargar APK e Instalar](https://expo.dev/accounts/juanfe_004/projects/medical_ia_emergency/builds/db5dad93-4e2f-4e51-a26a-09c0d22a3dbd)**

### Instrucciones de Instalación (Android)
1. Descarga el archivo `.apk` desde el enlace anterior.
2. Abre el archivo descargado en tu dispositivo Android.
3. Si el sistema te lo solicita, habilita la opción de **"Instalar aplicaciones de fuentes desconocidas"** para tu navegador o gestor de archivos.
4. Completa la instalación y abre la aplicación.

## Variables de Entorno
Esta aplicación está diseñada para inyectar configuraciones sensibles en tiempo de compilación. Las siguientes variables son requeridas (configurar en EAS o `.env` local):
- `EXPO_PUBLIC_WEBHOOK_URL`: La URL del Webhook de N8n.
