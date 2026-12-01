import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PowertrainType } from '@prisma/client';
import { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import {
  computeDeterministicEmbedding1024,
  EMBEDDING_DIMENSIONS,
  extractSignificantQueryTokens,
  formatPgVectorLiteral,
} from './deterministic-embedding.util';

export interface SearchServiceGuidesParams {
  query: string;
  vehiclePowertrain?: PowertrainType | null;
  topK?: number;
  minHybridScore?: number;
}

export interface RagGuideChunkMatch {
  chunkId: string;
  guideId: string;
  slug: string;
  title: string;
  category: string;
  sectionHeading: string;
  chunkText: string;
  recommendedServiceCode: string | null;
  recommendedServiceTypeId: string | null;
  durationMinutes: number | null;
  requiredSkill: string | null;
  compatiblePowertrains: PowertrainType[];
  isBookableOnline: boolean;
  cosineScore: number;
  ftsScore: number;
  hybridScore: number;
}

interface RawHybridChunkRow {
  chunkId: string;
  guideId: string;
  slug: string;
  title: string;
  category: string;
  sectionHeading: string;
  chunkText: string;
  recommendedServiceTypeId: string | null;
  recommendedServiceCode: string | null;
  durationMinutes: number | null;
  requiredSkill: string | null;
  compatiblePowertrains: PowertrainType[];
  isBookableOnline: boolean;
  cosineScore: number;
  rawFtsRank: number;
}

const DEFAULT_MIN_HYBRID_SCORE = 0.25;
const SPEC_HIGH_CONFIDENCE_THRESHOLD = 0.55;

@Injectable()
export class HybridRagService implements OnModuleDestroy {
  private readonly logger = new Logger(HybridRagService.name);
  private readonly bedrockRuntime: BedrockRuntimeClient;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {
    const region = this.configService.get('AWS_REGION', { infer: true });
    this.bedrockRuntime = new BedrockRuntimeClient({ region });
  }

  onModuleDestroy(): void {
    this.bedrockRuntime.destroy();
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const mode = this.getChatMode();
    if (mode !== 'BEDROCK_LIVE') {
      return computeDeterministicEmbedding1024(text);
    }

    const modelId = this.configService.get('BEDROCK_EMBEDDING_MODEL_ID', {
      infer: true,
    });

    try {
      const response = await this.bedrockRuntime.send(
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

      const decoded = JSON.parse(new TextDecoder().decode(response.body)) as {
        embedding?: number[];
      };

      if (!Array.isArray(decoded.embedding) || decoded.embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(`Unexpected embedding length from ${modelId}`);
      }
      return decoded.embedding;
    } catch (error: unknown) {
      this.logger.warn(
        `Falling back to deterministic local embedding because Titan Embeddings call failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return computeDeterministicEmbedding1024(text);
    }
  }

  /**
   * Executes Hybrid Retrieval combining `pgvector` Cosine Similarity (0.7 weight)
   * and normalized PostgreSQL Full-Text Search `ts_rank_cd` (0.3 weight), pre-filtered
   * by `vehiclePowertrain` compatibility so incompatible services (e.g. engine oil on EV)
   * are strictly excluded.
   */
  async searchServiceGuides(
    params: SearchServiceGuidesParams,
  ): Promise<RagGuideChunkMatch[]> {
    await this.ensureEmbeddingsPopulated();

    const queryVector = await this.generateEmbedding(params.query);
    const vectorLiteral = formatPgVectorLiteral(queryVector);
    const tokens = extractSignificantQueryTokens(params.query);
    const safeTsQuery =
      tokens.length > 0
        ? tokens.map((t) => t.replace(/[^a-zA-Z0-9_\u00C0-\u1EF9]/g, '')).filter(Boolean).join(' | ')
        : 'maintenance';

    const powertrainFilter = params.vehiclePowertrain ?? null;
    const topK = params.topK ?? 3;

    const rows = await this.prisma.$queryRaw<RawHybridChunkRow[]>`
      SELECT
        c.id AS "chunkId",
        sg.guide_id AS "guideId",
        sg.slug AS "slug",
        sg.title AS "title",
        sg.category::text AS "category",
        c.section_heading AS "sectionHeading",
        c.chunk_text AS "chunkText",
        sg.recommended_service_type_id AS "recommendedServiceTypeId",
        st.code AS "recommendedServiceCode",
        st.duration_minutes AS "durationMinutes",
        st.required_skill::text AS "requiredSkill",
        sg.compatible_powertrains AS "compatiblePowertrains",
        sg.is_bookable_online AS "isBookableOnline",
        COALESCE(1 - (c.embedding <=> ${vectorLiteral}::vector), 0)::float8 AS "cosineScore",
        COALESCE(ts_rank_cd(c.search_vector, to_tsquery('simple', ${safeTsQuery})), 0)::float8 AS "rawFtsRank"
      FROM rag_document_chunks c
      INNER JOIN service_guidelines sg ON sg.id = c.guideline_id
      LEFT JOIN service_types st ON st.id = sg.recommended_service_type_id
      WHERE (
        ${powertrainFilter}::powertrain_type IS NULL
        OR ${powertrainFilter}::powertrain_type = ANY(sg.compatible_powertrains)
      )
    `;

    if (rows.length === 0) {
      return [];
    }

    const maxFtsRank = Math.max(...rows.map((r) => Number(r.rawFtsRank)), 0.0001);
    const maxCosine = Math.max(...rows.map((r) => Number(r.cosineScore)), 0.0001);

    const scored: RagGuideChunkMatch[] = rows.map((row) => {
      const rawCosine = Math.max(0, Number(row.cosineScore));
      // Normalize cosine relative to corpus distribution when using hashed local vectors while preserving raw [0,1] scale for Titan embeddings
      const normCosine =
        this.getChatMode() === 'BEDROCK_LIVE'
          ? rawCosine
          : Math.min(1, rawCosine / Math.max(maxCosine, 0.35));
      const normFts = Math.min(1, Number(row.rawFtsRank) / maxFtsRank);
      const hybridScore = Number((0.7 * normCosine + 0.3 * normFts).toFixed(4));

      return {
        chunkId: row.chunkId,
        guideId: row.guideId,
        slug: row.slug,
        title: row.title,
        category: row.category,
        sectionHeading: row.sectionHeading,
        chunkText: row.chunkText,
        recommendedServiceCode: row.recommendedServiceCode,
        recommendedServiceTypeId: row.recommendedServiceTypeId,
        durationMinutes: row.durationMinutes,
        requiredSkill: row.requiredSkill,
        compatiblePowertrains: row.compatiblePowertrains,
        isBookableOnline: row.isBookableOnline,
        cosineScore: Number(normCosine.toFixed(4)),
        ftsScore: Number(normFts.toFixed(4)),
        hybridScore,
      };
    });

    // Deduplicate by guideId keeping highest-scoring chunk per guide so Top-3 spans distinct guides when appropriate
    const bestByGuide = new Map<string, RagGuideChunkMatch>();
    for (const item of scored) {
      const existing = bestByGuide.get(item.guideId);
      if (!existing || item.hybridScore > existing.hybridScore) {
        bestByGuide.set(item.guideId, item);
      }
    }

    const minThreshold =
      params.minHybridScore ??
      (this.getChatMode() === 'BEDROCK_LIVE'
        ? SPEC_HIGH_CONFIDENCE_THRESHOLD
        : SPEC_HIGH_CONFIDENCE_THRESHOLD);

    const rankedDistinct = Array.from(bestByGuide.values())
      .filter((item) => item.hybridScore >= Math.min(minThreshold, DEFAULT_MIN_HYBRID_SCORE))
      .sort((a, b) => b.hybridScore - a.hybridScore);

    const highConfidence = rankedDistinct.filter((item) => item.hybridScore >= minThreshold);
    return (highConfidence.length > 0 ? highConfidence : rankedDistinct).slice(0, topK);
  }

  async ensureEmbeddingsPopulated(): Promise<number> {
    const missingRows = await this.prisma.$queryRaw<
      Array<{ id: string; chunkText: string }>
    >`
      SELECT id, chunk_text AS "chunkText"
      FROM rag_document_chunks
      WHERE embedding IS NULL
    `;

    if (missingRows.length === 0) {
      return 0;
    }

    for (const row of missingRows) {
      const vec = await this.generateEmbedding(row.chunkText);
      const literal = formatPgVectorLiteral(vec);
      await this.prisma.$executeRaw`
        UPDATE rag_document_chunks
        SET embedding = ${literal}::vector
        WHERE id = ${row.id}::uuid
      `;
    }

    return missingRows.length;
  }

  private getChatMode(): 'MOCK' | 'BEDROCK_LIVE' {
    if (process.env.CHAT_PROVIDER_MODE === 'BEDROCK_LIVE') {
      return 'BEDROCK_LIVE';
    }
    if (process.env.CHAT_PROVIDER_MODE === 'MOCK') {
      return 'MOCK';
    }
    return this.configService.get('CHAT_PROVIDER_MODE', { infer: true });
  }
}
