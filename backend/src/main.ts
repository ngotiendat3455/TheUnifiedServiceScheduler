import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureNestApp } from './bootstrap';
import { AppEnv } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));

  configureNestApp(app);

  const configService = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const port = configService.get('PORT', { infer: true });

  await app.listen(port);
  const logger = new Logger('Bootstrap');
  logger.log(`Backend API listening on http://localhost:${port}/api/v1`);
  logger.log(`Swagger UI available at http://localhost:${port}/api/docs`);
}

void bootstrap();
