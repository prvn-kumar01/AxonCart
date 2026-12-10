import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';
const QUERIES = [
  'MacBook',
  'Sony headphones',
  'USB-C charger',
  'wireless mechanical keyboard',
  '4K monitor',
  'quiet mouse',
  'laptop under 1200',
  'docking station',
];

export const options = {
  stages: [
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
  const query = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const res = http.get(`${BASE_URL}/api/search?q=${encodeURIComponent(query)}&page=1&limit=12`);
  check(res, {
    'search 200': r => r.status === 200,
    'search json valid': r => {
      try {
        const body = r.json();
        return Array.isArray(body?.products);
      } catch (_err) {
        return false;
      }
    },
  });
  sleep(0.4);
}
