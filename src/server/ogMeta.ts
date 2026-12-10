import type { Request } from 'express';
import { db } from './db.ts';
import {
  buildProductSharePayload,
  extractProductIdentifierFromUrl,
} from '../utils/productShare.ts';

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function resolveRequestOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const forwardedHost = req.headers['x-forwarded-host'];
  const host =
    (typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0].trim()
      : req.get('host')) || '';

  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return configured ? configured.replace(/\/+$/, '') : '';
}

function upsertHeadMeta(
  html: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): string {
  const safeContent = escapeHtmlAttr(content);
  const regex = new RegExp(
    `<meta\\s+[^>]*${attrName}=["']${attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'i'
  );
  const replacement = `<meta ${attrName}="${attrValue}" content="${safeContent}" />`;
  if (regex.test(html)) {
    return html.replace(regex, replacement);
  }
  return html.replace('</head>', `    ${replacement}\n  </head>`);
}

export async function injectProductSocialMetadata(html: string, req: Request): Promise<string> {
  try {
    const reqUrl = new URL(req.originalUrl || req.url || '/', 'http://localhost');
    const identifier = extractProductIdentifierFromUrl(reqUrl.pathname, reqUrl.search);
    if (!identifier) {
      return html;
    }

    await db.ensureFreshSync();
    const product = db.getProductById(identifier);
    if (!product || product.status === 'inactive') {
      return html;
    }

    const settings = db.getSettings();
    const origin = resolveRequestOrigin(req);
    const payload = buildProductSharePayload(product, settings.businessName, origin);

    const pageTitle = `${product.name} – ${payload.priceFormatted} | ${payload.storeName}`;
    const ogTitle = `${product.name} – ${payload.priceFormatted}`;
    const metaDesc = payload.shortDescription
      ? `${payload.priceFormatted} — ${payload.shortDescription}`
      : `${product.name} (${payload.priceFormatted}) available now at ${payload.storeName}.`;

    let updated = html.replace(
      /<title>[\s\S]*?<\/title>/i,
      `<title>${escapeHtmlText(pageTitle)}</title>`
    );

    updated = upsertHeadMeta(updated, 'name', 'description', metaDesc);
    updated = upsertHeadMeta(updated, 'property', 'og:title', ogTitle);
    updated = upsertHeadMeta(updated, 'property', 'og:description', metaDesc);
    updated = upsertHeadMeta(updated, 'property', 'og:image', payload.imageUrl);
    updated = upsertHeadMeta(updated, 'property', 'og:url', payload.url);
    updated = upsertHeadMeta(updated, 'property', 'og:type', 'product');
    updated = upsertHeadMeta(updated, 'property', 'og:site_name', payload.storeName);
    updated = upsertHeadMeta(updated, 'property', 'product:price:amount', String(payload.priceAmount));
    updated = upsertHeadMeta(updated, 'property', 'product:price:currency', 'PHP');

    updated = upsertHeadMeta(updated, 'name', 'twitter:card', 'summary_large_image');
    updated = upsertHeadMeta(updated, 'name', 'twitter:title', ogTitle);
    updated = upsertHeadMeta(updated, 'name', 'twitter:description', metaDesc);
    updated = upsertHeadMeta(updated, 'name', 'twitter:image', payload.imageUrl);

    const canonicalTag = `<link rel="canonical" href="${escapeHtmlAttr(payload.url)}" />`;
    if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(updated)) {
      updated = updated.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, canonicalTag);
    } else {
      updated = updated.replace('</head>', `    ${canonicalTag}\n  </head>`);
    }

    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: payload.shortDescription || product.name,
      sku: product.sku,
      image: [payload.imageUrl],
      brand: {
        '@type': 'Brand',
        name: payload.storeName,
      },
      offers: {
        '@type': 'Offer',
        url: payload.url,
        priceCurrency: 'PHP',
        price: String(payload.priceAmount),
        availability:
          product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    }).replace(/<\/script/gi, '<\\/script');

    updated = updated.replace(
      '</head>',
      `    <script type="application/ld+json">${jsonLd}</script>\n  </head>`
    );

    return updated;
  } catch (err) {
    console.warn('Product OG metadata injection warning:', err);
    return html;
  }
}
