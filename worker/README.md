# Cloudflare Worker proxy

The GitHub Pages site is static, so it cannot hide or run a server-side proxy by itself. This Worker fetches candle data from MOEX ISS and returns it to the site with CORS headers.

## Deploy

1. Install Node.js and Wrangler: `npm install -g wrangler`.
2. From this directory, sign in with `wrangler login`.
3. Deploy: `wrangler deploy`.
4. Copy the deployed URL, usually `https://ai-techanalysis-moex-proxy.<your-workers-subdomain>.workers.dev`.
5. In the root `index.html`, replace `YOUR_SUBDOMAIN` in `workerBase` with the workers.dev subdomain shown by Cloudflare. Commit that change.

The Worker allows requests from `https://michael-bokov.github.io` and localhost development origins. It accepts only the listed tickers and supported timeframes. Five and fifteen minute candles are aggregated from MOEX's one-minute candles.

To check deployment, open the worker root URL in the browser. It should return JSON with `"status":"ok"`.
