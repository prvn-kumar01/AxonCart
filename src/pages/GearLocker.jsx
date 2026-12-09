import React, { useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DevicesOtherIcon from '@mui/icons-material/DevicesOther';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { useNavigate } from 'react-router-dom';
import { useGearLocker } from '../context/GearLockerContext';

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
  const [label, setLabel] = useState('');
  const [deviceRole, setDeviceRole] = useState('laptop');
  const [brand, setBrand] = useState('');
  const navigate = useNavigate();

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
            <Chip
              key={preset.label}
              icon={<AddCircleOutlineIcon />}
              label={preset.label}
              variant="outlined"
              clickable
              onClick={() => addGear(preset)}
            />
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

      <Paper elevation={0} sx={{ p: { xs: 3, md: 4 }, borderRadius: 4 }}>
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
    </Container>
  );
}

export default GearLocker;
