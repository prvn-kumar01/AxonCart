const axios = require('axios');
const logger = require('../utils/logger');

let nodemailer = null;
try {
  // eslint-disable-next-line global-require
  nodemailer = require('nodemailer');
} catch (_err) {
  nodemailer = null;
}

const DEFAULT_FROM = process.env.EMAIL_FROM || 'Nexus Electronics <no-reply@nexuselectronics.io>';

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function sendViaResend({ to, subject, html, text }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const { data } = await axios.post(
    'https://api.resend.com/emails',
    {
      from: DEFAULT_FROM,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text,
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 10000,
    }
  );
  return { sent: true, provider: 'resend', id: data?.id || null };
}

async function sendViaSmtp({ to, subject, html, text }) {
  if (!nodemailer || !process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const info = await transporter.sendMail({
    from: DEFAULT_FROM,
    to,
    subject,
    text,
    html,
  });

  return { sent: true, provider: 'smtp', id: info?.messageId || null };
}

async function sendEmail({ to, subject, html, text }) {
  if (!to || !subject) {
    return { sent: false, skipped: true, reason: 'Missing recipient or subject' };
  }

  try {
    if (process.env.RESEND_API_KEY) {
      return await sendViaResend({ to, subject, html, text });
    }
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      return await sendViaSmtp({ to, subject, html, text });
    }

    logger.info({ to, subject }, 'Transactional email logged (no provider configured)');
    return { sent: false, simulated: true, provider: 'log' };
  } catch (err) {
    logger.error({ err: err.message, to, subject }, 'Transactional email delivery failed');
    return { sent: false, error: err.message };
  }
}

async function sendPasswordResetEmail({ to, code }) {
  const safeCode = escapeHtml(code);
  const subject = 'Nexus Electronics — Password Reset Code';
  const text = `Your Nexus Electronics password reset verification code is ${code}. It expires in 15 minutes.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #2874f0;">Password Reset Request</h2>
      <p>Use the verification code below to reset your Nexus Electronics password. This code expires in <strong>15 minutes</strong>.</p>
      <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; background: #f4f7fb; padding: 16px 24px; border-radius: 10px; display: inline-block;">
        ${safeCode}
      </div>
      <p style="color: #64748b; font-size: 13px; margin-top: 20px;">If you did not request this reset, you can safely ignore this email.</p>
    </div>
  `;

  return sendEmail({ to, subject, html, text });
}

async function sendOrderConfirmationEmail({ order }) {
  if (!order?.email || !order?.orderNumber) {
    return { sent: false, skipped: true };
  }

  const rows = (order.items || [])
    .map(
      item =>
        `<li><strong>${escapeHtml(item.name)}</strong> x${item.quantity || 1} — $${(Number(item.price || 0) * Number(item.quantity || 1)).toFixed(2)}</li>`
    )
    .join('');

  const discountLine =
    Number(order.discountAmount || 0) > 0
      ? `<p style="color: #15803d;"><strong>Setup Bundle Savings (${escapeHtml(order.appliedPromo || 'BUNDLE')}):</strong> -$${Number(order.discountAmount).toFixed(2)}</p>`
      : '';

  const subject = `Order Confirmed: ${order.orderNumber} — Nexus Electronics`;
  const text = `Thanks for your order ${order.orderNumber}! Total charged: $${Number(order.total || 0).toFixed(2)}.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #2874f0;">Order Confirmed — ${escapeHtml(order.orderNumber)}</h2>
      <p>Hi ${escapeHtml(order.name || 'Customer')}, thank you for shopping with Nexus Electronics.</p>
      <ul>${rows}</ul>
      ${discountLine}
      <p><strong>Total:</strong> $${Number(order.total || 0).toFixed(2)}</p>
      <p><strong>Shipping Address:</strong> ${escapeHtml(order.shippingAddress || '')}</p>
      <p style="color: #64748b; font-size: 13px;">Track your shipment anytime on Nexus Electronics using order number <strong>${escapeHtml(order.orderNumber)}</strong>.</p>
    </div>
  `;

  return sendEmail({ to: order.email, subject, html, text });
}

async function sendOrderStatusUpdateEmail({ order, status }) {
  if (!order?.email || !order?.orderNumber || !status?.label) {
    return { sent: false, skipped: true };
  }

  const subject = `Order ${order.orderNumber} Update: ${status.label}`;
  const text = `Your Nexus Electronics order ${order.orderNumber} is now: ${status.label}. ${status.description || ''}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #2874f0;">Shipment Progress — ${escapeHtml(order.orderNumber)}</h2>
      <p>Your order status has been updated to: <strong>${escapeHtml(status.label)}</strong></p>
      ${status.description ? `<p>${escapeHtml(status.description)}</p>` : ''}
      <p style="color: #64748b; font-size: 13px;">You can access setup instructions and 30-day return eligibility inside My Orders.</p>
    </div>
  `;

  return sendEmail({ to: order.email, subject, html, text });
}

module.exports = {
  sendEmail,
  sendPasswordResetEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusUpdateEmail,
};
