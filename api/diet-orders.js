import crypto from 'crypto';
import { getRazorpayCredentials, signPayload, verifySignedToken } from '../lib/auth.js';
import { DIET_CATALOG } from '../lib/diet-content.js';
import { createGmailTransporter, escapeHtml, getClinicDestEmails } from '../lib/report-builder.js';

const DIET_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year receipt access

function issueDietAccessToken(planId, refId) {
  const now = Date.now();
  return signPayload({
    typ: 'diet',
    planId,
    refId: String(refId || ''),
    iat: now,
    exp: now + DIET_TOKEN_TTL_MS
  });
}

async function notifyClinicOrder({ plan, customerName, customerPhone, method, refId, timestamp }) {
  try {
    const { transporter, emailUser } = createGmailTransporter();
    const destEmail = getClinicDestEmails();
    const safeTitle = String(plan.title || '').replace(/[\r\n]+/g, ' ');
    const safePhoneDigits = String(customerPhone || '').replace(/\D/g, '');

    await transporter.sendMail({
      from: `Noble Homoeopathy Clinic <${emailUser}>`,
      to: destEmail,
      subject: `Diet Plan Order: ${safeTitle} — INR ${plan.price}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; color: #0f172a; max-width: 600px;">
          <h2 style="color: #0ea5e9; border-bottom: 2px solid #0ea5e9; padding-bottom: 8px;">New Diet Plan Order Received</h2>
          <table style="width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 14px;">
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Diet Plan:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(plan.title)}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Amount:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">₹${plan.price} INR</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Patient Name:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(customerName || 'N/A')}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">WhatsApp / Phone:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;"><a href="https://wa.me/91${escapeHtml(safePhoneDigits)}">${escapeHtml(customerPhone || 'N/A')}</a></td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Payment Method:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(method || 'Razorpay')}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Reference / Payment ID:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(refId || 'N/A')}</td></tr>
            <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Timestamp:</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(timestamp || new Date().toISOString())}</td></tr>
          </table>
          <p style="margin-top: 20px; font-size: 13px; color: #64748b;">
            Noble Homoeopathy Clinic &bull; Automated Payment Notification
          </p>
        </div>
      `
    });
  } catch (mailErr) {
    console.warn('Diet order email warning:', mailErr.message);
  }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const body = req.body || {};
    const { action, planId } = body;
    const plan = DIET_CATALOG[planId];

    if (!plan) {
      return res.status(400).json({ error: 'Invalid or unknown diet plan selected.' });
    }

    // 1. Create authoritative Razorpay Order (server-side price enforced)
    if (action === 'create-order') {
      const creds = getRazorpayCredentials();
      if (!creds) {
        return res.status(500).json({ error: 'Razorpay is not configured on the server.' });
      }

      const authHeader = 'Basic ' + Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader
        },
        body: JSON.stringify({
          amount: Math.round(plan.price * 100),
          currency: 'INR',
          receipt: `nhc_diet_${Date.now().toString().slice(-8)}`,
          notes: { planId: plan.id, planTitle: plan.title.slice(0, 60) }
        })
      });

      const orderData = await response.json();
      if (!response.ok) {
        return res.status(response.status).json({ error: orderData.error?.description || 'Failed to create Razorpay order' });
      }

      return res.status(200).json({
        success: true,
        orderId: orderData.id,
        amount: orderData.amount,
        currency: orderData.currency,
        keyId: creds.keyId
      });
    }

    // 2. Cryptographically verify Razorpay payment signature & unlock content
    if (action === 'verify-payment') {
      const creds = getRazorpayCredentials();
      if (!creds) {
        return res.status(500).json({ error: 'Razorpay is not configured on the server.' });
      }

      const {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        customerName,
        customerPhone,
        timestamp
      } = body;

      if (!orderId || !paymentId || !signature) {
        return res.status(400).json({ error: 'Missing Razorpay verification fields.' });
      }

      const expectedSig = crypto
        .createHmac('sha256', creds.keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      const sigBuf = Buffer.from(String(signature), 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ error: 'Payment signature verification failed.' });
      }

      const accessToken = issueDietAccessToken(plan.id, paymentId);
      await notifyClinicOrder({
        plan,
        customerName,
        customerPhone,
        method: 'Razorpay (Verified)',
        refId: `${paymentId} / ${orderId}`,
        timestamp
      });

      return res.status(200).json({
        success: true,
        accessToken,
        unlockedPlan: plan
      });
    }

    // 3. Record Direct UPI order (requires valid 10-digit phone & 12-digit numeric UTR)
    if (action === 'record-upi-order' || action === 'record-order') {
      const cleanPhone = String(body.customerPhone || '').replace(/\D/g, '');
      const cleanUtr = String(body.utr || '').replace(/\s+/g, '');

      if (cleanPhone.length < 10) {
        return res.status(400).json({ error: 'Valid 10-digit Mobile / WhatsApp number is required.' });
      }
      if (!/^\d{12}$/.test(cleanUtr)) {
        return res.status(400).json({
          error: 'Please enter the exact 12-digit UPI Transaction / UTR Reference Number from your payment app (or use Razorpay Checkout for instant auto-verification).'
        });
      }

      const accessToken = issueDietAccessToken(plan.id, `UPI-${cleanUtr}`);
      await notifyClinicOrder({
        plan,
        customerName: body.customerName,
        customerPhone: cleanPhone,
        method: 'Direct UPI (12-digit UTR)',
        refId: cleanUtr,
        timestamp: body.timestamp
      });

      return res.status(200).json({
        success: true,
        accessToken,
        unlockedPlan: plan
      });
    }

    // 4. Fetch unlocked content on return visits using signed accessToken
    if (action === 'get-content') {
      const payload = verifySignedToken(body.accessToken);
      if (!payload || payload.typ !== 'diet' || payload.planId !== plan.id) {
        return res.status(401).json({ error: 'Valid purchase access token required.' });
      }

      return res.status(200).json({
        success: true,
        unlockedPlan: plan
      });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    console.error('Diet orders API error:', error);
    return res.status(500).json({ error: error.message });
  }
}
