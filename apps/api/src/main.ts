import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { MongoStatePort } from './adapters/mongo-state.port.js';
import { MongoStoragePort } from './adapters/mongo-storage.port.js';
import { readManifests } from './adapters/manifest-loader.js';
import { FilePluginLoader } from './adapters/plugin-loader.js';
import { AuthService } from './auth/auth.service.js';
import { MongoAuthStore } from './auth/mongo-auth.store.js';
import { loadConfig } from './config.js';
import { loadEnvFile } from './env.js';
import { composeHost } from './core/compose.js';
import type { HostServices } from './core/compose.js';
import { createApp } from './create-app.js';
import { JsonLogger } from './logger.js';

async function registerAll(host: HostServices, pluginsDir: string): Promise<void> {
  const { manifests, errors } = await readManifests(pluginsDir);
  for (const message of errors) host.logger.error('manifest unreadable', { detail: message });
  for (const { source, data } of manifests) {
    try {
      await host.registry.register(data);
    } catch {
      host.logger.error('manifest rejected', { source });
    }
  }
}

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig(process.env);
  const logger = new JsonLogger(config.LOG_LEVEL);
  const pluginsDir = config.PLUGINS_DIR ?? fileURLToPath(new URL('../../../plugins/', import.meta.url));

  const client = new MongoClient(config.MONGODB_URI);
  await client.connect();
  const db = client.db(config.MONGODB_DB);

  const host = composeHost({
    store: new MongoStatePort(db),
    storage: new MongoStoragePort(db),
    loader: new FilePluginLoader(pluginsDir),
    logger,
  });
  await registerAll(host, pluginsDir);
  await host.lifecycle.restoreEnabled();

  const authStore = new MongoAuthStore(db);
  await authStore.init();
  const authService = new AuthService(
    authStore,
    {
      accessSecret: config.JWT_ACCESS_SECRET,
      refreshSecret: config.JWT_REFRESH_SECRET,
      accessTtlSeconds: config.JWT_ACCESS_TTL_SECONDS,
      refreshTtlSeconds: config.JWT_REFRESH_TTL_SECONDS,
    },
    logger,
  );
  await authService.ensureAdmin(config.ADMIN_USERNAME, config.ADMIN_PASSWORD);

  const app = await createApp({
    host,
    auth: { service: authService, cookie: config.cookie },
    corsOrigins: config.CORS_ORIGINS,
    swagger: config.ENABLE_SWAGGER ?? config.NODE_ENV !== 'production',
    trustProxy: config.NODE_ENV === 'production' ? config.TRUST_PROXY_HOPS : 0,
  });
  app.enableShutdownHooks();
  process.once('SIGTERM', () => void client.close());
  await app.listen(config.PORT);
  logger.info('api listening', { port: config.PORT });
}

main().catch((error: unknown) => {
  process.stderr.write(`Startup failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exit(1);
});
