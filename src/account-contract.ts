export type AccountRequest = { action: 'logout' } | { action: 'register' | 'login'; username: string; password: string };
export type AccountError = 'invalid_request' | 'invalid_username' | 'invalid_password' | 'username_taken' |
  'invalid_credentials' | 'rate_limited' | 'unavailable';
export type AccountResponse = { username: string | null } | { error: AccountError };

export function normalizedUsername(value: string): string | null {
  const name = value.normalize('NFKC').trim();
  return /^[\p{L}\p{N}_-]{3,24}$/u.test(name) ? name : null;
}

export function validPassword(value: string): boolean {
  return value.length <= 128 && Array.from(value).length >= 15;
}
