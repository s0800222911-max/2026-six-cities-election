
/**
 * Cloudflare Worker — Taiwan 6 special-municipality mayor election data adapter
 * Source: CEC public HTML result pages.
 */

const CITIES = [
  { name: '臺北市', code: '63000000000000000' },
  { name: '新北市', code: '65000000000000000' },
  { name: '桃園市', code: '68000000000000000' },
  { name: '臺中市', code: '66000000000000000' },
  { name: '臺南市', code: '67000000000000000' },
  { name: '高雄市', code: '64000000000000000' },
];

const CEC_BASE = 'https://vote.cec.gov.tw/2026-local/zh-TW/TC/';

export default {
  async fetch(request) {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Content-Type': 'application/json; charset=utf-8',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers });

    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405, headers);
    }

    const fetchedAt = new Date().toISOString();
    const results = await Promise.allSettled(CITIES.map(fetchCity));
    const cities = {};
    const errors = {};

    results.forEach((result, index) => {
      const cityName = CITIES[index].name;
      if (result.status === 'fulfilled') cities[cityName] = result.value;
      else errors[cityName] = String(result.reason?.message || result.reason);
    });

    const successCount = Object.keys(cities).length;
    const status = successCount === CITIES.length
      ? 'ok'
      : successCount > 0 ? 'partial' : 'error';

    return json({
      status,
      fetchedAt,
      source: '中央選舉委員會',
      sourceBaseUrl: CEC_BASE,
      refreshIntervalSeconds: 30,
      sourceRefreshNote: '中選會頁面標示每分鐘更新；本 API 可每 30 秒重新檢查，但資料可能尚未變動。',
      cities,
      errors,
    }, status === 'error' ? 502 : 200, headers);
  },
};

async function fetchCity(city) {
  const url = `${CEC_BASE}${city.code}.html`;
  const response = await fetch(url, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml',
      'Cache-Control': 'no-cache',
      'Pragma': 'no-cache',
    },
    cf: { cacheTtl: 0, cacheEverything: false },
  });

  if (!response.ok) throw new Error(`中選會回應 HTTP ${response.status}`);

  const html = await response.text();
  const parsed = parseCecHtml(html, city.name);

  return { ...parsed, sourceUrl: url };
}

function parseCecHtml(html, expectedCityName) {
  const titleHtml = matchGroup(
    html,
    /<div\s+class=["'][^"']*vote-table-header-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
  );

  const electionTitle = cleanText(titleHtml || '');
  const cityFromTitle =
    electionTitle.match(/^(臺北市|台北市|新北市|桃園市|臺中市|台中市|臺南市|台南市|高雄市)/)?.[1]
    || expectedCityName;

  const headerText = cleanText(
    matchGroup(html, /vote-table-header-subtitle[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i) || ''
  );

  const countMatch = headerText.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);
  const reportedStations = countMatch ? toInt(countMatch[1]) : null;
  const totalStations = countMatch ? toInt(countMatch[2]) : null;

  const electedMatch = headerText.match(/應選人數\s*:\s*(\d+)/);
  const electedCount = electedMatch ? Number(electedMatch[1]) : null;

  const tbody = matchGroup(html, /<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  if (!tbody) throw new Error('找不到候選人資料表格（tbody）');

  const candidates = [];
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;

  while ((rowMatch = rowRegex.exec(tbody)) !== null) {
    const cells = [];
    const cellRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let cellMatch;

    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      cells.push(cleanText(cellMatch[1]));
    }

    if (cells.length < 6) continue;

    const number = toInt(cells[0]);
    const votes = toInt(cells[3]);
    const percentage = Number.parseFloat(cells[4].replace(/,/g, ''));

    if (!Number.isFinite(number) || !cells[1] ||
        !Number.isFinite(votes) || !Number.isFinite(percentage)) continue;

    candidates.push({
      number,
      name: cells[1],
      gender: cells[2] || null,
      votes,
      percentage,
      party: cells[5] || '未提供',
    });
  }

  if (candidates.length === 0) {
    throw new Error('未能從官方表格解析出候選人資料');
  }

  const footerText = cleanText(
    matchGroup(html, /vote-table-footer-right[^>]*>([\s\S]*?)<\/div>/i) || ''
  );

  const updatedAt =
    footerText.match(/資料更新時間\s*:\s*([\d/\- :]+)/)?.[1]?.trim() || null;

  return {
    city: cityFromTitle,
    electionTitle: electionTitle || `${expectedCityName} 直轄市長選舉 候選人得票數`,
    electedCount,
    reportedStations,
    totalStations,
    stationReportingRate:
      reportedStations !== null && totalStations > 0
        ? Number((reportedStations / totalStations * 100).toFixed(2))
        : null,
    candidates,
    sourceUpdatedAt: updatedAt,
    sourceUpdateFrequency: '每分鐘更新（依中選會頁面標示）',
  };
}

function matchGroup(text, regex) {
  return text.match(regex)?.[1] ?? null;
}

function cleanText(value) {
  return decodeEntities(
    String(value)
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function decodeEntities(value) {
  const named = {
    nbsp: ' ',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
  };

  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, code) => {
      if (code[0] === '#') {
        const hex = code[1]?.toLowerCase() === 'x';
        const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(point) ? String.fromCodePoint(point) : entity;
      }
      return named[code.toLowerCase()] ?? entity;
    }
  );
}

function toInt(value) {
  const number = Number.parseInt(String(value).replace(/,/g, '').trim(), 10);
  return Number.isFinite(number) ? number : NaN;
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers });
}
