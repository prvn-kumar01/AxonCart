import React from 'react';
import { Avatar, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import CloseIcon from '@mui/icons-material/Close';
import { useCompare } from '../context/CompareContext';

function CompareBar() {
  const { compareItems, openModal, removeFromCompare, clearCompare } = useCompare();

  if (!compareItems.length) return null;

  return (
    <Paper
      elevation={6}
      sx={{
        position: 'fixed',
        bottom: 16,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: theme => theme.zIndex.modal - 3,
        px: 2.5,
        py: 1.5,
        borderRadius: 4,
        maxWidth: '94vw',
        border: '1px solid',
        borderColor: 'primary.light',
        bgcolor: 'background.paper',
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <CompareArrowsIcon color="primary" fontSize="small" />
          <Typography variant="subtitle2" fontWeight={700}>
            Compare ({compareItems.length}/4):
          </Typography>
          {compareItems.map(item => {
            const pid = String(item._id || item.id);
            return (
              <Chip
                key={pid}
                size="small"
                avatar={<Avatar src={item.image} alt={item.name} />}
                label={item.name}
                onDelete={() => removeFromCompare(pid)}
                sx={{ maxWidth: 180 }}
              />
            );
          })}
        </Stack>

        <Box sx={{ display: 'flex', gap: 1, ml: 'auto' }}>
          <Button
            size="small"
            variant="contained"
            startIcon={<CompareArrowsIcon />}
            disabled={compareItems.length < 2}
            onClick={openModal}
          >
            {compareItems.length < 2 ? 'Select 1 more' : 'AI Compare'}
          </Button>
          <Button size="small" color="inherit" startIcon={<CloseIcon />} onClick={clearCompare}>
            Clear
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}

export default CompareBar;
