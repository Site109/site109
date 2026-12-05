export default {
  worker: {
    name: 'site109',
    entrypoint: './src/worker/accounts.ts',
    compatibilityDate: '2026-12-05',
    domains: ['site109.click'],
    workersDev: false,
    previewUrls: false,
    assets: { runWorkerFirst: ['/api/*'] },
    env: {
      ASSETS: { type: 'assets' },
      ACCOUNTS_DB: { type: 'd1', id: 'ef3dd6ff-e6b3-4b3d-a00e-d0054d312a7d', name: 'site109-accounts' },
      AUTH_LIMIT: { type: 'rate-limit', namespace: '10901', simple: { limit: 12, period: 60 } },
      PASSWORD_PEPPER: { type: 'secret' },
    },
  },
};
