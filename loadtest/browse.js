import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';

export const options = {
  stages: __ENV.SMOKE
    ? [
        { duration: '30s', target: 5 },
        { duration: '90s', target: 5 },
        { duration: '30s', target: 0 },
      ]
    : [
        { duration: '1m', target: 10 },
        { duration: '2m', target: 50 },
        { duration: '2m', target: 100 },
        { duration: '5m', target: 100 },
        { duration: '1m', target: 0 },
      ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export default function () {
  const listRes = http.get(`${BASE_URL}/api/products?page=1&limit=12`);
  check(listRes, {
    'list 200': r => r.status === 200,
    'has products payload': r => r.body && r.body.includes('products'),
  });

  if (listRes.status === 200) {
    try {
      const parsed = listRes.json();
      const firstId = parsed?.products?.[0]?.id || parsed?.products?.[0]?._id;
      if (firstId) {
        const detailRes = http.get(`${BASE_URL}/api/products/${firstId}`);
        check(detailRes, { 'detail 200': r => r.status === 200 });
      }
    } catch (_err) {
      // ignore JSON parse issues on synthetic runs
    }
  }

  sleep(0.5);
}
