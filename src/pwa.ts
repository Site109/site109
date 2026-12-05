import * as core from './core';
import * as translations from './i18n';
import type { RuntimeSession } from './session';

export function startPwa(session: RuntimeSession, signal: AbortSignal) {
  if (import.meta.env.DEV || !window.isSecureContext || !/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return;

  const install = document.querySelector<HTMLButtonElement>('#install-game');
  const installGuide = document.getElementById('install-guide');
  const installTitle = document.getElementById('install-title');
  const installHint = document.getElementById('install-hint');
  const installSteps = document.getElementById('install-steps');
  const installDismiss = document.getElementById('install-dismiss');
  const update = document.querySelector<HTMLButtonElement>('#update-game');
  const iosHint = document.getElementById('ios-install');
  const status = document.getElementById('offline-status');
  const settings = document.querySelector<HTMLElement>('.pwa-settings');
  const settingsNote = document.getElementById('settings-pwa-note');
  const settingsActions = document.getElementById('settings-pwa-actions');
  const settingsInstall = document.querySelector<HTMLButtonElement>('#settings-install');
  const settingsUpdate = document.querySelector<HTMLButtonElement>('#settings-update');
  if (!install || !installGuide || !installTitle || !installHint || !installSteps || !installDismiss ||
    !update || !iosHint || !status || !settings || !settingsNote || !settingsActions || !settingsInstall || !settingsUpdate) return;
  const standalone = window.matchMedia('(display-mode: standalone)');
  const coarse = window.matchMedia('(any-pointer: coarse)');
  let installPrompt: BeforeInstallPromptEvent | null = null;
  let installed = false;
  let menuDismissed = core.store.get('installDismissed', false) === true;
  let registration: ServiceWorkerRegistration | undefined;
  let applyingUpdate = false;

  const setText = (el: HTMLElement, key: string) => {
    el.dataset.i18n = key;
    el.textContent = translations.t(key);
  };

  const syncSettingsActions = () => {
    settingsActions.hidden = settingsInstall.hidden && settingsUpdate.hidden;
  };

  const showInstallOptions = () => {
    const inApp = installed || standalone.matches || navigator.standalone === true;
    const useShareMenu = !installPrompt && navigator.standalone === false;
    installGuide.hidden = inApp || menuDismissed || (!installPrompt && !useShareMenu && !coarse.matches);
    install.hidden = inApp || !installPrompt;
    installSteps.hidden = inApp || !useShareMenu;
    installHint.hidden = inApp || useShareMenu;
    setText(installTitle, installPrompt ? 'pwa_install_title' : useShareMenu ? 'pwa_ios_title' : 'pwa_browser_title');
    setText(installHint, installPrompt ? 'pwa_offline_play' : 'pwa_browser');

    iosHint.hidden = inApp || !useShareMenu;
    settingsInstall.hidden = inApp || !installPrompt;
    settingsNote.hidden = !inApp && useShareMenu;
    setText(settingsNote, inApp ? 'pwa_installed' : installPrompt ? 'pwa_offline_play' : 'pwa_browser');
    syncSettingsActions();
  };

  const triggerInstall = async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = null;
    try {
      await prompt.prompt();
    } catch {
      // A browser can withdraw an install offer before the click reaches it.
    } finally {
      if (!signal.aborted) showInstallOptions();
    }
  };

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    showInstallOptions();
  }, { signal });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = null;
    showInstallOptions();
  }, { signal });
  standalone.addEventListener?.('change', showInstallOptions, { signal });
  coarse.addEventListener?.('change', showInstallOptions, { signal });
  install.addEventListener('click', triggerInstall, { signal });
  settingsInstall.addEventListener('click', triggerInstall, { signal });
  installDismiss.addEventListener('click', () => {
    menuDismissed = true;
    core.store.set('installDismissed', true);
    showInstallOptions();
  }, { signal });

  const showOfflineStatus = (key: 'pwa_ready' | 'pwa_preparing' | 'pwa_unavailable') => {
    setText(status, key);
    status.dataset.state = key === 'pwa_ready' ? 'ready' : key === 'pwa_preparing' ? 'preparing' : 'unavailable';
  };

  const syncRegistration = () => {
    if (!registration) return;
    const updateReady = !!(registration.waiting && registration.active);
    update.hidden = !updateReady;
    settingsUpdate.hidden = !updateReady;
    syncSettingsActions();
    if (registration.active) showOfflineStatus('pwa_ready');
    else if (registration.installing || registration.waiting) showOfflineStatus('pwa_preparing');
    else showOfflineStatus('pwa_unavailable');
  };

  const watchWorker = () => {
    registration?.installing?.addEventListener('statechange', syncRegistration, { signal });
    syncRegistration();
  };

  const safeToReload = () => session.state === 'menu' || (session.state === 'settings' && document.getElementById('hud')?.hidden !== false);
  const triggerUpdate = () => {
    if (!registration?.waiting || !safeToReload()) return;
    applyingUpdate = true;
    update.disabled = true;
    settingsUpdate.disabled = true;
    registration.waiting.postMessage('APPLY_UPDATE');
  };

  update.addEventListener('click', triggerUpdate, { signal });
  settingsUpdate.addEventListener('click', triggerUpdate, { signal });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applyingUpdate && safeToReload()) location.reload();
    applyingUpdate = false;
    update.disabled = false;
    settingsUpdate.disabled = false;
    if (registration) syncRegistration();
  }, { signal });

  settings.hidden = false;
  showInstallOptions();
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    if (signal.aborted) return;
    registration = reg;
    registration.addEventListener('updatefound', watchWorker, { signal });
    watchWorker();
  }).catch(() => { if (!signal.aborted) showOfflineStatus('pwa_unavailable'); });
}
