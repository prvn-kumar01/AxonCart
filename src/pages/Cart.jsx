import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AlertTitle,
  Container,
  List,
  ListItem,
  ListItemText,
  ListItemAvatar,
  Avatar,
  Button,
  IconButton,
  Typography,
  Divider,
  Paper,
  Stack,
  Box,
  Chip,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import ShoppingBagIcon from '@mui/icons-material/ShoppingBag';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import { useNavigate } from 'react-router-dom';
import { useNotifier } from '../context/NotificationProvider';
import { useGearLocker } from '../context/GearLockerContext';
import { apiClient } from '../services/apiClient';

function Cart({ cart, setCart }) {
  const navigate = useNavigate();
  const { notify } = useNotifier();
  const { gearLocker } = useGearLocker();

  const [quote, setQuote] = useState(null);
  const [compatReport, setCompatReport] = useState(null);
  const [compatLoading, setCompatLoading] = useState(false);

  const removeFromCart = productId => {
    setCart(cart.filter(item => item.id !== productId));
    notify({ severity: 'info', message: 'Removed from cart.' });
  };

  const updateQuantity = (productId, delta) => {
    setCart(
      cart.map(item => {
        if (item.id !== productId) return item;
        const currentQty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
        const nextQty = Math.max(1, currentQty + delta);
        if (typeof item.stock === 'number' && nextQty > item.stock) {
          notify({ severity: 'info', message: `Only ${item.stock} available in stock.` });
          return item;
        }
        return { ...item, quantity: nextQty };
      })
    );
  };

  const addCompanionToCart = companion => {
    if (!companion) return;
    const canonicalId = companion._id || companion.id;
    const exists = cart.some(item => (item._id || item.id) === canonicalId);
    if (exists) return;
    setCart([...cart, { ...companion, id: canonicalId, _id: canonicalId, quantity: 1 }]);
    if (typeof apiClient.post === 'function') {
      apiClient
        .post('ai/telemetry', {
          conversionType: 'companion_upsell',
          productIds: [String(canonicalId)],
        })
        .catch(() => null);
    }
    notify({ severity: 'success', message: `${companion.name} added! Bundle discount unlocked.` });
  };

  const totalUnits = cart.reduce((count, item) => count + (Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1), 0);

  const calculateTotal = () =>
    cart.reduce((total, item) => {
      const price = typeof item.price === 'number' ? item.price : 0;
      const qty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
      return total + price * qty;
    }, 0);

  useEffect(() => {
    let active = true;
    const itemsPayload = cart
      .map(item => ({ productId: item._id || item.id, quantity: item.quantity || 1 }))
      .filter(item => item.productId && /^[a-f\d]{24}$/i.test(String(item.productId)));

    if (!itemsPayload.length || typeof apiClient.post !== 'function') {
      setQuote(null);
      return () => {
        active = false;
      };
    }

    apiClient
      .post('checkout/quote', { items: itemsPayload })
      .then(({ data }) => {
        if (active && typeof data?.subtotal === 'number') {
          setQuote(data);
        }
      })
      .catch(() => {
        if (active) setQuote(null);
      });

    return () => {
      active = false;
    };
  }, [cart]);

  const handleCheckCompatibility = useCallback(async () => {
    const productIds = cart.map(item => String(item._id || item.id)).filter(Boolean);
    if (!productIds.length && !gearLocker.length) return;
    setCompatLoading(true);
    try {
      const { data } = await apiClient.post('ai/compatibility', {
        productIds,
        ownedGear: gearLocker,
      });
      setCompatReport(data);
    } catch (err) {
      notify({ severity: 'error', message: err?.response?.data?.error || 'Could not run compatibility check right now.' });
    } finally {
      setCompatLoading(false);
    }
  }, [cart, gearLocker, notify]);

  const handleCheckout = () => {
    if (!cart.length) {
      notify({ severity: 'warning', message: 'Add items before checking out.' });
      return;
    }
    navigate('/checkout');
  };

  const rawSubtotal = calculateTotal();
  const discountAmount = quote?.discountAmount || 0;
  const displayTotal = typeof quote?.total === 'number' && quote.discountAmount > 0 ? quote.total : rawSubtotal;

  return (
    <Container maxWidth="lg" sx={{ pb: 8 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Typography variant="h4" sx={{ my: 2 }}>
          Shopping Cart
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="text" startIcon={<ArrowBackIcon />} onClick={() => navigate('/shop')}>
            Continue shopping
          </Button>
          <Chip icon={<ShoppingBagIcon />} label={`${totalUnits} items`} color="primary" variant="outlined" />
        </Stack>
      </Stack>

      {cart.length === 0 ? (
        <Paper elevation={0} sx={{ p: 4, textAlign: 'center', borderRadius: 4 }}>
          <Typography variant="h6" gutterBottom>
            Your cart is empty.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Start exploring our latest arrivals and exclusive bundles.
          </Typography>
          <Button variant="contained" onClick={() => navigate('/shop')}>
            Browse products
          </Button>
        </Paper>
      ) : (
        <Paper elevation={0} sx={{ p: { xs: 2, md: 4 }, borderRadius: 4 }}>
          <List>
            {cart.map(item => {
              const qty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
              const unitPrice = typeof item.price === 'number' ? item.price : null;
              return (
                <React.Fragment key={item.id}>
                  <ListItem
                    secondaryAction={
                      <Stack direction="row" spacing={1} alignItems="center">
                        <IconButton
                          size="small"
                          aria-label="decrease quantity"
                          onClick={() => updateQuantity(item.id, -1)}
                          disabled={qty <= 1}
                        >
                          <RemoveIcon fontSize="small" />
                        </IconButton>
                        <Typography variant="body2" sx={{ minWidth: 20, textAlign: 'center', fontWeight: 600 }}>
                          {qty}
                        </Typography>
                        <IconButton
                          size="small"
                          aria-label="increase quantity"
                          onClick={() => updateQuantity(item.id, 1)}
                          disabled={typeof item.stock === 'number' && qty >= item.stock}
                        >
                          <AddIcon fontSize="small" />
                        </IconButton>
                        <Button onClick={() => removeFromCart(item.id)} startIcon={<DeleteIcon />} color="error">
                          Remove
                        </Button>
                      </Stack>
                    }
                  >
                    <ListItemAvatar>
                      <Avatar src={item.image} alt={item.name} variant="rounded" />
                    </ListItemAvatar>
                    <ListItemText
                      primary={item.name}
                      secondary={
                        unitPrice !== null
                          ? `$${unitPrice.toFixed(2)}${qty > 1 ? ` × ${qty} = $${(unitPrice * qty).toFixed(2)}` : ''}`
                          : 'Price not available'
                      }
                    />
                  </ListItem>
                  <Divider variant="inset" component="li" />
                </React.Fragment>
              );
            })}
          </List>

          {quote?.eligibleForBundle && discountAmount > 0 && (
            <Alert severity="success" icon={<LocalOfferIcon />} sx={{ mt: 3, borderRadius: 3 }}>
              <AlertTitle>Setup Bundle Unlocked (-${discountAmount.toFixed(2)})</AlertTitle>
              Bundling {quote.distinctRolesCount} complementary hardware categories automatically applies an 8% margin-protected bundle discount at checkout.
            </Alert>
          )}

          {!quote?.eligibleForBundle && quote?.suggestedCompanion && (
            <Alert
              severity="info"
              icon={<AutoAwesomeIcon />}
              sx={{ mt: 3, borderRadius: 3 }}
              action={
                <Button size="small" variant="contained" onClick={() => addCompanionToCart(quote.suggestedCompanion)}>
                  Add & Save ${Number(quote.suggestedCompanion.projectedSavings || 0).toFixed(2)}
                </Button>
              }
            >
              <AlertTitle>Unlock 8% Setup Bundle Savings</AlertTitle>
              Pair your cart with <strong>{quote.suggestedCompanion.name}</strong> (${Number(quote.suggestedCompanion.price).toFixed(2)}) to unlock multi-device bundle savings.
            </Alert>
          )}

          <Box sx={{ mt: 3 }}>
            <Button variant="outlined" size="small" startIcon={<VerifiedUserIcon />} onClick={handleCheckCompatibility} disabled={compatLoading}>
              {compatLoading ? 'Checking Setup Compatibility…' : 'Check Setup & Gear Locker Compatibility'}
            </Button>

            {compatReport && (
              <Alert severity={compatReport.compatible && !compatReport.duplicates?.length ? 'success' : 'warning'} sx={{ mt: 2, borderRadius: 3 }}>
                <AlertTitle>{compatReport.advice?.summary || 'Compatibility Summary'}</AlertTitle>
                {(compatReport.warnings || []).map((w, idx) => (
                  <Typography key={`w-${idx}`} variant="body2">
                    • {w}
                  </Typography>
                ))}
                {(compatReport.duplicates || []).map((d, idx) => (
                  <Typography key={`d-${idx}`} variant="body2">
                    • {d}
                  </Typography>
                ))}
                {compatReport.compatible && !compatReport.duplicates?.length && (
                  <Typography variant="body2">No hardware conflicts or duplicate roles detected.</Typography>
                )}
              </Alert>
            )}
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 4, flexWrap: 'wrap', gap: 2 }}>
            <Box>
              {discountAmount > 0 && (
                <Typography variant="body2" color="success.main" fontWeight={600}>
                  Subtotal: ${rawSubtotal.toFixed(2)} • Bundle Savings: -${discountAmount.toFixed(2)}
                </Typography>
              )}
              <Typography variant="h6">Total: ${displayTotal.toFixed(2)}</Typography>
            </Box>
            <Stack direction="row" spacing={2}>
              <Button variant="outlined" onClick={() => navigate('/shop')}>
                Continue shopping
              </Button>
              <Button variant="contained" onClick={handleCheckout}>
                Proceed to Checkout
              </Button>
            </Stack>
          </Box>
        </Paper>
      )}
    </Container>
  );
}

export default Cart;
