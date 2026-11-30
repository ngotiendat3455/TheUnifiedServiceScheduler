import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { AppEnv } from './config/env.schema';

export function configureNestApp(app: INestApplication): OpenAPIObject {
  const configService = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const frontendOrigin = configService.get('FRONTEND_ORIGIN', { infer: true });
  const cookieName = configService.get('AUTH_COOKIE_NAME', { infer: true });

  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: frontendOrigin,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('The Unified Service Scheduler API')
    .setDescription(
      'Deterministic Automotive Service Scheduling & Conversational AI Backend (NestJS + PostgreSQL 16 + AWS Bedrock)',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addCookieAuth(cookieName)
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  return document;
}
