'use strict';

require('reflect-metadata');

const { NestFactory }    = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const helmet             = require('helmet');
const path               = require('node:path');

const { AppModule }            = require('./app.module');
const { HttpExceptionFilter }  = require('./common/filters/http-exception.filter');
const { logHttpRequest }        = require('./common/middleware/http-logging.middleware');
const { TransformInterceptor } = require('./common/interceptors/transform.interceptor');

async function bootstrap(port = parseInt(process.env.PORT, 10) || 3000, host = process.env.API_HOST) {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: ['log', 'error', 'warn'],
  });

  app.enableShutdownHooks();
  app.use(logHttpRequest);

  // ── Security headers (helmet v7 exports the middleware directly) ──────────
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", 'https://js.stripe.com', 'https://*.js.stripe.com'],
        frameSrc: ["'self'", 'https://js.stripe.com', 'https://*.js.stripe.com', 'https://hooks.stripe.com'],
        connectSrc: ["'self'", 'https://api.stripe.com'],
      },
    },
  }));
  // Serve only built public assets, never the project or its environment files.
  app.useStaticAssets(path.resolve(__dirname, '../../noir-and-gold-frontend/dist'));

  // ── CORS ──────────────────────────────────────────────────────────────────
  const frontendUrls = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.enableCors({
    origin:      isProd ? [...frontendUrls, 'http://localhost:3000'] : true,
    methods:     ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  // ── Global API Prefix ─────────────────────────────────────────────────────
  app.setGlobalPrefix('api');

  // ── Global Validation Pipe ────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist:            true,
      forbidNonWhitelisted: true,
      transform:            true,
      transformOptions:     { enableImplicitConversion: true },
    }),
  );

  // ── Global Exception Filter ───────────────────────────────────────────────
  app.useGlobalFilters(new HttpExceptionFilter());

  // ── Global Interceptors ───────────────────────────────────────────────────
  app.useGlobalInterceptors(new TransformInterceptor());

  // ── Listen ────────────────────────────────────────────────────────────────
  await app.listen(port,host);
  return app;
}

module.exports = { bootstrap };
if (require.main === module) bootstrap().catch((err) => {
  console.error('Fatal: failed to start NOIR & GOLD API', err);
  process.exit(1);
});
