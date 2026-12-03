import { createApp } from './app.js';
import { env, getServiceStatus, isFirebaseConfigured } from './config/env.js';
import { store } from './services/store.js';

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  const status = getServiceStatus();
  console.log(`CareerOS server running on http://0.0.0.0:${env.port} [mode=${status.mode}]`);
  if (isFirebaseConfigured()) {
    store.ensureFirestoreCatalogSeeded().catch((err) => {
      console.warn('Firestore auto-seed warning:', err instanceof Error ? err.message : err);
    });
  }
});
