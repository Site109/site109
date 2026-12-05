import { normalizedUsername, validPassword } from './account-contract';
import type { AccountRequest, AccountResponse } from './account-contract';
import { t } from './i18n';

export function mountAccount(open: (focus: string) => void, signal: AbortSignal): void {
  function element<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error('Missing account element ' + id);
    return node as T;
  }

  const opener = element<HTMLButtonElement>('account-open');
  const register = element<HTMLButtonElement>('account-register');
  const login = element<HTMLButtonElement>('account-login');
  const logout = element<HTMLButtonElement>('account-logout');
  const submit = element<HTMLButtonElement>('account-submit');
  const form = element<HTMLFormElement>('account-form');
  const profile = element('account-profile');
  const username = element<HTMLInputElement>('account-username');
  const password = element<HTMLInputElement>('account-password');
  const confirm = element<HTMLInputElement>('account-confirm');
  const status = element('account-status');
  const endpoint = new URL('./api/account', document.baseURI);
  let name: string | null = null;
  let mode: 'register' | 'login' = 'register';
  let pending = false;

  function label(node: HTMLElement, key: string): void {
    node.dataset.i18n = key;
    node.textContent = t(key);
  }

  function message(key?: string): void {
    status.hidden = !key;
    if (key) label(status, key);
    else { delete status.dataset.i18n; status.textContent = ''; }
  }

  function render(): void {
    form.hidden = name !== null;
    profile.hidden = !form.hidden;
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
    for (const button of [register, login, logout, submit]) button.disabled = pending;
  }

  async function call(body?: AccountRequest): Promise<AccountResponse> {
    const response = await fetch(endpoint, body ? {
      signal, cache: 'no-store', method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    } : { signal, cache: 'no-store' });
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Account API unavailable');
    return await response.json() as AccountResponse;
  }

  async function submitAccount(body: AccountRequest): Promise<void> {
    if (pending) return;
    pending = true;
    message();
    render();
    try {
      const result = await call(body);
      if (signal.aborted) return;
      if ('error' in result) { message('account_' + result.error); return; }
      name = result.username;
      form.reset();
      if (body.action === 'logout') mode = 'login';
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
    open(name ? 'account-logout' : 'account-username');
  }, { signal });
  for (const button of [register, login]) button.addEventListener('click', () => {
    mode = button === register ? 'register' : 'login';
    password.value = confirm.value = '';
    message();
    render();
  }, { signal });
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
  void call().then(result => {
    if (signal.aborted || !('username' in result)) return;
    name = result.username;
    render();
    opener.hidden = false;
  }).catch(() => { /* Static copies and offline play keep the guest menu. */ });
}
