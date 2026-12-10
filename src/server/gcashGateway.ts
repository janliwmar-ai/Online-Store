import crypto from 'crypto';
import {
  Order,
  WebsiteSettings,
  PaymentGatewayProvider,
  PaymentGatewayMode,
  GcashGatewayConfigStatus,
} from '../types/index.ts';

export class GcashGatewayError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface GatewaySessionResult {
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  sessionId: string;
  checkoutUrl: string;
  idempotencyKey: string;
  merchantName: string;
  merchantAccount: string;
  amountCentavos: number;
}

export interface GatewayVerificationResult {
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  status: 'paid' | 'processing_payment' | 'pending_payment' | 'failed' | 'cancelled';
  sessionId: string;
  transactionId?: string;
  gcashReferenceNumber?: string;
  paidAt?: string;
  amountCentavos?: number;
  currency?: string;
  reason?: string;
}

function resolveProviderKey(
  provider: PaymentGatewayProvider,
  mode: PaymentGatewayMode
): { key: string; expectedPrefix: string; envNames: string[] } {
  if (provider === 'xendit') {
    const modeSpecific =
      mode === 'live' ? process.env.XENDIT_LIVE_SECRET_KEY : process.env.XENDIT_TEST_SECRET_KEY;
    const generic = process.env.XENDIT_SECRET_KEY;
    const raw = (modeSpecific || generic || '').trim();
    const expectedPrefix = mode === 'live' ? 'xnd_production_' : 'xnd_development_';
    return {
      key: raw,
      expectedPrefix,
      envNames:
        mode === 'live'
          ? ['XENDIT_LIVE_SECRET_KEY', 'XENDIT_SECRET_KEY']
          : ['XENDIT_TEST_SECRET_KEY', 'XENDIT_SECRET_KEY'],
    };
  }

  const modeSpecific =
    mode === 'live' ? process.env.PAYMONGO_LIVE_SECRET_KEY : process.env.PAYMONGO_TEST_SECRET_KEY;
  const generic = process.env.PAYMONGO_SECRET_KEY;
  const raw = (modeSpecific || generic || '').trim();
  const expectedPrefix = mode === 'live' ? 'sk_live_' : 'sk_test_';
  return {
    key: raw,
    expectedPrefix,
    envNames:
      mode === 'live'
        ? ['PAYMONGO_LIVE_SECRET_KEY', 'PAYMONGO_SECRET_KEY']
        : ['PAYMONGO_TEST_SECRET_KEY', 'PAYMONGO_SECRET_KEY'],
  };
}

function isKeyValidForMode(
  provider: PaymentGatewayProvider,
  mode: PaymentGatewayMode,
  key: string
): boolean {
  if (!key) return false;
  if (provider === 'xendit') {
    if (mode === 'live') {
      return !key.startsWith('xnd_development_');
    }
    return !key.startsWith('xnd_production_');
  }
  if (mode === 'live') {
    return !key.startsWith('sk_test_');
  }
  return !key.startsWith('sk_live_');
}

function resolveWebhookSecret(provider: PaymentGatewayProvider): string {
  if (provider === 'xendit') {
    return (process.env.XENDIT_CALLBACK_TOKEN || '').trim();
  }
  return (process.env.PAYMONGO_WEBHOOK_SECRET || '').trim();
}

export function getGcashGatewayConfigStatus(settings: WebsiteSettings): GcashGatewayConfigStatus {
  const provider: PaymentGatewayProvider =
    settings.gcashGatewayProvider === 'xendit' ? 'xendit' : 'paymongo';
  const mode: PaymentGatewayMode = settings.gcashPaymentMode === 'live' ? 'live' : 'test';

  const merchantName = (settings.gcashAccountName || '').trim();
  const merchantId = (settings.gcashMerchantId || '').trim();
  const merchantNumber = (settings.gcashNumber || '').trim();
  const merchantAccount = merchantId || merchantNumber;
  const merchantConfigured = Boolean(merchantName && merchantAccount);

  const paymongoKeyInfo = resolveProviderKey('paymongo', mode);
  const xenditKeyInfo = resolveProviderKey('xendit', mode);

  const paymongoKeyConfigured = isKeyValidForMode('paymongo', mode, paymongoKeyInfo.key);
  const paymongoWebhookConfigured = Boolean(resolveWebhookSecret('paymongo'));
  const xenditKeyConfigured = isKeyValidForMode('xendit', mode, xenditKeyInfo.key);
  const xenditWebhookConfigured = Boolean(resolveWebhookSecret('xendit'));

  const apiKeyConfigured = provider === 'xendit' ? xenditKeyConfigured : paymongoKeyConfigured;
  const webhookConfigured =
    provider === 'xendit' ? xenditWebhookConfigured : paymongoWebhookConfigured;

  const gcashEnabled = settings.gcashEnabled !== false;
  const ready = Boolean(gcashEnabled && merchantConfigured && apiKeyConfigured);

  return {
    gcashEnabled,
    provider,
    mode,
    merchantName,
    merchantAccount,
    merchantId,
    instructions:
      (settings.gcashInstructions || '').trim() ||
      'Pay the exact order total securely through official GCash Merchant Checkout.',
    merchantConfigured,
    apiKeyConfigured,
    webhookConfigured,
    ready,
    paymongoKeyConfigured,
    paymongoWebhookConfigured,
    xenditKeyConfigured,
    xenditWebhookConfigured,
    webhookEndpointPath:
      provider === 'xendit' ? '/api/webhooks/xendit' : '/api/webhooks/paymongo',
  };
}

