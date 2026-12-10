import React, { useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Grid,
  LinearProgress,
  Paper,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import DevicesOtherIcon from '@mui/icons-material/DevicesOther';
import { Link as RouterLink } from 'react-router-dom';
import { API_BASE_URL, apiClient } from '../services/apiClient';
import { useGearLocker } from '../context/GearLockerContext';
import { useNotifier } from '../context/NotificationProvider';
import { useAuth } from '../context/AuthContext';
import SetupBlueprintGraph from './SetupBlueprintGraph';

const MISSION_PRESETS = [
  { label: 'Remote Engineer Desk ($1800)', mission: 'Remote software engineering and travel workstation', budget: 1800 },
  { label: 'Content Creator Travel Kit ($2500)', mission: 'Content creator camera + portable laptop + noise cancelling audio', budget: 2500 },
  { label: 'Student Study Setup ($1300)', mission: 'Lightweight laptop and study headphones for campus', budget: 1300 },
  { label: 'Home Cinema + Audio ($2400)', mission: '4K OLED cinema TV and wireless headphones', budget: 2400 },
];

function getSavedAiProfile(user) {
  if (user?.aiProfile) return user.aiProfile;
  try {
    const raw = localStorage.getItem('axonAiProfile');
    return raw ? JSON.parse(raw) : null;
  } catch (_err) {
    return null;
  }
}

function SetupLoadoutBuilder({ addToCart }) {
  const { gearLocker } = useGearLocker();
  const { notify } = useNotifier();
  const { user } = useAuth();
  const [mission, setMission] = useState('Remote software engineering and travel workstation');
  const [budget, setBudget] = useState(1800);
  const [respectLocker, setRespectLocker] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reasoningSteps, setReasoningSteps] = useState([]);
  const [swappingSlot, setSwappingSlot] = useState('');
  const [loadout, setLoadout] = useState(null);
  const [error, setError] = useState('');

  const handleGenerate = async (customMission, customBudget) => {
    const activeMission = String(customMission || mission).trim();
    const activeBudget = Number(customBudget || budget);
    if (!activeMission) return;

    setLoading(true);
    setError('');
    setReasoningSteps([]);

    const aiProfile = getSavedAiProfile(user);
    const payload = {
      mission: activeMission,
      budget: activeBudget,
      respectLocker,
      ownedGear: gearLocker,
      aiProfile,
    };

    try {
      const canStream = Boolean(API_BASE_URL) && typeof window !== 'undefined' && typeof window.fetch === 'function' && typeof ReadableStream !== 'undefined';

      if (canStream) {
        try {
          const response = await window.fetch(`${API_BASE_URL}/ai/loadout/stream`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
          });
          const isEventStream = response.headers?.get('content-type')?.includes('text/event-stream');
          if (response.ok && isEventStream && response.body && typeof response.body.getReader === 'function') {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            while (true) {
              // eslint-disable-next-line no-await-in-loop
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const chunks = buffer.split('\n\n');
              buffer = chunks.pop() || '';
              for (const block of chunks) {
                const line = block.trim();
                if (!line.startsWith('data: ')) continue;
                try {
                  const evt = JSON.parse(line.slice(6));
                  if (evt.type === 'step') {
                    setReasoningSteps(prev => [...prev, evt]);
                  } else if (evt.type === 'done') {
                    setLoadout(evt);
                  } else if (evt.type === 'error') {
                    throw new Error(evt.error);
                  }
                } catch (_parseErr) {
                  // Ignore partial SSE chunk
                }
              }
            }
            setLoading(false);
            return;
          }
        } catch (_streamFallbackErr) {
          // Fall back cleanly to JSON /api/ai/loadout
        }
      }

      const { data } = await apiClient.post('ai/loadout', payload);
      setLoadout(data);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not generate setup loadout right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSwapSlot = async (slotIndex, direction) => {
    if (!loadout?.slots?.[slotIndex]) return;
    const slot = loadout.slots[slotIndex];
    const otherSlotsTotal = loadout.slots.reduce((sum, s, i) => (i === slotIndex ? sum : sum + (s.product?.price || 0)), 0);

    setSwappingSlot(`${slot.slotRole}-${direction}`);
    try {
      const { data } = await apiClient.post('ai/loadout/swap', {
        slotRole: slot.slotRole,
        currentProductId: slot.product.id,
        direction,
        budget: loadout.budget,
        otherSlotsTotal,
      });

      setLoadout(prev => {
        const nextSlots = prev.slots.map((item, idx) =>
          idx === slotIndex
            ? {
                ...item,
                product: data.product,
                cheaperAlternative: data.cheaperAlternative,
                upgradeAlternative: data.upgradeAlternative,
                reason: `Swapped to ${direction} ${slot.slotRole} option within budget.`,
              }
            : item
        );
        const totalCost = nextSlots.reduce((sum, s) => sum + (s.product?.price || 0), 0);
        return {
          ...prev,
          slots: nextSlots,
          totalCost,
          remainingBudget: Math.max(0, prev.budget - totalCost),
        };
      });
    } catch (err) {
      notify({ severity: 'info', message: err?.response?.data?.error || `No ${direction} option available within budget.` });
    } finally {
      setSwappingSlot('');
    }
  };

  const handleAddFullSetup = () => {
    if (!loadout?.slots?.length || !addToCart) return;
    loadout.slots.forEach(slot => {
      if (slot.product) addToCart(slot.product);
    });
    if (typeof apiClient.post === 'function') {
      Promise.resolve(
        apiClient.post('ai/telemetry', {
          conversionType: 'loadout_bundle',
          productIds: loadout.slots.map(s => String(s.product?.id || s.product?._id)).filter(Boolean),
          query: loadout.mission,
        })
      ).catch(() => null);
    }
    notify({ severity: 'success', message: `Added ${loadout.slots.length}-item setup bundle to cart!` });
  };

  const budgetUsagePct = loadout?.budget ? Math.min(100, Math.round((loadout.totalCost / loadout.budget) * 100)) : 0;

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 3, md: 5 },
        borderRadius: 4,
        mb: 6,
        background: 'linear-gradient(135deg, rgba(17, 24, 39, 0.03) 0%, rgba(40, 116, 240, 0.08) 100%)',
        border: '1px solid rgba(40, 116, 240, 0.16)',
      }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <AutoAwesomeIcon color="primary" />
            <Typography variant="h4" fontWeight={700}>
              AI Prompt-to-Loadout Builder
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Describe your tech goal and budget—Groq builds a live hardware setup around devices already in your Gear Locker.
          </Typography>
        </Box>
        <Button component={RouterLink} to="/gear-locker" variant="outlined" size="small" startIcon={<DevicesOtherIcon />}>
          Gear Locker ({gearLocker.length})
        </Button>
      </Stack>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2.5 }}>
        {MISSION_PRESETS.map(preset => (
          <Chip
            key={preset.label}
            label={preset.label}
            variant="outlined"
            clickable
            onClick={() => {
              setMission(preset.mission);
              setBudget(preset.budget);
              handleGenerate(preset.mission, preset.budget);
            }}
          />
        ))}
      </Stack>

      <Grid container spacing={2.5} alignItems="center">
        <Grid item xs={12} md={6}>
          <TextField
            fullWidth
            size="small"
            label="Your Setup Mission"
            placeholder="e.g. WFH coding laptop + ANC headphones"
            value={mission}
            onChange={e => setMission(e.target.value)}
          />
        </Grid>
        <Grid item xs={12} md={4}>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            Target Budget: ${budget}
          </Typography>
          <Slider value={budget} min={300} max={5000} step={50} onChange={(_e, val) => setBudget(Number(val))} valueLabelDisplay="auto" />
        </Grid>
        <Grid item xs={12} md={2}>
          <Button fullWidth variant="contained" startIcon={<AutoAwesomeIcon />} disabled={loading || !mission.trim()} onClick={() => handleGenerate()}>
            {loading ? 'Building…' : 'Build Setup'}
          </Button>
        </Grid>
      </Grid>

      <FormControlLabel
        sx={{ mt: 1 }}
        control={<Checkbox checked={respectLocker} onChange={e => setRespectLocker(e.target.checked)} size="small" />}
        label={
          <Typography variant="caption" color="text.secondary">
            Avoid categories already owned in my Gear Locker ({gearLocker.length} saved)
          </Typography>
        }
      />

      {loading && (
        <Box sx={{ mt: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <CircularProgress size={20} />
            <Typography variant="body2" color="text.secondary">
              Designing & critic-checking your budget-locked loadout from live inventory…
            </Typography>
          </Box>
          {reasoningSteps.length > 0 && (
            <Stack spacing={0.5} sx={{ mt: 1.5, pl: 1 }}>
              {reasoningSteps.map((s, idx) => (
                <Typography key={`${s.step}-${idx}`} variant="caption" color="primary.main">
                  • [{String(s.step || 'agent').toUpperCase()}] {s.message}
                </Typography>
              ))}
            </Stack>
          )}
        </Box>
      )}

      {error && (
        <Alert severity="error" sx={{ mt: 3 }}>
          {error}
        </Alert>
      )}

      {loadout && !loading && (
        <Box sx={{ mt: 4 }}>
          {reasoningSteps.length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
              {reasoningSteps.map((s, idx) => (
                <Chip key={`${s.step}-${idx}`} size="small" variant="outlined" label={`${s.step}: ${s.message}`} />
              ))}
            </Stack>
          )}

          <SetupBlueprintGraph blueprint={loadout.blueprint} criticSummary={loadout.criticSummary} />

          <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, mb: 3, bgcolor: 'background.paper' }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
              <Box sx={{ flex: 1 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  {loadout.summary}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Total Setup Cost: <strong>${loadout.totalCost.toFixed(2)}</strong> / ${loadout.budget} (${loadout.remainingBudget.toFixed(2)} remaining)
                </Typography>
                <LinearProgress variant="determinate" value={budgetUsagePct} sx={{ mt: 1, height: 8, borderRadius: 4 }} />
              </Box>
              {loadout.slots?.length > 0 && addToCart && (
                <Button variant="contained" color="secondary" startIcon={<AddShoppingCartIcon />} onClick={handleAddFullSetup}>
                  Add Full Setup (${loadout.totalCost.toFixed(2)})
                </Button>
              )}
            </Stack>
            {(loadout.compatibilityNotes || []).map((note, idx) => (
              <Typography key={idx} variant="caption" color="success.main" sx={{ display: 'block', mt: 1 }}>
                • {note}
              </Typography>
            ))}
          </Paper>

          <Grid container spacing={2.5}>
            {(loadout.slots || []).map((slot, index) => (
              <Grid item xs={12} sm={6} md={4} key={`${slot.slotRole}-${slot.product?.id}`}>
                <Card variant="outlined" sx={{ height: '100%', borderRadius: 3, display: 'flex', flexDirection: 'column' }}>
                  <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Chip size="small" color="primary" label={slot.slotRole.toUpperCase()} />
                      <Typography variant="subtitle1" color="primary" fontWeight={700}>
                        ${Number(slot.product?.price || 0).toFixed(2)}
                      </Typography>
                    </Stack>

                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Avatar src={slot.product?.image} alt={slot.product?.name} variant="rounded" sx={{ width: 56, height: 56 }} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" fontWeight={700} noWrap>
                          {slot.product?.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {slot.product?.specs?.ecosystem || slot.product?.brand || 'AxonCart'}
                        </Typography>
                      </Box>
                    </Stack>

                    <Typography variant="body2" color="text.secondary">
                      {slot.reason}
                    </Typography>

                    <Stack direction="row" spacing={1} sx={{ mt: 'auto', pt: 1 }} flexWrap="wrap" useFlexGap>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<SwapHorizIcon />}
                        disabled={!slot.cheaperAlternative || swappingSlot === `${slot.slotRole}-cheaper`}
                        onClick={() => handleSwapSlot(index, 'cheaper')}
                      >
                        Cheaper
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<SwapHorizIcon />}
                        disabled={!slot.upgradeAlternative || swappingSlot === `${slot.slotRole}-upgrade`}
                        onClick={() => handleSwapSlot(index, 'upgrade')}
                      >
                        Upgrade
                      </Button>
                      {addToCart && (
                        <Button size="small" variant="contained" onClick={() => addToCart(slot.product)}>
                          Add
                        </Button>
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      )}
    </Paper>
  );
}

export default SetupLoadoutBuilder;
