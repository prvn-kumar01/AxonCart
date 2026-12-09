import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Container,
  Divider,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import LoginIcon from '@mui/icons-material/Login';
import RefreshIcon from '@mui/icons-material/Refresh';
import StorefrontIcon from '@mui/icons-material/Storefront';
import SupportAgentIcon from '@mui/icons-material/SupportAgent';
import { apiClient, withRetry } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';

const PAYMENT_STATUS_META = {
  paid: { label: 'Paid', color: 'success' },
  demo_authorized: { label: 'Demo Paid', color: 'info' },
  pending: { label: 'Pending', color: 'warning' },
  failed: { label: 'Payment Failed', color: 'error' },
  refunded: { label: 'Refunded', color: 'default' },
};

function formatOrderDate(dateValue) {
  if (!dateValue) return 'N/A';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return 'N/A';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

function MyOrders() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, providerActive } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  const [activeSupportKey, setActiveSupportKey] = useState('');
  const [supportQuestion, setSupportQuestion] = useState('');
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportResults, setSupportResults] = useState({});

  const fetchOrders = useCallback(async () => {
    if (providerActive && authLoading) return;
    if (providerActive && !isAuthenticated) {
      setLoading(false);
      setOrders([]);
      return;
    }

    setLoading(true);
    setError('');
    setSessionExpired(false);

    try {
      const { data } = await withRetry(() => apiClient.get('orders/my-orders'));
      setOrders(Array.isArray(data?.orders) ? data.orders : []);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        setSessionExpired(true);
        setError('Sign in to view your purchase history and receipts.');
      } else {
        setError(err?.response?.data?.error || 'Unable to load your orders right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [providerActive, authLoading, isAuthenticated]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const loadDeviceSupport = async ({ orderNumber, email, productId, question = '' }) => {
    const key = `${orderNumber}-${productId}`;
    setSupportLoading(true);
    try {
      const { data } = await apiClient.post('ai/support-device', {
        orderNumber,
        email,
        productId,
        question,
      });
      setSupportResults(prev => ({ ...prev, [key]: data }));
    } catch (err) {
      setSupportResults(prev => ({
        ...prev,
        [key]: { error: err?.response?.data?.error || 'Could not load setup guidance right now.' },
      }));
    } finally {
      setSupportLoading(false);
    }
  };

  if ((providerActive && !authLoading && !isAuthenticated) || sessionExpired) {
    return (
      <Container maxWidth="md" sx={{ mt: 4, mb: 8 }}>
        <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, textAlign: 'center', borderRadius: 4 }}>
          <ReceiptLongIcon color="primary" sx={{ fontSize: 56, mb: 2 }} />
          <Typography variant="h4" fontWeight={700} gutterBottom>
            {sessionExpired ? 'Session Expired' : 'Sign in to view your orders'}
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
            {error || 'Access your full purchase history, payment receipts, and live shipment progress.'}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center">
            <Button variant="contained" startIcon={<LoginIcon />} onClick={() => navigate('/login')}>
              Sign In
            </Button>
            <Button variant="outlined" startIcon={<LocalShippingIcon />} onClick={() => navigate('/order-tracking')}>
              Track as Guest
            </Button>
          </Stack>
        </Paper>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ pb: 8 }}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, md: 4 },
          borderRadius: 4,
          mb: 4,
          background: 'linear-gradient(120deg, rgba(40,116,240,0.12) 0%, rgba(63,81,181,0.08) 100%)',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <ReceiptLongIcon color="primary" fontSize="large" />
            <Box>
              <Typography variant="h4" fontWeight={700}>
                My Orders & Ownership Hub
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Review past purchases, monitor deliveries, and access AI device setup & warranty support.
              </Typography>
            </Box>
          </Stack>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={fetchOrders} disabled={loading}>
            Refresh
          </Button>
        </Stack>
      </Paper>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={fetchOrders}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : orders.length === 0 ? (
        <Paper elevation={0} sx={{ p: { xs: 4, md: 6 }, textAlign: 'center', borderRadius: 4 }}>
          <StorefrontIcon color="primary" sx={{ fontSize: 52, mb: 2 }} />
          <Typography variant="h5" fontWeight={600} gutterBottom>
            No orders yet
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Once you complete a purchase, your order details and shipment updates will appear here.
          </Typography>
          <Button variant="contained" component={RouterLink} to="/shop">
            Browse Products
          </Button>
        </Paper>
      ) : (
        <Stack spacing={3}>
          {orders.map(order => {
            const paymentMeta = PAYMENT_STATUS_META[order.paymentStatus] || PAYMENT_STATUS_META.pending;
            const currentLabel = order.currentStatus?.label || 'Order placed';
            const eta = formatOrderDate(order.estimatedDelivery);

            return (
              <Paper key={order.orderNumber} elevation={0} sx={{ p: { xs: 2.5, md: 3.5 }, borderRadius: 4 }}>
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', md: 'center' }}
                  spacing={2}
                >
                  <Box>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="h6" fontWeight={700}>
                        Order {order.orderNumber}
                      </Typography>
                      <Chip size="small" color="primary" label={currentLabel} />
                      <Chip size="small" variant="outlined" color={paymentMeta.color} label={paymentMeta.label} />
                    </Stack>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                      Placed {formatOrderDate(order.createdAt)} • Est. Delivery {eta}
                    </Typography>
                  </Box>

                  <Stack direction="row" spacing={2} alignItems="center">
                    <Typography variant="h6" color="primary" fontWeight={700}>
                      ${Number(order.total || 0).toFixed(2)}
                    </Typography>
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<LocalShippingIcon />}
                      onClick={() => {
                        const params = new URLSearchParams({
                          orderNumber: order.orderNumber,
                          ...(order.email ? { email: order.email } : {}),
                        }).toString();
                        navigate(`/order-tracking?${params}`);
                      }}
                    >
                      Track
                    </Button>
                  </Stack>
                </Stack>

                <Divider sx={{ my: 2 }} />

                <List dense disablePadding>
                  {(order.items || []).map((item, idx) => {
                    const pid = item.productId || `idx-${idx}`;
                    const supportKey = `${order.orderNumber}-${pid}`;
                    const isOpen = activeSupportKey === supportKey;
                    const supportData = supportResults[supportKey];

                    return (
                      <Box key={supportKey} sx={{ mb: 1 }}>
                        <ListItem
                          disableGutters
                          sx={{ py: 0.5 }}
                          secondaryAction={
                            item.productId && (
                              <Button
                                size="small"
                                startIcon={<SupportAgentIcon fontSize="small" />}
                                onClick={() => {
                                  const nextOpen = isOpen ? '' : supportKey;
                                  setActiveSupportKey(nextOpen);
                                  if (nextOpen && !supportData) {
                                    loadDeviceSupport({
                                      orderNumber: order.orderNumber,
                                      email: order.email,
                                      productId: item.productId,
                                    });
                                  }
                                }}
                              >
                                {isOpen ? 'Hide Support' : 'Device Support'}
                              </Button>
                            )
                          }
                        >
                          <ListItemAvatar>
                            <Avatar src={item.image} alt={item.name} variant="rounded" />
                          </ListItemAvatar>
                          <ListItemText
                            primary={item.name}
                            secondary={`Qty ${item.quantity || 1} • $${(Number(item.price || 0) * (item.quantity || 1)).toFixed(2)}`}
                          />
                        </ListItem>

                        <Collapse in={isOpen} timeout="auto" unmountOnExit>
                          <Paper variant="outlined" sx={{ p: 2, mt: 1, mb: 1.5, borderRadius: 3, bgcolor: 'rgba(40,116,240,0.03)' }}>
                            {supportLoading && !supportData ? (
                              <Stack direction="row" spacing={1} alignItems="center">
                                <CircularProgress size={16} />
                                <Typography variant="caption">Generating setup guide…</Typography>
                              </Stack>
                            ) : supportData?.error ? (
                              <Alert severity="error">{supportData.error}</Alert>
                            ) : supportData ? (
                              <Stack spacing={1.25}>
                                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                                  <Chip
                                    size="small"
                                    color={supportData.returnEligible ? 'success' : 'default'}
                                    label={
                                      supportData.returnEligible
                                        ? `Within 30-Day Return Window (${supportData.daysSinceOrder}d ago)`
                                        : `Purchased ${supportData.daysSinceOrder} days ago`
                                    }
                                  />
                                </Stack>
                                <Typography variant="body2">{supportData.support?.answer}</Typography>
                                {(supportData.support?.quickStartSteps || []).length > 0 && (
                                  <Box>
                                    <Typography variant="caption" fontWeight={700}>
                                      Quick-Start Checklist:
                                    </Typography>
                                    {supportData.support.quickStartSteps.map((step, sIdx) => (
                                      <Typography key={sIdx} variant="caption" sx={{ display: 'block', ml: 1 }}>
                                        {sIdx + 1}. {step}
                                      </Typography>
                                    ))}
                                  </Box>
                                )}
                                <Stack direction="row" spacing={1}>
                                  <TextField
                                    size="small"
                                    fullWidth
                                    placeholder={`Ask setup/troubleshooting question about ${item.name}...`}
                                    value={supportQuestion}
                                    onChange={e => setSupportQuestion(e.target.value)}
                                  />
                                  <Button
                                    size="small"
                                    variant="contained"
                                    disabled={supportLoading || !supportQuestion.trim()}
                                    onClick={() => {
                                      loadDeviceSupport({
                                        orderNumber: order.orderNumber,
                                        email: order.email,
                                        productId: item.productId,
                                        question: supportQuestion,
                                      });
                                      setSupportQuestion('');
                                    }}
                                  >
                                    Ask
                                  </Button>
                                </Stack>
                              </Stack>
                            ) : null}
                          </Paper>
                        </Collapse>
                      </Box>
                    );
                  })}
                </List>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Container>
  );
}

export default MyOrders;
