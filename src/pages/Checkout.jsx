import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import CheckoutForm from '../components/CheckoutForm';
import {
  Alert,
  Typography,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Divider,
  Box,
  IconButton,
  Collapse,
  List,
  ListItem,
  ListItemAvatar,
  Avatar,
  ListItemText,
  Checkbox,
  Tooltip,
} from '@mui/material';
import ShoppingCartCheckoutIcon from '@mui/icons-material/ShoppingCartCheckout';
import LockIcon from '@mui/icons-material/Lock';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ShoppingBagIcon from '@mui/icons-material/ShoppingBag';
import { useNotifier } from '../context/NotificationProvider';
import { apiClient, withRetry } from '../services/apiClient';
import { getEnv } from '../utils/env';

function createIdempotencyKey() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `nexus-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function Checkout({ cartItems = [], onOrderComplete }) {
  const navigate = useNavigate();
  const [orderCreated, setOrderCreated] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const { notify } = useNotifier();

  const [paymentConfig, setPaymentConfig] = useState({
    stripeEnabled: false,
    publishableKey: getEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'REACT_APP_STRIPE_PUBLISHABLE_KEY') || '',
    loaded: false,
  });
  const [paymentSession, setPaymentSession] = useState({
    clientSecret: '',
    paymentIntentId: '',
    initializing: false,
  });
  const idempotencyKeyRef = useRef(createIdempotencyKey());

  const [quote, setQuote] = useState(null);

  const [showCartSummary, setShowCartSummary] = useState(false);
  const [selectedItems, setSelectedItems] = useState(() => {
    const defaults = cartItems.map(item => item._id || item.id).filter(Boolean);
    return new Set(defaults);
  });

  useEffect(() => {
    let active = true;
    const loadPaymentConfig = async () => {
      if (typeof apiClient.get !== 'function') {
        if (active) setPaymentConfig(prev => ({ ...prev, loaded: true }));
        return;
      }
      try {
        const { data } = await apiClient.get('checkout/config');
        if (!active) return;
        setPaymentConfig({
          stripeEnabled: Boolean(data?.stripeEnabled),
          publishableKey: data?.publishableKey || getEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'REACT_APP_STRIPE_PUBLISHABLE_KEY') || '',
          loaded: true,
        });
      } catch (_err) {
        if (active) {
          setPaymentConfig(prev => ({ ...prev, loaded: true }));
        }
      }
    };
    loadPaymentConfig();
    return () => {
      active = false;
    };
  }, []);

  const useStripeElements = paymentConfig.stripeEnabled && Boolean(paymentConfig.publishableKey);
  const stripeConfigurationIncomplete = paymentConfig.stripeEnabled && !paymentConfig.publishableKey;

  const stripePromise = useMemo(
    () => (useStripeElements ? loadStripe(paymentConfig.publishableKey) : null),
    [useStripeElements, paymentConfig.publishableKey]
  );

  const itemsToPurchase = useMemo(
    () =>
      cartItems.filter(item => {
        const id = item._id || item.id;
        return id && selectedItems.has(id);
      }),
    [cartItems, selectedItems]
  );

  const normalizedPayloadItems = useMemo(
    () =>
      itemsToPurchase
        .map(item => ({
          productId: item._id || item.id,
          quantity: item.quantity || 1,
        }))
        .filter(item => item.productId),
    [itemsToPurchase]
  );

  useEffect(() => {
    let active = true;
    const quoteItems = normalizedPayloadItems.filter(i => /^[a-f\d]{24}$/i.test(String(i.productId)));
    if (!quoteItems.length || typeof apiClient.post !== 'function') {
      setQuote(null);
      return () => {
        active = false;
      };
    }

    apiClient
      .post('checkout/quote', { items: quoteItems })
      .then(({ data }) => {
        if (active && typeof data?.subtotal === 'number' && typeof data?.total === 'number') {
          setQuote(data);
        }
      })
      .catch(() => {
        if (active) setQuote(null);
      });

    return () => {
      active = false;
    };
  }, [normalizedPayloadItems]);

  const resetPaymentSession = useCallback(() => {
    idempotencyKeyRef.current = createIdempotencyKey();
    setPaymentSession({
      clientSecret: '',
      paymentIntentId: '',
      initializing: false,
    });
  }, []);

  const initializeStripePayment = useCallback(async () => {
    if (!normalizedPayloadItems.length) {
      notify({ severity: 'warning', message: 'Select at least one item before checking out.' });
      return null;
    }

    setPaymentSession(prev => ({ ...prev, initializing: true }));
    setErrorMessage('');

    try {
      const { data } = await apiClient.post(
        'checkout/create-payment-intent',
        { items: normalizedPayloadItems, idempotencyKey: idempotencyKeyRef.current },
        { headers: { 'Idempotency-Key': idempotencyKeyRef.current } }
      );
      setPaymentSession({
        clientSecret: data.clientSecret,
        paymentIntentId: data.paymentIntentId,
        initializing: false,
      });
      return data;
    } catch (error) {
      const message = error?.response?.data?.error || 'Unable to initialize Stripe checkout right now.';
      setPaymentSession(prev => ({ ...prev, initializing: false }));
      setErrorMessage(message);
      notify({ severity: 'error', message });
      return null;
    }
  }, [normalizedPayloadItems, notify]);

  const handleSubmit = async formData => {
    if (!selectedItems.size) {
      notify({ severity: 'warning', message: 'Select at least one item before checking out.' });
      return;
    }

    if (!normalizedPayloadItems.length) {
      notify({ severity: 'warning', message: 'Selected items are unavailable. Please refresh your cart.' });
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      const orderPayload = {
        ...formData,
        idempotencyKey: formData.idempotencyKey || idempotencyKeyRef.current,
        items: normalizedPayloadItems,
      };

      const { data } = await withRetry(() =>
        apiClient.post('checkout/create-order', orderPayload, {
          headers: { 'Idempotency-Key': orderPayload.idempotencyKey },
        })
      );

      const normalizedEmail = formData.email?.trim() || '';

      setLoading(false);
      setOrderCreated(true);
      onOrderComplete?.();

      if (data?.orderNumber) {
        try {
          localStorage.setItem('nexusLastOrder', JSON.stringify({ orderNumber: data.orderNumber, email: normalizedEmail }));
        } catch (storageError) {
          console.warn('Unable to persist last order reference', storageError);
        }
      }

      notify({ severity: 'success', message: 'Order placed successfully! Redirecting…' });

      navigate('/order-success', {
        state: {
          orderNumber: data?.orderNumber,
          email: normalizedEmail,
          estimatedDelivery: data?.estimatedDelivery,
          items: data?.items,
          subtotal: data?.subtotal,
          discountAmount: data?.discountAmount,
          appliedPromo: data?.appliedPromo,
          total: data?.total,
        },
      });
    } catch (error) {
      console.error('Error creating order:', error);
      setLoading(false);
      const message = error?.response?.data?.error || 'Something went wrong while placing your order.';
      setErrorMessage(message);
      notify({ severity: 'error', message });
    }
  };

  const subtotal = itemsToPurchase.reduce((sum, item) => sum + (item.price || 0) * (item.quantity || 1), 0);
  const discountAmount = quote?.discountAmount || 0;
  const total = typeof quote?.total === 'number' && discountAmount > 0 ? quote.total : subtotal;
  const allSelected = cartItems.length > 0 && cartItems.every(item => selectedItems.has(item._id || item.id));

  const toggleItem = id => {
    if (!id) return;
    resetPaymentSession();
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = () => {
    resetPaymentSession();
    setSelectedItems(prev => {
      if (prev.size === cartItems.length) {
        return new Set();
      }
      return new Set(cartItems.map(item => item._id || item.id).filter(Boolean));
    });
  };

  return (
    <Container maxWidth="md" sx={{ pb: 10 }}>
      <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, borderRadius: 4 }}>
        <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 3 }}>
          <ShoppingCartCheckoutIcon color="primary" fontSize="large" />
          <Box>
            <Typography variant="h4" gutterBottom>
              Checkout
            </Typography>
            <Typography variant="body2" color="text.secondary">
              You have {itemsToPurchase.length} item{itemsToPurchase.length !== 1 ? 's' : ''} selected.
              {discountAmount > 0 ? ` Bundle Discount -$${discountAmount.toFixed(2)} applied.` : ''} Total due ${total.toFixed(2)}.
            </Typography>
          </Box>
        </Stack>

        <Divider sx={{ mb: 3 }} />

        {cartItems.length > 0 && (
          <Paper elevation={0} sx={{ mb: 4, borderRadius: 3, background: 'rgba(40,116,240,0.06)', p: 2 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <ShoppingBagIcon color="primary" />
              <Typography variant="subtitle1" fontWeight={600}>
                Selected items ({itemsToPurchase.length}/{cartItems.length})
              </Typography>
              <Tooltip title={allSelected ? 'Deselect all items' : 'Select all items'}>
                <Checkbox
                  color="primary"
                  checked={allSelected}
                  indeterminate={selectedItems.size > 0 && !allSelected}
                  onChange={toggleAll}
                  sx={{ ml: 'auto' }}
                />
              </Tooltip>
              <IconButton size="small" onClick={() => setShowCartSummary(prev => !prev)}>
                <ExpandMoreIcon
                  sx={{
                    transform: showCartSummary ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.2s ease',
                  }}
                />
              </IconButton>
            </Stack>
            <Collapse in={showCartSummary} timeout="auto" unmountOnExit>
              <List dense>
                {cartItems.map(item => {
                  const id = item._id || item.id;
                  if (!id) return null;
                  const checked = selectedItems.has(id);
                  return (
                    <ListItem key={id} secondaryAction={<Checkbox edge="end" color="primary" checked={checked} onChange={() => toggleItem(id)} />}>
                      <ListItemAvatar>
                        <Avatar src={item.image} alt={item.name} variant="rounded" />
                      </ListItemAvatar>
                      <ListItemText
                        primary={item.name}
                        secondary={`Qty ${item.quantity || 1} • $${((item.price || 0) * (item.quantity || 1)).toFixed(2)}`}
                      />
                    </ListItem>
                  );
                })}
                {selectedItems.size === 0 && (
                  <ListItem>
                    <ListItemText primary="No items selected. Choose at least one item to proceed." />
                  </ListItem>
                )}
              </List>
            </Collapse>
          </Paper>
        )}

        {stripeConfigurationIncomplete && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            Stripe server payments are enabled, but the publishable key is missing. Set <code>STRIPE_PUBLISHABLE_KEY</code> or{' '}
            <code>REACT_APP_STRIPE_PUBLISHABLE_KEY</code> to render Stripe Elements.
          </Alert>
        )}

        {orderCreated ? (
          <Typography variant="h5" gutterBottom>
            Thank you for your order! You will be redirected shortly.
          </Typography>
        ) : (
          <>
            {loading && <CircularProgress sx={{ mb: 3 }} />}
            {errorMessage && (
              <Typography color="error" sx={{ display: 'none' }}>
                {errorMessage}
              </Typography>
            )}
            <CheckoutForm
              onSubmit={handleSubmit}
              submitting={loading}
              stripeEnabled={useStripeElements}
              stripeBlocked={stripeConfigurationIncomplete}
              stripePromise={stripePromise}
              clientSecret={paymentSession.clientSecret}
              initializingPayment={paymentSession.initializing}
              onInitializePayment={initializeStripePayment}
              onResetPayment={resetPaymentSession}
              orderTotal={total}
            />
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 2, color: 'text.secondary' }}>
              <LockIcon fontSize="small" />
              <Typography variant="caption">Payments processed securely. We never store your card details.</Typography>
            </Stack>
          </>
        )}
      </Paper>
    </Container>
  );
}

export default Checkout;