function getRequiredProviderCredentials(
  settings: WebsiteSettings
): {
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  secretKey: string;
  merchantName: string;
  merchantAccount: string;
} {
  if (settings.gcashEnabled === false) {
    throw new GcashGatewayError(
      'GCash online payments are currently disabled by the store administrator.',
      400
    );
  }

  const provider: PaymentGatewayProvider =
    settings.gcashGatewayProvider === 'xendit' ? 'xendit' : 'paymongo';
  const mode: PaymentGatewayMode = settings.gcashPaymentMode === 'live' ? 'live' : 'test';

  const merchantName = (settings.gcashAccountName || '').trim();
  const merchantAccount = (settings.gcashMerchantId || settings.gcashNumber || '').trim();

  if (!merchantName || !merchantAccount) {
    throw new GcashGatewayError(
      'Store GCash Merchant recipient details are not configured yet. Please ask the Super Administrator to configure the merchant account in Store Settings.',
      503
    );
  }

  const keyInfo = resolveProviderKey(provider, mode);
  if (!keyInfo.key) {
    throw new GcashGatewayError(
      `GCash payment gateway (${provider.toUpperCase()} - ${mode.toUpperCase()} mode) is not yet configured on the server. Set ${keyInfo.envNames.join(' or ')} in the server environment.`,
      503
    );
  }

  if (!isKeyValidForMode(provider, mode, keyInfo.key)) {
    throw new GcashGatewayError(
      `Gateway API key mismatch: store is in ${mode.toUpperCase()} mode for ${provider.toUpperCase()}, but the configured environment secret key belongs to the opposite environment.`,
      503
    );
  }

  return {
    provider,
    mode,
    secretKey: keyInfo.key,
    merchantName,
    merchantAccount,
  };
}

