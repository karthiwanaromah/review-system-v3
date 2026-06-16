const express = require('express');
const router = express.Router();
const { verifyShopifyWebhook } = require('../middleware/shopifyWebhook');
const { scheduleReviewJobs, cancelOrderJobs } = require('../jobs/db');

const rawBody = express.raw({ type: 'application/json' });

// ─── Order Fulfilled ────────────────────────────────────────────────────────
router.post('/order-fulfilled', rawBody, (req, res) => {
  res.sendStatus(200); // respond to Shopify immediately

  const order = JSON.parse(req.body);
  console.log(`\n📦 Order fulfilled: ${order.name} (${order.id}) — ${order.line_items?.length} item(s)`);

  try {
    const result = scheduleReviewJobs(order);
    if (result.skipped) {
      console.log(`⏭️  Skipped: ${result.reason}`);
    } else {
      console.log(`✅ Scheduled ${result.scheduled} review(s)`);
    }
  } catch (err) {
    console.error(`❌ Failed to schedule jobs for order ${order.id}:`, err.message);
  }
});

// ─── Order Cancelled ────────────────────────────────────────────────────────
router.post('/order-cancelled', rawBody, (req, res) => {
  res.sendStatus(200);
  const order = req.shopifyPayload;
  console.log(`\n🚫 Order cancelled: ${order.name}`);
  try {
    cancelOrderJobs(order.id);
  } catch (err) {
    console.error(`❌ Cancel failed for order ${order.id}:`, err.message);
  }
});

// ─── Order Refunded ─────────────────────────────────────────────────────────
router.post('/order-refunded', rawBody, (req, res) => {
  res.sendStatus(200);
  const order = req.shopifyPayload;
  console.log(`\n💸 Order refunded: ${order.name}`);
  try {
    cancelOrderJobs(order.id);
  } catch (err) {
    console.error(`❌ Refund cancel failed for order ${order.id}:`, err.message);
  }
});

module.exports = router;
