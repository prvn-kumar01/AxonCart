import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Rating,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import ForumIcon from '@mui/icons-material/Forum';
import { useCompare } from '../context/CompareContext';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';

const PRIORITIES = [
  { value: 'all', label: 'Balanced' },
  { value: 'gaming', label: 'Gaming' },
  { value: 'battery_travel', label: 'Battery & Travel' },
  { value: 'creator', label: 'Creator' },
  { value: 'value', label: 'Best Value' },
];

function CompareModal({ addToCart }) {
  const { compareItems, modalOpen, closeModal, removeFromCompare } = useCompare();
  const { user } = useAuth();
  const [priority, setPriority] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [debateLoading, setDebateLoading] = useState(false);
  const [debateData, setDebateData] = useState(null);

  const runComparison = useCallback(
    async selectedPriority => {
      if (compareItems.length < 2) return;
      setLoading(true);
      setError('');
      try {
        const { data } = await apiClient.post('ai/compare', {
          productIds: compareItems.map(p => String(p._id || p.id)),
          priority: selectedPriority,
        });
        setResult(data);
      } catch (err) {
        setError(err?.response?.data?.error || 'Unable to generate AI comparison right now.');
      } finally {
        setLoading(false);
      }
    },
    [compareItems]
  );

  const runExpertDebate = async () => {
    if (compareItems.length < 2 || debateLoading) return;
    setDebateLoading(true);
    try {
      const { data } = await apiClient.post('ai/compare/debate', {
        productIds: compareItems.map(p => String(p._id || p.id)),
        focus: PRIORITIES.find(p => p.value === priority)?.label || '',
        aiProfile: user?.aiProfile || null,
      });
      setDebateData(data?.debate || null);
    } catch (_err) {
      setDebateData(null);
    } finally {
      setDebateLoading(false);
    }
  };

  useEffect(() => {
    setDebateData(null);
    if (modalOpen && compareItems.length >= 2) {
      runComparison(priority);
    }
  }, [modalOpen, compareItems.length, priority, runComparison]);

  const displayedProducts = result?.products?.length ? result.products : compareItems;
  const structured = result?.structured || null;

  return (
    <Dialog open={modalOpen} onClose={closeModal} fullWidth maxWidth="lg">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <AutoAwesomeIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>
            AI Decision Matrix
          </Typography>
        </Stack>
        <IconButton onClick={closeModal} aria-label="Close comparison">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 3 }} spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mr: 1 }}>
              Optimize verdict for:
            </Typography>
            {PRIORITIES.map(opt => (
              <Chip
                key={opt.value}
                label={opt.label}
                color={priority === opt.value ? 'primary' : 'default'}
                variant={priority === opt.value ? 'filled' : 'outlined'}
                clickable
                onClick={() => setPriority(opt.value)}
              />
            ))}
          </Stack>
          <Button
            size="small"
            variant="outlined"
            color="secondary"
            startIcon={<ForumIcon fontSize="small" />}
            onClick={runExpertDebate}
            disabled={debateLoading || compareItems.length < 2}
          >
            {debateLoading ? 'Debating…' : 'Run Expert Debate'}
          </Button>
        </Stack>

        {debateData && (
          <Paper variant="outlined" sx={{ p: 2.5, mb: 3, borderRadius: 3, bgcolor: 'rgba(245, 0, 87, 0.04)', borderColor: 'secondary.light' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <ForumIcon color="secondary" fontSize="small" />
                <Typography variant="subtitle1" fontWeight={700}>
                  Multi-Persona Expert Debate
                </Typography>
              </Stack>
              <Chip size="small" color="secondary" label={`Consensus Confidence: ${debateData.confidencePct || 85}%`} />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
              {(debateData.turns || []).map((turn, idx) => {
                const pick = displayedProducts.find(p => String(p._id || p.id) === turn.focusProductId);
                return (
                  <Paper key={`${turn.persona}-${idx}`} variant="outlined" sx={{ p: 1.5, flex: 1, borderRadius: 2 }}>
                    <Typography variant="caption" color="secondary" fontWeight={700}>
                      {turn.persona} — {turn.roleTitle}
                    </Typography>
                    <Typography variant="subtitle2" fontWeight={700}>
                      Backs: {pick?.name || 'Candidate'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {turn.argument}
                    </Typography>
                  </Paper>
                );
              })}
            </Stack>
            <Alert severity="info">
              <strong>Consensus Verdict:</strong> {debateData.winningTradeoff}
            </Alert>
          </Paper>
        )}

        {loading ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 4, justifyContent: 'center' }}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary">
              Analyzing specs, ratings, and trade-offs with Groq…
            </Typography>
          </Box>
        ) : error ? (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        ) : (
          structured && (
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                mb: 3,
                borderRadius: 3,
                bgcolor: 'rgba(40, 116, 240, 0.06)',
                border: '1px solid rgba(40, 116, 240, 0.2)',
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <EmojiEventsIcon color="warning" />
                <Typography variant="subtitle1" fontWeight={700}>
                  Top Pick: {displayedProducts.find(p => String(p._id || p.id) === structured.winnerProductId)?.name || 'Recommended Option'}
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ mb: 1.5 }}>
                {structured.winnerReason}
              </Typography>
              <Divider sx={{ my: 1.5 }} />
              <Typography variant="body2" color="text.secondary">
                <strong>Value Verdict:</strong> {structured.valueVerdict}
              </Typography>

              {Array.isArray(structured.useCaseVerdicts) && structured.useCaseVerdicts.length > 0 && (
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mt: 2 }}>
                  {structured.useCaseVerdicts.map((v, idx) => {
                    const pick = displayedProducts.find(p => String(p._id || p.id) === v.bestProductId);
                    return (
                      <Paper key={idx} variant="outlined" sx={{ p: 1.5, flex: 1, borderRadius: 2 }}>
                        <Typography variant="caption" color="primary" fontWeight={700}>
                          {v.useCase}
                        </Typography>
                        <Typography variant="subtitle2" fontWeight={600}>
                          {pick?.name || 'Recommended'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {v.why}
                        </Typography>
                      </Paper>
                    );
                  })}
                </Stack>
              )}
            </Paper>
          )
        )}

        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, minWidth: 140 }}>Attribute</TableCell>
                {displayedProducts.map(p => {
                  const pid = String(p._id || p.id);
                  const isWinner = structured?.winnerProductId === pid;
                  return (
                    <TableCell key={pid} sx={{ minWidth: 200, verticalAlign: 'top' }}>
                      <Stack spacing={1}>
                        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                          <Avatar src={p.image} alt={p.name} variant="rounded" sx={{ width: 44, height: 44 }} />
                          {isWinner && <Chip size="small" color="success" label="Winner" />}
                          {compareItems.length > 2 && (
                            <IconButton size="small" onClick={() => removeFromCompare(pid)} aria-label={`Remove ${p.name}`}>
                              <CloseIcon fontSize="small" />
                            </IconButton>
                          )}
                        </Stack>
                        <Typography variant="subtitle2" fontWeight={700}>
                          {p.name}
                        </Typography>
                      </Stack>
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Price</TableCell>
                {displayedProducts.map(p => (
                  <TableCell key={p.id || p._id}>
                    <Typography variant="subtitle2" color="primary" fontWeight={700}>
                      ${Number(p.price || 0).toFixed(2)}
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Rating</TableCell>
                {displayedProducts.map(p => (
                  <TableCell key={p.id || p._id}>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Rating value={Number(p.rating || 0)} precision={0.5} readOnly size="small" />
                      <Typography variant="caption" color="text.secondary">
                        ({p.numReviews || 0})
                      </Typography>
                    </Stack>
                  </TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Ecosystem & Role</TableCell>
                {displayedProducts.map(p => (
                  <TableCell key={p.id || p._id}>
                    <Typography variant="caption">
                      {p.specs?.ecosystem || p.brand || 'Universal'} ({p.deviceRole || p.category})
                    </Typography>
                  </TableCell>
                ))}
              </TableRow>
              {(structured?.keyDifferences || []).map((diff, idx) => (
                <TableRow key={idx}>
                  <TableCell sx={{ fontWeight: 600 }}>{diff.aspect}</TableCell>
                  {displayedProducts.map(p => {
                    const pid = String(p._id || p.id);
                    return (
                      <TableCell key={pid}>
                        <Typography variant="body2">{diff.highlights?.[pid] || diff.summary}</Typography>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Action</TableCell>
                {displayedProducts.map(p => (
                  <TableCell key={p.id || p._id}>
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<AddShoppingCartIcon fontSize="small" />}
                      disabled={typeof p.stock === 'number' && p.stock <= 0}
                      onClick={() => {
                        addToCart?.(p);
                        if (typeof apiClient.post === 'function') {
                          Promise.resolve(
                            apiClient.post('ai/telemetry', {
                              conversionType: 'compare_cart',
                              productIds: [String(p._id || p.id)],
                            })
                          ).catch(() => null);
                        }
                      }}
                    >
                      Add to Cart
                    </Button>
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
    </Dialog>
  );
}

export default CompareModal;
