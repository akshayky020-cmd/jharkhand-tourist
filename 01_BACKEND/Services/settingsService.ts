import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir } from '../Database/db.ts';
import { collections } from '../Database/mongo.ts';
import { sanitizeMediaUrl } from './mediaService.ts';
import { isProductionRuntime, isRazorpayLiveApproved } from '../Config/dataPolicy.ts';
import type {
  IntegrationStatus,
  PaymentGatewayItem,
  PaymentGatewayPublicFlags,
  QrPaymentSettings,
  SeoSettings,
  SiteSettings,
  WebsiteCmsSettings,
} from '../Types/domain.ts';

const defaultSiteSettings: SiteSettings = {
  companyName: 'Jharkhand Tourist',
  tagline: 'Reliable bus travel across Jharkhand',
  supportPhone: '',
  whatsappNumber: '',
  supportEmail: '',
  officeAddress: '',
  primaryColor: '#15803d',
  razorpayKeyId: '',
  razorpayEnabled: false,
  payAtBoardingEnabled: true,
  cashBookingEnabled: true,
  defaultLanguage: 'en',
};

const defaultQrSettings: QrPaymentSettings = {
  enabled: false,
  upiId: '',
  displayName: 'Jharkhand Tourist',
  qrImageUrl: '',
  minAmount: 1,
  maxAmount: 0,
  instructions: 'Scan the QR code or pay to the UPI ID above, then submit your UTR / Transaction Reference ID. Booking confirmation is pending admin verification.',
  requireUtr: true,
  requireScreenshot: false,
  verificationMode: 'manual_admin',
};

const defaultWebsiteCms: WebsiteCmsSettings = {
  logoUrl: '',
  heroTitle: 'Trusted Intercity Bus Travel Across India',
  heroSubtitle: '',
  heroBannerUrl: '',
  announcementEnabled: false,
  announcementText: '',
  promoBannerText: '',
  showHeroSlider: true,
  showPopularRoutes: true,
  showFeaturedBuses: true,
  showDealsSection: true,
  sliderBanners: [],
  footerAbout: '',
  facebookUrl: '',
  instagramUrl: '',
  twitterUrl: '',
  youtubeUrl: '',
  aboutContent: '',
  contactContent: '',
  privacyContent: '',
  termsContent: '',
  cancellationPolicyContent: '',
  faqItems: [],
};

const defaultSeoSettings: SeoSettings = {
  metaTitle: 'Jharkhand Tourist',
  metaDescription: '',
  metaKeywords: '',
  ogTitle: '',
  ogDescription: '',
  ogImageUrl: '',
};

async function loadSetting<T>(key: string, fallback: T): Promise<T> {
  const doc = await collections.settings().findOne({ key });
  if (!doc) return fallback;
  try {
    return JSON.parse(doc.value_json) as T;
  } catch {
    return fallback;
  }
}

async function storeSetting<T>(key: string, value: T): Promise<void> {
  await collections.settings().updateOne(
    { key },
    { $set: { key, value_json: JSON.stringify(value), updated_at: new Date().toISOString() } },
    { upsert: true }
  );
}

export async function getSettings(): Promise<SiteSettings> {
  return { ...defaultSiteSettings, ...await loadSetting('site_settings', defaultSiteSettings) };
}

export async function saveSettings(value: Partial<SiteSettings>): Promise<SiteSettings> {
  const updated = { ...(await getSettings()), ...value };
  await storeSetting('site_settings', updated);
  return updated;
}

export interface StoredGateway extends PaymentGatewayItem {
  apiKey: string;
  apiSecret: string;
  webhookSecret: string;
  bankAccountNumber: string;
}

