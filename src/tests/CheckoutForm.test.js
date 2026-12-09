import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CheckoutForm from '../components/CheckoutForm';

const mockNotify = jest.fn();
jest.mock('../context/NotificationProvider', () => ({
  useNotifier: () => ({
    notify: mockNotify,
  }),
}));

const mockConfirmPayment = jest.fn();
jest.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }) => <div data-testid="stripe-elements-wrapper">{children}</div>,
  PaymentElement: () => <div data-testid="stripe-payment-element">Mock Stripe Payment Element</div>,
  useStripe: () => ({ confirmPayment: mockConfirmPayment }),
  useElements: () => ({ mockedElements: true }),
}));

describe('<CheckoutForm />', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders demo card mode when Stripe is not configured', () => {
    render(<CheckoutForm onSubmit={jest.fn()} stripeEnabled={false} orderTotal={150} />);

    expect(screen.getByText(/Demo Payment Mode is active/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Card Number/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Place Order/i })).toBeInTheDocument();
  });

  it('validates customer info before initializing Stripe PaymentIntent', async () => {
    const onInitializePayment = jest.fn().mockResolvedValue({ clientSecret: 'pi_secret' });

    render(
      <CheckoutForm
        onSubmit={jest.fn()}
        stripeEnabled
        stripePromise={{}}
        clientSecret=""
        onInitializePayment={onInitializePayment}
        orderTotal={299.5}
      />
    );

    expect(screen.queryByLabelText(/Card Number/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Praveen Kumar' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'praveen@example.com' } });
    fireEvent.change(screen.getByLabelText(/Shipping Address/i), { target: { value: '221B Baker St' } });

    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment \(\$299\.50\)/i }));

    await waitFor(() => {
      expect(onInitializePayment).toHaveBeenCalledTimes(1);
    });
  });

  it('renders Stripe PaymentElement when clientSecret transitions in and confirms payment', async () => {
    const onSubmit = jest.fn().mockResolvedValue();
    const onInitializePayment = jest.fn().mockResolvedValue({ clientSecret: 'pi_live_987_secret_abc' });
    mockConfirmPayment.mockResolvedValue({
      paymentIntent: { id: 'pi_live_987', status: 'succeeded' },
    });

    const { rerender } = render(
      <CheckoutForm
        onSubmit={onSubmit}
        stripeEnabled
        stripePromise={{}}
        clientSecret=""
        onInitializePayment={onInitializePayment}
        orderTotal={299.5}
      />
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Praveen Kumar' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'praveen@example.com' } });
    fireEvent.change(screen.getByLabelText(/Shipping Address/i), { target: { value: '221B Baker St' } });

    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment \(\$299\.50\)/i }));
    await waitFor(() => expect(onInitializePayment).toHaveBeenCalledTimes(1));

    rerender(
      <CheckoutForm
        onSubmit={onSubmit}
        stripeEnabled
        stripePromise={{}}
        clientSecret="pi_live_987_secret_abc"
        onInitializePayment={onInitializePayment}
        orderTotal={299.5}
      />
    );

    expect(screen.getByTestId('stripe-payment-element')).toBeInTheDocument();
    expect(screen.getByLabelText(/Full Name/i)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Pay \$299\.50 & Place Order/i }));

    await waitFor(() => {
      expect(mockConfirmPayment).toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith({
        name: 'Praveen Kumar',
        email: 'praveen@example.com',
        shippingAddress: '221B Baker St',
        paymentIntentId: 'pi_live_987',
      });
    });
  });
});
