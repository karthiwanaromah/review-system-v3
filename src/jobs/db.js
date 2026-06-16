const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const config = require('../../config');

const dbPath = path.resolve(config.app.dbPath);
const dbDir = path.dirname(dbPath);

// Ensure data directory exists
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

let db; // sql.js DB instance

// ─── Schema ──────────────────────────────────────────────────────────────────
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS review_jobs (
    id            TEXT PRIMARY KEY,
    order_id      TEXT NOT NULL,
    order_name    TEXT,
    product_id    TEXT NOT NULL,
    variant_id    TEXT,
    product_title TEXT NOT NULL,
    variant_title TEXT,
    phone         TEXT NOT NULL,
    customer_name TEXT,
    send_at       INTEGER NOT NULL,
    status        TEXT DEFAULT 'pending',
    attempts      INTEGER DEFAULT 0,
    last_error    TEXT,
    created_at    INTEGER DEFAULT (strftime('%s','now') * 1000),
    sent_at       INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_status_send_at ON review_jobs(status, send_at);
  CREATE INDEX IF NOT EXISTS idx_order_id ON review_jobs(order_id);
`;

// ─── Persist to disk ─────────────────────────────────────────────────────────
// sql.js is in-memory; we save to disk after every write
function saveToDisk() {
  const data = db.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}

// ─── Init (async) ────────────────────────────────────────────────────────────
async function initDb() {
  const SQL = await initSqlJs();

  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
    console.log(`📦 Loaded existing DB from ${dbPath}`);
  } else {
    db = new SQL.Database();
    console.log(`📦 Created new DB at ${dbPath}`);
  }

  db.run(SCHEMA);
  saveToDisk();
  return db;
}

// ─── Job operations ───────────────────────────────────────────────────────────

function scheduleReviewJobs(order) {
  const phone =
    order.shipping_address?.phone ||
    order.customer?.phone ||
    order.billing_address?.phone;

  if (!phone) {
    console.warn(`⚠️  Order ${order.id} has no phone — skipping`);
    return { skipped: true, reason: 'no_phone' };
  }

  const baseDelayMs  = config.app.reviewDelayDays   * 24 * 60 * 60 * 1000;
  const staggerDayMs = config.app.reviewStaggerDays * 24 * 60 * 60 * 1000;
  const customerName = order.customer?.first_name || 'there';
  let scheduled = 0;
  let itemIndex = 0; // only increments for real products (skips gift cards etc.)

  for (const item of (order.line_items || [])) {
    if (!item.product_id) continue;

    const id = `review-${order.id}-${item.product_id}`;

    // Check if already exists
    const existing = db.exec(`SELECT id FROM review_jobs WHERE id = '${id}'`);
    if (existing.length > 0 && existing[0].values.length > 0) {
      console.log(`⏭️  Already scheduled "${item.title}" — skipping`);
      itemIndex++;
      continue;
    }

    // Stagger each product by reviewStaggerDays after the previous
    // e.g. base=10 days, stagger=1 day, 3 products:
    //   Product 1 -> day 10
    //   Product 2 -> day 11
    //   Product 3 -> day 12
    const sendAt = Date.now() + baseDelayMs + (itemIndex * staggerDayMs);
    const sendDay = config.app.reviewDelayDays + itemIndex * config.app.reviewStaggerDays;

    db.run(
      `INSERT INTO review_jobs
        (id, order_id, order_name, product_id, variant_id, product_title, variant_title, phone, customer_name, send_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(order.id),
        order.name,
        String(item.product_id),
        item.variant_id ? String(item.variant_id) : null,
        item.title,
        item.variant_title || null,
        phone.replace(/\s+/g, ''),
        customerName,
        sendAt,
      ]
    );

    scheduled++;
    itemIndex++;
    console.log(`📅 Scheduled "${item.title}" -> day ${sendDay} (${new Date(sendAt).toLocaleString()})`);
  }

  saveToDisk();
  return { scheduled };
}

function cancelOrderJobs(orderId) {
  db.run(
    `UPDATE review_jobs SET status = 'cancelled' WHERE order_id = ? AND status = 'pending'`,
    [String(orderId)]
  );
  saveToDisk();
  console.log(`🗑️  Cancelled pending jobs for order ${orderId}`);
}

function getDueJobs() {
  const result = db.exec(
    `SELECT * FROM review_jobs WHERE status = 'pending' AND send_at <= ${Date.now()} ORDER BY send_at ASC LIMIT 50`
  );
  if (!result.length) return [];

  const { columns, values } = result[0];
  return values.map(row =>
    Object.fromEntries(columns.map((col, i) => [col, row[i]]))
  );
}

function markJobSent(jobId) {
  db.run(
    `UPDATE review_jobs SET status = 'sent', sent_at = ?, attempts = attempts + 1 WHERE id = ?`,
    [Date.now(), jobId]
  );
  saveToDisk();
}

function markJobFailed(jobId, error) {
  db.run(
    `UPDATE review_jobs SET status = 'failed', last_error = ?, attempts = attempts + 1 WHERE id = ?`,
    [error, jobId]
  );
  saveToDisk();
}

function markJobRetry(jobId, error) {
  db.run(
    `UPDATE review_jobs SET status = 'pending', last_error = ?, attempts = attempts + 1 WHERE id = ?`,
    [error, jobId]
  );
  saveToDisk();
}

function getStats() {
  const result = db.exec(`SELECT status, COUNT(*) as count FROM review_jobs GROUP BY status`);
  if (!result.length) return [];
  const { columns, values } = result[0];
  return values.map(row => Object.fromEntries(columns.map((col, i) => [col, row[i]])));
}

module.exports = {
  getAllJobs,
  initDb,
  scheduleReviewJobs,
  cancelOrderJobs,
  getDueJobs,
  markJobSent,
  markJobFailed,
  markJobRetry,
  getStats,
};

function getAllJobs({ status, limit = 200 } = {}) {
  const where = status ? `WHERE status = '${status}'` : '';
  const result = db.exec(
    `SELECT * FROM review_jobs ${where} ORDER BY send_at ASC LIMIT ${limit}`
  );
  if (!result.length) return [];
  const { columns, values } = result[0];
  return values.map(row => Object.fromEntries(columns.map((col, i) => [col, row[i]])));
}
