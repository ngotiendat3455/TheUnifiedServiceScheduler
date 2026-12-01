import * as crypto from 'node:crypto';

export const EMBEDDING_DIMENSIONS = 1024;

const VIETNAMESE_STOPWORDS = new Set([
  'của',
  'anh',
  'chị',
  'em',
  'tôi',
  'mình',
  'cho',
  'hỏi',
  'nhé',
  'ạ',
  'ơi',
  'thì',
  'là',
  'và',
  'có',
  'bị',
  'rồi',
  'được',
  'với',
  'bên',
  'lúc',
  'nào',
]);

const COLLOQUIAL_EXPANSIONS: ReadonlyArray<{ pattern: RegExp; expansion: string }> = [
  { pattern: /\b4\s*vạn\b/giu, expansion: '40.000 km 40000 km maint_major_40k cấp lớn' },
  { pattern: /\b8\s*vạn\b/giu, expansion: '80.000 km 80000 km maint_major_40k cấp lớn' },
  { pattern: /\b1\s*vạn\b/giu, expansion: '10.000 km 10000 km maint_minor_10k cấp nhỏ thay dầu' },
  { pattern: /\b2\s*vạn\b/giu, expansion: '20.000 km 20000 km maint_minor_10k cấp nhỏ' },
  { pattern: /\b3\s*vạn\b/giu, expansion: '30.000 km 30000 km maint_minor_10k cấp nhỏ' },
  { pattern: /\bthay\s*nhớt\b/giu, expansion: 'thay dầu động cơ lọc dầu maint_minor_10k' },
  { pattern: /\bcá\s*vàng\b/giu, expansion: 'check engine đèn vàng chẩn đoán general_diagnostics' },
  { pattern: /\bmáy\s*lạnh\b/giu, expansion: 'điều hòa không mát ac_climate_service' },
  { pattern: /\bđồng\s*sơn\b/giu, expansion: 'đồng sơn gò hàn móp méo thân vỏ tai nạn sg-08' },
  { pattern: /\bđộ\s*pô\b/giu, expansion: 'độ pô độ chế sai quy chuẩn đăng kiểm remap sg-09' },
  { pattern: /\bpin\b/giu, expansion: 'pin cao áp sạc điện ev_hv_battery_diag ev_high_voltage' },
];

export function expandAutomotiveSynonyms(rawText: string): string {
  let expanded = rawText.toLowerCase();
  for (const rule of COLLOQUIAL_EXPANSIONS) {
    if (rule.pattern.test(expanded)) {
      expanded += ` ${rule.expansion}`;
    }
  }
  return expanded;
}

export function extractSignificantQueryTokens(rawQuery: string): string[] {
  const expanded = expandAutomotiveSynonyms(rawQuery);
  const rawTokens = expanded
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 1 && !VIETNAMESE_STOPWORDS.has(t));

  return Array.from(new Set(rawTokens)).slice(0, 24);
}

function hashFeatureToBucket(feature: string): { index: number; sign: number } {
  const digest = crypto.createHash('md5').update(feature).digest();
  const rawIndex = digest.readUInt16BE(0) % EMBEDDING_DIMENSIONS;
  const sign = (digest[2] & 1) === 0 ? 1 : -1;
  return { index: rawIndex, sign };
}

/**
 * Generates a deterministic L2-normalized 1024-dimensional vector using signed
 * feature hashing over word unigrams, word bigrams, and character trigrams.
 * Used in offline MOCK mode so PostgreSQL executes the exact `pgvector` `<=>`
 * cosine HNSW query with zero AWS credentials required.
 */
export function computeDeterministicEmbedding1024(text: string): number[] {
  const vector = new Float64Array(EMBEDDING_DIMENSIONS);
  const tokens = extractSignificantQueryTokens(text);

  for (let i = 0; i < tokens.length; i += 1) {
    const unigram = `u:${tokens[i]}`;
    const uBucket = hashFeatureToBucket(unigram);
    vector[uBucket.index] += uBucket.sign * 2.0;

    if (i + 1 < tokens.length) {
      const bigram = `b:${tokens[i]}_${tokens[i + 1]}`;
      const bBucket = hashFeatureToBucket(bigram);
      vector[bBucket.index] += bBucket.sign * 2.5;
    }

    const token = tokens[i];
    if (token.length >= 3) {
      for (let c = 0; c <= token.length - 3; c += 1) {
        const trigram = `c:${token.slice(c, c + 3)}`;
        const cBucket = hashFeatureToBucket(trigram);
        vector[cBucket.index] += cBucket.sign * 0.6;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i += 1) {
    normSq += vector[i] * vector[i];
  }

  if (normSq === 0) {
    vector[0] = 1;
    return Array.from(vector);
  }

  const norm = Math.sqrt(normSq);
  const normalized = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i += 1) {
    normalized[i] = Number((vector[i] / norm).toFixed(6));
  }
  return normalized;
}

export function formatPgVectorLiteral(values: readonly number[]): string {
  return `[${values.join(',')}]`;
}
