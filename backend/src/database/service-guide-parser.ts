import * as fs from 'node:fs';
import * as path from 'node:path';
import { GuidelineCategory, PowertrainType } from '@prisma/client';

export interface ParsedChunkData {
  chunkIndex: number;
  sectionHeading: string;
  chunkText: string;
  metadata: {
    guideId: string;
    slug: string;
    category: GuidelineCategory;
    recommendedServiceCode: string | null;
    compatiblePowertrains: PowertrainType[];
    isBookableOnline: boolean;
  };
}

export interface ParsedServiceGuide {
  guideId: string;
  slug: string;
  title: string;
  category: GuidelineCategory;
  recommendedServiceCode: string | null;
  compatiblePowertrains: PowertrainType[];
  isBookableOnline: boolean;
  contentMarkdown: string;
  chunks: ParsedChunkData[];
}

const VALID_CATEGORIES = new Set<string>(Object.values(GuidelineCategory));
const VALID_POWERTRAINS = new Set<string>(Object.values(PowertrainType));

function parseScalarValue(raw: string): string | boolean | number | null {
  const trimmed = raw.trim();
  if (trimmed === 'null' || trimmed === '~' || trimmed === '') {
    return null;
  }
  if (trimmed === 'true') {
    return true;
  }
  if (trimmed === 'false') {
    return false;
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  const asNum = Number(trimmed);
  if (!Number.isNaN(asNum)) {
    return asNum;
  }
  return trimmed;
}

function parseStringArray(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    throw new Error(`Expected bracketed YAML array, got: ${raw}`);
  }
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) {
    return [];
  }
  return inner.split(',').map((item) => {
    const val = parseScalarValue(item);
    return String(val);
  });
}

export function loadServiceGuidesFromDirectory(guidesDir: string): ParsedServiceGuide[] {
  if (!fs.existsSync(guidesDir)) {
    throw new Error(`Service guides directory does not exist: ${guidesDir}`);
  }

  const fileNames = fs
    .readdirSync(guidesDir)
    .filter((file) => file.startsWith('SG-') && file.endsWith('.md'))
    .sort();

  return fileNames.map((fileName) => {
    const fullPath = path.join(guidesDir, fileName);
    const rawContent = fs.readFileSync(fullPath, 'utf-8').replace(/\r\n/g, '\n');

    const frontmatterMatch = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(rawContent);
    if (!frontmatterMatch) {
      throw new Error(`Missing YAML frontmatter in service guide: ${fileName}`);
    }

    const [, yamlBlock, markdownBody] = frontmatterMatch;
    const fields = new Map<string, string>();
    for (const line of yamlBlock.split('\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      fields.set(key, value);
    }

    const guideId = String(parseScalarValue(fields.get('guide_id') ?? ''));
    const slug = String(parseScalarValue(fields.get('slug') ?? ''));
    const title = String(parseScalarValue(fields.get('title') ?? ''));
    const rawCategory = String(parseScalarValue(fields.get('category') ?? ''));
    if (!VALID_CATEGORIES.has(rawCategory)) {
      throw new Error(`Invalid category "${rawCategory}" in ${fileName}`);
    }
    const category = rawCategory as GuidelineCategory;

    const rawServiceCode = parseScalarValue(fields.get('recommended_service_code') ?? 'null');
    const recommendedServiceCode = typeof rawServiceCode === 'string' ? rawServiceCode : null;

    const rawPowertrains = parseStringArray(fields.get('compatible_powertrains') ?? '[]');
    const compatiblePowertrains = rawPowertrains.map((pt) => {
      if (!VALID_POWERTRAINS.has(pt)) {
        throw new Error(`Invalid powertrain "${pt}" in ${fileName}`);
      }
      return pt as PowertrainType;
    });

    const isBookableOnline = Boolean(
      parseScalarValue(fields.get('is_bookable_online') ?? 'false'),
    );

    const rawSections = markdownBody
      .trim()
      .split(/\n(?=## )/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const chunks: ParsedChunkData[] = rawSections.map((section, index) => {
      const newlineIdx = section.indexOf('\n');
      const headingLine = newlineIdx === -1 ? section : section.slice(0, newlineIdx);
      const bodyText = newlineIdx === -1 ? '' : section.slice(newlineIdx + 1).trim();
      const sectionHeading = headingLine.replace(/^##\s+/, '').trim();

      const contextPrefix = `[Guide: ${guideId} | Title: ${title} | Service: ${recommendedServiceCode ?? 'NONE'} | Powertrains: ${compatiblePowertrains.join(',')} | BookableOnline: ${String(isBookableOnline)}]`;
      const chunkText = `${contextPrefix}\n## ${sectionHeading}\n${bodyText}`;

      return {
        chunkIndex: index,
        sectionHeading,
        chunkText,
        metadata: {
          guideId,
          slug,
          category,
          recommendedServiceCode,
          compatiblePowertrains,
          isBookableOnline,
        },
      };
    });

    return {
      guideId,
      slug,
      title,
      category,
      recommendedServiceCode,
      compatiblePowertrains,
      isBookableOnline,
      contentMarkdown: markdownBody.trim(),
      chunks,
    };
  });
}
