import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

function isAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function updateAndroidSystemBars(lightTheme: boolean): void {
  if (!isAndroid()) return;
  const style = lightTheme ? SystemBarsStyle.Light : SystemBarsStyle.Dark;
  void SystemBars.setStyle({ style }).catch(error => console.warn('Unable to style Android system bars', error));
}

export function initializeAndroidBridge(handleBack: () => boolean): void {
  if (!isAndroid()) return;
  void App.addListener('backButton', () => {
    if (!handleBack()) void App.exitApp().catch(error => console.warn('Unable to exit Android app', error));
  }).catch(error => console.warn('Unable to register Android back button', error));

  requestAnimationFrame(() => {
    void SplashScreen.hide().catch(error => console.warn('Unable to hide Android splash screen', error));
  });
}
