import * as fs from 'node:fs';
import * as path from 'node:path';
import { NestFactory } from '@nestjs/core';
import * as yaml from 'js-yaml';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/bootstrap';

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });
  const document = configureNestApp(app);

  const yamlContent = yaml.dump(document, {
    noRefs: true,
    lineWidth: 120,
  });

  const outputPath = path.resolve(__dirname, '../../openapi.yaml');
  fs.writeFileSync(outputPath, yamlContent, 'utf-8');
  await app.close();

  process.stdout.write(
    JSON.stringify({
      event: 'openapi_exported',
      outputPath,
      pathsCount: Object.keys(document.paths ?? {}).length,
    }) + '\n',
  );
}

void exportOpenApi().catch((err: unknown) => {
  process.stderr.write(
    `OpenAPI export failed: ${err instanceof Error ? err.stack : String(err)}\n`,
  );
  process.exit(1);
});
