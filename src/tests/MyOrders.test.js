import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MyOrders from '../pages/MyOrders';
import { AuthProvider } from '../context/AuthContext';
import { apiClient } from '../services/apiClient';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

jest.mock('../services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
  },
  withRetry: jest.fn(fn => fn()),
}));

describe('<MyOrders />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('prompts unauthenticated visitors to sign in or track as guest', async () => {
    apiClient.get.mockRejectedValueOnce({ response: { status: 401 } });
    render(
      <MemoryRouter>
        <AuthProvider>
          <MyOrders />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Sign in to view your orders/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Track as Guest/i })).toBeInTheDocument();
  });

  it('renders authenticated user orders via cookie session and navigates to tracking', async () => {
    apiClient.get.mockImplementation(url => {
      if (url === 'auth/me') {
        return Promise.resolve({ data: { _id: 'u1', email: 'buyer@axoncart.test', role: 'customer' } });
      }
      return Promise.resolve({
        data: {
          orders: [
            {
              orderNumber: 'FE-555123',
              email: 'buyer@axoncart.test',
              paymentStatus: 'paid',
              total: 499.99,
              createdAt: '2026-11-20T10:00:00.000Z',
              estimatedDelivery: '2026-11-25T10:00:00.000Z',
              currentStatus: { code: 'IN_TRANSIT', label: 'In transit' },
              items: [{ productId: 'p1', name: 'Mechanical Keyboard', price: 499.99, quantity: 1 }],
            },
          ],
        },
      });
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <MyOrders />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Order FE-555123/i)).toBeInTheDocument();
    });

    expect(screen.getByText('In transit')).toBeInTheDocument();
    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.getByText('Mechanical Keyboard')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Track/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/order-tracking?orderNumber=FE-555123&email=buyer%40axoncart.test');
  });
});