const gatewayDefaults: StoredGateway[] = [
  { id: 'razorpay', name: 'Razorpay', enabled: false, mode: 'test', merchantId: '', apiKey: '', apiSecret: '', webhookSecret: '', maskedApiKey: '', maskedApiSecret: '', maskedWebhookSecret: '', hasApiKey: false, hasApiSecret: false, hasWebhookSecret: false, upiVpa: '', bankAccountName: '', bankAccountNumber: '', bankAccountNumberMasked: '', bankIfsc: '', bankName: '', connectionStatus: 'untested', lastTestedAt: '', lastTestMessage: '' },
  { id: 'upi', name: 'UPI', enabled: false, mode: 'test', merchantId: '', apiKey: '', apiSecret: '', webhookSecret: '', maskedApiKey: '', maskedApiSecret: '', maskedWebhookSecret: '', hasApiKey: false, hasApiSecret: false, hasWebhookSecret: false, upiVpa: '', bankAccountName: '', bankAccountNumber: '', bankAccountNumberMasked: '', bankIfsc: '', bankName: '', connectionStatus: 'untested', lastTestedAt: '', lastTestMessage: '' },
  { id: 'qr_code', name: 'QR Code', enabled: false, mode: 'test', merchantId: '', apiKey: '', apiSecret: '', webhookSecret: '', maskedApiKey: '', maskedApiSecret: '', maskedWebhookSecret: '', hasApiKey: false, hasApiSecret: false, hasWebhookSecret: false, upiVpa: '', bankAccountName: '', bankAccountNumber: '', bankAccountNumberMasked: '', bankIfsc: '', bankName: '', connectionStatus: 'untested', lastTestedAt: '', lastTestMessage: '' },
  { id: 'bank_transfer', name: 'Bank Transfer', enabled: false, mode: 'test', merchantId: '', apiKey: '', apiSecret: '', webhookSecret: '', maskedApiKey: '', maskedApiSecret: '', maskedWebhookSecret: '', hasApiKey: false, hasApiSecret: false, hasWebhookSecret: false, upiVpa: '', bankAccountName: '', bankAccountNumber: '', bankAccountNumberMasked: '', bankIfsc: '', bankName: '', connectionStatus: 'untested', lastTestedAt: '', lastTestMessage: '' },
  { id: 'custom_gateway', name: 'Custom Gateway', enabled: false, mode: 'test', merchantId: '', apiKey: '', apiSecret: '', webhookSecret: '', maskedApiKey: '', maskedApiSecret: '', maskedWebhookSecret: '', hasApiKey: false, hasApiSecret: false, hasWebhookSecret: false, upiVpa: '', bankAccountName: '', bankAccountNumber: '', bankAccountNumberMasked: '', bankIfsc: '', bankName: '', connectionStatus: 'untested', lastTestedAt: '', lastTestMessage: '' },
];

export async function getStoredGateways(): Promise<StoredGateway[]> {
  const stored = await loadSetting<StoredGateway[]>('payment_gateways', gatewayDefaults);
  return gatewayDefaults.map((def) => ({ ...def, ...stored.find((item) => item.id === def.id) }));
}

function maskSecret(value: string): string {
  return value ? `${'•'.repeat(Math.max(0, Math.min(8, value.length - 4)))}${value.slice(-4)}` : '';
}

export async function getPublicGateways(): Promise<PaymentGatewayItem[]> {
  return (await getStoredGateways()).map((gateway) => ({
    ...gateway,
    maskedApiKey: maskSecret(gateway.apiKey),
    maskedApiSecret: maskSecret(gateway.apiSecret),
    maskedWebhookSecret: maskSecret(gateway.webhookSecret),
    hasApiKey: Boolean(gateway.apiKey),
    hasApiSecret: Boolean(gateway.apiSecret),
    hasWebhookSecret: Boolean(gateway.webhookSecret),
    bankAccountNumberMasked: maskSecret(gateway.bankAccountNumber),
  }));
}

export async function saveStoredGateway(id: string, patch: Partial<StoredGateway>): Promise<StoredGateway[]> {
  const current = await getStoredGateways();
  const updated = current.map((gateway) => gateway.id === id ? { ...gateway, ...patch } : gateway);
  await storeSetting('payment_gateways', updated);
  return updated;
}

export async function getQrSettings(): Promise<QrPaymentSettings> {
  const stored = await loadSetting<Partial<QrPaymentSettings>>('qr_payment_settings', defaultQrSettings);
  const merged = { ...defaultQrSettings, ...stored };
  return {
    ...merged,
    upiId: String(merged.upiId || '').trim(),
    displayName: String(merged.displayName || 'Jharkhand Tourist').trim() || 'Jharkhand Tourist',
    qrImageUrl: sanitizeMediaUrl(merged.qrImageUrl),
    instructions: String(merged.instructions || '').trim(),
    minAmount: Number.isInteger(Number(merged.minAmount)) && Number(merged.minAmount) >= 1 ? Number(merged.minAmount) : 1,
    maxAmount: Number.isInteger(Number(merged.maxAmount)) && Number(merged.maxAmount) >= 0 ? Number(merged.maxAmount) : 0,
    // Manual QR payments always require UTR; screenshot upload is optional.
    requireUtr: true,
    requireScreenshot: false,
    verificationMode: 'manual_admin',
  };
}

export async function saveQrSettings(patch: Partial<QrPaymentSettings>): Promise<QrPaymentSettings> {
  const current = await getQrSettings();
  const updated: QrPaymentSettings = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    upiId: patch.upiId !== undefined ? String(patch.upiId).trim() : current.upiId,
    displayName: patch.displayName !== undefined ? String(patch.displayName).trim() : current.displayName,
    qrImageUrl: patch.qrImageUrl !== undefined ? sanitizeMediaUrl(patch.qrImageUrl) : current.qrImageUrl,
    minAmount: patch.minAmount !== undefined ? Number(patch.minAmount) : current.minAmount,
    maxAmount: patch.maxAmount !== undefined ? Number(patch.maxAmount) : current.maxAmount,
    instructions: patch.instructions !== undefined ? String(patch.instructions).trim() : current.instructions,
    requireUtr: true,
    requireScreenshot: false,
    verificationMode: 'manual_admin',
  };
  await storeSetting('qr_payment_settings', updated);
  return updated;
}

