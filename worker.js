/**
 * Cloudflare Worker: CEC data adapter template.
 * Set CEC_DATA_URL to the real JSON/XHR endpoint observed in the CEC result page.
 * Do not point this at the human-facing indexM.html: it is a dynamic web application,
 * not a confirmed machine-readable results feed.
 */
export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers });
    if (request.method !== 'GET') return new Response(JSON.stringify({error:'Method not allowed'}), {status:405,headers});
    if (!env.CEC_DATA_URL) return new Response(JSON.stringify({error:'CEC_DATA_URL 尚未設定；請先確認中選會實際即時資料 API。'}), {status:503,headers});
    try {
      const upstream = await fetch(env.CEC_DATA_URL, {headers:{'Accept':'application/json','User-Agent':'CEC-six-city-results-monitor/1.0'}});
      if (!upstream.ok) throw new Error(`CEC upstream HTTP ${upstream.status}`);
      const raw = await upstream.json();
      // TODO: Map the actual CEC response schema to this normalized structure:
      // { updatedAt: ISOString, cities: { '臺北市': {status, counted, total,
      //   candidates: [{name,party,votes}] }, ... } }
      // Keep source values intact; do not infer missing votes or declare a winner early.
      const normalized = normalizeCecPayload(raw);
      return new Response(JSON.stringify(normalized), {headers});
    } catch (e) {
      return new Response(JSON.stringify({error:String(e.message||e)}), {status:502,headers});
    }
  }
};
function normalizeCecPayload(raw) {
  // Deliberately fail closed until the official payload schema has been verified.
  // Replace this adapter only after inspecting the live CEC XHR/Fetch response.
  throw new Error('尚未完成中選會資料欄位映射，避免顯示錯誤票數');
}
