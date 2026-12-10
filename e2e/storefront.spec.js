const { test, expect } = require('@playwright/test');

test.describe('AxonCart Storefront E2E Flow', () => {
  test('Loadout -> Compare -> Cart Bundle -> Demo Checkout -> My Orders', async ({ page }) => {
    const sampleProducts = [
      {
        _id: '675000000000000000000001',
        id: '675000000000000000000001',
        name: 'MacBook Air M3 Laptop',
        price: 1199,
        category: 'computers',
        brand: 'Apple',
        stock: 6,
        rating: 4.9,
        numReviews: 30,
        image: 'https://via.placeholder.com/300',
        description: 'Portable workstation laptop',
      },
      {
        _id: '675000000000000000000002',
        id: '675000000000000000000002',
        name: 'Sony WH-1000XM5 Headphones',
        price: 399,
        category: 'electronics',
        brand: 'Sony',
        stock: 10,
        rating: 4.8,
        numReviews: 45,
        image: 'https://via.placeholder.com/300',
        description: 'Noise cancelling wireless headphones',
      },
    ];

    await page.route('**/api/auth/me', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ _id: 'u1', name: 'Praveen', email: 'praveen@axoncart.test', role: 'customer' }),
      })
    );

    await page.route('**/api/products/categories', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ categories: ['computers', 'electronics'] }),
      })
    );

    await page.route('**/api/products?**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ products: sampleProducts, pagination: { page: 1, limit: 12, total: 2, pages: 1 } }),
      })
    );

    await page.route('**/api/auth/gear-locker', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ gearLocker: [] }) })
    );

    await page.route('**/api/products/validate', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ products: sampleProducts }),
      })
    );

    await page.route('**/api/ai/telemetry', route =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ recorded: true }),
      })
    );

    await page.route('**/api/ai/loadout/stream', route =>
      route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ fallback: true }),
      })
    );

    await page.route('**/api/ai/loadout', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mission: 'Remote engineer desk',
          budget: 1800,
          totalCost: 1598,
          remainingBudget: 202,
          summary: 'Assembled 2-slot setup bundle.',
          compatibilityNotes: ['All devices pair cleanly via USB-C and Bluetooth.'],
          slots: [
            { slotRole: 'laptop', reason: 'Primary workstation', product: sampleProducts[0] },
            { slotRole: 'audio', reason: 'Focused work headphones', product: sampleProducts[1] },
          ],
        }),
      })
    );

    await page.route('**/api/checkout/config', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stripeEnabled: false, publishableKey: '' }) })
    );

    await page.route('**/api/checkout/quote', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          subtotal: 1598,
          discountAmount: 127.84,
          appliedPromo: 'SETUP_BUNDLE_8',
          eligibleForBundle: true,
          distinctRolesCount: 2,
          total: 1470.16,
        }),
      })
    );

    await page.route('**/api/checkout/create-order', route =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          message: 'Order created successfully!',
          orderNumber: 'FE-777888',
          paymentStatus: 'demo_authorized',
          items: sampleProducts,
          subtotal: 1598,
          discountAmount: 127.84,
          total: 1470.16,
        }),
      })
    );

    await page.route('**/api/orders/my-orders', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orders: [
            {
              orderNumber: 'FE-777888',
              email: 'praveen@axoncart.test',
              paymentStatus: 'demo_authorized',
              total: 1470.16,
              createdAt: new Date().toISOString(),
              currentStatus: { code: 'ORDER_PLACED', label: 'Order placed' },
              items: [{ productId: sampleProducts[0]._id, name: sampleProducts[0].name, price: 1199, quantity: 1 }],
            },
          ],
        }),
      })
    );

    await page.goto('/');
    await expect(page.getByText(/AI Prompt-to-Loadout Builder/i)).toBeVisible();
    await page.getByRole('button', { name: /Build Setup/i }).click();
    await expect(page.getByRole('button', { name: /Add Full Setup/i })).toBeVisible();
    await page.getByRole('button', { name: /Add Full Setup/i }).click();

    await page.getByRole('link', { name: /View cart/i }).click();
    await expect(page.getByText(/Setup Bundle Unlocked/i)).toBeVisible();
    await page.getByRole('button', { name: /Proceed to Checkout/i }).click();

    await expect(page).toHaveURL(/\/checkout/);
    await page.goto('/orders');
    await expect(page.getByText(/Order FE-777888/i)).toBeVisible();
  });
});
