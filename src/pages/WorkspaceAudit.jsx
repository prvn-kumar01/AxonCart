import React, { useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Grid,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { apiClient } from '../services/apiClient';
import { useNotifier } from '../context/NotificationProvider';

const SAMPLE_DESK_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image.'));
    reader.readAsDataURL(file);
  });
}

function ScoreMetric({ label, score }) {
  const val = Math.min(100, Math.max(0, Number(score || 0)));
  const color = val >= 75 ? 'success' : val >= 55 ? 'primary' : 'warning';
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack direction="row" justifyContent="space-between" sx={{ mb: 1 }}>
        <Typography variant="body2" fontWeight={600}>
          {label}
        </Typography>
        <Typography variant="body2" fontWeight={700} color={`${color}.main`}>
          {val}/100
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={val} color={color} sx={{ height: 8, borderRadius: 4 }} />
    </Paper>
  );
}

function WorkspaceAudit({ addToCart }) {
  const { notify } = useNotifier();
  const fileRef = useRef(null);
  const [prompt, setPrompt] = useState('Remote software developer coding & meetings setup');
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const runAudit = async imageDataUrl => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('ai/workspace-audit', {
        imageDataUrl,
        prompt: prompt.trim(),
      });
      setResult(data);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not audit uploaded workspace photo right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setPreviewUrl(dataUrl);
      await runAudit(dataUrl);
    } catch (err) {
      setError(err.message || 'Unable to process image.');
    }
  };

  const handleAddTierBundle = tier => {
    if (!addToCart || !Array.isArray(tier?.items)) return;
    tier.items.forEach(item => addToCart(item));
    if (typeof apiClient.post === 'function') {
      Promise.resolve(
        apiClient.post('ai/telemetry', {
          conversionType: 'workspace_audit_tier',
          productIds: tier.items.map(i => String(i._id || i.id)),
          query: tier.tierName,
        })
      ).catch(() => null);
    }
    notify({ severity: 'success', message: `Added ${tier.tierName} (${tier.items.length} items) to cart!` });
  };

  return (
    <Container maxWidth="lg" sx={{ pb: 8 }}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, md: 4 },
          borderRadius: 4,
          mb: 4,
          background: 'linear-gradient(120deg, rgba(17,24,39,0.05) 0%, rgba(40,116,240,0.12) 100%)',
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <AutoAwesomeIcon color="primary" />
          <Typography variant="h4" fontWeight={700}>
            AI Desk & Workspace Audit
          </Typography>
        </Stack>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          Upload a photo of your desk or workstation—Groq Vision scores ergonomics, power readiness, acoustics, and builds a 3-tier hardware upgrade plan from
          live stock.
        </Typography>

        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleFileChange} />

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            fullWidth
            label="Workspace Goal (Optional)"
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder="e.g. Clean single-cable MacBook desk with ergonomic monitor"
          />
          <Button variant="contained" startIcon={<PhotoCameraIcon />} onClick={() => fileRef.current?.click()} disabled={loading} sx={{ whiteSpace: 'nowrap' }}>
            Upload Desk Photo
          </Button>
          <Button
            variant="outlined"
            onClick={() => {
              setPreviewUrl('');
              runAudit(SAMPLE_DESK_IMAGE);
            }}
            disabled={loading}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Try Sample Audit
          </Button>
        </Stack>
      </Paper>

      {loading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, py: 5 }}>
          <CircularProgress size={26} />
          <Typography color="text.secondary">Auditing desk ergonomics, cables, power & inventory matches…</Typography>
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {result && !loading && (
        <Stack spacing={3}>
          <Paper sx={{ p: 3, borderRadius: 4 }}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="center">
              {previewUrl && <Avatar src={previewUrl} alt="Uploaded desk workspace" variant="rounded" sx={{ width: 160, height: 110 }} />}
              <Box sx={{ flex: 1 }}>
                <Chip
                  size="small"
                  color={result.usedAi ? 'primary' : 'default'}
                  label={result.usedAi ? 'Groq Vision Audit' : 'Heuristic Desk Audit'}
                  sx={{ mb: 1 }}
                />
                <Typography variant="h6" fontWeight={700}>
                  {result.detectedSetup}
                </Typography>
                <Stack spacing={0.5} sx={{ mt: 1 }}>
                  {(result.bottlenecks || []).map((issue, idx) => (
                    <Stack key={idx} direction="row" spacing={0.75} alignItems="center">
                      <WarningAmberIcon color="warning" fontSize="small" />
                      <Typography variant="body2" color="text.secondary">
                        {issue}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Stack>

            <Grid container spacing={2} sx={{ mt: 2 }}>
              <Grid item xs={12} sm={6} md={3}>
                <ScoreMetric label="Ergonomics" score={result.scores?.ergonomics} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <ScoreMetric label="Charging & Power" score={result.scores?.chargingPower} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <ScoreMetric label="Audio & Focus" score={result.scores?.audioFocus} />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <ScoreMetric label="Cable Readiness" score={result.scores?.cableReadiness} />
              </Grid>
            </Grid>
          </Paper>

          <Grid container spacing={3}>
            {(result.tiers || []).map(tier => (
              <Grid item xs={12} md={4} key={tier.tierName}>
                <Card variant="outlined" sx={{ height: '100%', display: 'flex', flexDirection: 'column', borderRadius: 4 }}>
                  <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Chip color="primary" size="small" label={tier.tierName} />
                      <Typography variant="subtitle1" fontWeight={700} color="primary">
                        ${Number(tier.totalPrice || 0).toFixed(2)}
                      </Typography>
                    </Stack>
                    <Typography variant="subtitle1" fontWeight={700}>
                      {tier.tagline}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {tier.reasoning}
                    </Typography>
                    <Stack spacing={1} sx={{ flex: 1 }}>
                      {(tier.items || []).map(item => (
                        <Paper key={item.id || item._id} variant="outlined" sx={{ p: 1, borderRadius: 2 }}>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Avatar src={item.image} alt={item.name} variant="rounded" sx={{ width: 36, height: 36 }} />
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography variant="caption" fontWeight={700} noWrap sx={{ display: 'block' }}>
                                {item.name}
                              </Typography>
                              <Typography variant="caption" color="primary">
                                ${Number(item.price || 0).toFixed(2)}
                              </Typography>
                            </Box>
                          </Stack>
                        </Paper>
                      ))}
                    </Stack>
                    {tier.items?.length > 0 && addToCart && (
                      <Button variant="contained" startIcon={<AddShoppingCartIcon />} onClick={() => handleAddTierBundle(tier)}>
                        Add {tier.tierName}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Stack>
      )}
    </Container>
  );
}

export default WorkspaceAudit;
