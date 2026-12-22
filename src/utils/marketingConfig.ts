export interface MarketingConfig {
  brandName: string;
  brandTagline: string;
  supportWhatsAppNumber: string;
  joinBannerEnabled: boolean;
  joinBannerTitle: string;
  joinBannerSubtitle: string;
  telegramUrl: string;
  whatsappChannelUrl: string;
  crossSellEnabled: boolean;
  crossSellAutoAdapt: boolean;
  crossSellHeadline: string;
  crossSellDescription: string;
  crossSellButtonText: string;
  crossSellUrl: string;
  // Admin-configurable PDF Demo Rules
  demoEnabled: boolean;
  demoDefaultPages: number;
  demoAllowDownload: boolean;
  demoWatermarkEnabled: boolean;
  demoWatermarkText: string;
  demoBuyCtaText: string;
  demoNoticeText: string;
  updatedAt: number;
}

export type PackContentFocus = 'assignment' | 'notes' | 'mixed';

export interface SmartCrossSellContent {
  kicker: string;
  headline: string;
  description: string;
  buttonText: string;
  targetUrl: string;
}

const MARKETING_STORAGE_KEY = 'drivevault_marketing_config_v1';

export const DEFAULT_MARKETING_CONFIG: MarketingConfig = {
  brandName: 'GNK EduSolution',
  brandTagline: 'Updated Study Material, Solved Assignments & Exam Notes',
  supportWhatsAppNumber: '',
  joinBannerEnabled: true,
  joinBannerTitle: 'Join GNK EduSolution Updates Channel',
  joinBannerSubtitle:
    'Get IGNOU exam date sheets, important PYQs, and newly uploaded solved assignments directly on your phone.',
  telegramUrl: '',
  whatsappChannelUrl: '',
  crossSellEnabled: true,
  crossSellAutoAdapt: true,
  crossSellHeadline: 'Need Exam Sample Papers, Notes, or Project Reports?',
  crossSellDescription:
    'Prepare faster with exam-focused solved guess papers, handwritten assignment delivery, and synopsis guidance from GNK EduSolution.',
  crossSellButtonText: 'Order on WhatsApp',
  crossSellUrl: '',
  demoEnabled: true,
  demoDefaultPages: 2,
  demoAllowDownload: false,
  demoWatermarkEnabled: true,
  demoWatermarkText: 'SAMPLE DEMO · GNK EduSolution',
  demoBuyCtaText: 'Get Full PDF on WhatsApp',
  demoNoticeText:
    'Showing limited demo pages only. Contact GNK EduSolution on WhatsApp to unlock the complete PDF.',
  updatedAt: 0,
};

export function sanitizeExternalHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (!parsed.hostname || !parsed.hostname.includes('.')) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeWhatsAppDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return digits;
}

export function clampDemoPages(raw: unknown, fallback = 2): number {
  if (typeof raw !== 'number' && typeof raw !== 'string') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(15, Math.floor(num)));
}

function cleanText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

export function sanitizeMarketingConfig(
  raw: unknown,
  fallback: MarketingConfig = DEFAULT_MARKETING_CONFIG
): MarketingConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;

  const brandName =
    cleanText(obj.brandName, fallback.brandName, 80) || fallback.brandName;
  const brandTagline = cleanText(obj.brandTagline, fallback.brandTagline, 160);
  const supportWhatsAppNumber =
    typeof obj.supportWhatsAppNumber === 'string'
      ? sanitizeWhatsAppDigits(obj.supportWhatsAppNumber)
      : fallback.supportWhatsAppNumber;

  const joinBannerEnabled =
    typeof obj.joinBannerEnabled === 'boolean'
      ? obj.joinBannerEnabled
      : fallback.joinBannerEnabled;
  const joinBannerTitle =
    cleanText(obj.joinBannerTitle, fallback.joinBannerTitle, 120) ||
    fallback.joinBannerTitle;
  const joinBannerSubtitle = cleanText(
    obj.joinBannerSubtitle,
    fallback.joinBannerSubtitle,
    240
  );

  const telegramUrl =
    typeof obj.telegramUrl === 'string'
      ? obj.telegramUrl.trim() === ''
        ? ''
        : sanitizeExternalHttpUrl(obj.telegramUrl)
      : fallback.telegramUrl;

  const whatsappChannelUrl =
    typeof obj.whatsappChannelUrl === 'string'
      ? obj.whatsappChannelUrl.trim() === ''
        ? ''
        : sanitizeExternalHttpUrl(obj.whatsappChannelUrl)
      : fallback.whatsappChannelUrl;

  const crossSellEnabled =
    typeof obj.crossSellEnabled === 'boolean'
      ? obj.crossSellEnabled
      : fallback.crossSellEnabled;
  const crossSellAutoAdapt =
    typeof obj.crossSellAutoAdapt === 'boolean'
      ? obj.crossSellAutoAdapt
      : fallback.crossSellAutoAdapt;
  const crossSellHeadline =
    cleanText(obj.crossSellHeadline, fallback.crossSellHeadline, 140) ||
    fallback.crossSellHeadline;
  const crossSellDescription = cleanText(
    obj.crossSellDescription,
    fallback.crossSellDescription,
    280
  );
  const crossSellButtonText =
    cleanText(obj.crossSellButtonText, fallback.crossSellButtonText, 48) ||
    fallback.crossSellButtonText;
  const crossSellUrl =
    typeof obj.crossSellUrl === 'string'
      ? obj.crossSellUrl.trim() === ''
        ? ''
        : sanitizeExternalHttpUrl(obj.crossSellUrl)
      : fallback.crossSellUrl;

  const demoEnabled =
    typeof obj.demoEnabled === 'boolean'
      ? obj.demoEnabled
      : fallback.demoEnabled;
  const demoDefaultPages = clampDemoPages(
    obj.demoDefaultPages,
    fallback.demoDefaultPages
  );
  const demoAllowDownload =
    typeof obj.demoAllowDownload === 'boolean'
      ? obj.demoAllowDownload
      : fallback.demoAllowDownload;
  const demoWatermarkEnabled =
    typeof obj.demoWatermarkEnabled === 'boolean'
      ? obj.demoWatermarkEnabled
      : fallback.demoWatermarkEnabled;
  const demoWatermarkText = cleanText(
    obj.demoWatermarkText,
    fallback.demoWatermarkText,
    80
  );
  const demoBuyCtaText =
    cleanText(obj.demoBuyCtaText, fallback.demoBuyCtaText, 48) ||
    fallback.demoBuyCtaText;
  const demoNoticeText =
    cleanText(obj.demoNoticeText, fallback.demoNoticeText, 240) ||
    fallback.demoNoticeText;

  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : fallback.updatedAt;

  return {
    brandName,
    brandTagline,
    supportWhatsAppNumber,
    joinBannerEnabled,
    joinBannerTitle,
    joinBannerSubtitle,
    telegramUrl,
    whatsappChannelUrl,
    crossSellEnabled,
    crossSellAutoAdapt,
    crossSellHeadline,
    crossSellDescription,
    crossSellButtonText,
    crossSellUrl,
    demoEnabled,
    demoDefaultPages,
    demoAllowDownload,
    demoWatermarkEnabled,
    demoWatermarkText,
    demoBuyCtaText,
    demoNoticeText,
    updatedAt,
  };
}

