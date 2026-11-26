import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';

export interface ImageValidationResult {
  valid: boolean;
  errorTitle: string;
  errorMessage: string;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const DISALLOWED_EXTENSIONS = [
  '.pdf',
  '.html',
  '.htm',
  '.php',
  '.asp',
  '.aspx',
  '.txt',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.zip',
  '.rar',
  '.mp4',
  '.mp3',
  '.json',
  '.xml',
  '.svg',
  '.js',
  '.mjs',
];

function stripIpBracketsAndZone(rawIp: string): string {
  let clean = rawIp.trim();
  if (clean.startsWith('[') && clean.endsWith(']')) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  return clean;
}

export function isPublicIpAddress(ip: string): boolean {
  if (typeof ip !== 'string' || !ip.trim()) return false;
  const cleaned = stripIpBracketsAndZone(ip);
  if (!ipaddr.isValid(cleaned)) return false;

  try {
    const parsed = ipaddr.parse(cleaned);
    if (parsed.kind() === 'ipv6') {
      const v6 = parsed as ipaddr.IPv6;
      if (v6.isIPv4MappedAddress()) {
        return v6.toIPv4Address().range() === 'unicast';
      }
      return v6.range() === 'unicast';
    }
    return (parsed as ipaddr.IPv4).range() === 'unicast';
  } catch {
    return false;
  }
}

export function validateDataImagePayload(
  rawUrl: string,
  maxBytes = 5 * 1024 * 1024
): ImageValidationResult {
  const normalized = (rawUrl || '').trim().replace(/\s+/g, '');
  const match = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;charset=[^;]+)?;base64,([A-Za-z0-9+/=]+)$/i.exec(
    normalized
  );
  if (!match) {
    return {
      valid: false,
      errorTitle: 'Unsupported Image Format',
      errorMessage: 'Uploaded image must be a valid base64 PNG, JPG, WEBP, or GIF image.',
    };
  }

  const mime = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      errorTitle: 'Unsupported Image Format',
      errorMessage: 'Only JPG, PNG, WEBP, GIF, and AVIF images are supported.',
    };
  }

  const base64Data = match[2];
  const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
  if (estimatedBytes > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      errorTitle: 'Image Too Large',
      errorMessage: `Uploaded image exceeds the ${limitMb}MB limit. Please choose a smaller image.`,
    };
  }

  // Sniff leading decoded bytes to ensure HTML/SVG/script content is never disguised
  try {
    const head = Buffer.from(base64Data.slice(0, 128), 'base64').toString('utf8').trimStart().toLowerCase();
    if (
      head.startsWith('<svg') ||
      head.startsWith('<!doctype') ||
      head.startsWith('<html') ||
      head.startsWith('<script') ||
      head.startsWith('<?xml')
    ) {
      return {
        valid: false,
        errorTitle: 'Unsupported Image Format',
        errorMessage: 'SVG or markup payloads are not allowed.',
      };
    }
  } catch {
    return {
      valid: false,
      errorTitle: 'Unsupported Image Format',
      errorMessage: 'Malformed base64 image payload.',
    };
  }

  return { valid: true, errorTitle: '', errorMessage: '' };
}

