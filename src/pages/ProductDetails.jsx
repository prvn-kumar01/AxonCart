import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CardMedia,
  Chip,
  CircularProgress,
  Collapse,
  Container,
  Grid,
  Paper,
  Rating,
  Stack,
  Typography,
  TextField,
  Divider,
} from '@mui/material';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import RefreshIcon from '@mui/icons-material/Refresh';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import { apiClient, withRetry } from '../services/apiClient';
import { useNotifier } from '../context/NotificationProvider';
import { useCompare } from '../context/CompareContext';
import { PRODUCT_IMAGE_FALLBACK, handleProductImageError } from '../utils/productImage';
import { useGearLocker } from '../context/GearLockerContext';

function SimilarProductsError({ onRetry }) {
  const [showDetails, setShowDetails] = React.useState(false);

  return (
    <Alert
      severity="warning"
      variant="outlined"
      icon={<CloudOffIcon fontSize="inherit" />}
      sx={{
        borderRadius: 2,
        borderWidth: 2,
        alignItems: 'center',
        background: theme => `linear-gradient(180deg, ${theme.palette.background.paper} 0%, ${theme.palette.action.hover} 100%)`,
        '& .MuiAlert-message': { width: '100%' },
      }}
      action={
        <Button size="small" startIcon={<RefreshIcon />} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      <AlertTitle>Similar products unavailable</AlertTitle>
      We couldn’t load recommendations right now. Please try again in a moment.
      <Box sx={{ mt: 1 }}>
        <Button
          size="small"
          endIcon={
            <ExpandMoreIcon
              sx={{
                transform: showDetails ? 'rotate(180deg)' : 'none',
                transition: '0.2s',
              }}
            />
          }
          onClick={() => setShowDetails(v => !v)}
        >
          {showDetails ? 'Hide details' : 'Show details'}
        </Button>
        <Collapse in={showDetails}>
          <Paper
            variant="outlined"
            sx={{
              p: 1.5,
              mt: 1,
              bgcolor: theme => theme.palette.action.hover,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            Recommendation service is temporarily unreachable. Configure Pinecone and Gemini keys in backend environment or retry to trigger catalog fallback
            matching.
          </Paper>
        </Collapse>
      </Box>
    </Alert>
  );
}

function ProductDetails({ addToCart, cart = [] }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [userRating, setUserRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewUserName, setReviewUserName] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const [recommended, setRecommended] = useState([]);
  const [recLoading, setRecLoading] = useState(true);
  const [similarError, setSimilarError] = useState(false);

  const [bundle, setBundle] = useState([]);
  const [bundleLoading, setBundleLoading] = useState(true);

  const [insightsData, setInsightsData] = useState(null);
  const [compatReport, setCompatReport] = useState(null);
  const [compatLoading, setCompatLoading] = useState(false);

  const { notify } = useNotifier();
  const { toggleCompare, isCompared } = useCompare();
  const { gearLocker } = useGearLocker();

  const normalizeProduct = useCallback(prod => {
    if (!prod || typeof prod !== 'object') return null;
    const candidate = prod._id ?? prod.id ?? prod.mongoId ?? prod?.metadata?.mongoId;
    const normalizedId = candidate !== undefined && candidate !== null ? `${candidate}` : undefined;

    return normalizedId
      ? {
          ...prod,
          id: normalizedId,
          _id: normalizedId,
        }
      : { ...prod };
  }, []);

  const recordVisit = useCallback(
    prod => {
      try {
        const normalized = normalizeProduct(prod);
        if (!normalized?.id) return;

        const key = 'visitedProducts';
        const raw = localStorage.getItem(key);
        const parsed = raw ? JSON.parse(raw) : [];
        const stored = Array.isArray(parsed) ? parsed : [];
        const filtered = stored.filter(item => item.id !== normalized.id);
        const next = [
          ...filtered,
          {
            id: normalized.id,
            name: normalized.name,
            image: normalized.image,
            price: normalized.price,
            visitedAt: Date.now(),
          },
        ].slice(-12);
        localStorage.setItem(key, JSON.stringify(next));
      } catch (storageError) {
        console.warn('Unable to track visited product', storageError);
      }
    },
    [normalizeProduct]
  );

  const fetchRecommended = useCallback(async () => {
    setRecLoading(true);
    setSimilarError(false);
    try {
      const { data: recs } = await withRetry(() => apiClient.get(`products/${id}/similar`));
      if (!Array.isArray(recs)) {
        setRecommended([]);
        return;
      }
      const normalized = recs
        .map(item => normalizeProduct(item))
        .filter(Boolean)
        .filter((item, index, self) => item.id && self.findIndex(other => other.id === item.id) === index)
        .filter(item => item.id !== `${id}`);
      setRecommended(normalized);
    } catch (err) {
      console.error('Error fetching recommendations:', err);
      setSimilarError(true);
      setRecommended([]);
    } finally {
      setRecLoading(false);
    }
  }, [id, normalizeProduct]);

  const fetchBundle = useCallback(async () => {
    setBundleLoading(true);
    try {
      const { data: bndl } = await withRetry(() => apiClient.get(`products/${id}/bundle`));
      if (!Array.isArray(bndl)) {
        setBundle([]);
        return;
      }
      const normalized = bndl.map(normalizeProduct).filter(Boolean);
      setBundle(normalized);
    } catch (err) {
      console.error('Error fetching bundle:', err);
      setBundle([]);
    } finally {
      setBundleLoading(false);
    }
  }, [id, normalizeProduct]);

  const fetchInsights = useCallback(async () => {
    if (typeof apiClient.get !== 'function') return;
    try {
      const { data } = await apiClient.get(`products/${id}/insights`);
      setInsightsData(data);
    } catch (_err) {
      setInsightsData(null);
    }
  }, [id]);

  const checkCompatibility = useCallback(async () => {
    if (!product?.id) return;
    setCompatLoading(true);
    try {
      const ids = Array.from(new Set([product.id, ...cart.map(c => String(c._id || c.id)).filter(Boolean)]));
      const { data } = await apiClient.post('ai/compatibility', {
        productIds: ids,
        ownedGear: gearLocker,
      });
      setCompatReport(data);
    } catch (err) {
      notify({ severity: 'error', message: err?.response?.data?.error || 'Could not verify setup compatibility.' });
    } finally {
      setCompatLoading(false);
    }
  }, [cart, gearLocker, notify, product]);

  const fetchProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCompatReport(null);
    try {
      const { data } = await withRetry(() => apiClient.get(`products/${id}`));
      const normalized = normalizeProduct(data);
      if (!normalized?.id) {
        throw new Error('Product not found');
      }
      setProduct(normalized);
      setUserRating(normalized.rating || 0);
      recordVisit(normalized);
      fetchRecommended();
      fetchBundle();
      fetchInsights();
    } catch (err) {
      console.error('Error fetching product details:', err);
      setProduct(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [fetchBundle, fetchInsights, fetchRecommended, id, normalizeProduct, recordVisit]);

  useEffect(() => {
    fetchProduct();
  }, [fetchProduct]);

  const formatCategory = value => {
    if (typeof value !== 'string' || !value.length) {
      return 'Uncategorized';
    }
    return value.charAt(0).toUpperCase() + value.slice(1);
  };

  const handleAddToCart = useCallback(() => {
    if (product) {
      addToCart(product);
    }
  }, [addToCart, product]);

  const submitReview = async () => {
    if (!reviewComment.trim()) {
      notify({ severity: 'warning', message: 'Please write a comment for your review.' });
      return;
    }
    setIsSubmittingReview(true);
    try {
      const { data } = await apiClient.post(`products/${id}/reviews`, {
        rating: userRating || 5,
        comment: reviewComment,
        userName: reviewUserName || 'Anonymous',
      });
      setProduct(normalizeProduct(data));
      setReviewComment('');
      setReviewUserName('');
      notify({ severity: 'success', message: 'Review submitted! It may take a moment for the AI to summarize.' });
    } catch (err) {
      console.error('Error submitting review:', err);
      notify({ severity: 'error', message: 'Could not submit your review right now.' });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <Container sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '50vh' }}>
        <CircularProgress />
      </Container>
    );
  }

  if (error || !product) {
    return (
      <Container maxWidth="sm" sx={{ py: 10 }}>
        <Paper elevation={0} sx={{ p: { xs: 3, md: 5 }, textAlign: 'center', borderRadius: 4 }}>
          <Typography variant="h4" gutterBottom>
            We could not load this product.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            The product may have been removed or is temporarily unavailable. Please refresh or browse the latest releases.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center">
            <Button variant="contained" onClick={fetchProduct} startIcon={<RefreshIcon />}>
              Try again
            </Button>
            <Button variant="outlined" onClick={() => navigate('/shop')}>
              Back to shop
            </Button>
          </Stack>
        </Paper>
      </Container>
    );
  }

  return (
    <Container maxWidth="md" sx={{ mt: 4, pb: 6 }}>
      <Paper elevation={3} sx={{ p: 3 }}>
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <img
              src={product.image || PRODUCT_IMAGE_FALLBACK}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={handleProductImageError}
              style={{ width: '100%', maxHeight: '400px', objectFit: 'contain' }}
            />
          </Grid>

          <Grid item xs={12} md={6}>
            <Typography variant="h4" gutterBottom>
              {product.name}
            </Typography>
            <Typography variant="h6" color="text.secondary" gutterBottom>
              Brand: {product.brand || 'AxonCart'}
            </Typography>
            <Typography variant="h6" color="text.secondary" gutterBottom>
              Category: {formatCategory(product.category)}
            </Typography>
            <Typography variant="h6" color="primary" gutterBottom>
              ${product.price}
            </Typography>
            {product.seoDescription && (
              <Typography variant="body1" sx={{ fontStyle: 'italic', color: 'text.secondary', mb: 2, p: 2, bgcolor: 'action.hover', borderRadius: 2 }}>
                <AutoAwesomeIcon color="primary" sx={{ fontSize: 16, mr: 1, verticalAlign: 'middle' }} />"{product.seoDescription}"
              </Typography>
            )}
            <Typography variant="body1" gutterBottom>
              {product.description}
            </Typography>

            <Box sx={{ display: 'flex', alignItems: 'center', my: 1 }}>
              <Typography variant="body2" color="text.secondary" sx={{ mr: 1 }}>
                In Stock:
              </Typography>
              <Chip
                label={product.stock > 0 ? `${product.stock} Available` : 'Out of Stock'}
                color={product.stock > 0 ? 'success' : 'error'}
                sx={{ maxWidth: '200px' }}
              />
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', mt: 1, mb: 2 }}>
              <Rating value={userRating} precision={0.5} readOnly sx={{ mr: 1 }} />
              <Typography variant="body2" color="text.secondary">
                ({product.numReviews || 0} Reviews)
              </Typography>
            </Box>

            <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
              <Button variant="contained" color="primary" onClick={handleAddToCart}>
                Add to Cart
              </Button>
              <Button
                variant={isCompared(product.id) ? 'contained' : 'outlined'}
                color="secondary"
                startIcon={<CompareArrowsIcon />}
                onClick={() => toggleCompare(product)}
              >
                {isCompared(product.id) ? 'Added to Compare' : 'Compare'}
              </Button>
              <Button variant="outlined" startIcon={<VerifiedUserIcon />} onClick={checkCompatibility} disabled={compatLoading}>
                {compatLoading ? 'Checking…' : 'Check Setup Compatibility'}
              </Button>
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      {compatReport && (
        <Alert severity={compatReport.compatible && !compatReport.duplicates?.length ? 'success' : 'warning'} sx={{ mt: 3, borderRadius: 3 }}>
          <AlertTitle>{compatReport.advice?.summary || 'Setup Compatibility Check'}</AlertTitle>
          {(compatReport.warnings || []).map((w, idx) => (
            <Typography key={`w-${idx}`} variant="body2">
              • {w}
            </Typography>
          ))}
          {(compatReport.duplicates || []).map((d, idx) => (
            <Typography key={`d-${idx}`} variant="body2">
              • {d}
            </Typography>
          ))}
          {compatReport.compatible && !compatReport.duplicates?.length && (
            <Typography variant="body2">Works cleanly with your current cart and Gear Locker ({gearLocker.length} items).</Typography>
          )}
        </Alert>
      )}

      {(insightsData?.aiInsights || product?.aiInsights) && (
        <Paper elevation={0} sx={{ p: 3, mt: 4, borderRadius: 3, border: '1px solid rgba(40,116,240,0.2)', bgcolor: 'rgba(40,116,240,0.03)' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <AutoAwesomeIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                Should You Buy This?
              </Typography>
            </Stack>
            {insightsData?.specs?.ecosystem && (
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip size="small" label={insightsData.specs.ecosystem} color="primary" variant="outlined" />
                {(insightsData.specs.ports || []).slice(0, 2).map(port => (
                  <Chip key={port} size="small" label={port} variant="outlined" />
                ))}
              </Stack>
            )}
          </Stack>

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Paper variant="outlined" sx={{ p: 2, height: '100%', borderRadius: 2, borderColor: 'success.light' }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <CheckCircleOutlineIcon color="success" fontSize="small" />
                  <Typography variant="subtitle2" fontWeight={700} color="success.main">
                    Best Fit For
                  </Typography>
                </Stack>
                {((insightsData?.aiInsights || product.aiInsights).bestFitFor || []).map((line, i) => (
                  <Typography key={i} variant="body2" sx={{ mb: 0.5 }}>
                    • {line}
                  </Typography>
                ))}
              </Paper>
            </Grid>
            <Grid item xs={12} md={6}>
              <Paper variant="outlined" sx={{ p: 2, height: '100%', borderRadius: 2, borderColor: 'warning.light' }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <WarningAmberIcon color="warning" fontSize="small" />
                  <Typography variant="subtitle2" fontWeight={700} color="warning.dark">
                    Skip This If
                  </Typography>
                </Stack>
                {((insightsData?.aiInsights || product.aiInsights).skipIf || []).map((line, i) => (
                  <Typography key={i} variant="body2" sx={{ mb: 0.5 }}>
                    • {line}
                  </Typography>
                ))}
              </Paper>
            </Grid>
          </Grid>

          {(insightsData?.aiInsights || product.aiInsights).missingInBoxNotes && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
              <strong>Setup Note:</strong> {(insightsData?.aiInsights || product.aiInsights).missingInBoxNotes}
            </Typography>
          )}
        </Paper>
      )}

      {/* Complete the Setup (AI Bundle) */}
      <Box sx={{ mt: 5 }}>
        <Typography variant="h5" gutterBottom sx={{ display: 'flex', alignItems: 'center' }}>
          <AutoAwesomeIcon color="secondary" sx={{ mr: 1 }} /> Complete the Setup
        </Typography>

        {bundleLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
            <CircularProgress size={24} />
          </Box>
        ) : bundle.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No compatible accessories found at the moment.
          </Typography>
        ) : (
          <Grid container spacing={3}>
            {bundle.map(b => (
              <Grid item xs={12} sm={4} key={b.id}>
                <Card elevation={2} sx={{ height: '100%' }}>
                  <CardActionArea onClick={() => navigate(`/product/${b.id}`)}>
                    <CardMedia
                      component="img"
                      height="120"
                      image={b.image || PRODUCT_IMAGE_FALLBACK}
                      alt={b.name}
                      referrerPolicy="no-referrer"
                      onError={handleProductImageError}
                      sx={{ objectFit: 'contain', p: 1 }}
                    />
                    <CardContent>
                      <Typography variant="subtitle2" gutterBottom noWrap>
                        {b.name}
                      </Typography>
                      <Typography variant="body2" color="primary">
                        ${b.price}
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      {/* Recommended (Similar) */}
      <Box sx={{ mt: 5 }}>
        <Typography variant="h5" gutterBottom>
          Similar Products
        </Typography>

        {recLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
            <CircularProgress size={32} />
          </Box>
        ) : recommended.length === 0 ? (
          similarError ? (
            <SimilarProductsError onRetry={fetchRecommended} />
          ) : (
            <Typography variant="body2" color="text.secondary">
              We are curating recommendations for this product. Check back soon for more gear.
            </Typography>
          )
        ) : (
          <Grid container spacing={3}>
            {recommended.map(rec => (
              <Grid item xs={12} sm={6} md={4} key={rec.id}>
                <Card elevation={4} sx={{ height: '100%' }}>
                  <CardActionArea onClick={() => navigate(`/product/${rec.id}`)}>
                    <CardMedia
                      component="img"
                      height="160"
                      image={rec.image || PRODUCT_IMAGE_FALLBACK}
                      alt={rec.name}
                      referrerPolicy="no-referrer"
                      onError={handleProductImageError}
                      sx={{ objectFit: 'contain', p: 2 }}
                    />
                    <CardContent>
                      <Typography variant="subtitle1" gutterBottom noWrap>
                        {rec.name}
                      </Typography>
                      <Typography variant="h6" color="primary">
                        ${rec.price}
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      {/* Customer Reviews Section */}
      <Box sx={{ mt: 5 }}>
        <Typography variant="h5" gutterBottom>
          Customer Reviews
        </Typography>

        {/* AI Review Summary */}
        {product.aiReviewSummary && (
          <Paper elevation={1} sx={{ p: 2, mb: 3, bgcolor: '#f5f5f5', borderLeft: '4px solid #1976d2' }}>
            <Typography variant="subtitle2" color="primary" sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <AutoAwesomeIcon sx={{ fontSize: 18, mr: 1 }} /> AI Review Summary
            </Typography>
            <Typography variant="body2" style={{ whiteSpace: 'pre-line' }}>
              {product.aiReviewSummary}
            </Typography>
          </Paper>
        )}

        <Paper elevation={2} sx={{ p: 3, mb: 4 }}>
          <Typography variant="h6" gutterBottom>
            Write a Review
          </Typography>
          <Stack spacing={2}>
            <Box>
              <Typography component="legend">Rating</Typography>
              <Rating
                name="user-rating"
                value={userRating}
                onChange={(_event, newValue) => {
                  setUserRating(newValue);
                }}
              />
            </Box>
            <TextField label="Your Name (Optional)" variant="outlined" size="small" value={reviewUserName} onChange={e => setReviewUserName(e.target.value)} />
            <TextField label="Review Comment" variant="outlined" multiline rows={3} value={reviewComment} onChange={e => setReviewComment(e.target.value)} />
            <Button
              variant="contained"
              color="primary"
              onClick={submitReview}
              disabled={isSubmittingReview || !reviewComment.trim()}
              sx={{ alignSelf: 'flex-start' }}
            >
              {isSubmittingReview ? 'Submitting...' : 'Submit Review'}
            </Button>
          </Stack>
        </Paper>

        <Box>
          {product.reviews && product.reviews.length > 0 ? (
            product.reviews.map((r, idx) => (
              <Box key={idx} sx={{ mb: 2 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle2">{r.userName || 'Anonymous'}</Typography>
                  {r.verifiedPurchase && <Chip size="small" label="Verified Buyer" color="success" variant="outlined" />}
                </Stack>
                <Rating value={r.rating} readOnly size="small" />
                <Typography variant="body2">{r.comment}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {new Date(r.createdAt).toLocaleDateString()}
                </Typography>
                <Divider sx={{ mt: 2 }} />
              </Box>
            ))
          ) : (
            <Typography variant="body2" color="text.secondary">
              No reviews yet. Be the first to review!
            </Typography>
          )}
        </Box>
      </Box>
    </Container>
  );
}

export default ProductDetails;
