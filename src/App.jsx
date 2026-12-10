import * as React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Box, CircularProgress, Container, CssBaseline } from '@mui/material';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import NavigationBar from './components/NavigationBar';
import Home from './pages/Home';
import NotFoundPage from './pages/NotFoundPage';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import AiShoppingAssistant from './components/AiShoppingAssistant';
import SetupLoadoutBuilder from './components/SetupLoadoutBuilder';
import CompareBar from './components/CompareBar';
import CompareModal from './components/CompareModal';
import { AuthProvider } from './context/AuthContext';
import { CompareProvider } from './context/CompareContext';
import { GearLockerProvider } from './context/GearLockerContext';
import { apiClient, withRetry } from './services/apiClient';
import { useNotifier } from './context/NotificationProvider';

const Shop = React.lazy(() => import('./pages/Shop'));
const Cart = React.lazy(() => import('./pages/Cart'));
const Checkout = React.lazy(() => import('./pages/Checkout'));
const OrderSuccess = React.lazy(() => import('./pages/OrderSuccess'));
const ProductDetails = React.lazy(() => import('./pages/ProductDetails'));
const Login = React.lazy(() => import('./pages/Login'));
const Register = React.lazy(() => import('./pages/Register'));
const ForgotPassword = React.lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = React.lazy(() => import('./pages/ResetPassword'));
const About = React.lazy(() => import('./pages/About'));
const Support = React.lazy(() => import('./pages/Support'));
const Terms = React.lazy(() => import('./pages/Terms'));
const Privacy = React.lazy(() => import('./pages/Privacy'));
const ShippingReturns = React.lazy(() => import('./pages/ShippingReturns'));
const OrderTracking = React.lazy(() => import('./pages/OrderTracking'));
const MyOrders = React.lazy(() => import('./pages/MyOrders'));
const GearLocker = React.lazy(() => import('./pages/GearLocker'));
const WorkspaceAudit = React.lazy(() => import('./pages/WorkspaceAudit'));
const AdminDashboard = React.lazy(() => import('./pages/AdminDashboard'));

function RouteLoadingFallback() {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
      <CircularProgress />
    </Box>
  );
}

const theme = createTheme({
  palette: {
    primary: {
      main: '#2874f0',
    },
    secondary: {
      main: '#f50057',
    },
    background: {
      default: '#f4f7fb',
      paper: '#ffffff',
    },
    text: {
      primary: '#1f2933',
      secondary: '#4b5563',
    },
  },
  typography: {
    fontFamily: 'Poppins, sans-serif',
    h3: {
      fontWeight: 700,
    },
    h4: {
      fontWeight: 700,
    },
    button: {
      fontWeight: 600,
      textTransform: 'none',
    },
  },
  shape: {
    borderRadius: 14,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 999,
          textTransform: 'none',
          paddingInline: 20,
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 18,
          boxShadow: '0 16px 30px rgba(40, 116, 240, 0.08)',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 18,
          boxShadow: '0 18px 42px rgba(15, 23, 42, 0.08)',
        },
      },
    },
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: '#f4f7fb',
        },
      },
    },
  },
});

