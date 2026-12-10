import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ScienceIcon from '@mui/icons-material/Science';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifier } from '../context/NotificationProvider';
import { apiClient } from '../services/apiClient';

const EMPTY_FORM = {
  name: '',
  description: '',
  price: '',
  category: 'electronics',
  brand: '',
  stock: '10',
  image: '',
};

function AdminDashboard() {
  const navigate = useNavigate();
  const { isAuthenticated, isAdmin, loading: authLoading } = useAuth();
  const { notify } = useNotifier();

  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [inventoryList, setInventoryList] = useState([]);
  const [ordersList, setOrdersList] = useState([]);
  const [error, setError] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [savingProduct, setSavingProduct] = useState(false);
  const [seoPreview, setSeoPreview] = useState('');
  const [seoLoading, setSeoLoading] = useState(false);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalReport, setEvalReport] = useState(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, productsRes, ordersRes] = await Promise.all([
        apiClient.get('admin/overview'),
        apiClient.get('products', { params: { page: 1, limit: 30, sort: 'newest' } }),
        apiClient.get('orders', { params: { page: 1, limit: 25 } }),
      ]);
      setOverview(overviewRes.data);
      const list = Array.isArray(productsRes.data) ? productsRes.data : productsRes.data?.products || [];
      setInventoryList(list);
      setOrdersList(ordersRes.data?.orders || overviewRes.data?.orders?.recentOrders || []);
    } catch (err) {
      setError(err?.response?.data?.error || err?.response?.data?.msg || 'Failed to load admin console data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isAuthenticated && isAdmin) {
      loadAdminData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAuthenticated, isAdmin, loadAdminData]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSeoPreview('');
    setDialogOpen(true);
  };

  const openEditModal = product => {
    setEditingId(product._id || product.id);
    setForm({
      name: product.name || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      category: product.category || 'electronics',
      brand: product.brand || '',
      stock: String(product.stock ?? 0),
      image: product.image || '',
    });
    setSeoPreview('');
    setDialogOpen(true);
  };

  const handlePreviewSeo = async () => {
    if (!form.name.trim() || !form.description.trim()) {
      notify({ severity: 'warning', message: 'Enter product name and description first.' });
      return;
    }
    setSeoLoading(true);
    try {
      const { data } = await apiClient.post('admin/seo-preview', {
        name: form.name,
        description: form.description,
        category: form.category,
      });
      setSeoPreview(data?.seoBlurb || '');
    } catch (_err) {
      notify({ severity: 'error', message: 'Unable to generate SEO blurb right now.' });
    } finally {
      setSeoLoading(false);
    }
  };

  const handleSaveProduct = async e => {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        stock: Number(form.stock),
      };
      if (editingId) {
        await apiClient.put(`products/${editingId}`, payload);
        notify({ severity: 'success', message: 'Product updated cleanly.' });
      } else {
        await apiClient.post('products', payload);
        notify({ severity: 'success', message: 'Product created.' });
      }
      setDialogOpen(false);
      await loadAdminData();
    } catch (err) {
      notify({ severity: 'error', message: err?.response?.data?.error || 'Could not save product.' });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async productId => {
    try {
      await apiClient.delete(`products/${productId}`);
      notify({ severity: 'info', message: 'Product deleted.' });
      await loadAdminData();
    } catch (err) {
      notify({ severity: 'error', message: err?.response?.data?.error || 'Delete failed.' });
    }
  };

  const handleAdvanceOrder = async orderNumber => {
    try {
      await apiClient.patch(`orders/${encodeURIComponent(orderNumber)}/status`, {});
      notify({ severity: 'success', message: `Advanced status for ${orderNumber}` });
      await loadAdminData();
    } catch (err) {
      notify({ severity: 'info', message: err?.response?.data?.error || 'Order already at final fulfillment stage.' });
    }
  };

  const handleRunEval = async (mode = 'offline') => {
    setEvalRunning(true);
    try {
      const { data } = await apiClient.post('admin/run-eval', { mode });
      setEvalReport(data);
      notify({
        severity: data?.passed ? 'success' : 'warning',
        message: data?.passed ? 'AI Grounding Benchmark passed all invariants!' : 'Eval detected invariant warnings.',
      });
      await loadAdminData();
    } catch (err) {
      notify({ severity: 'error', message: err?.response?.data?.error || 'Could not run AI eval benchmark.' });
    } finally {
      setEvalRunning(false);
    }
  };

  if (authLoading || loading) {
    return (
      <Container maxWidth="lg" sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 4 }}>
          <AdminPanelSettingsIcon color="primary" sx={{ fontSize: 52, mb: 1.5 }} />
          <Typography variant="h5" fontWeight={700} gutterBottom>
            Admin Access Required
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Sign in with an administrator account to manage inventory, fulfill orders, and review AI telemetry insights.
          </Typography>
          <Stack direction="row" spacing={2} justifyContent="center">
            <Button variant="contained" onClick={() => navigate('/login')}>
              Sign In
            </Button>
            <Button variant="outlined" onClick={() => navigate('/')}>
              Return Home
            </Button>
          </Stack>
        </Paper>
      </Container>
    );
  }

  const invStats = overview?.inventory || {};
  const ordStats = overview?.orders || {};
  const aiStats = overview?.aiInsights || {};

  return (
    <Container maxWidth="xl" sx={{ py: 3 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>
            Admin Operations & AI Insights
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage catalog inventory, advance order fulfillment, and monitor Groq AI conversion & search telemetry.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateModal}>
          Add Product
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="caption" color="text.secondary">
              TOTAL CATALOG SKUS
            </Typography>
            <Typography variant="h4" fontWeight={700}>
              {invStats.totalProducts ?? inventoryList.length}
            </Typography>
            <Typography variant="caption" color={invStats.lowStockCount ? 'warning.main' : 'text.secondary'}>
              {invStats.lowStockCount || 0} low stock ({invStats.outOfStockCount || 0} out)
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="caption" color="text.secondary">
              ORDERS & REVENUE
            </Typography>
            <Typography variant="h4" fontWeight={700}>
              ${Number(ordStats.revenue || 0).toFixed(0)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {ordStats.totalOrders ?? ordersList.length} total orders placed
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="caption" color="text.secondary">
              AI REQUESTS & LATENCY
            </Typography>
            <Typography variant="h4" fontWeight={700}>
              {aiStats.avgLatencyMs || 0}ms
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {aiStats.totalAiRequests || 0} turns • p95 {aiStats.p95LatencyMs || 0}ms • {aiStats.fallbackRatePct || 0}% fallback
            </Typography>
            <Typography variant="caption" color="success.main" sx={{ display: 'block', mt: 0.25 }}>
              Cache {aiStats.cacheHitRatePct || 0}% ({aiStats.llmCallsSaved || 0} saved) • Fast model {aiStats.smallModelPct || 0}%
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="caption" color="text.secondary">
              AI CONVERSIONS
            </Typography>
            <Typography variant="h4" fontWeight={700}>
              {(aiStats.conversions || []).reduce((sum, c) => sum + c.count, 0)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Bundle, compare & concierge add-to-carts
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ borderRadius: 3 }}>
        <Tabs value={tab} onChange={(_e, next) => setTab(next)} sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
          <Tab label="Inventory" />
          <Tab label="Orders" />
          <Tab label="AI Insights" />
        </Tabs>

        {tab === 0 && (
          <TableContainer sx={{ p: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Product</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Brand</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell align="right">Stock</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {inventoryList.map(item => {
                  const id = item._id || item.id;
                  const lowStock = Number(item.stock ?? 0) <= 5;
                  return (
                    <TableRow key={id} sx={{ bgcolor: lowStock ? 'rgba(245, 158, 11, 0.06)' : 'inherit' }}>
                      <TableCell sx={{ fontWeight: 600 }}>{item.name}</TableCell>
                      <TableCell>{item.category}</TableCell>
                      <TableCell>{item.brand || '—'}</TableCell>
                      <TableCell align="right">${Number(item.price || 0).toFixed(2)}</TableCell>
                      <TableCell align="right">
                        <Chip
                          size="small"
                          icon={lowStock ? <WarningAmberIcon fontSize="small" /> : undefined}
                          color={Number(item.stock) <= 0 ? 'error' : lowStock ? 'warning' : 'success'}
                          label={item.stock}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <IconButton size="small" aria-label={`Edit ${item.name}`} onClick={() => openEditModal(item)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" aria-label={`Delete ${item.name}`} onClick={() => handleDeleteProduct(id)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {tab === 1 && (
          <TableContainer sx={{ p: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Order #</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell align="right">Total</TableCell>
                  <TableCell>Payment</TableCell>
                  <TableCell>Fulfillment</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {ordersList.map(order => (
                  <TableRow key={order.orderNumber}>
                    <TableCell sx={{ fontWeight: 600 }}>{order.orderNumber}</TableCell>
                    <TableCell>{order.email || order.name}</TableCell>
                    <TableCell align="right">${Number(order.total || 0).toFixed(2)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={order.paymentStatus} color={order.paymentStatus === 'paid' ? 'success' : 'default'} />
                    </TableCell>
                    <TableCell>{order.currentStatus?.label || order.currentStatus?.code || 'Order placed'}</TableCell>
                    <TableCell align="right">
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<LocalShippingIcon fontSize="small" />}
                        onClick={() => handleAdvanceOrder(order.orderNumber)}
                      >
                        Advance Stage
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {tab === 2 && (
          <Box sx={{ p: 3 }}>
            <Grid container spacing={3}>
              <Grid item xs={12} md={4}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  Top Search Queries
                </Typography>
                {(aiStats.topSearchQueries || []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    No search queries recorded yet.
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {aiStats.topSearchQueries.map(q => (
                      <Stack key={q.query} direction="row" justifyContent="space-between">
                        <Typography variant="body2">{q.query}</Typography>
                        <Chip size="small" label={`${q.count} hits`} />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Grid>

              <Grid item xs={12} md={4}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  Zero-Result Searches
                </Typography>
                {(aiStats.zeroResultQueries || []).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Zero empty searches captured yet.
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {aiStats.zeroResultQueries.map(q => (
                      <Stack key={q.query} direction="row" justifyContent="space-between">
                        <Typography variant="body2">{q.query}</Typography>
                        <Chip size="small" color="warning" label={q.count} />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Grid>

              <Grid item xs={12} md={4}>
                <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                  Feature Breakdown & Conversions
                </Typography>
                <Stack spacing={1}>
                  {(aiStats.featureBreakdown || []).map(f => (
                    <Stack key={f.feature} direction="row" justifyContent="space-between">
                      <Typography variant="body2">{f.feature}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {f.count} calls • {f.avgLatencyMs}ms avg
                      </Typography>
                    </Stack>
                  ))}
                  {(aiStats.conversions || []).map(c => (
                    <Stack key={c.type} direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="success.main">
                        Conversion: {c.type}
                      </Typography>
                      <Chip size="small" color="success" label={c.count} />
                    </Stack>
                  ))}
                </Stack>
              </Grid>
            </Grid>

            <Paper variant="outlined" sx={{ mt: 3, p: 2.5, borderRadius: 3 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} sx={{ mb: 2 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <ScienceIcon color="primary" />
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      AI Grounding & Hallucination Control Tower
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Verifies zero hallucinated product IDs, budget adherence, Critic Blueprint wiring, and Debate grounding.
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="outlined" disabled={evalRunning} onClick={() => handleRunEval('offline')}>
                    {evalRunning ? 'Running…' : 'Run Deterministic Eval'}
                  </Button>
                  <Button size="small" variant="contained" disabled={evalRunning} onClick={() => handleRunEval('live')}>
                    {evalRunning ? 'Running…' : 'Run Live Groq Eval'}
                  </Button>
                </Stack>
              </Stack>

              {evalReport && (
                <Alert severity={evalReport.passed ? 'success' : 'warning'} sx={{ mb: 2 }}>
                  Zero-Hallucination: <strong>{evalReport.metrics?.zeroHallucinationRatePct ?? 100}%</strong> • Budget Compliance:{' '}
                  <strong>{evalReport.metrics?.budgetCompliancePct ?? 100}%</strong> • Critic Nodes:{' '}
                  <strong>{evalReport.metrics?.criticBlueprintNodes ?? 0}</strong> • Debate Turns: <strong>{evalReport.metrics?.debateTurns ?? 0}</strong> (
                  {evalReport.latencyMs}ms)
                </Alert>
              )}

              {(aiStats.evalRuns || []).length > 0 && (
                <Stack spacing={0.75}>
                  {aiStats.evalRuns.map((ev, idx) => (
                    <Stack key={idx} direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="caption">{ev.query}</Typography>
                      <Chip size="small" color={ev.passed ? 'success' : 'error'} label={`${ev.passed ? 'PASS' : 'FAIL'} • ${ev.latencyMs}ms`} />
                    </Stack>
                  ))}
                </Stack>
              )}
            </Paper>
          </Box>
        )}
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <form onSubmit={handleSaveProduct}>
          <DialogTitle>{editingId ? 'Edit Product' : 'Create Product'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField label="Product Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required fullWidth />
              <TextField
                label="Description"
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                multiline
                rows={3}
                required
                fullWidth
              />
              <Stack direction="row" spacing={1} alignItems="center">
                <Button size="small" variant="outlined" startIcon={<AutoAwesomeIcon />} onClick={handlePreviewSeo} disabled={seoLoading}>
                  {seoLoading ? 'Generating SEO…' : 'Preview AI SEO Blurb'}
                </Button>
              </Stack>
              {seoPreview && (
                <Alert severity="info" icon={<AutoAwesomeIcon />}>
                  {seoPreview}
                </Alert>
              )}
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <TextField
                    label="Price ($)"
                    type="number"
                    inputProps={{ step: '0.01', min: '0' }}
                    value={form.price}
                    onChange={e => setForm({ ...form, price: e.target.value })}
                    required
                    fullWidth
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    label="Stock"
                    type="number"
                    inputProps={{ min: '0' }}
                    value={form.stock}
                    onChange={e => setForm({ ...form, stock: e.target.value })}
                    required
                    fullWidth
                  />
                </Grid>
              </Grid>
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <TextField label="Category" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} required fullWidth />
                </Grid>
                <Grid item xs={6}>
                  <TextField label="Brand" value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })} fullWidth />
                </Grid>
              </Grid>
              <TextField label="Image URL" value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} required fullWidth />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={savingProduct}>
              {savingProduct ? 'Saving…' : 'Save Product'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Container>
  );
}

export default AdminDashboard;
