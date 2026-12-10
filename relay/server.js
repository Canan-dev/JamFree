const express = require('express');

const app = express();
const PORT = process.env.PORT || 3001;
const MARZPAY_BASE_URL = 'https://wallet.wearemarz.com/api/v1';

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/my-ip', async (_req, res) => {
  try {
    const ipRes = await fetch('https://api.ipify.org?format=json');
    const data = await ipRes.json();
    return res.json({ ip: data.ip });
  } catch (err) {
    console.error('Relay /my-ip error:', err);
    return res.status(502).json({ error: 'Failed to fetch outbound IP' });
  }
});

function requireRelaySecret(req, res, next) {
  const expected = process.env.RELAY_SECRET;
  const provided = req.headers['x-relay-secret'];
  if (!expected || typeof provided !== 'string' || provided !== expected) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

async function forwardMarzResponse(upstreamRes, res) {
  const text = await upstreamRes.text();
  try {
    const json = JSON.parse(text);
    return res.status(upstreamRes.status).json(json);
  } catch {
    return res.status(upstreamRes.status).send(text);
  }
}

app.post('/collect-money', requireRelaySecret, async (req, res) => {
  try {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (req.headers['authorization']) {
      headers['Authorization'] = req.headers['authorization'];
    }

    const upstreamRes = await fetch(`${MARZPAY_BASE_URL}/collect-money`, {
      method: 'POST',
      headers,
      body: JSON.stringify(req.body),
    });

    return await forwardMarzResponse(upstreamRes, res);
  } catch (err) {
    console.error('Relay /collect-money error:', err);
    return res.status(502).json({
      error: `Upstream MarzPay request failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

app.get('/transactions/:reference', requireRelaySecret, async (req, res) => {
  try {
    const headers = {
      Accept: 'application/json',
    };
    if (req.headers['authorization']) {
      headers['Authorization'] = req.headers['authorization'];
    }

    const reference = encodeURIComponent(req.params.reference);
    const upstreamRes = await fetch(`${MARZPAY_BASE_URL}/transactions/${reference}`, {
      method: 'GET',
      headers,
    });

    return await forwardMarzResponse(upstreamRes, res);
  } catch (err) {
    console.error('Relay /transactions error:', err);
    return res.status(502).json({ error: 'Upstream MarzPay request failed' });
  }
});

app.listen(PORT, () => {
  console.log(`JamFree MarzPay relay listening on port ${PORT}`);
});
