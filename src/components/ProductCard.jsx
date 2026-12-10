import * as React from 'react';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import CardMedia from '@mui/material/CardMedia';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Chip from '@mui/material/Chip';
import Rating from '@mui/material/Rating';
import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import { useNavigate } from 'react-router-dom';
import { useCompare } from '../context/CompareContext';
import { PRODUCT_IMAGE_FALLBACK, handleProductImageError } from '../utils/productImage';

export default function ProductCard({ product, addToCart }) {
  const navigate = useNavigate();
  const { toggleCompare, isCompared } = useCompare();

  const canonicalId = product?._id || product?.id;
  const compared = isCompared(canonicalId);
  const formattedCategory = product?.category ? product.category.charAt(0).toUpperCase() + product.category.slice(1) : null;
  const ratingValue = typeof product?.rating === 'number' ? product.rating : null;
  const reviewCount = typeof product?.numReviews === 'number' ? product.numReviews : null;

  const handleViewDetails = () => {
    if (!canonicalId) {
      return;
    }
    navigate(`/product/${canonicalId}`);
  };

  const handleCardClick = event => {
    if (!canonicalId) return;
    const button = event.target.closest('button');
    if (button) return;
    handleViewDetails();
  };

  return (
    <Card
      sx={{
        height: '100%',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        transition: 'transform 0.2s ease, box-shadow 0.2s ease',
        '&:hover': {
          transform: 'translateY(-6px)',
          boxShadow: '0 24px 38px rgba(15, 23, 42, 0.12)',
        },
      }}
      onClick={handleCardClick}
    >
      <Box sx={{ position: 'relative', pt: '75%', overflow: 'hidden', borderRadius: '18px 18px 0 0' }}>
        <CardMedia
          component="img"
          alt={product.name}
          src={product.image || PRODUCT_IMAGE_FALLBACK}
          loading="eager"
          referrerPolicy="no-referrer"
          onError={handleProductImageError}
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transition: 'transform 0.3s ease',
            '&:hover': {
              transform: 'scale(1.04)',
            },
          }}
        />
        {formattedCategory && (
          <Chip
            size="small"
            label={formattedCategory}
            color="primary"
            sx={{
              position: 'absolute',
              top: 16,
              left: 16,
              bgcolor: 'rgba(40,116,240,0.92)',
              color: '#fff',
              fontWeight: 600,
            }}
          />
        )}
      </Box>

      <CardContent>
        <Typography gutterBottom variant="h5" component="div">
          {product.name}
        </Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          {product.description}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5 }}>
          <Typography variant="h6" color="primary" sx={{ fontWeight: 700 }}>
            ${product.price.toFixed(2)}
          </Typography>
          {ratingValue !== null && (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Rating name={`rating-${canonicalId}`} value={ratingValue} precision={0.5} readOnly size="small" />
              {reviewCount !== null && (
                <Typography variant="caption" color="text.secondary">
                  ({reviewCount})
                </Typography>
              )}
            </Stack>
          )}
        </Stack>
        {typeof product?.stock === 'number' && (
          <Typography variant="caption" color={product.stock > 5 ? 'success.main' : 'warning.main'} sx={{ mt: 1, display: 'block' }}>
            {product.stock > 5 ? `${product.stock} in stock` : 'Limited stock available'}
          </Typography>
        )}
      </CardContent>

      <CardActions disableSpacing sx={{ justifyContent: 'space-between', px: 2, pb: 2, mt: 'auto', flexWrap: 'wrap', gap: 0.75 }}>
        <Button
          size="small"
          variant="contained"
          onClick={event => {
            event.stopPropagation();
            addToCart(product);
          }}
        >
          Add to Cart
        </Button>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Tooltip title={compared ? 'Remove from comparison' : 'Compare side-by-side'} arrow>
            <Button
              size="small"
              variant={compared ? 'contained' : 'text'}
              color={compared ? 'secondary' : 'primary'}
              startIcon={<CompareArrowsIcon fontSize="small" />}
              onClick={event => {
                event.stopPropagation();
                toggleCompare(product);
              }}
            >
              {compared ? 'Added' : 'Compare'}
            </Button>
          </Tooltip>
          <Tooltip title="See full specs" arrow>
            <Button
              size="small"
              color="inherit"
              onClick={event => {
                event.stopPropagation();
                handleViewDetails();
              }}
            >
              View Details
            </Button>
          </Tooltip>
        </Stack>
      </CardActions>
    </Card>
  );
}
