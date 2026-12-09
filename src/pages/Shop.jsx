import * as React from 'react';
import {
  Grid,
  Typography,
  Container,
  Box,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Pagination,
  CircularProgress,
  Alert,
  Chip,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Paper,
  Divider,
} from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import SortIcon from '@mui/icons-material/Sort';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import ProductCard from '../components/ProductCard';
import '../App.css';
import { useNotifier } from '../context/NotificationProvider';
import { apiClient } from '../services/apiClient';

const itemsPerPage = 6;

function Shop({ products: propProducts, addToCart, loading: propLoading, error: propError }) {
  const isControlledByProps = propProducts !== undefined;
  const [categoryFilter, setCategoryFilter] = React.useState(() => {
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const cat = params.get('category');
    return cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : 'all';
  });
  const [viewFilter, setViewFilter] = React.useState('all');
  const [page, setPage] = React.useState(1);
  const [animatedCards, setAnimatedCards] = React.useState([]);
  const [sortOption, setSortOption] = React.useState('featured');
  const [serverProducts, setServerProducts] = React.useState([]);
  const [serverCategories, setServerCategories] = React.useState([]);
  const [serverPages, setServerPages] = React.useState(1);
  const [serverLoading, setServerLoading] = React.useState(!isControlledByProps);
  const [serverError, setServerError] = React.useState(null);
  const { notify } = useNotifier();

  const capitalizeCategory = React.useCallback(category => (category ? category.charAt(0).toUpperCase() + category.slice(1) : ''), []);

  React.useEffect(() => {
    if (isControlledByProps || typeof apiClient.get !== 'function') return;
    let active = true;
    apiClient
      .get('products/categories')
      .then(({ data }) => {
        if (active && Array.isArray(data?.categories)) {
          setServerCategories(data.categories.map(capitalizeCategory));
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [isControlledByProps, capitalizeCategory]);

  React.useEffect(() => {
    if (isControlledByProps || typeof apiClient.get !== 'function') return;
    let active = true;
    setServerLoading(true);
    setServerError(null);

    apiClient
      .get('products', {
        params: {
          page,
          limit: itemsPerPage,
          category: categoryFilter === 'all' ? 'all' : categoryFilter.toLowerCase(),
          inStock: viewFilter === 'inStock' ? 'true' : undefined,
          featured: viewFilter === 'featured' ? 'true' : undefined,
          sort: sortOption,
        },
      })
      .then(({ data }) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.products || [];
        setServerProducts(
          list.map(p => ({
            ...p,
            _id: p._id || p.id,
            id: p._id || p.id,
          }))
        );
        setServerPages(Math.max(1, Number(data?.pagination?.pages || 1)));
      })
      .catch(err => {
        if (active) setServerError(err);
      })
      .finally(() => {
        if (active) setServerLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isControlledByProps, page, categoryFilter, viewFilter, sortOption]);

  const products = isControlledByProps ? propProducts || [] : serverProducts;
  const loading = isControlledByProps ? Boolean(propLoading) : serverLoading;
  const error = isControlledByProps ? propError : serverError;

  const uniqueCategories = React.useMemo(() => {
    if (!isControlledByProps && serverCategories.length > 0) {
      return Array.from(new Set(serverCategories)).sort();
    }
    const bucket = new Set();
    products.forEach(product => {
      if (product?.category) {
        bucket.add(capitalizeCategory(product.category));
      }
    });
    return Array.from(bucket).sort();
  }, [isControlledByProps, serverCategories, products, capitalizeCategory]);

  React.useEffect(() => {
    if (!isControlledByProps) return;
    const params = new URLSearchParams(window.location.search);
    const categoryParam = params.get('category');
    if (categoryParam) {
      const formatted = capitalizeCategory(categoryParam);
      if (formatted && (formatted === 'All' || uniqueCategories.includes(formatted))) {
        setCategoryFilter(formatted === 'All' ? 'all' : formatted);
        setPage(1);
      }
    }
  }, [isControlledByProps, uniqueCategories, capitalizeCategory]);

  const filteredProducts = React.useMemo(() => {
    if (!isControlledByProps) return products;
    const base = categoryFilter === 'all' ? products : products.filter(product => capitalizeCategory(product.category) === categoryFilter);

    const sorted = [...base].sort((a, b) => {
      switch (sortOption) {
        case 'priceLow':
          return (a.price || 0) - (b.price || 0);
        case 'priceHigh':
          return (b.price || 0) - (a.price || 0);
        case 'rating':
          return (b.rating || 0) - (a.rating || 0);
        case 'newest':
          return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        default:
          return 0;
      }
    });

    if (viewFilter === 'inStock') {
      return sorted.filter(product => typeof product.stock === 'number' && product.stock > 0);
    }
    if (viewFilter === 'featured') {
      return sorted.filter(product => product.isFeatured || (product.rating || 0) >= 4.5);
    }
    return sorted;
  }, [isControlledByProps, products, categoryFilter, sortOption, viewFilter, capitalizeCategory]);

  const pageCount = isControlledByProps ? Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage)) : serverPages;
  const startIndex = (page - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const productsToShow = isControlledByProps ? filteredProducts.slice(startIndex, endIndex) : filteredProducts;

  const handlePageChange = (_event, value) => {
    setPage(value);
    setAnimatedCards([]);
  };

  const handleCategoryChange = event => {
    setCategoryFilter(event.target.value);
    setPage(1);
    setAnimatedCards([]);
  };

  const handleSortChange = event => {
    setSortOption(event.target.value);
    setPage(1);
  };

  const handleViewChange = (_event, nextView) => {
    if (nextView !== null) {
      setViewFilter(nextView);
      setPage(1);
    }
  };

  const handleQuickSelect = category => {
    setCategoryFilter(category);
    setPage(1);
    notify({ severity: 'info', message: `Showing ${category === 'all' ? 'all' : category} products` });
  };

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setAnimatedCards(productsToShow.map((_, index) => index));
    }, 100);

    return () => clearTimeout(timer);
  }, [productsToShow]);

  if (loading) {
    return (
      <Box
        sx={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          backgroundColor: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ pb: 8 }}>
      <Paper
        elevation={0}
        sx={{ p: { xs: 3, md: 5 }, borderRadius: 4, mb: 4, background: 'linear-gradient(120deg, rgba(40,116,240,0.12) 0%, rgba(63,81,181,0.08) 100%)' }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }}>
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 700 }}>
              Shop
            </Typography>
            <Typography variant="body1" sx={{ mt: 1, color: 'text.secondary', maxWidth: 520 }}>
              Browse our curated collection of tech essentials. Filter by category, availability, and sort to find your perfect match.
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <ToggleButtonGroup value={viewFilter} exclusive onChange={handleViewChange} size="small">
              <ToggleButton value="all">
                <FilterAltIcon fontSize="small" sx={{ mr: 0.5 }} /> All
              </ToggleButton>
              <ToggleButton value="inStock">In stock</ToggleButton>
              <ToggleButton value="featured">Featured</ToggleButton>
            </ToggleButtonGroup>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel id="sort-label">
                <SortIcon />
              </InputLabel>
              <Select labelId="sort-label" id="sort-select" value={sortOption} label="Sort" onChange={handleSortChange}>
                <MenuItem value="featured">Featured</MenuItem>
                <MenuItem value="priceLow">Price: Low to High</MenuItem>
                <MenuItem value="priceHigh">Price: High to Low</MenuItem>
                <MenuItem value="rating">Top Rated</MenuItem>
                <MenuItem value="newest">Newest</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </Stack>
      </Paper>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error.message || 'Unable to load products right now. Please try again shortly.'}
        </Alert>
      )}

      <Paper elevation={0} sx={{ p: { xs: 2, md: 3 }, borderRadius: 4, mb: 4 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
          <TuneIcon color="primary" />
          <Typography variant="subtitle1" fontWeight={700}>
            Quick filters
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip label="All" color={categoryFilter === 'all' ? 'primary' : 'default'} onClick={() => handleQuickSelect('all')} />
          {uniqueCategories.map(category => (
            <Chip key={category} label={category} color={categoryFilter === category ? 'primary' : 'default'} onClick={() => handleQuickSelect(category)} />
          ))}
        </Stack>
        <Divider sx={{ my: 2 }} />
        <FormControl fullWidth size="small">
          <InputLabel id="category-filter-label">Filter by Category</InputLabel>
          <Select labelId="category-filter-label" id="category-filter" value={categoryFilter} label="Filter by Category" onChange={handleCategoryChange}>
            <MenuItem value="all">All Categories</MenuItem>
            {uniqueCategories.map(category => (
              <MenuItem key={category} value={category}>
                {category}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Paper>

      <Grid container spacing={3}>
        {productsToShow.map((product, index) => (
          <Grid item key={product.id} xs={12} sm={6} md={4} className={animatedCards.includes(index) ? 'product-card-animated' : ''}>
            <ProductCard product={product} addToCart={addToCart} />
          </Grid>
        ))}
      </Grid>

      {!productsToShow.length && !loading && (
        <Alert severity="info" sx={{ mt: 4 }}>
          No products matched your filters. Try adjusting categories or sorting options.
        </Alert>
      )}

      {pageCount > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4, mb: 3 }}>
          <Pagination count={pageCount} page={page} onChange={handlePageChange} color="primary" />
        </Box>
      )}
    </Container>
  );
}

export default Shop;
