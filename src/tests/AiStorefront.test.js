import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CompareProvider, useCompare } from '../context/CompareContext';
import { GearLockerProvider } from '../context/GearLockerContext';
import CompareBar from '../components/CompareBar';
import CompareModal from '../components/CompareModal';
import SetupLoadoutBuilder from '../components/SetupLoadoutBuilder';
import GearLocker from '../pages/GearLocker';
import { apiClient } from '../services/apiClient';

jest.mock('../context/NotificationProvider', () => ({
  useNotifier: () => ({ notify: jest.fn() }),
}));

jest.mock('../services/apiClient', () => ({
  apiClient: {
    post: jest.fn(),
    get: jest.fn(),
    delete: jest.fn(),
  },
}));

function CompareTestHarness() {
  const { toggleCompare } = useCompare();
  const p1 = { id: 'p1', _id: 'p1', name: 'MacBook Air M2', price: 1199, rating: 4.8, stock: 5, image: 'a.jpg' };
  const p2 = { id: 'p2', _id: 'p2', name: 'Dell XPS 13', price: 999, rating: 4.5, stock: 8, image: 'b.jpg' };
  return (
    <>
      <button onClick={() => toggleCompare(p1)}>Pick 1</button>
      <button onClick={() => toggleCompare(p2)}>Pick 2</button>
      <CompareBar />
      <CompareModal addToCart={jest.fn()} />
    </>
  );
}

describe('AI Storefront Differentiators', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('opens AI Decision Matrix modal when comparing 2 products', async () => {
    apiClient.post.mockResolvedValue({
      data: {
        products: [
          { id: 'p1', _id: 'p1', name: 'MacBook Air M2', price: 1199, rating: 4.8, stock: 5 },
          { id: 'p2', _id: 'p2', name: 'Dell XPS 13', price: 999, rating: 4.5, stock: 8 },
        ],
        structured: {
          winnerProductId: 'p1',
          winnerReason: 'Superior battery endurance.',
          keyDifferences: [{ aspect: 'Price', summary: '$200 gap', highlights: { p1: '$1199.00', p2: '$999.00' } }],
          useCaseVerdicts: [],
          valueVerdict: 'Dell XPS 13 wins on cost; MacBook Air wins on battery.',
        },
      },
    });

    render(
      <CompareProvider>
        <CompareTestHarness />
      </CompareProvider>
    );

    fireEvent.click(screen.getByText('Pick 1'));
    fireEvent.click(screen.getByText('Pick 2'));
    fireEvent.click(screen.getByRole('button', { name: /AI Compare/i }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith('ai/compare', { productIds: ['p1', 'p2'], priority: 'all' });
    });

    expect(await screen.findByText(/Top Pick: MacBook Air M2/i)).toBeInTheDocument();
  });

  it('generates Setup Loadout and adds full bundle to cart', async () => {
    const addToCart = jest.fn();
    apiClient.post.mockResolvedValueOnce({
      data: {
        mission: 'Remote engineer',
        budget: 1800,
        totalCost: 1598,
        remainingBudget: 202,
        summary: 'Assembled a 2-item engineering setup.',
        compatibilityNotes: ['Compatible via USB-C and Bluetooth.'],
        slots: [
          {
            slotRole: 'laptop',
            reason: 'Great portable workstation.',
            product: { id: 'p1', _id: 'p1', name: 'MacBook Air M2', price: 1199, stock: 5, specs: { ecosystem: 'Apple' } },
            cheaperAlternative: { id: 'p2', name: 'Dell XPS 13', price: 999 },
          },
          {
            slotRole: 'audio',
            reason: 'Top ANC audio.',
            product: { id: 'p3', _id: 'p3', name: 'Sony WH-1000XM5', price: 399, stock: 10, specs: { ecosystem: 'Universal' } },
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <GearLockerProvider>
          <SetupLoadoutBuilder addToCart={addToCart} />
        </GearLockerProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Build Setup/i }));

    await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith('ai/loadout', expect.any(Object)));

    expect(await screen.findByText(/Assembled a 2-item engineering setup/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Full Setup/i }));
    expect(addToCart).toHaveBeenCalledTimes(2);
  });

  it('allows guests to save owned devices in Gear Locker', async () => {
    render(
      <MemoryRouter>
        <GearLockerProvider>
          <GearLocker />
        </GearLockerProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('MacBook Air M2'));
    expect(await screen.findByText(/MacBook Air M2 • laptop/i)).toBeInTheDocument();
  });
});
