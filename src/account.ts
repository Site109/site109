import {
  normalizedUsername,
  RECORD_KEYS,
  sanitizeCheckpoint,
  sanitizeRecords,
  sanitizeSettings,
  toGameMode,
  validPassword,
} from './account-contract';
import type {
  AccountError,
  AccountRequest,
  AccountResponse,
  ApiResult,
  CloudRecords,
  CloudSavePutResponse,
  CloudSaveResponse,
  CloudSettings,
  DifficultyKey,
  GameMode,
  RunArmoryRequest,
  RunArmoryResponse,
  RunCheckpoint,
  RunContinueRequest,
  RunContinueResponse,
  RunFinishRequest,
  RunFinishResponse,
  RunNextRequest,
  RunNextResponse,
  RunResumeResponse,
  RunStartResponse,
  RunWaveRequest,
  RunWaveResponse,
} from './account-contract';
import * as core from './core';
import { setI18nText, t } from './i18n';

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
  readonly suspended: boolean;
  syncSettings(settings: CloudSettings): void;
  discardCheckpoint(): void;
  refreshProfile(): void;
  startRun(mode: GameMode, difficulty: DifficultyKey): Promise<ApiResult<RunStartResponse> | null>;
  reportWave(body: RunWaveRequest): Promise<ApiResult<RunWaveResponse> | null>;
  saveArmory(body: RunArmoryRequest): Promise<ApiResult<RunArmoryResponse> | null>;
  advanceWave(body: RunNextRequest): Promise<ApiResult<RunNextResponse> | null>;
  resumeRun(runId: string): Promise<ApiResult<RunResumeResponse> | null>;
  finishRun(body: RunFinishRequest): Promise<ApiResult<RunFinishResponse> | null>;
  continueRun(body: RunContinueRequest): Promise<ApiResult<RunContinueResponse> | null>;
  handleModeration(error?: AccountError): void;
}

type SyncState = 'idle' | 'syncing' | 'synced' | 'error';

