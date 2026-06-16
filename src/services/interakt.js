const axios = require('axios');
const config = require('../../config');

const INTERAKT_BASE_URL = 'https://api.interakt.ai/v1/public/message/';

/**
 * Send a WhatsApp review request via Interakt for a single product.
 *
 * Template body variables:
 *   {{1}} = customer first name   e.g. "Rahul"
 *   {{2}} = product title         e.g. "Blue Cotton T-Shirt"
 *   {{3}} = Judge.me review link
 */
async function sendReviewRequest({ phone, customerName, productTitle, productId, variantTitle, orderId }) {
  const reviewLink = buildJudgeMeLink({ productId, orderId });

  const displayTitle =
    variantTitle && variantTitle !== 'Default Title'
      ? `${productTitle} (${variantTitle})`
      : productTitle;

  const payload = {
    countryCode: config.interakt.countryCode,
    phoneNumber: normalizePhone(phone, config.interakt.countryCode),
    callbackData: `review_${productId}_${orderId}`,
    type: 'Template',
   template: {
  name: config.interakt.templateName,
  languageCode: 'en',
  bodyValues: [
    customerName,    // {{1}}
    displayTitle,    // {{2}}
  ],
  buttonValues: {
    '0': [reviewLink]  // {{1}} in the button URL
  },
},
  };

  const response = await axios.post(INTERAKT_BASE_URL, payload, {
    headers: {
      Authorization: `Basic ${config.interakt.apiKey}`,
      'Content-Type': 'application/json',
    },
    timeout: 10000,
  });

  console.log(`📱 WhatsApp sent → ${phone} | "${displayTitle}" | status: ${response.status}`);
  return { success: true, data: response.data };
}

function buildJudgeMeLink({ productId, orderId }) {
  const shopDomain = `${config.shopify.store}.myshopify.com`;
  const params = new URLSearchParams({
    shop_domain: shopDomain,
    platform: 'shopify',
    product_id: String(productId),
    order_id: String(orderId),
  });
  return `https://judge.me/reviews/new?${params.toString()}`;
}

function normalizePhone(phone, countryCode) {
  const digits = phone.replace(/\D/g, '');
  const ccDigits = countryCode.replace(/\D/g, '');
  if (digits.startsWith(ccDigits)) return digits.slice(ccDigits.length);
  return digits;
}

module.exports = { sendReviewRequest, buildJudgeMeLink };
