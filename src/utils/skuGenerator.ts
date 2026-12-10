/**
 * Automatic & Validated SKU Generator for Bubbles Solutions (BUB-...)
 * Shared across frontend product forms and backend atomic Firestore persistence.
 */

export const SKU_PREFIX = 'BUB';
export const MAX_SKU_LENGTH = 40;
export const SKU_FORMAT_REGEX = /^BUB(?:-[A-Z0-9]+)+$/;

const TOKEN_ABBREVIATIONS: Record<string, string> = {
  dishwashing: 'DISH',
  dishwash: 'DISH',
  liquid: 'LIQ',
  glycerin: 'GLYC',
  glycerine: 'GLYC',
  surfactant: 'SURF',
  surfactants: 'SURF',
  degreaser: 'DEGR',
  degreasing: 'DEGR',
  concentrate: 'CONC',
  concentrated: 'CONC',
  antibacterial: 'ANTIBAC',
  fragrance: 'FRAGR',
  fragrances: 'FRAGR',
  scent: 'SCENT',
  scented: 'SCENT',
  essence: 'ESS',
  colorant: 'CLR',
  colorants: 'CLR',
  thickener: 'THICK',
  thickening: 'THICK',
  industrial: 'IND',
  starter: 'START',
  refill: 'REF',
  refills: 'REF',
  bottle: 'BTL',
  bottles: 'BTL',
  gallon: 'GAL',
  gallons: 'GAL',
  citrus: 'CITR',
  calamansi: 'CALAM',
  lavender: 'LAV',
  strawberry: 'STRAW',
  preservative: 'PRES',
  preservatives: 'PRES',
  multisurface: 'MULTI',
  cleaner: 'CLEAN',
  cleaning: 'CLEAN',
  detergent: 'DET',
  fabric: 'FAB',
  conditioner: 'COND',
  softener: 'SOFT',
  sanitizer: 'SANIT',
  disinfectant: 'DISINF',
  alcohol: 'ALC',
  booster: 'BOOST',
  powder: 'PWD',
  premium: 'PREM',
  container: 'CONT',
  containers: 'CONT',
  formula: 'FORM',
  solution: 'SOL',
  solutions: 'SOL',
  sodium: 'NA',
  laureth: 'LAUR',
  sulfate: 'SULF',
  caustic: 'CAUS',
  hydroxide: 'OH',
  cocamide: 'CDEA',
  benzalkonium: 'BKC',
  chloride: 'CHL',
};

const QUANTITY_UNITS = new Set([
  'KG',
  'G',
  'MG',
  'L',
  'ML',
  'OZ',
  'GAL',
  'PC',
  'PCS',
  'PACK',
  'BTL',
  'SET',
  'BOX',
]);

const STOP_WORDS = new Set([
  'A',
  'AN',
  'THE',
  'AND',
  'OR',
  'OF',
  'FOR',
  'WITH',
  'WITHOUT',
  'IN',
  'ON',
  'AT',
  'TO',
  'FROM',
  'BY',
  'INTO',
  'AS',
  'IS',
  'ARE',
  'BE',
  'THIS',
  'THAT',
  'YOUR',
  'OUR',
  'ALL',
  'NEW',
  'BEST',
  'GRADE',
  'HIGH',
  'QUALITY',
  'PROFESSIONAL',
  'SUPERIOR',
  'EFFECTIVE',
  'SAFE',
  'GENTLE',
  'ECO',
  'FRIENDLY',
  'HOUSEHOLD',
  'PRODUCT',
  'PRODUCTS',
  'OVERVIEW',
  'KEY',
  'FEATURES',
  'BENEFITS',
  'SPECIFICATIONS',
  'INGREDIENTS',
  'HOW',
  'USE',
  'USAGE',
  'INSTRUCTIONS',
  'IMPORTANT',
  'NOTES',
  'STORE',
  'COOL',
  'DRY',
  'PLACE',
  'AWAY',
  'DIRECT',
  'SUNLIGHT',
  'KEEP',
  'OUT',
  'REACH',
  'CHILDREN',
  'APPLY',
  'SMALL',
  'AMOUNT',
  'SPONGE',
  'DIRECTLY',
  'ONTO',
  'SURFACES',
  'SCRUB',
  'GENTLY',
  'REMOVE',
  'STUBBORN',
  'STAINS',
  'RINSE',
  'THOROUGHLY',
  'WATER',
  'BUB',
  'BUBBLES',
  'COPY',
  'MAKING',
  'YIELD',
  'YIELDS',
  'MAKES',
  'MAKE',
  'UP',
  'PER',
]);

