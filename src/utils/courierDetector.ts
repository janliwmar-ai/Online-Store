import { CourierDetectionResult } from '../types/index.ts';

export function detectCourierFromWaybill(rawWaybill: string): CourierDetectionResult {
  if (!rawWaybill) {
    return {
      courier: null,
      isSupported: false,
      prefix: '',
      waybillNumber: '',
      officialUrl: '',
      message: 'Please enter a waybill number.',
    };
  }

  // Remove unnecessary spaces and convert to uppercase
  const cleanedWaybill = String(rawWaybill).trim().replace(/\s+/g, '').toUpperCase();
  const prefix = cleanedWaybill.substring(0, 2);

  if (prefix === 'JT') {
    return {
      courier: 'J&T Express',
      isSupported: true,
      prefix: 'JT',
      waybillNumber: cleanedWaybill,
      officialUrl: `https://www.jtexpress.ph/track-and-trace?waybillNo=${encodeURIComponent(cleanedWaybill)}`,
    };
  }

  if (prefix === 'PH') {
    return {
      courier: 'Shopee Express',
      isSupported: true,
      prefix: 'PH',
      waybillNumber: cleanedWaybill,
      officialUrl: `https://spx.ph/track?${encodeURIComponent(cleanedWaybill)}`,
    };
  }

  return {
    courier: null,
    isSupported: false,
    prefix,
    waybillNumber: cleanedWaybill,
    officialUrl: '',
    message: 'Courier not recognized. Please check the waybill number.',
  };
}

/**
 * Automatically detects the courier using the waybill prefix and opens the
 * corresponding official tracking website directly in a new browser tab.
 */
export function openCourierTracking(waybill: string, onNotifyError?: (msg: string) => void): boolean {
  const number = String(waybill || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

  if (number.startsWith('PH')) {
    window.open(
      `https://spx.ph/track?${encodeURIComponent(number)}`,
      '_blank',
      'noopener,noreferrer'
    );
    return true;
  }

  if (number.startsWith('JT')) {
    window.open(
      `https://www.jtexpress.ph/track-and-trace?waybillNo=${encodeURIComponent(number)}`,
      '_blank',
      'noopener,noreferrer'
    );
    return true;
  }

  const errorMsg = 'Courier not recognized. Please check the waybill number.';
  if (onNotifyError) {
    onNotifyError(errorMsg);
  }
  try {
    alert(errorMsg);
  } catch {
    // Graceful fallback if window.alert is blocked in iframe sandbox
  }
  return false;
}