export async function initiateGcashPayment(params: {
  order: Order;
  settings: WebsiteSettings;
  baseUrl: string;
  attemptNumber: number;
}): Promise<GatewaySessionResult> {
  const { order, settings, baseUrl, attemptNumber } = params;
  const creds = getRequiredProviderCredentials(settings);

  const amountPesos = Math.round((Number(order.totalAmount) || 0) * 100) / 100;
  const amountCentavos = Math.round(amountPesos * 100);
  if (amountCentavos < 100) {
    throw new GcashGatewayError(
      'Order total must be at least ₱1.00 to initiate an online GCash payment.',
      400
    );
  }

  const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
  const successUrl = `${cleanBaseUrl}/?gcash_payment=return&orderId=${encodeURIComponent(
    order.id
  )}&orderNumber=${encodeURIComponent(order.orderNumber)}`;
  const cancelUrl = `${cleanBaseUrl}/?gcash_payment=cancel&orderId=${encodeURIComponent(
    order.id
  )}&orderNumber=${encodeURIComponent(order.orderNumber)}`;

  const idempotencyKey = `gcash-${order.id}-${attemptNumber}`;

  if (creds.provider === 'paymongo') {
    if (amountCentavos < 2000) {
      throw new GcashGatewayError(
        'PayMongo requires a minimum GCash transaction amount of ₱20.00.',
        400
      );
    }

    const authHeader = `Basic ${Buffer.from(`${creds.secretKey}:`).toString('base64')}`;
    const payload = {
      data: {
        attributes: {
          billing: {
            name: order.customerName,
            email: order.customerEmail,
            phone: order.customerPhone,
          },
          description: `${settings.businessName} Order #${order.orderNumber} (To Merchant: ${creds.merchantName})`,
          line_items: [
            {
              currency: 'PHP',
              amount: amountCentavos,
              name: `${settings.businessName} - Order #${order.orderNumber}`,
              quantity: 1,
            },
          ],
          payment_method_types: ['gcash'],
          reference_number: order.orderNumber,
          send_email_receipt: true,
          show_description: true,
          show_line_items: true,
          success_url: successUrl,
          cancel_url: cancelUrl,
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            customerId: order.customerId,
            merchantName: creds.merchantName,
            merchantAccount: creds.merchantAccount,
            expectedAmountCentavos: String(amountCentavos),
          },
        },
      },
    };

    const res = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiDetail =
        data?.errors?.[0]?.detail ||
        data?.errors?.[0]?.code ||
        res.statusText ||
        'Gateway declined request';
      throw new GcashGatewayError(
        `PayMongo GCash initialization failed: ${apiDetail}`,
        res.status >= 500 ? 502 : 400
      );
    }

    const sessionId = data?.data?.id;
    const checkoutUrl = data?.data?.attributes?.checkout_url;
    if (!sessionId || !checkoutUrl) {
      throw new GcashGatewayError(
        'PayMongo did not return a valid GCash checkout URL.',
        502
      );
    }

    return {
      provider: 'paymongo',
      mode: creds.mode,
      sessionId,
      checkoutUrl,
      idempotencyKey,
      merchantName: creds.merchantName,
      merchantAccount: creds.merchantAccount,
      amountCentavos,
    };
  }

  // Xendit eWallet GCash Charge API
  const authHeader = `Basic ${Buffer.from(`${creds.secretKey}:`).toString('base64')}`;
  const referenceId = `${order.orderNumber}-ATT-${attemptNumber}`;
  const xenditPayload = {
    reference_id: referenceId,
    currency: 'PHP',
    amount: amountPesos,
    checkout_method: 'ONE_TIME_PAYMENT',
    channel_code: 'PH_GCASH',
    channel_properties: {
      success_redirect_url: successUrl,
      failure_redirect_url: cancelUrl,
    },
    metadata: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      merchantName: creds.merchantName,
      merchantAccount: creds.merchantAccount,
      expectedAmountCentavos: String(amountCentavos),
    },
  };

  const res = await fetch('https://api.xendit.co/ewallets/charges', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(xenditPayload),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiDetail = data?.message || data?.error_code || res.statusText || 'Gateway error';
    throw new GcashGatewayError(
      `Xendit GCash initialization failed: ${apiDetail}`,
      res.status >= 500 ? 502 : 400
    );
  }

  const chargeId = data?.id;
  const actions = data?.actions || {};
  const checkoutUrl =
    actions.desktop_web_checkout_url ||
    actions.mobile_web_checkout_url ||
    actions.mobile_deeplink_checkout_url;

  if (!chargeId || !checkoutUrl) {
    throw new GcashGatewayError(
      'Xendit did not return a valid GCash checkout URL.',
      502
    );
  }

  return {
    provider: 'xendit',
    mode: creds.mode,
    sessionId: chargeId,
    checkoutUrl,
    idempotencyKey,
    merchantName: creds.merchantName,
    merchantAccount: creds.merchantAccount,
    amountCentavos,
  };
}