export function mountAccount(host: AccountHost, signal: AbortSignal): AccountController {
  const element = <T extends HTMLElement>(id: string): T => core.byId<T>(id, 'account element');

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
  const securityPill = element('cloud-security-pill');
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
  let suspended = false;
  let guideDismissed = false;
  let mode: 'register' | 'login' = 'register';
  let pending = false;
  let syncState: SyncState = 'idle';
  let lastSyncedAt = 0;
  let pendingSettings: CloudSettings | null = null;
  let flushTimer: number | undefined;

  signal.addEventListener('abort', () => {
    if (flushTimer !== undefined) window.clearTimeout(flushTimer);
  }, { once: true });

  const label = (node: HTMLElement, key: string): void => setI18nText(node, key);

  function message(key?: string): void {
    status.hidden = !key;
    if (key) label(status, key);
    else { delete status.dataset.i18n; status.textContent = ''; }
  }

  const currentSettings = (): CloudSettings => core.cloudSettingsSnapshot();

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

    securityPill.dataset.state = suspended ? 'error' : 'ready';
    label(securityPill, suspended ? 'ac_suspended' : 'ac_verified');

    const cp = host.getCheckpoint();
    saveSummary.hidden = !cp;
    saveActions.hidden = !cp;
    saveEmpty.hidden = !!cp;
    if (cp) {
      const modeLabel = t('lb_' + toGameMode(cp.endless, Boolean(cp.collective)));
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
      const splitAt = key.lastIndexOf('_');
      const m = key.slice(0, splitAt);
      const d = key.slice(splitAt + 1);
      const block = document.createElement('div');
      const title = document.createElement('span');
      title.textContent = `${t('lb_' + m)} · ${t('diff_' + d)}`;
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

  function callAccount(body?: AccountRequest): Promise<AccountResponse> {
    return core.fetchJson<AccountResponse>(
      accountEndpoint, signal, body ? { method: 'POST', body } : undefined, 'Account API unavailable',
    );
  }

  function callGetSave(): Promise<CloudSaveResponse> {
    return core.fetchJson<CloudSaveResponse>(saveEndpoint, signal, undefined, 'Save API unavailable');
  }

  function callPutSave(patch: { settings?: Partial<CloudSettings>; checkpoint?: null }): Promise<CloudSavePutResponse> {
    return core.fetchJson<CloudSavePutResponse>(
      saveEndpoint, signal, { method: 'PUT', body: patch }, 'Save API unavailable',
    );
  }

  async function postJson<Res>(path: string, body: unknown): Promise<ApiResult<Res> | null> {
    if (name === null) return null;
    try {
      const result = await core.fetchJson<ApiResult<Res>>(
        new URL(path, document.baseURI), signal, { method: 'POST', body },
      );
      if (result && typeof result === 'object' && 'error' in result) handleModeration(result.error);
      return result;
    } catch {
      return null;
    }
  }

  function handleModeration(error?: AccountError): void {
    if (error === 'account_suspended') {
      suspended = true;
      renderProfile();
    } else if (error === 'cheat_detected') {
      renderProfile();
    }
  }

  async function flushSettings(): Promise<void> {
    if (flushTimer !== undefined) {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    const next = pendingSettings;
    pendingSettings = null;
    if (name === null || !next) return;
    syncState = 'syncing';
    renderProfile();
    try {
      const result = await callPutSave({ settings: next });
      if (signal.aborted) return;
      if ('error' in result) syncState = 'error';
      else { syncState = 'synced'; lastSyncedAt = result.updatedAt; }
    } catch {
      if (!signal.aborted) syncState = 'error';
    }
    if (!signal.aborted) renderProfile();
  }

  function syncSettings(next: CloudSettings): void {
    if (name === null) return;
    pendingSettings = next;
    if (flushTimer !== undefined) window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => { void flushSettings(); }, 450);
  }

  function discardCheckpoint(): void {
    if (name === null) return;
    void callPutSave({ checkpoint: null }).then(res => {
      if (!signal.aborted && 'ok' in res) {
        syncState = 'synced';
        lastSyncedAt = res.updatedAt;
        renderProfile();
      }
    }).catch(() => { /* offline ignore */ });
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

      const cloud = result.save;
      if (!cloud) {
        host.applyCloudSave({ records: {}, checkpoint: null });
        const putRes = await callPutSave({ settings: currentSettings() });
        if (!signal.aborted) {
          syncState = 'ok' in putRes ? 'synced' : 'error';
          if ('ok' in putRes) lastSyncedAt = putRes.updatedAt;
          renderProfile();
          host.refreshUi();
        }
        return;
      }

      const localSettingsAt = Number(core.store.get('settingsAt', 0)) || 0;
      const cloudSettings = sanitizeSettings(cloud.settings);
      const hasCloudSettings = !!(cloudSettings && Object.keys(cloudSettings).length);
      const applyCloudSettings = hasCloudSettings && (explicitLogin || cloud.updatedAt > localSettingsAt);
      const cloudCp = cloud.checkpoint ? sanitizeCheckpoint(cloud.checkpoint) : null;

      host.applyCloudSave({
        records: sanitizeRecords(cloud.records) ?? {},
        settings: applyCloudSettings ? cloudSettings : undefined,
        checkpoint: cloudCp,
      });

      if (!hasCloudSettings || (!applyCloudSettings && localSettingsAt > cloud.updatedAt)) {
        const putResult = await callPutSave({ settings: currentSettings() });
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
      suspended = !!result.suspended;
      form.reset();
      if (body.action === 'logout') {
        mode = 'login';
        syncState = 'idle';
        suspended = false;
        lastSyncedAt = 0;
        pendingSettings = null;
        if (flushTimer !== undefined) { window.clearTimeout(flushTimer); flushTimer = undefined; }
        host.applyCloudSave({ records: {}, checkpoint: null });
        host.refreshUi();
      } else if (body.action === 'register') {
        host.applyCloudSave({ records: {}, checkpoint: null });
        host.refreshUi();
        pendingSettings = currentSettings();
        void flushSettings();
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
    discardCheckpoint();
    renderProfile();
    host.refreshUi();
  }, { signal });

  void callAccount().then(result => {
    if (signal.aborted || !('username' in result)) return;
    apiOnline = true;
    name = result.username;
    suspended = !!result.suspended;
    render();
    opener.hidden = false;
    host.onApiReady();
    host.onAuthChange?.(name);
    if (name !== null) void pullCloudSave(false);
  }).catch(() => { /* Static copies and offline play keep the guest menu. */ });

  return {
    get username() { return name; },
    get online() { return apiOnline; },
    get suspended() { return suspended; },
    syncSettings,
    discardCheckpoint,
    refreshProfile: renderProfile,
    startRun: (m, d) => postJson<RunStartResponse>('./api/run/start', { mode: m, difficulty: d, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    reportWave: body => postJson<RunWaveResponse>('./api/run/wave', { ...body, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    saveArmory: body => postJson<RunArmoryResponse>('./api/run/armory', { ...body, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    advanceWave: body => postJson<RunNextResponse>('./api/run/next', { ...body, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    resumeRun: runId => postJson<RunResumeResponse>('./api/run/resume', { runId, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    finishRun: body => postJson<RunFinishResponse>('./api/run/finish', { ...body, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    continueRun: body => postJson<RunContinueResponse>('./api/run/continue', { ...body, clientVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' }),
    handleModeration,
  };
}