export async function resolveAndValidatePublicUrl(rawUrl: string): Promise<{
  valid: boolean;
  url?: URL;
  resolvedIps?: string[];
  errorTitle: string;
  errorMessage: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL((rawUrl || '').trim());
  } catch {
    return {
      valid: false,
      errorTitle: 'Invalid Image URL!',
      errorMessage: 'Please enter a valid URL starting with https:// or http://.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      errorTitle: 'Invalid Image URL!',
      errorMessage: 'Image URL protocol must be http:// or https://.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      errorTitle: 'Invalid Image URL!',
      errorMessage: 'Embedded credentials in image URLs are not allowed.',
    };
  }

  const hostname = stripIpBracketsAndZone(parsed.hostname.toLowerCase());
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return {
      valid: false,
      errorTitle: 'Blocked Host',
      errorMessage: 'Localhost or internal network image hosts are not allowed.',
    };
  }

  const pathname = parsed.pathname.toLowerCase();
  if (DISALLOWED_EXTENSIONS.some((ext) => pathname.endsWith(ext))) {
    return {
      valid: false,
      errorTitle: 'Please Provide a Valid Image URL.',
      errorMessage: 'Non-image links (PDF, HTML, SVG, documents, or media files) are not accepted.',
    };
  }

  if (ipaddr.isValid(hostname)) {
    if (!isPublicIpAddress(hostname)) {
      return {
        valid: false,
        errorTitle: 'Blocked Host',
        errorMessage: 'Private, loopback, or link-local IP addresses are not permitted.',
      };
    }
    return { valid: true, url: parsed, resolvedIps: [hostname], errorTitle: '', errorMessage: '' };
  }

  try {
    const records = await Promise.race([
      dns.lookup(hostname, { all: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS lookup timeout')), 3000)
      ),
    ]);

    if (!records || records.length === 0) {
      return {
        valid: false,
        errorTitle: 'Unreachable Image Host',
        errorMessage: 'Could not resolve the image URL hostname.',
      };
    }

    for (const rec of records) {
      if (!isPublicIpAddress(rec.address)) {
        return {
          valid: false,
          errorTitle: 'Blocked Host',
          errorMessage: 'Resolved host IP belongs to a private or reserved network range.',
        };
      }
    }

    return {
      valid: true,
      url: parsed,
      resolvedIps: records.map((r) => r.address),
      errorTitle: '',
      errorMessage: '',
    };
  } catch {
    return {
      valid: false,
      errorTitle: 'Unreachable Image Host',
      errorMessage: 'Could not verify the image URL host. Please check the URL and try again.',
    };
  }
}

export async function verifyImageUrlOnServer(rawUrl: string): Promise<ImageValidationResult> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      errorTitle: 'Image Required',
      errorMessage: 'Please provide a valid image URL or upload an image file.',
    };
  }

  if (
    trimmed.startsWith('/assets/') &&
    !trimmed.includes('..') &&
    /^\/assets\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(trimmed)
  ) {
    return { valid: true, errorTitle: '', errorMessage: '' };
  }

  if (trimmed.startsWith('data:')) {
    return validateDataImagePayload(trimmed);
  }

  let currentUrlStr = trimmed;
  for (let hop = 0; hop < 3; hop++) {
    const urlCheck = await resolveAndValidatePublicUrl(currentUrlStr);
    if (!urlCheck.valid || !urlCheck.url) {
      return {
        valid: false,
        errorTitle: urlCheck.errorTitle,
        errorMessage: urlCheck.errorMessage,
      };
    }

    try {
      let res = await fetch(urlCheck.url.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
      });

      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await fetch(urlCheck.url.toString(), {
          method: 'GET',
          headers: { Range: 'bytes=0-128' },
          redirect: 'manual',
          signal: AbortSignal.timeout(4500),
        });
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          return {
            valid: false,
            errorTitle: 'Invalid Image URL!',
            errorMessage: 'Image URL returned an invalid redirect.',
          };
        }
        currentUrlStr = new URL(location, urlCheck.url).toString();
        continue;
      }

      if (!res.ok) {
        return {
          valid: false,
          errorTitle: 'Image Not Found',
          errorMessage: `Image host returned HTTP ${res.status}. Please use a working public image URL.`,
        };
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && (!contentType.startsWith('image/') || contentType.includes('svg'))) {
        return {
          valid: false,
          errorTitle: 'Unsupported Image Format',
          errorMessage: 'URL must point directly to a JPG, PNG, WEBP, GIF, or AVIF image.',
        };
      }

      return { valid: true, errorTitle: '', errorMessage: '' };
    } catch {
      return {
        valid: false,
        errorTitle: 'Unreachable Image URL',
        errorMessage: 'Unable to fetch the provided image URL. Please verify it is publicly accessible.',
      };
    }
  }

  return {
    valid: false,
    errorTitle: 'Too Many Redirects',
    errorMessage: 'Image URL redirected too many times.',
  };
}
