import { randomUUID } from 'node:crypto';
import { ForbiddenException, type INestApplication, Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { AppConfigService } from './app-config.service';

export function configureHttp(app: INestApplication): void {
  const logger = new Logger('HTTP');
  const config = app.get(AppConfigService);
  app.setGlobalPrefix('api', { exclude: ['health', 'health/ready'] });
  if (config.trustProxy > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxy);
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    const started = Date.now();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.on('finish', () =>
      logger.log({
        requestId,
        method: req.method,
        route: req.route?.path,
        status: res.statusCode,
        durationMs: Date.now() - started,
      }),
    );
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.isProduction ? [] : null,
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) return callback(null, true);
      const allowed = config.corsOrigins;
      if (allowed.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ForbiddenException('Origin tidak diizinkan oleh CORS'), false);
    },
    credentials: true,
    exposedHeaders: [
      'X-Letter-Id',
      'X-Letter-Number',
      'X-Letter-Status',
      'X-Download-Receipt',
      'Content-Disposition',
    ],
  });
}