export async function verifyGcashPaymentWithProvider(params: {
  order: Order;
  settings: WebsiteSettings;
  sessionId?: string;
}): Promise<GatewayVerificationResult> {
  const { order, settings } = params;
  const sessionId = (params.sessionId || order.paymentGatewaySessionId || '').trim();
  const provider: PaymentGatewayProvider =
    order.paymentProvider === 'xendit'
      ? 'xendit'
      : order.paymentProvider === 'paymongo'
      ? 'paymongo'
      : settings.gcashGatewayProvider === 'xendit'
      ? 'xendit'
      : 'paymongo';
  const mode: PaymentGatewayMode =
    order.paymentMode === 'live'
      ? 'live'
      : order.paymentMode === 'test'
      ? 'test'
      : settings.gcashPaymentMode === 'live'
      ? 'live'
      : 'test';

  if (!sessionId) {
    return {
      provider,
      mode,
      status: order.paymentStatus === 'cancelled' || order.paymentStatus === 'failed'
        ? order.paymentStatus
        : 'pending_payment',
      sessionId: '',
      reason: 'No active GCash gateway payment session has been initiated for this order yet.',
    };
  }

  const keyInfo = resolveProviderKey(provider, mode);
  if (!keyInfo.key || !isKeyValidForMode(provider, mode, keyInfo.key)) {
    throw new GcashGatewayError(
      `Cannot verify transaction with ${provider.toUpperCase()}: server API key is not configured for ${mode.toUpperCase()} mode.`,
      503
    );
  }

  const expectedCentavos = Math.round((Number(order.totalAmount) || 0) * 100);
  const authHeader = `Basic ${Buffer.from(`${keyInfo.key}:`).toString('base64')}`;

  if (provider === 'paymongo') {
    const res = await fetch(
      `https://api.paymongo.com/v1/checkout_sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
        },
      }
    );

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiDetail = data?.errors?.[0]?.detail || res.statusText || 'Verification lookup failed';
      throw new GcashGatewayError(`PayMongo verification lookup failed: ${apiDetail}`, 502);
    }

    const attrs = data?.data?.attributes || {};
    const payments: any[] = Array.isArray(attrs.payments) ? attrs.payments : [];
    const paymentIntentStatus = attrs.payment_intent?.attributes?.status || '';
    const paidPayment = payments.find(
      (p) => p?.attributes?.status === 'paid'
    );

    const metadata = attrs.metadata || {};
    const matchesOrder =
      metadata.orderId === order.id ||
      attrs.reference_number === order.orderNumber;
    if (!matchesOrder) {
      throw new GcashGatewayError(
        'Payment session order mismatch detected during PayMongo verification.',
        400
      );
    }

    const expectedMerchant = (order.paymentMerchantAccount || settings.gcashMerchantId || settings.gcashNumber || '').trim();
    if (
      expectedMerchant &&
      metadata.merchantAccount &&
      String(metadata.merchantAccount).trim() !== expectedMerchant
    ) {
      throw new GcashGatewayError(
        'Merchant recipient verification failed for this PayMongo checkout session.',
        400
      );
    }

    if (paidPayment || paymentIntentStatus === 'succeeded') {
      const paidAmountCentavos = Number(
        paidPayment?.attributes?.amount ?? attrs.payment_intent?.attributes?.amount ?? 0
      );
      const currency = String(
        paidPayment?.attributes?.currency ?? attrs.payment_intent?.attributes?.currency ?? 'PHP'
      ).toUpperCase();

      if (currency !== 'PHP' || paidAmountCentavos !== expectedCentavos) {
        throw new GcashGatewayError(
          `Paid amount verification mismatch: expected ₱${(expectedCentavos / 100).toFixed(
            2
          )} PHP, gateway reported ${(paidAmountCentavos / 100).toFixed(2)} ${currency}.`,
          400
        );
      }

      const transactionId =
        paidPayment?.id || attrs.payment_intent?.id || sessionId;
      const gcashReferenceNumber =
        paidPayment?.attributes?.external_reference_number ||
        paidPayment?.id ||
        sessionId;
      const paidAtUnix = paidPayment?.attributes?.paid_at;
      const paidAt =
        typeof paidAtUnix === 'number' && paidAtUnix > 0
          ? new Date(paidAtUnix * 1000).toISOString()
          : new Date().toISOString();

      return {
        provider: 'paymongo',
        mode,
        status: 'paid',
        sessionId,
        transactionId,
        gcashReferenceNumber,
        paidAt,
        amountCentavos: paidAmountCentavos,
        currency,
      };
    }

    if (paymentIntentStatus === 'processing') {
      return {
        provider: 'paymongo',
        mode,
        status: 'processing_payment',
        sessionId,
      };
    }

    if (attrs.status === 'expired') {
      return {
        provider: 'paymongo',
        mode,
        status: 'cancelled',
        sessionId,
        reason: 'GCash checkout session expired before completion.',
      };
    }

    if (paymentIntentStatus === 'awaiting_payment_method') {
      return {
        provider: 'paymongo',
        mode,
        status: order.paymentStatus === 'cancelled' ? 'cancelled' : 'pending_payment',
        sessionId,
      };
    }

    return {
      provider: 'paymongo',
      mode,
      status: 'processing_payment',
      sessionId,
    };
  }

  // Xendit eWallet Charge verification
  const res = await fetch(
    `https://api.xendit.co/ewallets/charges/${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    }
  );

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiDetail = data?.message || res.statusText || 'Verification lookup failed';
    throw new GcashGatewayError(`Xendit verification lookup failed: ${apiDetail}`, 502);
  }

  const metadata = data?.metadata || {};
  const matchesOrder =
    metadata.orderId === order.id ||
    (typeof data?.reference_id === 'string' && data.reference_id.startsWith(order.orderNumber));
  if (!matchesOrder) {
    throw new GcashGatewayError(
      'Payment charge order mismatch detected during Xendit verification.',
      400
    );
  }

  const expectedMerchant = (order.paymentMerchantAccount || settings.gcashMerchantId || settings.gcashNumber || '').trim();
  if (
    expectedMerchant &&
    metadata.merchantAccount &&
    String(metadata.merchantAccount).trim() !== expectedMerchant
  ) {
    throw new GcashGatewayError(
      'Merchant recipient verification failed for this Xendit charge.',
      400
    );
  }

  const statusUpper = String(data?.status || '').toUpperCase();
  if (statusUpper === 'SUCCEEDED') {
    const paidCentavos = Math.round((Number(data?.charge_amount) || 0) * 100);
    const currency = String(data?.currency || 'PHP').toUpperCase();
    if (currency !== 'PHP' || paidCentavos !== expectedCentavos) {
      throw new GcashGatewayError(
        `Paid amount verification mismatch: expected ₱${(expectedCentavos / 100).toFixed(
          2
        )} PHP, gateway reported ${(paidCentavos / 100).toFixed(2)} ${currency}.`,
        400
      );
    }

    return {
      provider: 'xendit',
      mode,
      status: 'paid',
      sessionId,
      transactionId: data.id,
      gcashReferenceNumber: data.reference_id || data.id,
      paidAt: data.updated || data.created || new Date().toISOString(),
      amountCentavos: paidCentavos,
      currency,
    };
  }

  if (statusUpper === 'FAILED') {
    return {
      provider: 'xendit',
      mode,
      status: 'failed',
      sessionId,
      reason: data?.failure_code || 'Payment failed at GCash gateway.',
    };
  }

  if (statusUpper === 'VOIDED') {
    return {
      provider: 'xendit',
      mode,
      status: 'cancelled',
      sessionId,
      reason: 'Payment voided or cancelled.',
    };
  }

  return {
    provider: 'xendit',
    mode,
    status: 'processing_payment',
    sessionId,
  };
}

