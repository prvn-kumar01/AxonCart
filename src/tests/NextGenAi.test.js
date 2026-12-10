import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WorkspaceAudit from '../pages/WorkspaceAudit';
import SetupBlueprintGraph from '../components/SetupBlueprintGraph';
import CompareModal from '../components/CompareModal';
import CompareBar from '../components/CompareBar';
import GearLocker from '../pages/GearLocker';
import { GearLockerProvider } from '../context/GearLockerContext';
import { CompareProvider, useCompare } from '../context/CompareContext';
import { apiClient } from '../services/apiClient';

jest.mock('../context/NotificationProvider', () => ({
  useNotifier: () => ({ notify: jest.fn() }),
}));

jest.mock('../services/apiClient', () => ({
  apiClient: {
    post: jest.fn(),
    get: jest.fn(),
    put: jest.fn(),
  },
}));

function DebateTestHarness() {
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

describe('Next-Gen Applied AI UI Modules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders SetupBlueprintGraph owned Gear Locker anchors and verified topology links', () => {
    render(
      <SetupBlueprintGraph
        criticSummary="Critic added CalDigit Dock"
        blueprint={{
          nodes: [
            { id: 'owned-1', label: 'MacBook Pro M3', role: 'laptop', source: 'locker', ecosystem: 'Apple', price: 0 },
            { id: 'n2', label: 'CalDigit TS4 Dock', role: 'accessory', source: 'loadout', ecosystem: 'Apple / Windows USB-C', price: 349 },
          ],
          edges: [
            {
              fromId: 'owned-1',
              fromLabel: 'MacBook Pro M3',
              toId: 'n2',
              toLabel: 'CalDigit TS4 Dock',
              linkLabel: 'High-Speed USB-C Data',
              status: 'verified',
            },
          ],
        }}
      />
    );

    expect(screen.getByText(/Interactive Hardware Blueprint Graph/i)).toBeInTheDocument();
    expect(screen.getByText(/YOUR GEAR LOCKER ANCHORS/i)).toBeInTheDocument();
    expect(screen.getAllByText(/CalDigit TS4 Dock/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/High-Speed USB-C Data/i)).toBeInTheDocument();
  });

  it('runs Desk Workspace Photo Audit and adds upgrade tier bundle to cart', async () => {
    const addToCart = jest.fn();
    apiClient.post.mockResolvedValueOnce({
      data: {
        detectedSetup: 'Single laptop coding desk without monitor stand',
        usedAi: true,
        scores: { ergonomics: 55, chargingPower: 70, audioFocus: 65, cableReadiness: 50 },
        bottlenecks: ['Screen sits too low for posture'],
        tiers: [
          {
            tierName: 'Essential Fix',
            tagline: 'Elevation & fast charging',
            reasoning: 'Relieves neck strain immediately.',
            totalPrice: 49,
            items: [{ id: 'acc-1', _id: 'acc-1', name: 'Rain Design mStand', price: 49, image: 'stand.jpg' }],
          },
        ],
      },
    });

    render(<WorkspaceAudit addToCart={addToCart} />);
    fireEvent.click(screen.getByRole('button', { name: /Try Sample Audit/i }));

    expect(await screen.findByText(/Single laptop coding desk without monitor stand/i)).toBeInTheDocument();
    expect(screen.getByText(/55\/100/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Essential Fix/i }));
    expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 'acc-1' }));
  });

  it('triggers Multi-Persona Expert Debate inside CompareModal', async () => {
    apiClient.post.mockImplementation(url => {
      if (url === 'ai/compare') {
        return Promise.resolve({
          data: {
            products: [
              { id: 'p1', _id: 'p1', name: 'MacBook Air M2', price: 1199, rating: 4.8, stock: 5 },
              { id: 'p2', _id: 'p2', name: 'Dell XPS 13', price: 999, rating: 4.5, stock: 8 },
            ],
            structured: {
              winnerProductId: 'p1',
              winnerReason: 'Battery endurance.',
              keyDifferences: [],
              useCaseVerdicts: [],
              valueVerdict: 'Strong value.',
            },
          },
        });
      }
      if (url === 'ai/compare/debate') {
        return Promise.resolve({
          data: {
            debate: {
              consensusProductId: 'p1',
              confidencePct: 91,
              winningTradeoff: 'MacBook Air M2 wins overall efficiency and battery.',
              turns: [
                { persona: 'Aria', roleTitle: 'Travel Minimalist', focusProductId: 'p1', argument: '18h battery wins.' },
                { persona: 'Marcus', roleTitle: 'Performance Engineer', focusProductId: 'p1', argument: 'Apple Silicon sustains silence.' },
                { persona: 'Dev', roleTitle: 'Value Accountant', focusProductId: 'p2', argument: '$200 cheaper upfront.' },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <CompareProvider>
        <DebateTestHarness />
      </CompareProvider>
    );

    fireEvent.click(screen.getByText('Pick 1'));
    fireEvent.click(screen.getByText('Pick 2'));
    fireEvent.click(screen.getByRole('button', { name: /AI Compare/i }));

    expect(await screen.findByRole('button', { name: /Run Expert Debate/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Run Expert Debate/i }));

    expect(await screen.findByText(/Multi-Persona Expert Debate/i)).toBeInTheDocument();
    expect(screen.getByText(/Consensus Confidence: 91%/i)).toBeInTheDocument();
    expect(screen.getByText(/Aria — Travel Minimalist/i)).toBeInTheDocument();
  });

  it('allows updating Buyer AI Memory Preferences in GearLocker', async () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <GearLockerProvider>
          <GearLocker />
        </GearLockerProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('Apple'));
    fireEvent.click(screen.getByRole('button', { name: /Save AI Memory/i }));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('axonAiProfile') || '{}');
      expect(saved.preferredEcosystems).toContain('Apple');
    });
  });
});
