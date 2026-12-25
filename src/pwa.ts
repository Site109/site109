import * as core from './core';
import * as translations from './i18n';
import type { RuntimeSession } from './session';

interface SwMeta {
  version: string;
  revision: string;
}

export function startPwa(session: RuntimeSession, signal: AbortSignal, openChangelog?: () => void) {
  if (import.meta.env.DEV || !window.isSecureContext || !/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return;

  const install = document.querySelector<HTMLButtonElement>('#install-game');
  const installGuide = document.getElementById('install-guide');
  const installTitle = document.getElementById('install-title');
  const installHint = document.getElementById('install-hint');
  const installSteps = document.getElementById('install-steps');
  const installDismiss = document.getElementById('install-dismiss');
  const update = document.querySelector<HTMLButtonElement>('#update-game');
  const updateGuide = document.getElementById('update-guide');
  const updateGuideApply = document.querySelector<HTMLButtonElement>('#update-guide-apply');
  const updateGuideChangelog = document.querySelector<HTMLButtonElement>('#update-guide-changelog');
  const updateDismiss = document.getElementById('update-dismiss');
  const updatedGuide = document.getElementById('updated-guide');
  const updatedTitle = document.getElementById('updated-title');
  const updatedChangelog = document.querySelector<HTMLButtonElement>('#updated-changelog');
  const updatedDismiss = document.getElementById('updated-dismiss');
  const iosHint = document.getElementById('ios-install');
  const status = document.getElementById('offline-status');
  const settings = document.querySelector<HTMLElement>('.pwa-settings');
  const pwaVersion = document.getElementById('pwa-version');
  const settingsNote = document.getElementById('settings-pwa-note');
  const settingsFeedback = document.getElementById('settings-pwa-feedback');
  const settingsActions = document.getElementById('settings-pwa-actions');
  const settingsInstall = document.querySelector<HTMLButtonElement>('#settings-install');
  const settingsUpdate = document.querySelector<HTMLButtonElement>('#settings-update');
  const settingsCheckUpdate = document.querySelector<HTMLButtonElement>('#settings-check-update');
  const settingsPush = document.querySelector<HTMLButtonElement>('#settings-push');
  const announcementsPush = document.querySelector<HTMLButtonElement>('#announcements-push');
  const settingsChangelog = document.querySelector<HTMLButtonElement>('#settings-changelog');
  if (
    !install || !installGuide || !installTitle || !installHint || !installSteps || !installDismiss ||
    !update || !updateGuide || !updateGuideApply || !updateGuideChangelog || !updateDismiss ||
    !updatedGuide || !updatedTitle || !updatedChangelog || !updatedDismiss ||
    !iosHint || !status || !settings || !pwaVersion || !settingsNote || !settingsFeedback ||
    !settingsActions || !settingsInstall || !settingsUpdate || !settingsCheckUpdate || !settingsChangelog
  ) return;

  const standalone = window.matchMedia('(display-mode: standalone)');
  const coarse = window.matchMedia('(any-pointer: coarse)');
  const appVersion = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';
  let installPrompt: BeforeInstallPromptEvent | null = null;
  let installed = false;
  let menuDismissed = core.store.get('installDismissed', false) === true;
  let updateDismissed = false;
  let registration: ServiceWorkerRegistration | undefined;
  let watchedInstalling: ServiceWorker | null = null;
  let applyingUpdate = false;
  let checkingUpdate = false;
  let lastCheckAt = 0;
  let activeMeta: SwMeta | null = null;
  let feedbackKey: string | null = null;
  let vapidPublicKey: string | null = null;
  let pushSubscribed = false;
  let pushBusy = false;
  const pushSupported = () =>
    'Notification' in window && 'PushManager' in window && Boolean(registration?.pushManager);

  const urlBase64ToUint8Array = (base64String: string): Uint8Array<ArrayBuffer> => {
    const normalized = base64String.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const raw = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(raw.length));
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };

  const syncPushButtons = () => {
    const visible = Boolean(vapidPublicKey && pushSupported());
    const labelKey = pushSubscribed ? 'push_disable' : 'push_enable';
    for (const btn of [settingsPush, announcementsPush]) {
      if (!btn) continue;
      btn.hidden = !visible;
      btn.disabled = pushBusy;
      setText(btn, labelKey);
    }
    syncSettingsActions();
  };

  const initPush = async () => {
    if (!pushSupported()) { syncPushButtons(); return; }
    try {
      const res = await fetch('/api/push/key', { signal });
      if (!res.ok) return;
      const body = await res.json() as { enabled?: boolean; publicKey?: string | null };
      if (!body.enabled || !body.publicKey) {
        vapidPublicKey = null;
        syncPushButtons();
        return;
      }
      vapidPublicKey = body.publicKey;
      const existing = await registration?.pushManager.getSubscription();
      pushSubscribed = Boolean(existing);
    } catch {
      vapidPublicKey = null;
    } finally {
      if (!signal.aborted) syncPushButtons();
    }
  };

  const showPushFeedback = (key: string, detail?: string) => {
    const message = detail ? `${translations.t(key)} (${detail})` : translations.t(key);
    feedbackKey = detail ? null : key;
    settingsFeedback.hidden = false;
    delete settingsFeedback.dataset.i18n;
    settingsFeedback.textContent = message;
    const annStatus = document.getElementById('announcements-status');
    if (annStatus && session.state === 'announcements') {
      annStatus.hidden = false;
      annStatus.textContent = message;
    }
  };

  const togglePush = async () => {
    if (!registration?.pushManager || !vapidPublicKey || pushBusy) return;
    pushBusy = true;
    syncPushButtons();
    try {
      const readyReg = await navigator.serviceWorker.ready;
      if (pushSubscribed) {
        const existing = await readyReg.pushManager.getSubscription();
        if (existing) {
          await fetch('/api/push/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: existing.endpoint }),
          }).catch(() => null);
          await existing.unsubscribe().catch(() => false);
        }
        pushSubscribed = false;
        showPushFeedback('push_disabled_ok');
      } else {
        const permission = Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
        if (permission !== 'granted') {
          showPushFeedback('push_denied');
          return;
        }
        const appKey = urlBase64ToUint8Array(vapidPublicKey);
        let sub: PushSubscription;
        try {
          sub = await readyReg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appKey,
          });
        } catch (err) {
          // Stale subscription with a different VAPID key throws InvalidStateError.
          const old = await readyReg.pushManager.getSubscription().catch(() => null);
          if (old) {
            await old.unsubscribe().catch(() => false);
            sub = await readyReg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: appKey,
            });
          } else {
            throw err;
          }
        }
        const json = sub.toJSON();
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: json.endpoint || sub.endpoint,
            keys: json.keys,
            lang: core.settings.lang === 'en' ? 'en' : 'zh',
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        pushSubscribed = true;
        showPushFeedback('push_enabled_ok');
      }
    } catch (err) {
      const detail = err instanceof Error ? (err.message || err.name) : String(err);
      console.warn('[push] toggle failed:', err);
      showPushFeedback('push_error', detail.slice(0, 64));
    } finally {
      pushBusy = false;
      if (!signal.aborted) syncPushButtons();
    }
  };

  const setText = (el: HTMLElement, key: string) => translations.setI18nText(el, key);

  const setFeedback = (key?: string) => {
    feedbackKey = key ?? null;
    settingsFeedback.hidden = !key;
    if (key) setText(settingsFeedback, key);
    else { delete settingsFeedback.dataset.i18n; settingsFeedback.textContent = ''; }
  };

  const renderVersion = () => {
    const ver = activeMeta?.version || appVersion;
    const rev = activeMeta?.revision ? ' · #' + activeMeta.revision.slice(0, 7) : '';
    pwaVersion.textContent = `${translations.t('pwa_version_label')} v${ver}${rev}`;
    if (!updatedGuide.hidden) updatedTitle.textContent = translations.t('pwa_updated_title', { v: ver });
  };

  const syncSettingsActions = () => {
    settingsActions.hidden = settingsInstall.hidden && settingsUpdate.hidden && settingsCheckUpdate.hidden && (settingsPush?.hidden ?? true) && settingsChangelog.hidden;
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

  const showOfflineStatus = (key: 'pwa_ready' | 'pwa_preparing' | 'pwa_updating' | 'pwa_update_ready' | 'pwa_unavailable', state: 'ready' | 'preparing' | 'unavailable') => {
    setText(status, key);
    status.dataset.state = state;
  };

  const queryMeta = (worker: ServiceWorker): Promise<SwMeta | null> => new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(null), 1000);
    channel.port1.onmessage = event => {
      window.clearTimeout(timer);
      const data = event.data as Partial<SwMeta> | null;
      resolve(data && typeof data.version === 'string' && typeof data.revision === 'string'
        ? { version: data.version, revision: data.revision }
        : null);
    };
    try {
      worker.postMessage('GET_META', [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });

  const refreshActiveMeta = async () => {
    const worker = registration?.active;
    if (!worker) return;
    const meta = await queryMeta(worker);
    if (signal.aborted || !meta) return;
    activeMeta = meta;
    const prevRev = core.store.get('swRevision', '');
    let justUpdated = false;
    try {
      justUpdated = sessionStorage.getItem('s109_updated') === '1';
      if (justUpdated) sessionStorage.removeItem('s109_updated');
    } catch { /* sessionStorage unavailable */ }
    if (justUpdated || (typeof prevRev === 'string' && prevRev !== '' && prevRev !== meta.revision)) {
      updatedTitle.textContent = translations.t('pwa_updated_title', { v: meta.version || appVersion });
      updatedGuide.hidden = false;
    }
    core.store.set('swRevision', meta.revision);
    renderVersion();
  };

  const syncRegistration = () => {
    if (!registration) return;
    const updateReady = !!(registration.waiting && registration.active);
    const downloading = !!(registration.installing && registration.active);
    update.hidden = !updateReady;
    updateGuide.hidden = !updateReady || updateDismissed;
    if (updateReady) updatedGuide.hidden = true;
    settingsUpdate.hidden = !updateReady;
    settingsCheckUpdate.hidden = updateReady;
    settingsCheckUpdate.disabled = checkingUpdate || downloading;
    setText(settingsCheckUpdate, checkingUpdate ? 'pwa_checking' : 'pwa_check_update');
    syncSettingsActions();

    if (updateReady) {
      setFeedback();
      showOfflineStatus('pwa_update_ready', 'preparing');
    } else if (downloading) {
      setFeedback();
      showOfflineStatus('pwa_updating', 'preparing');
    } else if (registration.active) {
      showOfflineStatus('pwa_ready', 'ready');
    } else if (registration.installing || registration.waiting) {
      showOfflineStatus('pwa_preparing', 'preparing');
    } else {
      showOfflineStatus('pwa_unavailable', 'unavailable');
    }
  };

  const watchWorker = () => {
    const installing = registration?.installing ?? null;
    if (installing && installing !== watchedInstalling) {
      watchedInstalling = installing;
      installing.addEventListener('statechange', () => {
        if (signal.aborted) return;
        if (installing.state === 'redundant' && registration?.active) setFeedback('pwa_update_failed');
        syncRegistration();
      }, { signal });
    }
    syncRegistration();
    void refreshActiveMeta();
  };

  const checkForUpdates = async (manual: boolean) => {
    if (!registration || checkingUpdate) return;
    const now = Date.now();
    if (!manual && now - lastCheckAt < 180_000) return;
    if (!navigator.onLine) {
      if (manual) setFeedback('pwa_check_offline');
      return;
    }
    checkingUpdate = true;
    lastCheckAt = now;
    if (manual) setFeedback();
    syncRegistration();
    try {
      await registration.update();
      if (!signal.aborted && !registration.installing && !registration.waiting && activeMeta) {
        const res = await fetch(new URL('./version.json', document.baseURI), { signal, cache: 'no-store' }).catch(() => null);
        if (res?.ok) {
          const remote = await res.json().catch(() => null) as Partial<SwMeta> | null;
          if (remote?.revision && remote.revision !== activeMeta.revision && !registration.installing && !registration.waiting) {
            await registration.update();
          }
        }
      }
      if (!signal.aborted && manual && !registration.installing && !registration.waiting) {
        setFeedback('pwa_up_to_date');
      }
    } catch {
      if (!signal.aborted && manual) setFeedback('pwa_update_failed');
    } finally {
      checkingUpdate = false;
      if (!signal.aborted) syncRegistration();
    }
  };

  const safeToReload = () => session.state === 'start' || session.state === 'menu' || (session.state === 'settings' && document.getElementById('hud')?.hidden !== false);
  const triggerUpdate = () => {
    if (!registration?.waiting || !safeToReload()) return;
    applyingUpdate = true;
    update.disabled = true;
    settingsUpdate.disabled = true;
    updateGuideApply.disabled = true;
    try { sessionStorage.setItem('s109_updated', '1'); } catch { /* sessionStorage unavailable */ }
    registration.waiting.postMessage('APPLY_UPDATE');
  };

  update.addEventListener('click', triggerUpdate, { signal });
  settingsUpdate.addEventListener('click', triggerUpdate, { signal });
  updateGuideApply.addEventListener('click', triggerUpdate, { signal });
  updateDismiss.addEventListener('click', () => {
    updateDismissed = true;
    syncRegistration();
  }, { signal });
  updatedDismiss.addEventListener('click', () => {
    updatedGuide.hidden = true;
  }, { signal });
  updateGuideChangelog.addEventListener('click', () => { openChangelog?.(); }, { signal });
  updatedChangelog.addEventListener('click', () => {
    updatedGuide.hidden = true;
    openChangelog?.();
  }, { signal });
  settingsCheckUpdate.addEventListener('click', () => { void checkForUpdates(true); }, { signal });
  settingsPush?.addEventListener('click', () => { void togglePush(); }, { signal });
  announcementsPush?.addEventListener('click', () => { void togglePush(); }, { signal });
  settingsChangelog.addEventListener('click', () => { openChangelog?.(); }, { signal });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (session.state === 'start' || session.state === 'menu')) void checkForUpdates(false);
  }, { signal });
  window.addEventListener('online', () => { void checkForUpdates(false); }, { signal });

  const onLangChange = () => {
    renderVersion();
    syncPushButtons();
    if (feedbackKey) setFeedback(feedbackKey);
  };
  document.getElementById('language')?.addEventListener('click', onLangChange, { signal });
  document.getElementById('start-language')?.addEventListener('click', onLangChange, { signal });
  document.getElementById('set-language')?.addEventListener('change', onLangChange, { signal });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applyingUpdate && safeToReload()) { location.reload(); return; }
    applyingUpdate = false;
    update.disabled = false;
    settingsUpdate.disabled = false;
    updateGuideApply.disabled = false;
    if (registration) watchWorker();
  }, { signal });

  settings.hidden = false;
  renderVersion();
  showInstallOptions();
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    if (signal.aborted) return;
    registration = reg;
    lastCheckAt = Date.now();
    registration.addEventListener('updatefound', watchWorker, { signal });
    watchWorker();
    void initPush();
  }).catch(() => {
    if (!signal.aborted) {
      settingsCheckUpdate.hidden = true;
      syncSettingsActions();
      showOfflineStatus('pwa_unavailable', 'unavailable');
    }
  });
}