export function verifyPaymongoWebhookSignature(params: {
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
  mode?: PaymentGatewayMode;
}): { valid: boolean; reason?: string } {
  const webhookSecret = resolveWebhookSecret('paymongo');
  if (!webhookSecret) {
    return { valid: false, reason: 'PAYMONGO_WEBHOOK_SECRET is not configured on the server.' };
  }

  if (!params.rawBody || params.rawBody.length === 0) {
    return { valid: false, reason: 'Empty webhook payload.' };
  }

  const header = (params.signatureHeader || '').trim();
  if (!header) {
    return { valid: false, reason: 'Missing Paymongo-Signature header.' };
  }

  const parts: Record<string, string> = {};
  for (const segment of header.split(',')) {
    const idx = segment.indexOf('=');
    if (idx > 0) {
      const k = segment.slice(0, idx).trim();
      const v = segment.slice(idx + 1).trim();
      parts[k] = v;
    }
  }

  const timestamp = parts.t;
  const candidateSig =
    params.mode === 'live'
      ? parts.li || parts.te || ''
      : parts.te || parts.li || '';

  if (!timestamp || !/^\d+$/.test(timestamp) || !candidateSig) {
    return { valid: false, reason: 'Malformed Paymongo-Signature header.' };
  }

  const signedPayload = `${timestamp}.${params.rawBody.toString('utf8')}`;
  const expectedHmacHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHmacHex, 'utf8');
  const providedBuf = Buffer.from(candidateSig, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: 'Invalid Paymongo-Signature digest.' };
  }

  const matched = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return matched ? { valid: true } : { valid: false, reason: 'Invalid Paymongo-Signature digest.' };
}

export function verifyXenditCallbackToken(headerToken: string | undefined): {
  valid: boolean;
  reason?: string;
} {
  const expectedToken = resolveWebhookSecret('xendit');
  if (!expectedToken) {
    return { valid: false, reason: 'XENDIT_CALLBACK_TOKEN is not configured on the server.' };
  }
  const provided = (headerToken || '').trim();
  if (!provided) {
    return { valid: false, reason: 'Missing x-callback-token header.' };
  }

  const hashA = crypto.createHash('sha256').update(expectedToken).digest();
  const hashB = crypto.createHash('sha256').update(provided).digest();
  if (!crypto.timingSafeEqual(hashA, hashB)) {
    return { valid: false, reason: 'Invalid Xendit callback token.' };
  }

  return { valid: true };
}
