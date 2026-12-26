import '../Config/bootstrap.ts';
import express from 'express';
import { dataDir, uploadsDir } from '../Database/db.ts';
import {
  closeMongo,
  connectMongo,
  initMongoIndexes,
  loadBackendEnv,
  pingMongo,
  sanitizeMongoError,
} from '../Database/mongo.ts';
import { BACKEND_PORT, resolveBackendListenConfig } from '../Config/constants.ts';
import { validateBackendEnvironment } from '../Config/environment.ts';
import {
  acquireSingleBackendInstanceLock,
  listenWithPortFallback,
  releaseBackendRuntimeFiles,
} from '../Config/portManager.ts';
import {
  createCorsMiddleware,
  createSecurityHeadersMiddleware,
  errorHandler,
} from '../Middleware/security.ts';
import { registerApiRoutes } from '../Routes/index.ts';

const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
let activePort = BACKEND_PORT;

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(createSecurityHeadersMiddleware(isProd));
app.use(createCorsMiddleware(isProd, () => activePort));

app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);

app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(uploadsDir, { maxAge: '7d' })
);

app.get('/api/health', (_req, res) => {
  void pingMongo()
    .then((ping) => {
      res.json({
        ok: ping.ok,
        service: 'jharkhand-tourist-api',
        port: activePort,
        url: `http://127.0.0.1:${activePort}`,
        provider: 'mongodb-atlas',
        database: 'mongodb',
        dbConnected: ping.ok,
        ready: ping.ok,
        dbName: ping.dbName,
        latencyMs: ping.latencyMs,
        userStore: 'mongodb',
        mongoUserStoreConnected: ping.ok,
        timestamp: new Date().toISOString(),
      });
    })
    .catch((err) => {
      console.error('Healthcheck error:', err);
      res.status(503).json({
        ok: false,
        service: 'jharkhand-tourist-api',
        port: activePort,
        provider: 'mongodb-atlas',
        database: 'mongodb',
        dbConnected: false,
        ready: false,
      });
    });
});

registerApiRoutes(app, { isProd });

// Return clean JSON 404 for unknown routes; never serve frontend HTML from backend
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(errorHandler);

let shutdownRegistered = false;

function registerShutdownHandlers(httpServer?: { close: (cb: () => void) => void }): void {
  if (shutdownRegistered) return;
  shutdownRegistered = true;

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\nReceived ${signal}. Shutting down Jharkhand Tourist backend cleanly...`);
    releaseBackendRuntimeFiles(dataDir);
    const finish = () => {
      void closeMongo()
        .catch((closeError) => {
          console.error('MongoDB shutdown error:', sanitizeMongoError(closeError));
        })
        .finally(() => {
          process.exit(0);
        });
    };
    if (httpServer) {
      httpServer.close(finish);
    } else {
      finish();
    }
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('exit', () => {
    releaseBackendRuntimeFiles(dataDir);
  });
}

async function start(): Promise<void> {
  loadBackendEnv();
  validateBackendEnvironment();
  const listenConfig = resolveBackendListenConfig();

  await acquireSingleBackendInstanceLock(dataDir);
  registerShutdownHandlers();

  try {
    await connectMongo();
    await pingMongo();
    await initMongoIndexes();
    console.log('MongoDB Atlas connected and indexes initialized.');

    const listenResult = await listenWithPortFallback(app, {
      preferredPort: listenConfig.port,
      dataDir,
      host: listenConfig.host,
      strict: true,
    });
    activePort = listenResult.port;

    if (listenResult.skippedOccupiedPorts.length > 0) {
      console.log(
        `Automatic port management selected port ${activePort} (skipped occupied ports: ${listenResult.skippedOccupiedPorts.join(', ')}).`
      );
    }
    console.log(`Jharkhand Tourist API server listening on ${listenResult.url} (host=${listenConfig.host}, port=${listenConfig.port})`);
    console.log(`Health check endpoint: ${listenResult.url}/api/health`);

    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');
    shutdownRegistered = false;
    registerShutdownHandlers(listenResult.server);
  } catch (err) {
    releaseBackendRuntimeFiles(dataDir);
    throw err;
  }
}

void start().catch((err) => {
  releaseBackendRuntimeFiles(dataDir);
  console.error('Server startup failed:', sanitizeMongoError(err));
  void closeMongo().catch((closeError) => {
    console.error('MongoDB shutdown error:', sanitizeMongoError(closeError));
  });
  process.exitCode = 1;
});
