import { createApp } from './app.js';
import {
  env,
  getResolvedLLMConfig,
  getServiceStatus,
  isFirebaseConfigured,
  isLLMConfigured,
} from './config/env.js';
import { probeActiveLLM } from './ai/llm.service.js';
import { store } from './services/store.js';

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  const status = getServiceStatus();
  const llmCfg = getResolvedLLMConfig();
  console.log(
    `CareerOS server running on http://0.0.0.0:${env.port} [mode=${status.mode}, llm=${llmCfg.provider}:${llmCfg.model || 'unset'}]`
  );
  if (!llmCfg.configured && llmCfg.configError) {
    console.warn(`LLM config notice: ${llmCfg.configError}`);
  }
  if (isFirebaseConfigured()) {
    store.ensureFirestoreCatalogSeeded().catch((err) => {
      console.warn('Firestore auto-seed warning:', err instanceof Error ? err.message : err);
    });
  }
  if (isLLMConfigured() && env.nodeEnv !== 'test') {
    probeActiveLLM(true)
      .then((res) => {
        if (res.operational) {
          console.log(`LLM live probe succeeded (${res.provider}:${res.model}, ${res.latencyMs}ms).`);
        } else {
          console.warn(`LLM live probe failed (${res.provider}:${res.model}): ${res.error}`);
        }
      })
      .catch((err) => {
        console.warn('LLM startup probe warning:', err instanceof Error ? err.message : err);
      });
  }
});
