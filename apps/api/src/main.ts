import 'reflect-metadata';
import { ForbiddenException, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const config = app.get(AppConfigService);

  app.setGlobalPrefix('api', { exclude: ['health'] });
  if (config.trustProxy > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxy);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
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
      if (allowed.includes(origin) || allowed.includes('*')) {
        return callback(null, true);
      }
      return callback(new ForbiddenException('Origin tidak diizinkan oleh CORS'), false);
    },
    credentials: true,
    exposedHeaders: [
      'X-Letter-Id',
      'X-Letter-Number',
      'X-Letter-Status',
      'Content-Disposition',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
    }),
  );

  if (config.swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('E-Surat SMAN 2 Wonosari API')
        .setDescription(
          'REST API pengelolaan surat resmi sekolah. Autentikasi memakai cookie sesi httpOnly + CSRF double-submit, atau Bearer token untuk klien API.',
        )
        .setVersion('2.0.0')
        .addCookieAuth('esurat_session', {
          type: 'apiKey',
          in: 'cookie',
          name: 'esurat_session',
        })
        .addBearerAuth()
        .build(),
      { deepScanRoutes: true },
    );
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
      customSiteTitle: 'E-Surat API Docs',
    });
  }

  app.enableShutdownHooks();

  await app.listen(config.port, '0.0.0.0');
  logger.log(`API berjalan di port ${config.port} (${config.nodeEnv})`);
  if (config.swaggerEnabled) {
    logger.log(`Dokumentasi API: http://localhost:${config.port}/api/docs`);
  }
}

void bootstrap();
