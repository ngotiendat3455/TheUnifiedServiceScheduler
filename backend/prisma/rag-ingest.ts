import * as path from 'node:path';
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { PrismaClient } from '@prisma/client';
import {
  computeDeterministicEmbedding1024,
  EMBEDDING_DIMENSIONS,
  formatPgVectorLiteral,
} from '../src/chat/rag/deterministic-embedding.util';
import { loadServiceGuidesFromDirectory } from '../src/database/service-guide-parser';

const prisma = new PrismaClient();

async function buildChunkEmbedding(
  text: string,
  mode: string,
  bedrockClient: BedrockRuntimeClient | null,
  modelId: string,
): Promise<number[]> {
  if (mode === 'BEDROCK_LIVE' && bedrockClient) {
    const response = await bedrockClient.send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          inputText: text,
          dimensions: EMBEDDING_DIMENSIONS,
          normalize: true,
        }),
      }),
    );
    const body = JSON.parse(new TextDecoder().decode(response.body)) as {
      embedding: number[];
    };
    return body.embedding;
  }
  return computeDeterministicEmbedding1024(text);
}

async function runRagIngest(): Promise<void> {
  const mode = process.env.CHAT_PROVIDER_MODE ?? 'MOCK';
  const region = process.env.AWS_REGION ?? 'us-east-1';
  const modelId = process.env.BEDROCK_EMBEDDING_MODEL_ID ?? 'amazon.titan-embed-text-v2:0';
  const bedrockClient =
    mode === 'BEDROCK_LIVE' ? new BedrockRuntimeClient({ region }) : null;

  const guidesDir = path.resolve(__dirname, '../../docs/service-guides');
  const parsedGuides = loadServiceGuidesFromDirectory(guidesDir);
  const serviceTypes = await prisma.serviceType.findMany({
    select: { id: true, code: true },
  });
  const serviceTypeIdByCode = new Map(serviceTypes.map((s) => [s.code, s.id]));

  let updatedChunks = 0;

  for (const guide of parsedGuides) {
    const recommendedServiceTypeId = guide.recommendedServiceCode
      ? (serviceTypeIdByCode.get(guide.recommendedServiceCode) ?? null)
      : null;

    const savedGuide = await prisma.serviceGuideline.upsert({
      where: { guideId: guide.guideId },
      update: {
        slug: guide.slug,
        title: guide.title,
        category: guide.category,
        contentMarkdown: guide.contentMarkdown,
        compatiblePowertrains: guide.compatiblePowertrains,
        isBookableOnline: guide.isBookableOnline,
        recommendedServiceTypeId,
      },
      create: {
        guideId: guide.guideId,
        slug: guide.slug,
        title: guide.title,
        category: guide.category,
        contentMarkdown: guide.contentMarkdown,
        compatiblePowertrains: guide.compatiblePowertrains,
        isBookableOnline: guide.isBookableOnline,
        recommendedServiceTypeId,
      },
    });

    for (const chunk of guide.chunks) {
      const savedChunk = await prisma.ragDocumentChunk.upsert({
        where: {
          guidelineId_chunkIndex: {
            guidelineId: savedGuide.id,
            chunkIndex: chunk.chunkIndex,
          },
        },
        update: {
          sectionHeading: chunk.sectionHeading,
          chunkText: chunk.chunkText,
          metadata: chunk.metadata,
        },
        create: {
          guidelineId: savedGuide.id,
          chunkIndex: chunk.chunkIndex,
          sectionHeading: chunk.sectionHeading,
          chunkText: chunk.chunkText,
          metadata: chunk.metadata,
        },
      });

      const vec = await buildChunkEmbedding(
        chunk.chunkText,
        mode,
        bedrockClient,
        modelId,
      );
      const vectorLiteral = formatPgVectorLiteral(vec);

      await prisma.$executeRaw`
        UPDATE rag_document_chunks
        SET embedding = ${vectorLiteral}::vector
        WHERE id = ${savedChunk.id}::uuid
      `;
      updatedChunks += 1;
    }
  }

  process.stdout.write(
    JSON.stringify({
      event: 'rag_ingest_completed',
      mode,
      guidesIngested: parsedGuides.length,
      chunksEmbedded: updatedChunks,
      dimensions: EMBEDDING_DIMENSIONS,
    }) + '\n',
  );
}

if (require.main === module) {
  runRagIngest()
    .catch((err: unknown) => {
      process.stderr.write(
        `RAG ingest failed: ${err instanceof Error ? err.stack : String(err)}\n`,
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
