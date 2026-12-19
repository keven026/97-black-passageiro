/* Entrada do bundle nativo (gerado por esbuild em `npm run build`).
   Registra o plugin oficial @capacitor/geolocation (Capacitor 6) e o expõe
   para os scripts estáticos, que não resolvem importações npm. */
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { App } from '@capacitor/app';

window.CapGeolocation = Capacitor.isNativePlatform() ? Geolocation : null;
window.CapApp = Capacitor.isNativePlatform() ? App : null;   /* deep link black97://auth/callback (appUrlOpen) */
