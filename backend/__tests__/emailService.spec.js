const axios = require('axios');
const {
  sendPasswordResetEmail,
  sendOrderConfirmationEmail,
  sendOrderStatusUpdateEmail,
} = require('../services/emailService');

jest.mock('axios');

describe('Email Service', () => {
  const origEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...origEnv };
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_HOST;
  });

  afterAll(() => {
    process.env = origEnv;
  });

  it('simulates transactional email cleanly when no provider is configured', async () => {
    const res = await sendPasswordResetEmail({ to: 'buyer@example.com', code: '654321' });
    expect(res.simulated).toBe(true);
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('sends via Resend API when RESEND_API_KEY is configured and escapes HTML', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    axios.post.mockResolvedValueOnce({ data: { id: 'email_123' } });

    const res = await sendOrderConfirmationEmail({
      order: {
        orderNumber: 'FE-100200',
        email: 'buyer@example.com',
        name: '<script>alert(1)</script>Praveen',
        total: 499.99,
        discountAmount: 20,
        appliedPromo: 'SETUP_BUNDLE_8',
        shippingAddress: '100 Main St',
        items: [{ name: 'Studio Headphones', price: 399, quantity: 1 }],
      },
    });

    expect(res).toEqual({ sent: true, provider: 'resend', id: 'email_123' });
    expect(axios.post).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        to: ['buyer@example.com'],
        subject: expect.stringContaining('FE-100200'),
        html: expect.stringContaining('&lt;script&gt;alert(1)&lt;/script&gt;Praveen'),
      }),
      expect.any(Object)
    );
  });

  it('sends order shipment update email', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    axios.post.mockResolvedValueOnce({ data: { id: 'email_456' } });

    const res = await sendOrderStatusUpdateEmail({
      order: { orderNumber: 'FE-100200', email: 'buyer@example.com' },
      status: { label: 'In transit', description: 'Carrier picked up parcel' },
    });

    expect(res.sent).toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
});
