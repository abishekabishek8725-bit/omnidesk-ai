
import { Capacitor } from '@capacitor/core';

export type RuntimePlatform =
  | 'web'
  | 'desktop-macos'
  | 'desktop-windows'
  | 'mobile-android'
  | 'mobile-ios';

interface TauriWindow extends Window {
  __TAURI_INTERNALS__?: unknown;
  __TAURI__?: unknown;
}

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'web';

  const win = window as TauriWindow;
  const ua = navigator.userAgent.toLowerCase();

  // Capacitor native applications
  if (Capacitor.isNativePlatform()) {
    const platform = Capacitor.getPlatform();

    if (platform === 'android') return 'mobile-android';
    if (platform === 'ios') return 'mobile-ios';
  }

  // Existing Tauri desktop support
  const isTauri = Boolean(
    win.__TAURI_INTERNALS__ || win.__TAURI__
  );

  if (isTauri) {
    if (ua.includes('win')) return 'desktop-windows';
    return 'desktop-macos';
  }

  return 'web';
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 767px)').matches;
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as
    | string
    | undefined;

  if (configured && configured.trim()) {
    return configured.replace(/\/+$/, '');
  }

  return '';
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();

  if (!base) return path;

  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function buildWebSocketUrl(path = '/ws'): string {
  const base = getApiBaseUrl();

  if (base) {
    const url = new URL(base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = path;
    url.search = '';
    url.hash = '';
    return url.toString();
  }

  if (Capacitor.isNativePlatform()) {
    throw new Error(
      'Backend URL is not configured for the mobile app.'
    );
  }

  const protocol =
    window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  return `${protocol}//${window.location.host}${path}`;
}

export function getPlatformLabel(
  platform: RuntimePlatform
): string {
  switch (platform) {
    case 'desktop-macos':
      return 'macOS Desktop';
    case 'desktop-windows':
      return 'Windows Desktop';
    case 'mobile-android':
      return 'Android App';
    case 'mobile-ios':
      return 'iOS App';
    default:
      return 'Web Browser';
  }
}
