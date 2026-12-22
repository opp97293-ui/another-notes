import type { ServerResponse } from 'node:http';
import {
  DEFAULT_MARKETING_CONFIG,
  mergeMarketingConfigs,
  sanitizeMarketingConfig,
  type MarketingConfig,
} from './marketingConfig.ts';
import { requireTeamAuth, type AuthRequest } from './teamAuthServer.ts';
import { readVpsStore, writeVpsStore } from './vpsStore.ts';

const MAX_BODY_BYTES = 32 * 1024;

let serverSavedConfig: Partial<MarketingConfig> | null =
  readVpsStore().marketingConfig;

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function getEnvMarketingConfig(): Partial<MarketingConfig> {
  const brandName = process.env.MARKETING_BRAND_NAME?.trim();
  const brandTagline = process.env.MARKETING_TAGLINE?.trim();
  const supportWhatsAppNumber = process.env.MARKETING_WHATSAPP_NUMBER?.trim();
  const telegramUrl = process.env.MARKETING_TELEGRAM_URL?.trim();
  const whatsappChannelUrl = process.env.MARKETING_WHATSAPP_CHANNEL_URL?.trim();
  const crossSellUrl = process.env.MARKETING_CROSS_SELL_URL?.trim();

  const partial: Partial<MarketingConfig> = {};
  if (brandName) partial.brandName = brandName;
  if (brandTagline) partial.brandTagline = brandTagline;
  if (supportWhatsAppNumber) partial.supportWhatsAppNumber = supportWhatsAppNumber;
  if (telegramUrl) partial.telegramUrl = telegramUrl;
  if (whatsappChannelUrl) partial.whatsappChannelUrl = whatsappChannelUrl;
  if (crossSellUrl) partial.crossSellUrl = crossSellUrl;
  if (Object.keys(partial).length > 0) {
    partial.updatedAt = 1;
  }
  return partial;
}

export function getEffectiveServerMarketingConfig(): MarketingConfig {
  return mergeMarketingConfigs(
    DEFAULT_MARKETING_CONFIG,
    getEnvMarketingConfig(),
    serverSavedConfig
  );
}

async function readJsonBody(req: AuthRequest): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });

    req.on('error', () => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    });
  });
}

export async function handleMarketingEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method === 'GET') {
    sendJson(res, 200, {
      config: getEffectiveServerMarketingConfig(),
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  if (!requireTeamAuth(req, res)) {
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const clean = sanitizeMarketingConfig(
    body.config ?? body,
    getEffectiveServerMarketingConfig()
  );
  clean.updatedAt = Math.max(Date.now(), clean.updatedAt || 0);
  serverSavedConfig = clean;
  writeVpsStore((draft) => {
    draft.marketingConfig = clean;
  });

  sendJson(res, 200, {
    config: clean,
  });
}
