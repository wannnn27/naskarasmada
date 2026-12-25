import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { configureHttp } from './config/configure-http';
import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const config = app.get(AppConfigService);

  configureHttp(app);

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
      swaggerOptions: { persistAuthorization: false },
      customSiteTitle: 'E-Surat API Docs',
    });
  }

  app.enableShutdownHooks();

  await app.listen(config.port, config.host);
  logger.log(`API berjalan di port ${config.port} (${config.nodeEnv})`);
  if (config.swaggerEnabled) {
    logger.log(`Dokumentasi API: http://localhost:${config.port}/api/docs`);
  }
}

void bootstrap();
