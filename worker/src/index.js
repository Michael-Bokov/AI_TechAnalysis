const ALLOWED_ORIGINS = new Set([
  "https://michael-bokov.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000"
]);
const SYMBOLS = new Set(["SBER", "LKOH", "GAZP", "YDEX", "GMKN"]);
const TIMEFRAMES = new Set(["5m", "15m", "1h", "1d"]);

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin) }
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (!ALLOWED_ORIGINS.has(origin) && !(origin === "" && request.method === "GET" && url.pathname === "/")) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, origin);
    if (url.pathname === "/") return json({ service: "MOEX ISS proxy", status: "ok" }, 200, origin);
    if (url.pathname !== "/candles") return json({ error: "Not found" }, 404, origin);

    const symbol = (url.searchParams.get("symbol") || "").toUpperCase();
    const timeframe = url.searchParams.get("timeframe") || "";
    if (!SYMBOLS.has(symbol)) return json({ error: "Unsupported symbol" }, 400, origin);
    if (!TIMEFRAMES.has(timeframe)) return json({ error: "Unsupported timeframe" }, 400, origin);

    const interval = timeframe === "1h" ? 60 : timeframe === "1d" ? 24 : 1;
    const days = timeframe === "1d" ? 365 : 30;
    const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const moexUrl = new URL(
      `https://iss.moex.com/iss/engines/stock/markets/shares/securities/${symbol}/candles.json`
    );
    moexUrl.search = new URLSearchParams({
      interval: String(interval),
      from,
      "iss.meta": "off",
      "iss.only": "candles",
      "candles.columns": "begin,open,high,low,close,volume"
    }).toString();

    try {
      const upstream = await fetch(moexUrl, {
        headers: { "Accept": "application/json", "User-Agent": "AI_TechAnalysis/1.0" },
        cf: { cacheTtl: 30, cacheEverything: true }
      });
      if (!upstream.ok) return json({ error: `MOEX ISS returned HTTP ${upstream.status}` }, 502, origin);
      const payload = await upstream.json();
      const block = payload.candles;
      if (!block?.data?.length) return json({ error: "No candles returned by MOEX ISS" }, 404, origin);
      const ix = Object.fromEntries(block.columns.map((column, i) => [column, i]));
      let candles = block.data.map(row => {
        const begin = String(row[ix.begin]).replace(" ", "T");
        const time = Math.floor(new Date(begin + (/[zZ]|[+-]\d\d:\d\d$/.test(begin) ? "" : "Z")).getTime() / 1000);
        return { time, open: +row[ix.open], high: +row[ix.high], low: +row[ix.low], close: +row[ix.close], volume: +row[ix.volume] };
      }).filter(c => Number.isFinite(c.time) && Number.isFinite(c.close));

      if (timeframe === "5m" || timeframe === "15m") {
        const seconds = timeframe === "5m" ? 300 : 900;
        const grouped = new Map();
        for (const candle of candles) {
          const time = Math.floor(candle.time / seconds) * seconds;
          const previous = grouped.get(time);
          if (previous) {
            previous.high = Math.max(previous.high, candle.high);
            previous.low = Math.min(previous.low, candle.low);
            previous.close = candle.close;
            previous.volume += candle.volume;
          } else grouped.set(time, { ...candle, time });
        }
        candles = [...grouped.values()];
      }
      return json({ symbol, timeframe, candles }, 200, origin);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "MOEX request failed" }, 502, origin);
    }
  }
};