export async function getPaymentMethodsStatus(): Promise<PaymentGatewayPublicFlags> {
  const [settings, gateways, qr, rzpRuntime] = await Promise.all([
    getSettings(),
    getStoredGateways(),
    getQrSettings(),
    getActiveRazorpayRuntime(),
  ]);
  const isEnabled = (id: StoredGateway['id']) => Boolean(gateways.find((gateway) => gateway.id === id)?.enabled);
  const rzpRuntimeAllowed = rzpRuntime.isLive
    ? isRazorpayLiveApproved() && Boolean(rzpRuntime.webhookSecret)
    : !isProductionRuntime();
  return {
    razorpayEnabled: settings.razorpayEnabled && isEnabled('razorpay') && rzpRuntimeAllowed,
    upiEnabled: isEnabled('upi'),
    qrEnabled: qr.enabled && isEnabled('qr_code'),
    bankTransferEnabled: isEnabled('bank_transfer'),
    payAtBoardingEnabled: settings.payAtBoardingEnabled,
  };
}

export async function getWebsiteCms(): Promise<WebsiteCmsSettings> {
  return { ...defaultWebsiteCms, ...await loadSetting('website_cms', defaultWebsiteCms) };
}

export async function saveWebsiteCms(patch: Partial<WebsiteCmsSettings>): Promise<WebsiteCmsSettings> {
  const updated = { ...(await getWebsiteCms()), ...patch };
  await storeSetting('website_cms', updated);
  return updated;
}

export async function getSeoSettings(): Promise<SeoSettings> {
  return { ...defaultSeoSettings, ...await loadSetting('seo_settings', defaultSeoSettings) };
}

export async function saveSeoSettings(patch: Partial<SeoSettings>): Promise<SeoSettings> {
  const updated = { ...(await getSeoSettings()), ...patch };
  await storeSetting('seo_settings', updated);
  return updated;
}

function resolveSandboxRzpSecret(): string {
  const envSecret = process.env.RAZORPAY_SANDBOX_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) return envSecret;
  const secretFile = path.join(dataDir, '.sandbox_rzp_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const RAZORPAY_SECRET = resolveSandboxRzpSecret();
const RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || RAZORPAY_SECRET;

export async function getActiveRazorpayRuntime(): Promise<{
  isLive: boolean;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}> {
  const [settings, gateways] = await Promise.all([getSettings(), getStoredGateways()]);
  const rzpGw = gateways.find((g) => g.id === 'razorpay');
  const envKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const envKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const envWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';

  if (envKeyId && envKeySecret) {
    const isLive = envKeyId.startsWith('rzp_live_');
    return {
      isLive,
      keyId: envKeyId,
      keySecret: envKeySecret,
      // Live webhooks must use a dedicated webhook secret, never the API key secret.
      webhookSecret: isLive ? envWebhookSecret : (envWebhookSecret || RAZORPAY_WEBHOOK_SECRET),
    };
  }
  if (rzpGw && rzpGw.mode === 'live' && rzpGw.apiKey.startsWith('rzp_live_') && rzpGw.apiSecret) {
    return {
      isLive: true,
      keyId: rzpGw.apiKey,
      keySecret: rzpGw.apiSecret,
      webhookSecret: rzpGw.webhookSecret || envWebhookSecret,
    };
  }
  const testSecret = (rzpGw?.apiSecret && rzpGw.apiSecret.trim()) || RAZORPAY_SECRET;
  const testKeyId = (rzpGw?.apiKey && rzpGw.apiKey.trim()) || settings.razorpayKeyId || 'rzp_test_jharkhand_tourist';
  return {
    isLive: false,
    keyId: testKeyId,
    keySecret: testSecret,
    webhookSecret: rzpGw?.webhookSecret || envWebhookSecret || RAZORPAY_WEBHOOK_SECRET,
  };
}

export async function getIntegrationStatus(): Promise<IntegrationStatus> {
  const [rzp, gateways] = await Promise.all([getActiveRazorpayRuntime(), getStoredGateways()]);
  const rzpGw = gateways.find((g) => g.id === 'razorpay');
  return {
    smsConfigured: Boolean(process.env.SMS_WEBHOOK_URL),
    googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID),
    razorpayLiveConfigured: rzp.isLive && Boolean(rzp.keyId && rzp.keySecret),
    razorpayWebhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET || rzpGw?.webhookSecret),
  };
}
