import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JSON_DIR = path.resolve(__dirname, '../node_modules/philippine-location-json-for-geer/src/json');

const LOWERCASE_WORDS = new Set(['de', 'del', 'dela', 'las', 'los', 'ng', 'sa', 'y', 'of', 'and']);
const ROMAN_RE = /^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/i;

function foldText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bde\s+la\b/g, 'dela')
    .replace(/\bsta\.?\b/g, 'santa')
    .replace(/\bsto\.?\b/g, 'santo');
}

function titleCase(raw) {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word, idx) => {
      if (ROMAN_RE.test(word)) return word.toUpperCase();
      if (/^\([A-Za-z.]+\)$/.test(word)) {
        const inner = word.slice(1, -1);
        return `(${inner.charAt(0).toUpperCase()}${inner.slice(1).toLowerCase()})`;
      }
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.replace(/(^|[-/])(\p{L})/gu, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
    })
    .join(' ');
}

function formatProvinceName(name, regCode) {
  if (String(regCode) === '13' || /^NCR\b/i.test(String(name || ''))) {
    return 'Metro Manila';
  }
  return titleCase(name);
}

function formatCityName(name) {
  const cleaned = String(name || '').trim().replace(/\s*\(Capital\)\s*/i, '');
  const cityOfMatch = cleaned.match(/^CITY OF (.+)$/i);
  if (cityOfMatch) {
    return `${titleCase(cityOfMatch[1])} City`;
  }
  return titleCase(cleaned);
}

let cachedIndex = null;

function buildIndex() {
  if (cachedIndex) return cachedIndex;

  const provincesRaw = JSON.parse(fs.readFileSync(path.join(JSON_DIR, 'provinces.json'), 'utf8'));
  const citiesRaw = JSON.parse(fs.readFileSync(path.join(JSON_DIR, 'city-mun.json'), 'utf8'));
  const barangaysRaw = JSON.parse(fs.readFileSync(path.join(JSON_DIR, 'barangays.json'), 'utf8'));

  const provinceByCode = new Map();
  for (const prov of provincesRaw) {
    provinceByCode.set(String(prov.prov_code), formatProvinceName(prov.name, prov.reg_code));
  }

  const cityByCode = new Map();
  const entries = [];

  for (const city of citiesRaw) {
    const cityName = formatCityName(city.name);
    const provName = provinceByCode.get(String(city.prov_code)) || '';
    const label = provName ? `${cityName}, ${provName}` : cityName;
    const isMindoro = provName === 'Oriental Mindoro';
    const isBongabong = isMindoro && cityName.toLowerCase() === 'bongabong';
    cityByCode.set(String(city.mun_code), { cityName, provName, isMindoro, isBongabong });
    entries.push({
      label,
      search: foldText(label),
      primary: foldText(cityName),
      isBarangay: false,
      priority: isBongabong ? 1 : isMindoro ? 2 : 4,
    });
  }

  for (const brgy of barangaysRaw) {
    const cityInfo = cityByCode.get(String(brgy.mun_code));
    if (!cityInfo) continue;
    const brgyName = titleCase(brgy.name).replace(/^Brgy\.?\s+/i, '');
    const label = cityInfo.provName
      ? `Brgy. ${brgyName}, ${cityInfo.cityName}, ${cityInfo.provName}`
      : `Brgy. ${brgyName}, ${cityInfo.cityName}`;
    entries.push({
      label,
      search: foldText(label),
      primary: foldText(brgyName),
      isBarangay: true,
      priority: cityInfo.isBongabong ? 0 : cityInfo.isMindoro ? 1 : 3,
    });
  }

  cachedIndex = entries;
  return cachedIndex;
}

export function searchPhLocations(rawQuery, limit = 15, { excludeBarangays = false } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 15, 1), 25);
  const cleaned = foldText(String(rawQuery || ''))
    .replace(/^brgy\.?\s*/i, '')
    .replace(/^barangay\s+/i, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2) return [];

  const tokens = cleaned.split(' ').filter(Boolean);
  const index = buildIndex();
  const bucket0 = []; // exact/prefix match on barangay or city name, prioritized by locality
  const bucket1 = []; // multi-token / contains match

  for (let i = 0; i < index.length; i += 1) {
    const item = index[i];
    if (excludeBarangays && item.isBarangay) continue;

    let allMatch = true;
    for (let t = 0; t < tokens.length; t += 1) {
      if (!item.search.includes(tokens[t])) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    if (item.priority <= 1 || item.primary.startsWith(cleaned) || item.primary.startsWith(tokens[0])) {
      bucket0.push(item);
    } else {
      bucket1.push(item);
    }
  }

  const sortFn = (a, b) =>
    a.priority - b.priority ||
    Number(b.isBarangay) - Number(a.isBarangay) ||
    a.label.length - b.label.length;

  bucket0.sort(sortFn);
  bucket1.sort(sortFn);

  const seen = new Set();
  const out = [];
  for (const item of [...bucket0, ...bucket1]) {
    if (seen.has(item.label)) continue;
    seen.add(item.label);
    out.push(item.label);
    if (out.length >= safeLimit) break;
  }
  return out;
}
