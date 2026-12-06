export default {
  worker: {
    name: 'site109',
    entrypoint: './src/worker/accounts.ts',
    compatibilityDate: '2026-12-05',
    domains: ['site109.click', 'www.site109.click'],
    workersDev: false,
    previewUrls: false,
    placement: { mode: 'smart' },
    cache: { enabled: true, crossVersionCache: false },
    observability: {
      enabled: false,
      headSamplingRate: 1,
      redactQueryString: false,
      issues: { enabled: true },
      logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
      traces: { enabled: true, headSamplingRate: 1, persist: true },
    },
    assets: { runWorkerFirst: ['/api/*', '/', '/index.html'] },
    exports: {
      DefenseRoom: { type: 'durable-object', state: 'created', storage: 'sqlite' },
    },
    env: {
      ASSETS: { type: 'assets' },
      ACCOUNTS_DB: { type: 'd1', id: 'ef3dd6ff-e6b3-4b3d-a00e-d0054d312a7d' }, // site109-accounts
      COOP_ROOM: { type: 'durable-object', worker: 'site109', exportName: 'DefenseRoom' },
      AUTH_LIMIT: { type: 'rate-limit', namespace: '10901', simple: { limit: 12, period: 60 } },
      PASSWORD_PEPPER: { type: 'secret' },
    },
  },
};
