import { Capacitor } from '@capacitor/core';
import { initializeAndroidBridge } from './native/androidBridge';
import { BlockspireApp } from './ui/app';
import './ui/styles.css';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('BLOCKSPIRE app container is missing');
const app = new BlockspireApp(root);
initializeAndroidBridge(() => app.handleBack());

if (import.meta.env.PROD && 'serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  void navigator.serviceWorker.register(new URL(import.meta.env.BASE_URL + 'offline.js', document.baseURI)).catch(() => {});
}
