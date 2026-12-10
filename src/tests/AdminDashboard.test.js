import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from '../pages/AdminDashboard';
import { AuthProvider } from '../context/AuthContext';
import { apiClient } from '../services/apiClient';

jest.mock('../context/NotificationProvider', () => ({
  useNotifier: () => ({ notify: jest.fn() }),
}));

jest.mock('../services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

describe('<AdminDashboard />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks non-admin users cleanly', async () => {
    apiClient.get.mockResolvedValueOnce({ data: { _id: 'u1', email: 'user@test.com', role: 'customer' } });
    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Admin Access Required/i)).toBeInTheDocument();
  });

  it('renders inventory, orders, and AI insights tabs for admin users', async () => {
    apiClient.get.mockImplementation(url => {
      if (url === 'auth/me') {
        return Promise.resolve({ data: { _id: 'a1', email: 'admin@axoncart.test', role: 'admin' } });
      }
      if (url === 'admin/overview') {
        return Promise.resolve({
          data: {
            inventory: { totalProducts: 5, lowStockCount: 1, outOfStockCount: 0, lowStockProducts: [] },
            orders: { totalOrders: 2, revenue: 999, recentOrders: [] },
            aiInsights: {
              totalAiRequests: 12,
              avgLatencyMs: 240,
              fallbackRatePct: 5,
              featureBreakdown: [{ feature: 'loadout', count: 6, avgLatencyMs: 280, fallbackCount: 0 }],
              topSearchQueries: [{ query: 'macbook air', count: 4 }],
              zeroResultQueries: [{ query: 'vintage crt', count: 1 }],
              conversions: [{ type: 'loadout_bundle', count: 3 }],
            },
          },
        });
      }
      if (url === 'products') {
        return Promise.resolve({
          data: {
            products: [{ _id: 'p1', id: 'p1', name: 'Low Stock Hub', category: 'accessories', brand: 'Anker', price: 49.99, stock: 2 }],
          },
        });
      }
      if (url === 'orders') {
        return Promise.resolve({
          data: {
            orders: [{ orderNumber: 'FE-888999', email: 'buyer@test.com', total: 499, paymentStatus: 'paid', currentStatus: { label: 'Order placed' } }],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Admin Operations & AI Insights/i)).toBeInTheDocument();
    expect(screen.getByText('Low Stock Hub')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Orders/i }));
    expect(await screen.findByText('FE-888999')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /AI Insights/i }));
    await waitFor(() => {
      expect(screen.getByText('macbook air')).toBeInTheDocument();
      expect(screen.getByText('vintage crt')).toBeInTheDocument();
    });
  });
});
