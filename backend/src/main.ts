import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppEnv } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const configService = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const port = configService.get('PORT', { infer: true });
  const frontendOrigin = configService.get('FRONTEND_ORIGIN', { infer: true });

  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: frontendOrigin,
    credentials: true,
  });

  await app.listen(port);
  logger.log(`Backend API listening on http://localhost:${port}/api/v1`);
}

void bootstrap();