function App() {
  const [products, setProducts] = React.useState([]);
  const [cart, setCart] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const { notify } = useNotifier();

  React.useEffect(() => {
    try {
      const storedCart = JSON.parse(localStorage.getItem('axonCart'));
      if (Array.isArray(storedCart) && storedCart.length) {
        setCart(storedCart);
      }
    } catch (storageError) {
      console.warn('Unable to restore saved cart', storageError);
    }
  }, []);

  React.useEffect(() => {
    localStorage.setItem('axonCart', JSON.stringify(cart));
  }, [cart]);

  React.useEffect(() => {
    let active = true;

    const fetchShowcaseAndValidateCart = async () => {
      setError(null);
      try {
        const { data } = await withRetry(() => apiClient.get('products', { params: { page: 1, limit: 12 } }));
        const rawList = Array.isArray(data) ? data : data?.products;
        if (!Array.isArray(rawList)) {
          throw new Error('Unexpected products response.');
        }
        const normalized = rawList.map(product => {
          const canonicalId = product?._id || product?.id;
          return {
            ...product,
            _id: canonicalId,
            id: canonicalId,
          };
        });
        if (!active) return;
        setProducts(normalized);

        let storedCartIds = [];
        try {
          const parsed = JSON.parse(localStorage.getItem('axonCart'));
          if (Array.isArray(parsed) && parsed.length) {
            storedCartIds = parsed.map(item => String(item?._id || item?.id)).filter(id => /^[a-f\d]{24}$/i.test(id));
          }
        } catch (_err) {
          storedCartIds = [];
        }

        if (storedCartIds.length > 0 && typeof apiClient.post === 'function') {
          const validateRes = await apiClient.post('products/validate', { ids: storedCartIds }).catch(() => null);
          const validProducts = validateRes?.data?.products;
          if (active && Array.isArray(validProducts)) {
            const validIds = new Set(validProducts.map(item => String(item.id || item._id)));
            let removedCount = 0;
            setCart(prevCart => {
              if (!Array.isArray(prevCart) || !prevCart.length) return prevCart;
              const sanitized = prevCart.filter(item => {
                const itemId = item?._id || item?.id;
                return itemId && validIds.has(String(itemId));
              });
              removedCount = prevCart.length - sanitized.length;
              return sanitized;
            });
            if (removedCount > 0) {
              notify({ severity: 'info', message: 'We refreshed your cart to remove items that are no longer available.' });
            }
          }
        }
      } catch (err) {
        if (!active) return;
        console.error('Error fetching showcase products:', err);
        setProducts([]);
        setError(err);
        notify({ severity: 'error', message: 'Unable to load products. Please try again shortly.' });
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchShowcaseAndValidateCart();

    return () => {
      active = false;
    };
  }, [notify]);

  const addToCart = React.useCallback(
    product => {
      if (!product) return;
      const canonicalId = product._id || product.id;
      if (!canonicalId) {
        notify({ severity: 'error', message: 'Unable to add this product right now.' });
        return;
      }
      if (typeof product.stock === 'number' && product.stock <= 0) {
        notify({ severity: 'warning', message: 'This item is currently out of stock.' });
        return;
      }
      setCart(prevCart => {
        const existingIndex = prevCart.findIndex(item => item.id === canonicalId || item._id === canonicalId);
        if (existingIndex !== -1) {
          const existing = prevCart[existingIndex];
          const nextQty = (existing.quantity || 1) + 1;
          const maxStock = typeof product.stock === 'number' ? product.stock : existing.stock;
          if (typeof maxStock === 'number' && nextQty > maxStock) {
            notify({ severity: 'info', message: `Only ${maxStock} left in stock.` });
            return prevCart;
          }
          notify({ severity: 'success', message: `Updated quantity (${nextQty}) in cart.` });
          return prevCart.map((item, idx) => (idx === existingIndex ? { ...item, quantity: nextQty } : item));
        }
        notify({ severity: 'success', message: 'Added to cart!' });
        const normalized = { ...product, id: canonicalId, _id: canonicalId, quantity: 1 };
        return [...prevCart, normalized];
      });
    },
    [notify]
  );

  const totalCartItems = React.useMemo(
    () => cart.reduce((sum, item) => sum + (Number.isInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1), 0),
    [cart]
  );

  const handleOrderComplete = React.useCallback(() => {
    setCart([]);
    notify({ severity: 'success', message: 'Thank you for your order!' });
  }, [notify]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <CompareProvider>
          <GearLockerProvider>
            <BrowserRouter>
              <ScrollToTop />
              <NavigationBar cartItemCount={totalCartItems} />
              <Box component="main" sx={{ minHeight: 'calc(100vh - 200px)' }}>
                <Container maxWidth="xl" sx={{ pb: 8 }}>
                  <React.Suspense fallback={<RouteLoadingFallback />}>
                    <Routes>
                      <Route path="/" element={<Home products={products} loading={loading} error={error} addToCart={addToCart} />} />

                      <Route path="/shop" element={<Shop addToCart={addToCart} />} />

                      <Route path="/setup-builder" element={<SetupLoadoutBuilder addToCart={addToCart} />} />

                      <Route path="/gear-locker" element={<GearLocker />} />

                      <Route path="/workspace-audit" element={<WorkspaceAudit addToCart={addToCart} />} />

                      <Route path="/admin" element={<AdminDashboard />} />

                      <Route path="/about" element={<About />} />

                      <Route path="/support" element={<Support />} />

                      <Route path="/terms" element={<Terms />} />

                      <Route path="/privacy" element={<Privacy />} />

                      <Route path="/shipping-returns" element={<ShippingReturns />} />

                      <Route path="/order-tracking" element={<OrderTracking />} />

                      <Route path="/orders" element={<MyOrders />} />

                      <Route path="/cart" element={<Cart cart={cart} setCart={setCart} />} />

                      <Route path="/checkout" element={<Checkout cartItems={cart} onOrderComplete={handleOrderComplete} />} />

                      <Route path="/order-success" element={<OrderSuccess />} />

                      <Route path="/product/:id" element={<ProductDetails addToCart={addToCart} cart={cart} />} />

                      <Route path="/login" element={<Login />} />

                      <Route path="/register" element={<Register />} />

                      <Route path="/forgot-password" element={<ForgotPassword />} />

                      <Route path="/reset-password" element={<ResetPassword />} />

                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </React.Suspense>
                </Container>
              </Box>
              <Footer />
              <CompareBar />
              <CompareModal addToCart={addToCart} />
              <AiShoppingAssistant addToCart={addToCart} />
            </BrowserRouter>
          </GearLockerProvider>
        </CompareProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
