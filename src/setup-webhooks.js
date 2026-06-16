/**
 * Run once to register Shopify webhooks.
 * Usage: node src/setup-webhooks.js https://your-hostinger-url.com
 */
require('dotenv').config();
const axios = require('axios');
const config = require('../config');

const [,, serverUrl] = process.argv;
if (!serverUrl) {
  console.error('Usage: node src/setup-webhooks.js https://your-server.com');
  process.exit(1);
}

const WEBHOOKS = [
  { topic: 'orders/fulfilled',  address: `${serverUrl}/webhooks/order-fulfilled` },
  { topic: 'orders/cancelled',  address: `${serverUrl}/webhooks/order-cancelled` },
  { topic: 'refunds/create',    address: `${serverUrl}/webhooks/order-refunded`  },
];

async function run() {
  const client = axios.create({
    baseURL: `https://${config.shopify.store}.myshopify.com/admin/api/2024-01`,
    headers: { 'X-Shopify-Access-Token': config.shopify.accessToken },
  });

  for (const wh of WEBHOOKS) {
    try {
      const { data } = await client.post('/webhooks.json', {
        webhook: { topic: wh.topic, address: wh.address, format: 'json' },
      });
      console.log(`✅ ${wh.topic} → ${data.webhook.address}`);
    } catch (err) {
      const msg = JSON.stringify(err.response?.data?.errors || err.message);
      if (msg.includes('already been taken')) {
        console.log(`⏭️  ${wh.topic} already registered`);
      } else {
        console.error(`❌ ${wh.topic} failed:`, msg);
      }
    }
  }
}

run();