function stripMarkdownNoise(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s*/gm, ' ')
    .replace(/[*_`~>|[\]()]/g, ' ')
    .replace(/\bcopy\b/gi, ' ');
}

function extractRawTokens(text: string): string[] {
  const cleaned = stripMarkdownNoise(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);

  // Merge adjacent number + measurement unit pairs (e.g., "1" "KG" -> "1KG", "500" "ML" -> "500ML")
  const merged: string[] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const cur = rawTokens[i];
    const next = rawTokens[i + 1];
    if (/^\d{1,4}$/.test(cur) && next && QUANTITY_UNITS.has(next)) {
      merged.push(`${cur}${next}`);
      i += 1;
      continue;
    }
    merged.push(cur);
  }
  return merged;
}

function abbreviateToken(token: string): string {
  const lower = token.toLowerCase();
  if (TOKEN_ABBREVIATIONS[lower]) {
    return TOKEN_ABBREVIATIONS[lower];
  }
  // Keep numbers or compact number+unit measurements intact (e.g. "70", "1KG", "500ML")
  if (/^\d+[A-Z]{0,4}$/.test(token)) {
    return token.slice(0, 6);
  }
  // Short words (<= 5 chars) keep full readability (e.g., SLES, LABSA, KIT, SALT, FOAM, PACK, SOAP)
  if (token.length <= 5) {
    return token;
  }
  // Longer unknown words trim cleanly to 4-5 uppercase chars
  return token.slice(0, 4);
}

function extractMeaningfulCodes(text: string): string[] {
  const tokens = extractRawTokens(text);
  const codes: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (STOP_WORDS.has(token)) continue;
    // Ignore isolated single letters unless part of a chemical/measurement token
    if (token.length === 1 && !/^\d$/.test(token)) continue;

    const code = abbreviateToken(token);
    if (!code || code === SKU_PREFIX || STOP_WORDS.has(code)) continue;
    if (!seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }

  return codes;
}

/**
 * Generate a clean, readable base SKU beginning with BUB- from product name & description.
 */
export function generateBaseSku(name: string, description = ''): string {
  const nameCodes = extractMeaningfulCodes(name);
  const descCodes = extractMeaningfulCodes(description);

  const selected: string[] = [];
  const seen = new Set<string>();

  const pushCode = (code: string) => {
    if (!code || seen.has(code)) return;
    seen.add(code);
    selected.push(code);
  };

  for (const c of nameCodes) {
    if (selected.length >= 3) break;
    pushCode(c);
  }

  // Enrich with description keywords when name has fewer than 3 tokens
  if (selected.length < 3) {
    // Prefer quantity/measurement/concentration codes from description if name has at least 1 token
    const numericOrUnitDesc = descCodes.filter((c) => /^\d+[A-Z]*$/.test(c));
    if (selected.length >= 1 && selected.length < 3) {
      for (const c of numericOrUnitDesc) {
        if (selected.length >= 3) break;
        pushCode(c);
      }
    }
    for (const c of descCodes) {
      if (selected.length >= (nameCodes.length === 0 ? 3 : 2)) break;
      pushCode(c);
    }
  }

  if (selected.length === 0) {
    selected.push('PROD');
  }

  // Build SKU and cap base length to leave room for uniqueness suffix if needed
  let candidate = `${SKU_PREFIX}-${selected.join('-')}`;
  while (candidate.length > MAX_SKU_LENGTH - 5 && selected.length > 1) {
    selected.pop();
    candidate = `${SKU_PREFIX}-${selected.join('-')}`;
  }

  if (candidate.length > MAX_SKU_LENGTH - 5) {
    candidate = candidate.slice(0, MAX_SKU_LENGTH - 5).replace(/-+$/, '');
  }

  return candidate;
}

/**
 * Sanitize SKU input as the user types (preserving trailing hyphen while typing if allowTrailingHyphen=true).
 */
export function sanitizeSkuString(rawSku: string, allowTrailingHyphen = false): string {
  let cleaned = (rawSku || '')
    .toUpperCase()
    .replace(/[\s_./\\]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '');

  if (!allowTrailingHyphen) {
    cleaned = cleaned.replace(/-+$/, '');
  }

  return cleaned.slice(0, MAX_SKU_LENGTH);
}

/**
 * Validate a manually entered or submitted SKU for BUB prefix, allowed characters, and length.
 */
export function validateSkuFormat(rawSku: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = sanitizeSkuString(rawSku, false);

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'SKU is required and must start with BUB- (e.g., BUB-DISH-LIQ).',
    };
  }

  if (!normalized.startsWith(`${SKU_PREFIX}-`)) {
    return {
      valid: false,
      normalized,
      error: 'SKU must begin with BUB- followed by uppercase letters or numbers (e.g., BUB-DISH-LIQ).',
    };
  }

  if (!SKU_FORMAT_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'SKU may only contain uppercase letters, numbers, and hyphens separated into code sections.',
    };
  }

  if (normalized.length > MAX_SKU_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `SKU must be ${MAX_SKU_LENGTH} characters or fewer.`,
    };
  }

  return { valid: true, normalized };
}

/**
 * Given a set/list of existing SKUs (excluding the current product when editing),
 * return a guaranteed-unique SKU starting with BUB-.
 */
export function ensureUniqueSkuFromBase(
  baseSku: string,
  existingSkus: Iterable<string>
): string {
  const existingSet = new Set<string>();
  for (const sku of existingSkus) {
    const clean = sanitizeSkuString(sku || '', false);
    if (clean) existingSet.add(clean);
  }

  const normalizedBase = validateSkuFormat(baseSku).valid
    ? sanitizeSkuString(baseSku, false)
    : `${SKU_PREFIX}-PROD`;

  // Strip trailing numeric collision suffix (-2, -3...) if regenerating from an already-suffixed base
  const cleanRoot = normalizedBase.replace(/-\d+$/, '') || normalizedBase;
  const candidateRoot =
    normalizedBase.length <= MAX_SKU_LENGTH ? normalizedBase : cleanRoot.slice(0, MAX_SKU_LENGTH - 5);

  if (!existingSet.has(candidateRoot)) {
    return candidateRoot;
  }

  let seq = 2;
  while (seq < 100000) {
    const suffix = `-${seq}`;
    const trimmedRoot = candidateRoot.slice(0, MAX_SKU_LENGTH - suffix.length).replace(/-+$/, '');
    const candidate = `${trimmedRoot}${suffix}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
    seq += 1;
  }

  return `${SKU_PREFIX}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Generate a unique BUB- SKU directly from product name, description, and known existing SKUs.
 */
export function generateUniqueProductSku(
  name: string,
  description: string,
  existingSkus: Iterable<string>
): string {
  const base = generateBaseSku(name, description);
  return ensureUniqueSkuFromBase(base, existingSkus);
}
