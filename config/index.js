require('dotenv').config();

module.exports = {
  shopify: {
    store: process.env.SHOPIFY_STORE,
    accessToken: process.env.SHOPIFY_ACCESS_TOKEN,
    webhookSecret: process.env.SHOPIFY_WEBHOOK_SECRET,
  },
  interakt: {
    apiKey: process.env.INTERAKT_API_KEY,
    templateName: process.env.INTERAKT_TEMPLATE_NAME || 'product_review_request',
    countryCode: process.env.INTERAKT_COUNTRY_CODE || '+91',
  },
  app: {
    port: parseInt(process.env.PORT) || 3000,
    reviewDelayDays: parseInt(process.env.REVIEW_DELAY_DAYS) || 10,
    reviewStaggerDays: parseInt(process.env.REVIEW_STAGGER_DAYS) || 1,
    dbPath: process.env.DB_PATH || './data/reviews.db',
  },
};
