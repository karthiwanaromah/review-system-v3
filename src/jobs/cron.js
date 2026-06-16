const cron = require('node-cron');
const { getDueJobs, markJobSent, markJobFailed, markJobRetry } = require('./db');
const { sendReviewRequest } = require('../services/interakt');

const MAX_ATTEMPTS = 3;

/**
 * Process all review jobs that are due right now.
 * Called by the cron every hour, and once on server startup.
 */
async function processDueJobs() {
  const jobs = getDueJobs();

  if (jobs.length === 0) return;

  console.log(`\n⚙️  Cron: processing ${jobs.length} due review job(s)...`);

  for (const job of jobs) {
    try {
      await sendReviewRequest({
        phone: job.phone,
        customerName: job.customer_name,
        productTitle: job.product_title,
        productId: job.product_id,
        variantId: job.variant_id,
        variantTitle: job.variant_title,
        orderId: job.order_id,
      });

      markJobSent(job.id);
      console.log(`✅ Sent review request for "${job.product_title}" → ${job.phone}`);

      // Small delay between messages to respect Interakt rate limits
      await sleep(1200);

    } catch (err) {
      const errorMsg = err.message || String(err);
      console.error(`❌ Failed job ${job.id}: ${errorMsg}`);

      if (job.attempts + 1 >= MAX_ATTEMPTS) {
        // Give up after MAX_ATTEMPTS
        markJobFailed(job.id, errorMsg);
        console.error(`🚫 Job ${job.id} permanently failed after ${MAX_ATTEMPTS} attempts`);
      } else {
        // Retry next cron run
        markJobRetry(job.id, errorMsg);
        console.log(`🔁 Job ${job.id} will retry (attempt ${job.attempts + 1}/${MAX_ATTEMPTS})`);
      }
    }
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Start the cron scheduler.
 * Runs every hour at :00 — checks for due jobs and sends them.
 * Max delay from "due" to "sent" = 1 hour (acceptable for a 10-day review flow).
 */
function startCron() {
  // Run once immediately on startup (catches anything due from a restart)
  processDueJobs().catch(err => console.error('Startup job run failed:', err));

  // Then run every hour
  cron.schedule('0 0 19 * * *', ()=> {
    processDueJobs().catch(err => console.error('Cron job failed:', err));
  });

  console.log('⏰ Cron scheduler started — checks for due reviews every hour');
}

module.exports = { startCron, processDueJobs };
