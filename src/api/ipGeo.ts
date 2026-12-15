export interface GeoLocationInfo {
  label: string;
  detail: string;
  isLocal?: boolean;
}

const STORAGE_KEY = 'omr_ip_geo_cache_v1';
const memoryCache = new Map<string, GeoLocationInfo>();
const inFlight = new Map<string, Promise<GeoLocationInfo | null>>();

function loadStorageCache(): void {
  if (memoryCache.size > 0) return;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, GeoLocationInfo>;
    for (const [ip, info] of Object.entries(parsed)) {
      if (info && typeof info.label === 'string') {
        memoryCache.set(ip, info);
      }
    }
  } catch {
    // Ignorar errores de sessionStorage
  }
}

function saveStorageCache(): void {
  try {
    const obj: Record<string, GeoLocationInfo> = {};
    for (const [ip, info] of memoryCache.entries()) {
      obj[ip] = info;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignorar errores de cuota de sessionStorage
  }
}

export function extractIpFromActor(actor: string): string | null {
  if (!actor.startsWith('ip:')) return null;
  let ip = actor.slice(3).trim();
  if (!ip) return null;
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip;
}

export function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === 'localhost' || lower === '::1' || lower === '0.0.0.0') return true;
  if (lower.startsWith('127.') || lower.startsWith('10.') || lower.startsWith('192.168.') || lower.startsWith('169.254.')) {
    return true;
  }
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  const m172 = /^172\.(\d+)\./.exec(lower);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const m100 = /^100\.(\d+)\./.exec(lower);
  if (m100) {
    const second = Number(m100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  return false;
}

function formatGeo(parts: {
  city?: string;
  region?: string;
  country?: string;
  countryCode?: string;
  org?: string;
}): GeoLocationInfo | null {
  const city = parts.city?.trim();
  const region = parts.region?.trim();
  const country = parts.country?.trim();
  const code = parts.countryCode?.trim();
  const org = parts.org?.trim();

  if (!city && !country && !code) return null;

  const label = city
    ? `${city}${code ? `, ${code}` : country ? `, ${country}` : ''}`
    : country || code || 'Desconocida';

  const locDetail = [city, region, country].filter(Boolean).join(', ');
  const detail = org ? `${locDetail} · ${org}` : locDetail || label;

  return { label, detail };
}

async function fetchFromGeoJs(ip: string): Promise<GeoLocationInfo | null> {
  const res = await fetch(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    city?: string;
    region?: string;
    country?: string;
    country_code?: string;
    organization_name?: string;
  };
  return formatGeo({
    city: data.city,
    region: data.region,
    country: data.country,
    countryCode: data.country_code,
    org: data.organization_name,
  });
}

async function fetchFromIpWhoIs(ip: string): Promise<GeoLocationInfo | null> {
  const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    success?: boolean;
    city?: string;
    region?: string;
    country?: string;
    country_code?: string;
    connection?: { org?: string; isp?: string };
  };
  if (data.success === false) return null;
  return formatGeo({
    city: data.city,
    region: data.region,
    country: data.country,
    countryCode: data.country_code,
    org: data.connection?.org || data.connection?.isp,
  });
}

export function getCachedIpLocation(ip: string): GeoLocationInfo | null {
  if (isPrivateIp(ip)) {
    return { label: 'Red local', detail: `${ip} (red privada)`, isLocal: true };
  }
  loadStorageCache();
  return memoryCache.get(ip) || null;
}

export async function lookupIpLocation(ip: string): Promise<GeoLocationInfo | null> {
  const cached = getCachedIpLocation(ip);
  if (cached) return cached;

  const pending = inFlight.get(ip);
  if (pending) return pending;

  const promise = (async () => {
    try {
      let info = await fetchFromGeoJs(ip).catch(() => null);
      if (!info) {
        info = await fetchFromIpWhoIs(ip).catch(() => null);
      }
      if (info) {
        memoryCache.set(ip, info);
        saveStorageCache();
      }
      return info;
    } finally {
      inFlight.delete(ip);
    }
  })();

  inFlight.set(ip, promise);
  return promise;
}
