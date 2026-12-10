import React, { useEffect, useState } from 'react';
import { Box, Button, Chip, Container, FormControl, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material';
import DevicesOtherIcon from '@mui/icons-material/DevicesOther';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import PsychologyIcon from '@mui/icons-material/Psychology';
import { useNavigate } from 'react-router-dom';
import { useGearLocker } from '../context/GearLockerContext';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../services/apiClient';
import { useNotifier } from '../context/NotificationProvider';

const ECOSYSTEM_OPTIONS = ['Apple', 'Windows / USB-C', 'Samsung / Android', 'Creator Imaging', 'Universal Bluetooth'];
const AVOID_OPTIONS = ['Heavy > 2kg', 'Loud Gaming Fans', 'No HDMI Port', 'Micro-USB Only', 'Glossy Screen'];

const QUICK_PRESETS = [
  { label: 'MacBook Air M2', deviceRole: 'laptop', brand: 'Apple', ecosystem: 'Apple' },
  { label: 'iPhone 15 Pro', deviceRole: 'smartphone', brand: 'Apple', ecosystem: 'Apple' },
  { label: 'Sony WH-1000XM5 Headphones', deviceRole: 'audio', brand: 'Sony', ecosystem: 'Universal Bluetooth / USB-C' },
  { label: 'Dell XPS 15', deviceRole: 'laptop', brand: 'Dell', ecosystem: 'Windows / USB-C' },
  { label: 'Samsung Galaxy S22', deviceRole: 'smartphone', brand: 'Samsung', ecosystem: 'Samsung / Android' },
];

const ROLE_OPTIONS = [
  { value: 'laptop', label: 'Laptop' },
  { value: 'desktop', label: 'Desktop PC' },
  { value: 'smartphone', label: 'Smartphone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'audio', label: 'Headphones / Audio' },
  { value: 'camera', label: 'Camera' },
  { value: 'wearable', label: 'Smartwatch / Wearable' },
  { value: 'tv', label: 'TV / Display' },
  { value: 'accessory', label: 'Accessory' },
];

function GearLocker() {
  const { gearLocker, addGear, removeGear } = useGearLocker();
  const { isAuthenticated, user, refreshUser } = useAuth();
  const { notify } = useNotifier();
  const [label, setLabel] = useState('');
  const [deviceRole, setDeviceRole] = useState('laptop');
  const [brand, setBrand] = useState('');
  const [aiProfile, setAiProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('axonAiProfile'));
      if (saved) return saved;
    } catch (_err) {
      // Ignore storage error
    }
    return { preferredEcosystems: [], avoidTags: [], primaryUseCase: '', budgetStyle: 'balanced' };
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (user?.aiProfile) {
      setAiProfile({
        preferredEcosystems: user.aiProfile.preferredEcosystems || [],
        avoidTags: user.aiProfile.avoidTags || [],
        primaryUseCase: user.aiProfile.primaryUseCase || '',
        budgetStyle: user.aiProfile.budgetStyle || 'balanced',
      });
    }
  }, [user]);

  const toggleChip = (field, val) => {
    setAiProfile(prev => {
      const curr = prev[field] || [];
      const next = curr.includes(val) ? curr.filter(item => item !== val) : [...curr, val];
      return { ...prev, [field]: next };
    });
  };

  const handleSaveAiProfile = async () => {
    setSavingProfile(true);
    try {
      localStorage.setItem('axonAiProfile', JSON.stringify(aiProfile));
    } catch (_err) {
      // Ignore storage error
    }
    try {
      if (isAuthenticated && typeof apiClient.put === 'function') {
        await apiClient.put('auth/ai-profile', aiProfile);
        await refreshUser();
      }
      notify({ severity: 'success', message: 'Buyer AI Memory updated for loadouts and debates!' });
    } catch (_err) {
      notify({ severity: 'error', message: 'Could not sync preferences right now.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (!label.trim()) return;
    await addGear({ label: label.trim(), deviceRole, brand: brand.trim() });
    setLabel('');
    setBrand('');
  };

  return (
    <Container maxWidth="md" sx={{ pb: 8 }}>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 3, md: 4 },
          borderRadius: 4,
          mb: 4,
          background: 'linear-gradient(120deg, rgba(40,116,240,0.12) 0%, rgba(16,185,129,0.08) 100%)',
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <DevicesOtherIcon color="primary" fontSize="large" />
            <Box>
              <Typography variant="h4" fontWeight={700}>
                My Gear Locker
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Save devices you already own so our AI Setup Builder and Compatibility Checker avoid duplicates and tailor picks around your desk.
              </Typography>
            </Box>
          </Stack>
          <Button variant="contained" startIcon={<AutoAwesomeIcon />} onClick={() => navigate('/setup-builder')}>
            Build Setup
          </Button>
        </Stack>
      </Paper>

      <Paper elevation={0} sx={{ p: { xs: 3, md: 4 }, borderRadius: 4, mb: 4 }}>
        <Typography variant="subtitle1" fontWeight={700} gutterBottom>
          Quick-add popular gear
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 3 }}>
          {QUICK_PRESETS.map(preset => (
            <Chip key={preset.label} icon={<AddCircleOutlineIcon />} label={preset.label} variant="outlined" clickable onClick={() => addGear(preset)} />
          ))}
        </Stack>

        <Typography variant="subtitle1" fontWeight={700} gutterBottom>
          Or add custom device
        </Typography>
        <Box component="form" onSubmit={handleSubmit}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Device Name"
              placeholder="e.g. MacBook Pro 14 M3"
              value={label}
              onChange={e => setLabel(e.target.value)}
              size="small"
              fullWidth
              required
            />
            <FormControl size="small" sx={{ minWidth: 170 }}>
              <InputLabel id="gear-role-label">Category Role</InputLabel>
              <Select labelId="gear-role-label" label="Category Role" value={deviceRole} onChange={e => setDeviceRole(e.target.value)}>
                {ROLE_OPTIONS.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Brand (Optional)"
              placeholder="e.g. Apple"
              value={brand}
              onChange={e => setBrand(e.target.value)}
              size="small"
              sx={{ minWidth: 140 }}
            />
            <Button type="submit" variant="contained" sx={{ whiteSpace: 'nowrap' }}>
              Add Gear
            </Button>
          </Stack>
        </Box>
      </Paper>

      <Paper elevation={0} sx={{ p: { xs: 3, md: 4 }, borderRadius: 4, mb: 4 }}>
        <Typography variant="h6" fontWeight={700} gutterBottom>
          Saved Devices ({gearLocker.length})
        </Typography>
        {gearLocker.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No devices saved yet. Add gear you own above to personalize AI loadouts and compatibility alerts.
          </Typography>
        ) : (
          <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap>
            {gearLocker.map(item => (
              <Chip
                key={item._id || item.label}
                label={`${item.label} • ${item.deviceRole || 'device'}`}
                color="primary"
                variant="outlined"
                onDelete={() => removeGear(item._id || item.id)}
              />
            ))}
          </Stack>
        )}
      </Paper>

      <Paper elevation={0} sx={{ p: { xs: 3, md: 4 }, borderRadius: 4 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <PsychologyIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>
            Buyer AI Memory Preferences
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          Your saved ecosystems, budget style, and dealbreakers automatically personalize AI Setup Builder and Expert Comparison Debates.
        </Typography>

        <Stack spacing={2.5}>
          <Box>
            <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
              Preferred Ecosystems
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {ECOSYSTEM_OPTIONS.map(opt => {
                const selected = (aiProfile.preferredEcosystems || []).includes(opt);
                return (
                  <Chip
                    key={opt}
                    label={opt}
                    clickable
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => toggleChip('preferredEcosystems', opt)}
                  />
                );
              })}
            </Stack>
          </Box>

          <Box>
            <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
              Avoid Dealbreakers
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {AVOID_OPTIONS.map(opt => {
                const selected = (aiProfile.avoidTags || []).includes(opt);
                return (
                  <Chip
                    key={opt}
                    label={opt}
                    clickable
                    color={selected ? 'warning' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => toggleChip('avoidTags', opt)}
                  />
                );
              })}
            </Stack>
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              size="small"
              fullWidth
              label="Primary Workflow / Use Case"
              placeholder="e.g. Full-stack coding, 4K travel editing"
              value={aiProfile.primaryUseCase || ''}
              onChange={e => setAiProfile(prev => ({ ...prev, primaryUseCase: e.target.value }))}
            />
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel id="budget-style-label">Budget Style</InputLabel>
              <Select
                labelId="budget-style-label"
                label="Budget Style"
                value={aiProfile.budgetStyle || 'balanced'}
                onChange={e => setAiProfile(prev => ({ ...prev, budgetStyle: e.target.value }))}
              >
                <MenuItem value="value">Value-First</MenuItem>
                <MenuItem value="balanced">Balanced</MenuItem>
                <MenuItem value="premium">Flagship / Pro</MenuItem>
              </Select>
            </FormControl>
            <Button variant="contained" onClick={handleSaveAiProfile} disabled={savingProfile} sx={{ whiteSpace: 'nowrap' }}>
              {savingProfile ? 'Saving…' : 'Save AI Memory'}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Container>
  );
}

export default GearLocker;
