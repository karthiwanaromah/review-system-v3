const crypto = require('crypto');
const config = require('../../config');

function verifyShopifyWebhook(req, res, next) {
  const hmacHeader = req.headers['x-shopify-hmac-sha256'];

  if (!hmacHeader) {
    return res.status(401).json({ error: 'Missing HMAC header' });
  }

  if (!Buffer.isBuffer(req.body)) {
    return res.status(400).json({ error: 'Body must be raw buffer' });
  }

  const digest = crypto
    .createHmac('sha256', config.shopify.webhookSecret)
    .update(req.body)
    .digest('base64');

  const isValid = crypto.timingSafeEqual(
    Buffer.from(digest),
    Buffer.from(hmacHeader)
  );

  if (!isValid) {
    console.warn('⚠️  Webhook HMAC mismatch — rejected');
    return res.status(401).json({ error: 'Invalid signature' });
  }

  try {
    req.shopifyPayload = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON' });
  }

  next();
}

module.exports = { verifyShopifyWebhook };
