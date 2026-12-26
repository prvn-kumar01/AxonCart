import React, { useEffect, useRef, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Drawer,
  Fab,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import HistoryIcon from '@mui/icons-material/History';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import MicIcon from '@mui/icons-material/Mic';
import StopIcon from '@mui/icons-material/Stop';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL, apiClient } from '../services/apiClient';
import { useGearLocker } from '../context/GearLockerContext';
import { useCompare } from '../context/CompareContext';
import { useAuth } from '../context/AuthContext';
import { startAudioCapture } from '../utils/voiceRecorder';

const STARTER_PROMPTS = ['Best laptop under $1300', 'Build a WFH setup under $1600', 'Noise cancelling headphones'];

const INITIAL_MESSAGE = {
  role: 'assistant',
  content: 'Hi! Tell me your budget, upload a gadget photo, or ask me to assemble a full tech setup grounded in our live store inventory.',
  products: [],
  bundleItems: [],
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.readAsDataURL(file);
  });
}

function AiShoppingAssistant({ addToCart }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [conversationId, setConversationId] = useState(null);
  const [savedThreads, setSavedThreads] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();
  const { gearLocker } = useGearLocker();
  const { toggleCompare, openModal } = useCompare();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!open || !isAuthenticated || typeof apiClient.get !== 'function') return;
    apiClient
      .get('ai/conversations')
      .then(({ data }) => {
        if (Array.isArray(data?.conversations)) {
          setSavedThreads(data.conversations);
        }
      })
      .catch(() => null);
  }, [open, isAuthenticated]);

  const sendMessage = async rawText => {
    const text = String(rawText || input).trim();
    if (!text || loading) return;

    const nextUserMsg = { role: 'user', content: text, products: [], bundleItems: [] };
    const updatedHistory = [...messages, nextUserMsg];
    setMessages(updatedHistory);
    setInput('');
    setLoading(true);

    const historyPayload = updatedHistory.slice(-6).map(m => ({ role: m.role, content: m.content }));
    const canStream = Boolean(API_BASE_URL && typeof window !== 'undefined' && typeof window.fetch === 'function');

    try {
      if (canStream) {
        const response = await window.fetch(`${API_BASE_URL}/ai/chat/stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            conversationId,
            ownedGear: gearLocker,
          }),
        });

        if (response.ok && response.body && typeof response.body.getReader === 'function') {
          setMessages(prev => [...prev, { role: 'assistant', content: '', products: [], bundleItems: [] }]);

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let receivedDoneOrError = false;

          while (true) {
            // eslint-disable-next-line no-await-in-loop
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n\n');
            buffer = lines.pop() || '';

            for (const block of lines) {
              const line = block.trim();
              if (!line.startsWith('data: ')) continue;
              try {
                const eventData = JSON.parse(line.slice(6));
                if (eventData.type === 'token') {
                  setMessages(prev => {
                    const copy = [...prev];
                    const last = copy[copy.length - 1];
                    copy[copy.length - 1] = { ...last, content: `${last.content}${eventData.content}` };
                    return copy;
                  });
                } else if (eventData.type === 'done') {
                  receivedDoneOrError = true;
                  if (eventData.conversationId) setConversationId(eventData.conversationId);
                  setMessages(prev => {
                    const copy = [...prev];
                    const last = copy[copy.length - 1];
                    copy[copy.length - 1] = {
                      ...last,
                      content: eventData.reply || last.content || 'Here is what I found in our catalog.',
                      products: Array.isArray(eventData.products) ? eventData.products : [],
                      bundleItems: Array.isArray(eventData.bundleItems) ? eventData.bundleItems : [],
                    };
                    return copy;
                  });
                } else if (eventData.type === 'error') {
                  receivedDoneOrError = true;
                  setMessages(prev => {
                    const copy = [...prev];
                    const last = copy[copy.length - 1];
                    copy[copy.length - 1] = {
                      ...last,
                      content: last.content || eventData.error || 'Shopping assistant hit a stream error. Please try again.',
                    };
                    return copy;
                  });
                }
              } catch (_parseErr) {
                // Ignore incomplete SSE chunks
              }
            }
          }

          if (!receivedDoneOrError) {
            setMessages(prev => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant' && !last.content) {
                copy[copy.length - 1] = { ...last, content: 'Stream ended before a complete reply arrived. Please try again.' };
              }
              return copy;
            });
          }
          setLoading(false);
          return;
        }
      }

      const { data } = await apiClient.post('ai/chat', {
        message: text,
        history: historyPayload,
      });

      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: data?.reply || 'Here is what I found in our catalog.',
          products: Array.isArray(data?.products) ? data.products : [],
          bundleItems: Array.isArray(data?.bundleItems) ? data.bundleItems : [],
        },
      ]);
    } catch (error) {
      const errMsg = error?.response?.data?.error || 'Shopping assistant is temporarily unavailable. Please try again.';
      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: errMsg,
          products: [],
          bundleItems: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || loading) return;

    setLoading(true);
    setMessages(prev => [...prev, { role: 'user', content: `[Uploaded photo: ${file.name}]`, products: [], bundleItems: [] }]);

    try {
      const imageDataUrl = await readFileAsDataUrl(file);
      const { data } = await apiClient.post('ai/visual-search', {
        imageDataUrl,
        prompt: input.trim(),
      });

      const intent = data?.intent;
      const summary = intent
        ? `Detected: **${intent.detectedDevice}**${intent.brand ? ` (${intent.brand})` : ''}.\n${
            intent.compatibilityNeeds?.length ? `Recommended pairing needs: ${intent.compatibilityNeeds.join(', ')}` : ''
          }`
        : 'Here are the closest matching items in our catalog:';

      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          content: summary.trim(),
          products: Array.isArray(data?.products) ? data.products : [],
          bundleItems: [],
        },
      ]);
    } catch (err) {
      const errMsg = err?.response?.data?.error || err?.message || 'Unable to analyze uploaded image.';
      setMessages(prev => [...prev, { role: 'assistant', content: errMsg, products: [], bundleItems: [] }]);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = event => {
    event.preventDefault();
    sendMessage();
  };

  const handleCompareProducts = products => {
    if (!Array.isArray(products) || products.length < 2) return;
    products.slice(0, 3).forEach(p => toggleCompare(p));
    setOpen(false);
    openModal();
  };

  const handleAddBundle = bundleItems => {
    if (!Array.isArray(bundleItems) || !addToCart) return;
    bundleItems.forEach(item => addToCart(item));
    if (typeof apiClient.post === 'function') {
      Promise.resolve(
        apiClient.post('ai/telemetry', {
          conversionType: 'assistant_add',
          productIds: bundleItems.map(i => String(i._id || i.id)),
        })
      ).catch(() => null);
    }
  };

  const handleVoiceToggle = async () => {
    if (recording && recorderRef.current) {
      setRecording(false);
      setLoading(true);
      try {
        const audioDataUrl = await recorderRef.current.stop();
        recorderRef.current = null;
        const { data } = await apiClient.post('ai/voice-transcribe', { audioDataUrl });
        const transcript = String(data?.text || '').trim();
        if (transcript) {
          setLoading(false);
          await sendMessage(transcript);
          return;
        }
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content: 'Could not catch any speech—try speaking a bit closer to your mic.', products: [], bundleItems: [] },
        ]);
      } catch (err) {
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content: err?.response?.data?.error || err?.message || 'Voice transcription failed.', products: [], bundleItems: [] },
        ]);
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      recorderRef.current = await startAudioCapture();
      setRecording(true);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: err?.message || 'Microphone access unavailable in this browser.', products: [], bundleItems: [] },
      ]);
    }
  };

  return (
    <>
      <Tooltip title="Ask AI Shopping Assistant" placement="left">
        <Fab
          color="primary"
          aria-label="Open AI shopping assistant"
          onClick={() => setOpen(true)}
          sx={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            zIndex: theme => theme.zIndex.modal - 2,
            boxShadow: '0 12px 28px rgba(40, 116, 240, 0.35)',
          }}
        >
          <AutoAwesomeIcon />
        </Fab>
      </Tooltip>

      <Drawer
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: '100vw', sm: 440 },
            display: 'flex',
            flexDirection: 'column',
            borderRadius: { xs: 0, sm: '18px 0 0 18px' },
          },
        }}
      >
        <Box
          sx={{
            p: 2,
            background: 'linear-gradient(90deg, #111827 0%, #1f3a93 60%, #2874f0 100%)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <AutoAwesomeIcon />
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>
                AxonCart AI Concierge
              </Typography>
              <Typography variant="caption" sx={{ opacity: 0.85 }}>
                Groq Agent • Vision • Live Inventory
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={0.5}>
            {savedThreads.length > 0 && (
              <Tooltip title="Saved conversations">
                <IconButton color="inherit" onClick={() => setShowHistory(v => !v)} aria-label="Toggle chat history">
                  <HistoryIcon />
                </IconButton>
              </Tooltip>
            )}
            <IconButton color="inherit" onClick={() => setOpen(false)} aria-label="Close AI assistant">
              <CloseIcon />
            </IconButton>
          </Stack>
        </Box>

        {showHistory && savedThreads.length > 0 && (
          <Box sx={{ p: 1.5, borderBottom: '1px solid', borderColor: 'divider', maxHeight: 160, overflowY: 'auto' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="caption" fontWeight={700}>
                Recent Sessions
              </Typography>
              <Button
                size="small"
                onClick={() => {
                  setConversationId(null);
                  setMessages([INITIAL_MESSAGE]);
                  setShowHistory(false);
                }}
              >
                New Chat
              </Button>
            </Stack>
            <Stack spacing={0.5}>
              {savedThreads.map(thread => (
                <Chip
                  key={thread._id}
                  label={thread.title || 'Session'}
                  size="small"
                  clickable
                  onClick={() => {
                    setConversationId(thread._id);
                    setMessages(thread.messages?.length ? thread.messages : [INITIAL_MESSAGE]);
                    setShowHistory(false);
                  }}
                />
              ))}
            </Stack>
          </Box>
        )}

        <Box sx={{ p: 1.5, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {STARTER_PROMPTS.map(prompt => (
              <Chip key={prompt} label={prompt} size="small" variant="outlined" onClick={() => sendMessage(prompt)} clickable />
            ))}
          </Stack>
        </Box>

        <Box sx={{ flex: 1, overflowY: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {messages.map((msg, idx) => (
            <Box
              key={`${msg.role}-${idx}`}
              sx={{
                alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '92%',
              }}
            >
              <Paper
                elevation={0}
                sx={{
                  p: 1.5,
                  borderRadius: 3,
                  bgcolor: msg.role === 'user' ? 'primary.main' : 'grey.100',
                  color: msg.role === 'user' ? 'white' : 'text.primary',
                  whiteSpace: 'pre-line',
                }}
              >
                <Typography variant="body2">{msg.content || 'Thinking…'}</Typography>
              </Paper>

              {Array.isArray(msg.bundleItems) && msg.bundleItems.length >= 2 && addToCart && (
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  startIcon={<AddShoppingCartIcon fontSize="small" />}
                  onClick={() => handleAddBundle(msg.bundleItems)}
                  sx={{ mt: 1 }}
                >
                  Add {msg.bundleItems.length}-Item Bundle to Cart ($
                  {msg.bundleItems.reduce((sum, item) => sum + Number(item.price || 0), 0).toFixed(2)})
                </Button>
              )}

              {Array.isArray(msg.products) && msg.products.length > 0 && (
                <Stack spacing={1} sx={{ mt: 1 }}>
                  {msg.products.length >= 2 && (
                    <Button size="small" variant="outlined" startIcon={<CompareArrowsIcon />} onClick={() => handleCompareProducts(msg.products)}>
                      Compare These Picks
                    </Button>
                  )}
                  {msg.products.map(product => {
                    const pid = product._id || product.id;
                    return (
                      <Card key={pid} variant="outlined" sx={{ borderRadius: 2 }}>
                        <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
                          <Stack direction="row" spacing={1.25} alignItems="center">
                            <Avatar src={product.image} alt={product.name} variant="rounded" sx={{ width: 48, height: 48 }} />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography variant="subtitle2" noWrap>
                                {product.name}
                              </Typography>
                              <Typography variant="caption" color="primary" fontWeight={700}>
                                ${typeof product.price === 'number' ? product.price.toFixed(2) : product.price}
                              </Typography>
                            </Box>
                          </Stack>
                          <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => {
                                setOpen(false);
                                navigate(`/product/${pid}`);
                              }}
                            >
                              View
                            </Button>
                            {addToCart && (
                              <Button
                                size="small"
                                variant="contained"
                                startIcon={<AddShoppingCartIcon fontSize="small" />}
                                onClick={() => addToCart(product)}
                                disabled={typeof product.stock === 'number' && product.stock <= 0}
                              >
                                Add
                              </Button>
                            )}
                          </Stack>
                        </CardContent>
                      </Card>
                    );
                  })}
                </Stack>
              )}
            </Box>
          ))}

          {loading && (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ color: 'text.secondary' }}>
              <CircularProgress size={16} />
              <Typography variant="caption">Checking live catalog…</Typography>
            </Stack>
          )}
        </Box>

        <Box component="form" onSubmit={handleFormSubmit} sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleImageUpload} />
          <Stack direction="row" spacing={1} alignItems="center">
            <Tooltip title="Visual Search (Upload photo of gadget or setup)">
              <span>
                <IconButton type="button" color="primary" disabled={loading} aria-label="Visual gear search" onClick={() => fileInputRef.current?.click()}>
                  <PhotoCameraIcon />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={recording ? 'Stop voice recording' : 'Voice search (Groq Whisper — English/Hinglish)'}>
              <span>
                <IconButton
                  type="button"
                  color={recording ? 'error' : 'primary'}
                  disabled={loading && !recording}
                  aria-label="Voice concierge input"
                  onClick={handleVoiceToggle}
                >
                  {recording ? <StopIcon /> : <MicIcon />}
                </IconButton>
              </span>
            </Tooltip>
            <TextField
              size="small"
              fullWidth
              placeholder={recording ? 'Listening… click stop to transcribe' : "Ask e.g. 'headphones under $400'..."}
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={loading || recording}
            />
            <IconButton type="submit" color="primary" disabled={loading || !input.trim()} aria-label="Send message">
              <SendIcon />
            </IconButton>
          </Stack>
        </Box>
      </Drawer>
    </>
  );
}

export default AiShoppingAssistant;
