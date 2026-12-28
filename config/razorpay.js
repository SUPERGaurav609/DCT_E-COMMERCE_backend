const Razorpay = require('razorpay');

/**
 * Returns a configured Razorpay SDK instance using environment credentials.
 */
function getRazorpayClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    const err = new Error('Razorpay credentials are missing in backend/.env');
    err.status = 500;
    throw err;
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

module.exports = getRazorpayClient;
