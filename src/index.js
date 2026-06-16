require('dotenv').config();
const express = require('express');
const config = require('../config');
const webhookRoutes = require('./routes/webhooks');
const { startCron } = require('./jobs/cron');
const { initDb, getStats, getAllJobs } = require('./jobs/db');

const app = express();

// ─── GET /health ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), jobs: getStats() });
});

// ─── GET /all ─────────────────────────────────────────────────────────────────
// Returns all review jobs, optionally filtered by ?status=pending|sent|failed|cancelled
// Examples:
//   /all               → all jobs
//   /all?status=pending → only upcoming/pending jobs
//   /all?status=sent    → only sent jobs
app.get('/all', (req, res) => {
  const { status } = req.query;

  const VALID_STATUSES = ['pending', 'sent', 'failed', 'cancelled'];
  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Invalid status. Use one of: ${VALID_STATUSES.join(', ')}` });
  }

  const jobs = getAllJobs({ status });

  // Make timestamps human-readable
  const formatted = jobs.map(job => ({
    ...job,
    send_at_human:  job.send_at  ? new Date(job.send_at).toLocaleString()  : null,
    sent_at_human:  job.sent_at  ? new Date(job.sent_at).toLocaleString()  : null,
    created_at_human: job.created_at ? new Date(job.created_at).toLocaleString() : null,
  }));

  res.json({
    total: formatted.length,
    filter: status || 'all',
    jobs: formatted,
  });
});

// ─── Webhooks ────────────────────────────────────────────────────────────────
app.use('/webhooks', webhookRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ─── Boot ────────────────────────────────────────────────────────────────────
async function boot() {
  await initDb();

  app.listen(config.app.port, () => {
    console.log(`\n🚀 Review server running on port ${config.app.port}`);
    console.log(`   GET  /all                   → all jobs`);
    console.log(`   GET  /all?status=pending    → upcoming only`);
    console.log(`   GET  /all?status=sent       → sent only`);
    console.log(`   GET  /health`);
    console.log(`   POST /webhooks/order-fulfilled`);
    console.log(`   POST /webhooks/order-cancelled`);
    console.log(`   POST /webhooks/order-refunded\n`);
  });

  startCron();
}

boot().catch(err => {
  console.error('Failed to start:', err);
  process.exit(1);
});
