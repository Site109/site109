import {
  DIFFICULTY_KEYS,
  normalizedUsername,
  RECORD_KEYS,
  sanitizeCheckpoint,
  sanitizeRecords,
  sanitizeSettings,
  validPassword,
} from './account-contract';
import type {
  AccountRequest,
  AccountResponse,
  CloudRecords,
  CloudSavePatch,
  CloudSavePutResponse,
  CloudSaveResponse,
  CloudSettings,
  RunCheckpoint,
} from './account-contract';
import * as core from './core';
import { t } from './i18n';

export interface AccountHost {
  open(focus: string): void;
  getRecords(): CloudRecords;
  applyCloudSave(data: { records: CloudRecords; settings?: Partial<CloudSettings>; checkpoint?: RunCheckpoint | null }): void;
  getCheckpoint(): RunCheckpoint | null;
  resumeCheckpoint(): void;
  refreshUi(): void;
  onApiReady(): void;
  onAuthChange?(username: string | null): void;
}

export interface AccountController {
  readonly username: string | null;
  readonly online: boolean;
  syncSave(patch: CloudSavePatch, immediate?: boolean): void;
  refreshProfile(): void;
}

type SyncState = 'idle' | 'syncing' | 'synced' | 'error';

export function mountAccount(host: AccountHost, signal: AbortSignal): AccountController {
  function element<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error('Missing account element ' + id);
    return node as T;
  }

  const sheet = element('account-sheet');
  const opener = element<HTMLButtonElement>('account-open');
  const register = element<HTMLButtonElement>('account-register');
  const login = element<HTMLButtonElement>('account-login');
  const logout = element<HTMLButtonElement>('account-logout');
  const syncNow = element<HTMLButtonElement>('cloud-sync');
  const resumeBtn = element<HTMLButtonElement>('cloud-resume');
  const deleteBtn = element<HTMLButtonElement>('cloud-delete');
  const submit = element<HTMLButtonElement>('account-submit');
  const form = element<HTMLFormElement>('account-form');
  const profile = element('account-profile');
  const username = element<HTMLInputElement>('account-username');
  const password = element<HTMLInputElement>('account-password');
  const confirm = element<HTMLInputElement>('account-confirm');
  const status = element('account-status');
  const syncPill = element('cloud-sync-pill');
  const saveSummary = element('cloud-save-summary');
  const saveEmpty = element('cloud-save-empty');
  const saveActions = element('cloud-save-actions');
  const recordsGrid = element('cloud-records');
  const guide = element('account-guide');
  const guideOpen = element<HTMLButtonElement>('account-guide-open');
  const guideDismiss = element<HTMLButtonElement>('account-guide-dismiss');

  const accountEndpoint = new URL('./api/account', document.baseURI);
  const saveEndpoint = new URL('./api/save', document.baseURI);

  let name: string | null = null;
  let apiOnline = false;
  let guideDismissed = false;
  let mode: 'register' | 'login' = 'register';
  let pending = false;
  let syncState: SyncState = 'idle';
  let lastSyncedAt = 0;
  let pendingPatch: CloudSavePatch = {};
  let flushTimer: number | undefined;

  signal.addEventListener('abort', () => {
    if (flushTimer !== undefined) window.clearTimeout(flushTimer);
  }, { once: true });

  function label(node: HTMLElement, key: string): void {
    node.dataset.i18n = key;
    node.textContent = t(key);
  }

  function message(key?: string): void {
    status.hidden = !key;
    if (key) label(status, key);
    else { delete status.dataset.i18n; status.textContent = ''; }
  }

  function currentSettings(): CloudSettings {
    return {
      master: core.settings.master,
      music: core.settings.music,
      sfx: core.settings.sfx,
      shake: core.settings.shake,
      dmgNums: core.settings.dmgNums,
      lang: core.settings.lang,
      difficulty: core.settings.difficulty,
      hints: core.settings.hints,
      rumble: core.settings.rumble,
    };
  }

  function renderProfile(): void {
    if (name === null) return;
    const pillKey = syncState === 'syncing' ? 'cloud_syncing'
      : syncState === 'synced' ? 'cloud_synced'
      : syncState === 'error' ? 'cloud_sync_error'
      : 'cloud_ready';
    syncPill.dataset.state = syncState === 'synced' ? 'ready' : syncState === 'syncing' ? 'preparing' : syncState;
    label(syncPill, pillKey);
    if (syncState === 'synced' && lastSyncedAt) {
      const clock = new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      syncPill.textContent = t(pillKey) + ' · ' + clock;
    }

    const cp = host.getCheckpoint();
    saveSummary.hidden = !cp;
    saveActions.hidden = !cp;
    saveEmpty.hidden = !!cp;
    if (cp) {
      const modeLabel = t(cp.endless ? 'lb_endless' : 'lb_operation');
      const diffLabel = t('diff_' + cp.difficulty);
      saveSummary.replaceChildren();
      const head = document.createElement('strong');
      head.textContent = `${modeLabel} · ${diffLabel} · ${t('arm_wave_n', { n: cp.wave })}`;
      const detail = document.createElement('span');
      detail.textContent = `${t('end_score')} ${core.fmt(cp.score)} · ${t('end_time')} ${core.fmtTime(cp.time)}`;
      saveSummary.append(head, detail);
    }

    const records = host.getRecords();
    recordsGrid.replaceChildren(...RECORD_KEYS.map(key => {
      const [m, d] = key.split('_');
      const block = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = `${t(m === 'endless' ? 'lb_endless' : 'lb_operation')} · ${t('diff_' + d)}`;
      const val = document.createElement('strong');
      val.textContent = records[key] ? core.fmt(records[key]) : '—';
      block.append(title, val);
      return block;
    }));
  }

  function render(): void {
    form.hidden = name !== null;
    profile.hidden = !form.hidden;
    guide.hidden = !apiOnline || name !== null || guideDismissed;
    sheet.classList.toggle('compact', name === null);
    element('account-name').textContent = name ?? '';
    if (name !== null) {
      delete opener.dataset.i18n;
      opener.textContent = name;
    } else {
      label(opener, 'account_open');
    }
    const signup = mode === 'register';
    register.setAttribute('aria-pressed', String(signup));
    login.setAttribute('aria-pressed', String(!signup));
    password.autocomplete = signup ? 'new-password' : 'current-password';
    confirm.required = signup;
    element('account-confirm-field').hidden = !signup;
    element('account-username-note').hidden = !signup;
    element('account-password-note').hidden = !signup;
    label(submit, pending ? 'account_wait' : signup ? 'account_register' : 'account_login');
    for (const button of [register, login, logout, submit, syncNow, resumeBtn, deleteBtn]) button.disabled = pending;
    renderProfile();
  }

  async function callAccount(body?: AccountRequest): Promise<AccountResponse> {
    const response = await fetch(accountEndpoint, body ? {
      signal, cache: 'no-store', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    } : { signal, cache: 'no-store' });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Account API unavailable');
    return await response.json() as AccountResponse;
  }

  async function callGetSave(): Promise<CloudSaveResponse> {
    const response = await fetch(saveEndpoint, { signal, cache: 'no-store' });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Save API unavailable');
    return await response.json() as CloudSaveResponse;
  }

  async function callPutSave(patch: CloudSavePatch): Promise<CloudSavePutResponse> {
    const response = await fetch(saveEndpoint, {
      signal, cache: 'no-store', method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Save API unavailable');
    return await response.json() as CloudSavePutResponse;
  }

  async function flushSave(): Promise<void> {
    if (flushTimer !== undefined) {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    const patch = pendingPatch;
    pendingPatch = {};
    if (name === null || !Object.keys(patch).length) return;
    syncState = 'syncing';
    renderProfile();
    try {
      const result = await callPutSave(patch);
      if (signal.aborted) return;
      if ('error' in result) {
        syncState = 'error';
      } else {
        syncState = 'synced';
        lastSyncedAt = result.updatedAt;
      }
    } catch {
      if (!signal.aborted) syncState = 'error';
    }
    if (!signal.aborted) renderProfile();
  }

  function syncSave(patch: CloudSavePatch, immediate = false): void {
    if (name === null) return;
    Object.assign(pendingPatch, patch);
    if (immediate) {
      void flushSave();
      return;
    }
    if (flushTimer !== undefined) window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => { void flushSave(); }, 450);
  }

  function pickNewerCheckpoint(a: RunCheckpoint | null, b: RunCheckpoint | null): RunCheckpoint | null {
    if (!a) return b;
    if (!b) return a;
    if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
    return a.wave >= b.wave ? a : b;
  }

  async function pullCloudSave(explicitLogin: boolean): Promise<void> {
    if (name === null) return;
    syncState = 'syncing';
    renderProfile();
    try {
      const result = await callGetSave();
      if (signal.aborted) return;
      if ('error' in result) {
        syncState = 'error';
        renderProfile();
        return;
      }

      const localRecords = host.getRecords();
      const localCheckpoint = host.getCheckpoint();
      const cloud = result.save;

      if (!cloud) {
        await callPutSave({
          records: localRecords,
          settings: currentSettings(),
          checkpoint: localCheckpoint,
        });
        if (!signal.aborted) {
          syncState = 'synced';
          lastSyncedAt = Date.now();
          renderProfile();
        }
        return;
      }

      const mergedRecords: CloudRecords = { ...cloud.records };
      let pushRecords = false;
      for (const [key, value] of Object.entries(localRecords)) {
        if (value > (mergedRecords[key] ?? 0)) {
          mergedRecords[key] = value;
          pushRecords = true;
        }
      }

      const localSettingsAt = Number(core.store.get('settingsAt', 0)) || 0;
      const cloudSettings = sanitizeSettings(cloud.settings);
      const hasCloudSettings = !!(cloudSettings && Object.keys(cloudSettings).length);
      const applyCloudSettings = hasCloudSettings && (explicitLogin || cloud.updatedAt > localSettingsAt);

      const cloudCp = cloud.checkpoint ? sanitizeCheckpoint(cloud.checkpoint) : null;
      const chosenCp = pickNewerCheckpoint(cloudCp, localCheckpoint);
      const pushCheckpoint = chosenCp !== null && (!cloudCp || chosenCp.updatedAt > cloudCp.updatedAt);

      host.applyCloudSave({
        records: sanitizeRecords(mergedRecords) ?? {},
        settings: applyCloudSettings ? cloudSettings : undefined,
        checkpoint: chosenCp,
      });

      const backPatch: CloudSavePatch = {};
      if (pushRecords) backPatch.records = mergedRecords;
      if (pushCheckpoint) backPatch.checkpoint = chosenCp;
      if (!hasCloudSettings || (!applyCloudSettings && localSettingsAt > cloud.updatedAt)) {
        backPatch.settings = currentSettings();
      }
      if (Object.keys(backPatch).length) {
        const putResult = await callPutSave(backPatch);
        if (!signal.aborted && 'ok' in putResult) lastSyncedAt = putResult.updatedAt;
      } else {
        lastSyncedAt = cloud.updatedAt;
      }

      if (!signal.aborted) {
        syncState = 'synced';
        renderProfile();
        host.refreshUi();
      }
    } catch {
      if (!signal.aborted) {
        syncState = 'error';
        renderProfile();
      }
    }
  }

  async function submitAccount(body: AccountRequest): Promise<void> {
    if (pending) return;
    pending = true;
    message();
    render();
    try {
      const result = await callAccount(body);
      if (signal.aborted) return;
      if ('error' in result) { message('account_' + result.error); return; }
      name = result.username;
      form.reset();
      if (body.action === 'logout') {
        mode = 'login';
        syncState = 'idle';
        lastSyncedAt = 0;
        pendingPatch = {};
        if (flushTimer !== undefined) { window.clearTimeout(flushTimer); flushTimer = undefined; }
        host.applyCloudSave({ records: {}, checkpoint: null });
        host.refreshUi();
      } else if (body.action === 'register') {
        syncSave({
          records: host.getRecords(),
          settings: currentSettings(),
          checkpoint: host.getCheckpoint(),
        }, true);
      } else {
        void pullCloudSave(true);
      }
      host.onAuthChange?.(name);
      message(body.action === 'register' ? 'account_created' : body.action === 'logout' ? 'account_signed_out' : undefined);
    } catch {
      if (!signal.aborted) message('account_unavailable');
    } finally {
      pending = false;
      if (!signal.aborted) render();
    }
  }

  opener.addEventListener('click', () => {
    message();
    renderProfile();
    host.open(name ? 'account-logout' : 'account-username');
  }, { signal });

  guideOpen.addEventListener('click', () => {
    mode = 'register';
    password.value = confirm.value = '';
    message();
    render();
    host.open('account-username');
  }, { signal });

  guideDismiss.addEventListener('click', () => {
    guideDismissed = true;
    render();
  }, { signal });

  for (const button of [register, login]) {
    button.addEventListener('click', () => {
      mode = button === register ? 'register' : 'login';
      password.value = confirm.value = '';
      message();
      render();
    }, { signal });
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (mode === 'register') {
      if (!normalizedUsername(username.value)) { message('account_invalid_username'); return; }
      if (!validPassword(password.value)) { message('account_invalid_password'); return; }
      if (password.value !== confirm.value) { message('account_mismatch'); return; }
    }
    void submitAccount({ action: mode, username: username.value, password: password.value });
  }, { signal });

  logout.addEventListener('click', () => { void submitAccount({ action: 'logout' }); }, { signal });
  syncNow.addEventListener('click', () => { void pullCloudSave(true); }, { signal });
  resumeBtn.addEventListener('click', () => { host.resumeCheckpoint(); }, { signal });
  deleteBtn.addEventListener('click', () => {
    host.applyCloudSave({ records: host.getRecords(), checkpoint: null });
    syncSave({ checkpoint: null }, true);
    renderProfile();
    host.refreshUi();
  }, { signal });

  void callAccount().then(result => {
    if (signal.aborted || !('username' in result)) return;
    apiOnline = true;
    name = result.username;
    render();
    opener.hidden = false;
    host.onApiReady();
    host.onAuthChange?.(name);
    if (name !== null) void pullCloudSave(false);
  }).catch(() => { /* Static copies and offline play keep the guest menu. */ });

  return {
    get username() { return name; },
    get online() { return apiOnline; },
    syncSave,
    refreshProfile: renderProfile,
  };
}

export { DIFFICULTY_KEYS };