export function detectPackContentFocus(
  title: string,
  fileNames: string[],
  folderPaths: string[] = []
): PackContentFocus {
  const combined = [title, ...fileNames, ...folderPaths].join(' ').toLowerCase();
  const hasAssignment =
    /\b(assign|assigemnt|assignment|tma|handwritten|solved)\b/.test(combined);
  const hasNotesOrSp =
    /\b(notes|sample|guess|pyq|sp|em sp|hm sp|book|guide)\b/.test(combined);

  if (hasAssignment && !hasNotesOrSp) return 'assignment';
  if (hasNotesOrSp && !hasAssignment) return 'notes';
  return 'mixed';
}

export function buildWhatsAppInquiryUrl(
  phoneDigits: string,
  message: string
): string {
  const cleanDigits = sanitizeWhatsAppDigits(phoneDigits);
  if (!cleanDigits) return '';
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}

export function resolveSmartCrossSell(
  config: MarketingConfig,
  context: {
    packTitle: string;
    fileNames: string[];
    folderPaths?: string[];
  }
): SmartCrossSellContent | null {
  if (!config.crossSellEnabled) return null;

  const focus = detectPackContentFocus(
    context.packTitle,
    context.fileNames,
    context.folderPaths
  );

  let kicker = `${config.brandName} Recommended`;
  let headline = config.crossSellHeadline;
  let description = config.crossSellDescription;
  let prefillMsg = `Hi ${config.brandName}, I downloaded "${context.packTitle}". Please share details for more subjects and study material.`;

  if (config.crossSellAutoAdapt) {
    if (focus === 'assignment') {
      kicker = `${config.brandName} · Next Step After Assignments`;
      headline = 'Need Exam Guess Papers, Sample Papers, or Notes for These Subjects?';
      description =
        'Boost your exam score with unit-wise notes, previous year solved papers, and handwritten hardcopy/project guidance.';
      prefillMsg = `Hi ${config.brandName}, I downloaded assignments (${context.packTitle}). Please share Sample Papers / Guess Papers & Notes for these codes.`;
    } else if (focus === 'notes') {
      kicker = `${config.brandName} · Complete Your Preparation`;
      headline = 'Need Solved Assignments, Handwritten Copy, or Project Report?';
      description =
        'Get ready-to-submit typed or handwritten assignments and approved synopsis/project reports prepared cleanly for your session.';
      prefillMsg = `Hi ${config.brandName}, I downloaded notes (${context.packTitle}). Please share Solved Assignments / Project details for these codes.`;
    }
  }

  const targetUrl =
    config.crossSellUrl ||
    buildWhatsAppInquiryUrl(config.supportWhatsAppNumber, prefillMsg) ||
    config.whatsappChannelUrl ||
    config.telegramUrl;

  if (!targetUrl) return null;

  return {
    kicker,
    headline,
    description,
    buttonText: config.crossSellButtonText || 'Request on WhatsApp',
    targetUrl,
  };
}

export function mergeMarketingConfigs(
  ...sources: Array<Partial<MarketingConfig> | null | undefined>
): MarketingConfig {
  const validSources = sources
    .filter((s): s is Partial<MarketingConfig> => Boolean(s))
    .sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0));

  let current = { ...DEFAULT_MARKETING_CONFIG };
  for (const src of validSources) {
    current = sanitizeMarketingConfig({ ...current, ...src }, current);
  }
  return current;
}

export function loadMarketingConfig(storage?: Storage): MarketingConfig {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return { ...DEFAULT_MARKETING_CONFIG };
  try {
    const raw = store.getItem(MARKETING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MARKETING_CONFIG };
    return sanitizeMarketingConfig(JSON.parse(raw), DEFAULT_MARKETING_CONFIG);
  } catch {
    return { ...DEFAULT_MARKETING_CONFIG };
  }
}

export function persistMarketingConfig(
  config: MarketingConfig,
  storage?: Storage
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(MARKETING_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}
