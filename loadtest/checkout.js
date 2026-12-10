import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';
const PRODUCT_ID = __ENV.PRODUCT_ID || '';

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '2m', target: 30 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<800'],
  },
};

export default function () {
  if (!PRODUCT_ID) {
    const health = http.get(`${BASE_URL}/api/health`);
    check(health, { 'health 200 (pass PRODUCT_ID env for quote loadtest)': r => r.status === 200 });
    sleep(1);
    return;
  }

  const quoteRes = http.post(
    `${BASE_URL}/api/checkout/quote`,
    JSON.stringify({ items: [{ productId: PRODUCT_ID, quantity: 1 }] }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(quoteRes, {
    'quote 200': r => r.status === 200,
    'quote total present': r => typeof r.json()?.total === 'number',
  });
  sleep(0.5);
}
