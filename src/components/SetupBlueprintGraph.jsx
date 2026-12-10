import React from 'react';
import { Box, Chip, Paper, Stack, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CableIcon from '@mui/icons-material/Cable';
import DevicesOtherIcon from '@mui/icons-material/DevicesOther';

function SetupBlueprintGraph({ blueprint, criticSummary }) {
  const nodes = Array.isArray(blueprint?.nodes) ? blueprint.nodes : [];
  const edges = Array.isArray(blueprint?.edges) ? blueprint.edges : [];

  if (!nodes.length) return null;

  const ownedNodes = nodes.filter(n => n.source === 'locker');
  const loadoutNodes = nodes.filter(n => n.source !== 'locker');

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2.5,
        borderRadius: 3,
        mb: 3,
        bgcolor: 'rgba(15, 23, 42, 0.02)',
        borderColor: 'rgba(40, 116, 240, 0.22)',
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <AccountTreeIcon color="primary" fontSize="small" />
          <Typography variant="subtitle1" fontWeight={700}>
            Interactive Hardware Blueprint Graph
          </Typography>
        </Stack>
        {criticSummary && <Chip size="small" color="success" variant="outlined" icon={<CheckCircleOutlineIcon fontSize="small" />} label={criticSummary} />}
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="stretch">
        {ownedNodes.length > 0 && (
          <Box sx={{ flex: 1 }}>
            <Typography variant="caption" color="success.main" fontWeight={700} sx={{ display: 'block', mb: 1 }}>
              YOUR GEAR LOCKER ANCHORS
            </Typography>
            <Stack spacing={1}>
              {ownedNodes.map(node => (
                <Paper key={node.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2, borderColor: 'success.main', bgcolor: 'rgba(16, 185, 129, 0.06)' }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <DevicesOtherIcon color="success" fontSize="small" />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={600} noWrap>
                        {node.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {node.role} • {node.ecosystem}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Box>
        )}

        <Box sx={{ flex: 1.4 }}>
          <Typography variant="caption" color="primary" fontWeight={700} sx={{ display: 'block', mb: 1 }}>
            SETUP NODES & VERIFIED LINKS
          </Typography>
          <Stack spacing={1}>
            {loadoutNodes.map(node => (
              <Paper key={node.id} variant="outlined" sx={{ p: 1.25, borderRadius: 2, borderColor: 'primary.light', bgcolor: 'background.paper' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={700} noWrap>
                      {node.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {node.role} • {node.ecosystem}
                    </Typography>
                  </Box>
                  <Chip size="small" color="primary" label={`$${Number(node.price || 0).toFixed(0)}`} />
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Box>

        {edges.length > 0 && (
          <Box sx={{ flex: 1.4 }}>
            <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ display: 'block', mb: 1 }}>
              PORT, POWER & SIGNAL TOPOLOGY
            </Typography>
            <Stack spacing={1}>
              {edges.map((edge, idx) => (
                <Paper key={`${edge.fromId}-${edge.toId}-${idx}`} variant="outlined" sx={{ p: 1.1, borderRadius: 2, bgcolor: 'background.paper' }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <CableIcon color={edge.status === 'verified' ? 'primary' : 'warning'} fontSize="small" />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="caption" fontWeight={700} sx={{ display: 'block' }}>
                        {edge.linkLabel}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                        {edge.fromLabel} ⇄ {edge.toLabel}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Box>
        )}
      </Stack>
    </Paper>
  );
}

export default SetupBlueprintGraph;
