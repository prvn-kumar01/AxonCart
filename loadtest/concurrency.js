import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';
const TARGET_PRODUCT_ID = __ENV.TARGET_PRODUCT_ID || '';

const orderSucceeded = new Counter('order_succeeded');
const orderConflict = new Counter('order_conflict_409');

export const options = {
  scenarios: {
    stock_race_100_buyers: {
      executor: 'per-vu-iterations',
      vus: 100,
      iterations: 1,
      maxDuration: '30s',
    },
  },
  thresholds: {
    order_succeeded: ['count<=1'],
  },
};

export default function () {
  if (!TARGET_PRODUCT_ID) {
    throw new Error('Set TARGET_PRODUCT_ID (a SKU with stock=1 in local DB) before running concurrency.js');
  }

  const idemKey = `race-vu-${__VU}-${Date.now()}`;
  const res = http.post(
    `${BASE_URL}/api/checkout/create-order`,
    JSON.stringify({
      items: [{ productId: TARGET_PRODUCT_ID, quantity: 1 }],
      name: `Load Tester ${__VU}`,
      email: `vu${__VU}@loadtest.local`,
      shippingAddress: '100 LoadTest Way, Suite 1',
      cardNumber: '4242424242424242',
      cardName: `Load Tester ${__VU}`,
      expiry: '12/30',
      cvc: '424',
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      },
    }
  );

  if (res.status === 201) orderSucceeded.add(1);
  if (res.status === 409) orderConflict.add(1);

  check(res, {
    'valid concurrency outcome (201 or 409)': r => r.status === 201 || r.status === 409,
  });
}
