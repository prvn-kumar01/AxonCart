import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AiShoppingAssistant from '../components/AiShoppingAssistant';
import { apiClient } from '../services/apiClient';

jest.mock('../services/apiClient', () => ({
  apiClient: {
    post: jest.fn(),
  },
}));

describe('<AiShoppingAssistant />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens drawer, submits query, and renders returned product cards with Add to Cart', async () => {
    const addToCart = jest.fn();
    apiClient.post.mockResolvedValueOnce({
      data: {
        reply: 'Top pick: Sony WH-1000XM5 Headphones ($399.00).',
        products: [
          {
            id: 'prod-1',
            _id: 'prod-1',
            name: 'Sony WH-1000XM5 Headphones',
            price: 399,
            stock: 10,
            image: 'sony.jpg',
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <AiShoppingAssistant addToCart={addToCart} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /open ai shopping assistant/i }));
    expect(screen.getByText(/AxonCart AI Concierge/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Noise cancelling headphones'));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith('ai/chat', expect.objectContaining({ message: 'Noise cancelling headphones' }));
    });

    expect(await screen.findByText('Sony WH-1000XM5 Headphones')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));
    expect(addToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 'prod-1' }));
  });
});
