import React, { useState } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Alert, TextField, Button, Typography, Grid, CircularProgress, Box, Stack } from '@mui/material';
import Cards from 'react-credit-cards-2';
import 'react-credit-cards-2/dist/es/styles-compiled.css';
import { useNotifier } from '../context/NotificationProvider';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const luhnCheck = cardNumber => {
  const digits = cardNumber.replace(/\D/g, '');
  let sum = 0;
  let isEven = false;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = parseInt(digits[i], 10);
    if (isEven) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    isEven = !isEven;
  }

  return sum % 10 === 0;
};

const getCardType = cardNumber => {
  const number = cardNumber.replace(/\D/g, '');
  if (/^4/.test(number)) return 'Visa';
  if (/^5[1-5]/.test(number)) return 'Mastercard';
  if (/^3[47]/.test(number)) return 'American Express';
  if (/^6(?:011|5)/.test(number)) return 'Discover';
  if (/^3(?:0[0-5]|[68])/.test(number)) return 'Diners Club';
  if (/^(?:2131|1800|35)/.test(number)) return 'JCB';
  return 'Unknown';
};

const getCardLength = cardType => {
  if (cardType === 'American Express') return 15;
  if (cardType === 'Diners Club') return 14;
  return 16;
};

const formatCardNumber = (cardNumber, cardType) => {
  const digits = cardNumber.replace(/\D/g, '');
  if (!digits) return '';

  let groupSizes;
  switch (cardType) {
    case 'American Express':
      groupSizes = [4, 6, 5];
      break;
    case 'Diners Club':
      groupSizes = [4, 6, 4];
      break;
    default:
      groupSizes = [4, 4, 4, 4];
      break;
  }

  const groups = [];
  let index = 0;
  for (const size of groupSizes) {
    if (index >= digits.length) break;
    groups.push(digits.slice(index, index + size));
    index += size;
  }

  return groups.join(' ').trim();
};

const normalizeExpiryInput = value => {
  const digitsOnly = value.replace(/\D/g, '');
  if (!digitsOnly) return '';

  const month = digitsOnly.slice(0, 2);
  let year = digitsOnly.slice(2, 6);

  let formattedMonth = month;
  if (month.length === 1) {
    if (parseInt(month, 10) > 1) {
      formattedMonth = `0${month}`;
    }
  } else if (month.length === 2) {
    const monthValue = parseInt(month, 10);
    if (Number.isNaN(monthValue) || monthValue < 1) {
      formattedMonth = '01';
    } else if (monthValue > 12) {
      formattedMonth = '12';
    }
  }

  if (formattedMonth.length === 2 && digitsOnly.length > 2) {
    if (year.length > 4) {
      year = year.slice(0, 4);
    }
    return `${formattedMonth}/${year}`;
  }

  return formattedMonth;
};

const validateExpiry = expiry => {
  const cleaned = expiry.replace(/\D/g, '');
  if (cleaned.length < 4) return { valid: false, message: 'Incomplete expiry date' };

  const month = parseInt(cleaned.substring(0, 2), 10);
  const yearDigits = cleaned.substring(2);
  const year = yearDigits.length === 2 ? 2000 + parseInt(yearDigits, 10) : parseInt(yearDigits, 10);

  if (month < 1 || month > 12) return { valid: false, message: 'Invalid month' };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return { valid: false, message: 'Card has expired' };
  }

  return { valid: true, message: '' };
};

function StripeConfirmSection({ formData, orderTotal, submitting, onResetPayment, onConfirmed }) {
  const stripe = useStripe();
  const elements = useElements();
  const [confirming, setConfirming] = useState(false);
  const [stripeError, setStripeError] = useState('');
  const { notify } = useNotifier();

  const handleConfirm = async event => {
    event.preventDefault();
    if (!stripe || !elements || confirming || submitting) return;

    setConfirming(true);
    setStripeError('');

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: {
        receipt_email: formData.email.trim(),
      },
    });

    if (error) {
      const msg = error.message || 'Payment authorization failed. Please inspect your details.';
      setStripeError(msg);
      notify({ severity: 'error', message: msg });
      setConfirming(false);
      return;
    }

    if (!paymentIntent?.id || !['succeeded', 'processing', 'requires_capture'].includes(paymentIntent.status)) {
      const msg = `Unexpected payment status: ${paymentIntent?.status || 'unknown'}`;
      setStripeError(msg);
      notify({ severity: 'error', message: msg });
      setConfirming(false);
      return;
    }

    try {
      await onConfirmed(paymentIntent.id);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleConfirm} sx={{ mt: 2 }}>
      <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2, mb: 2 }}>
        <PaymentElement />
      </Box>

      {stripeError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {stripeError}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
        <Button type="submit" variant="contained" color="primary" disabled={!stripe || confirming || submitting}>
          {confirming || submitting ? 'Processing Payment…' : `Pay $${Number(orderTotal || 0).toFixed(2)} & Place Order`}
        </Button>
        {onResetPayment && (
          <Button type="button" variant="text" onClick={onResetPayment} disabled={confirming || submitting}>
            Edit Shipping / Items
          </Button>
        )}
      </Stack>
    </Box>
  );
}

function CheckoutForm({
  onSubmit,
  submitting = false,
  stripeEnabled = false,
  stripeBlocked = false,
  stripePromise = null,
  clientSecret = '',
  initializingPayment = false,
  onInitializePayment,
  onResetPayment,
  orderTotal = 0,
}) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    shippingAddress: '',
    cardNumber: '',
    cardName: '',
    expiry: '',
    cvc: '',
  });
  const [cardFocused, setCardFocused] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [validationErrors, setValidationErrors] = useState({
    cardNumber: '',
    expiry: '',
    cvc: '',
    email: '',
  });
  const { notify } = useNotifier();

  const validateCustomerFields = () => {
    const errors = {};
    if (!formData.name.trim()) errors.name = 'Full name is required';
    if (!EMAIL_REGEX.test(formData.email.trim())) errors.email = 'Invalid email address';
    if (!formData.shippingAddress.trim()) errors.shippingAddress = 'Shipping address is required';
    return errors;
  };

  const handleInputChange = e => {
    const { name, value } = e.target;
    let sanitizedValue = value;
    const newValidationErrors = { ...validationErrors };

    switch (name) {
      case 'cardNumber': {
        const digitsOnly = value.replace(/\D/g, '');
        const numberCardType = getCardType(digitsOnly);
        const expectedLength = getCardLength(numberCardType);

        let trimmed = digitsOnly;
        if (trimmed.length > expectedLength) {
          trimmed = trimmed.slice(0, expectedLength);
        }

        if (trimmed.length === expectedLength) {
          newValidationErrors.cardNumber = luhnCheck(trimmed) ? '' : 'Invalid card number';
        } else {
          newValidationErrors.cardNumber = '';
        }

        sanitizedValue = formatCardNumber(trimmed, numberCardType);
        break;
      }
      case 'expiry':
        sanitizedValue = normalizeExpiryInput(value);
        if (sanitizedValue.length > 7) sanitizedValue = sanitizedValue.slice(0, 7);

        if (sanitizedValue.length >= 4) {
          const expiryValidation = validateExpiry(sanitizedValue);
          newValidationErrors.expiry = expiryValidation.valid ? '' : expiryValidation.message;
        } else {
          newValidationErrors.expiry = '';
        }
        break;
      case 'cvc': {
        sanitizedValue = value.replace(/\D/g, '');
        if (sanitizedValue.length > 4) sanitizedValue = sanitizedValue.slice(0, 4);

        const cardDigits = formData.cardNumber.replace(/\D/g, '');
        const cardTypeForCvc = getCardType(cardDigits);
        const requiredCvcLength = cardTypeForCvc === 'American Express' ? 4 : 3;

        if (sanitizedValue.length > 0 && sanitizedValue.length < requiredCvcLength) {
          newValidationErrors.cvc = `CVC must be ${requiredCvcLength} digits`;
        } else {
          newValidationErrors.cvc = '';
        }
        break;
      }
      case 'email':
        if (value && !EMAIL_REGEX.test(value.trim())) {
          newValidationErrors.email = 'Invalid email address';
        } else {
          newValidationErrors.email = '';
        }
        break;
      default:
        break;
    }

    setValidationErrors(newValidationErrors);
    setFormData(prev => ({ ...prev, [name]: sanitizedValue }));
  };

  const handleInputFocus = e => {
    setCardFocused(e.target.name);
  };

  const handleStripeStepContinue = async event => {
    event.preventDefault();
    const customerErrors = validateCustomerFields();
    if (Object.keys(customerErrors).length > 0) {
      setValidationErrors(prev => ({ ...prev, ...customerErrors }));
      notify({ severity: 'error', message: 'Please complete your name, valid email, and shipping address first.' });
      return;
    }
    await onInitializePayment?.();
  };

  const handleDemoSubmit = async event => {
    event.preventDefault();
    if (loading || submitting) return;

    const errors = validateCustomerFields();

    const digitsOnlyCardNumber = formData.cardNumber.replace(/\D/g, '');
    const submissionCardType = getCardType(digitsOnlyCardNumber);
    const expectedLength = getCardLength(submissionCardType);
    if (digitsOnlyCardNumber.length !== expectedLength) {
      errors.cardNumber = `Card number must be ${expectedLength} digits`;
    } else if (!luhnCheck(digitsOnlyCardNumber)) {
      errors.cardNumber = 'Invalid card number';
    }

    const expiryValidation = validateExpiry(formData.expiry);
    if (!expiryValidation.valid) {
      errors.expiry = expiryValidation.message;
    }

    const requiredCvcLength = submissionCardType === 'American Express' ? 4 : 3;
    if (formData.cvc.length !== requiredCvcLength) {
      errors.cvc = `CVC must be ${requiredCvcLength} digits`;
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(prev => ({ ...prev, ...errors }));
      notify({ severity: 'error', message: 'Please fix validation errors before submitting' });
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      await onSubmit({
        ...formData,
        cardNumber: digitsOnlyCardNumber,
      });
      setLoading(false);
    } catch (error) {
      setLoading(false);
      const message = error?.response?.data?.error || error?.message || 'An error occurred';
      setErrorMessage(message);
      notify({ severity: 'error', message });
    }
  };

  const lockShippingFields = stripeEnabled && Boolean(clientSecret);

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        Billing & Shipping Information
      </Typography>

      <Grid container spacing={3}>
        <Grid item xs={12}>
          <TextField
            required
            id="name"
            name="name"
            label="Full Name"
            fullWidth
            variant="standard"
            value={formData.name}
            onChange={handleInputChange}
            disabled={lockShippingFields}
            error={!!validationErrors.name}
            helperText={validationErrors.name}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            required
            id="email"
            name="email"
            label="Email Address"
            fullWidth
            variant="standard"
            value={formData.email}
            onChange={handleInputChange}
            disabled={lockShippingFields}
            error={!!validationErrors.email}
            helperText={validationErrors.email}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            required
            id="shippingAddress"
            name="shippingAddress"
            label="Shipping Address"
            fullWidth
            variant="standard"
            value={formData.shippingAddress}
            onChange={handleInputChange}
            disabled={lockShippingFields}
            error={!!validationErrors.shippingAddress}
            helperText={validationErrors.shippingAddress}
          />
        </Grid>
      </Grid>

      <Typography variant="h4" gutterBottom sx={{ mt: 4 }}>
        Payment Details
      </Typography>

      {stripeBlocked ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          Payment form cannot initialize until the Stripe publishable key is configured.
        </Alert>
      ) : stripeEnabled && stripePromise ? (
        clientSecret ? (
          <Elements stripe={stripePromise} options={{ clientSecret }}>
            <StripeConfirmSection
              formData={formData}
              orderTotal={orderTotal}
              submitting={submitting}
              onResetPayment={onResetPayment}
              onConfirmed={paymentIntentId =>
                onSubmit({
                  name: formData.name.trim(),
                  email: formData.email.trim(),
                  shippingAddress: formData.shippingAddress.trim(),
                  paymentIntentId,
                })
              }
            />
          </Elements>
        ) : (
          <Box component="form" onSubmit={handleStripeStepContinue} sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              Your payment will be encrypted and processed directly via Stripe.
            </Alert>
            <Button type="submit" variant="contained" color="primary" disabled={initializingPayment || submitting}>
              {initializingPayment ? 'Preparing Secure Payment…' : `Continue to Payment ($${Number(orderTotal || 0).toFixed(2)})`}
            </Button>
          </Box>
        )
      ) : (
        <Box component="form" onSubmit={handleDemoSubmit}>
          <Alert severity="info" sx={{ mb: 3 }}>
            Demo Payment Mode is active because live Stripe keys are not configured. No real card charge will occur.
          </Alert>

          <Box sx={{ mb: 2 }}>
            <Cards number={formData.cardNumber} name={formData.cardName} expiry={formData.expiry} cvc={formData.cvc} focused={cardFocused} />
          </Box>

          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <TextField
                required
                id="cardNumber"
                name="cardNumber"
                label={`Card Number${formData.cardNumber ? ` (${getCardType(formData.cardNumber)})` : ''}`}
                fullWidth
                variant="standard"
                value={formData.cardNumber}
                onChange={handleInputChange}
                onFocus={handleInputFocus}
                error={!!validationErrors.cardNumber}
                helperText={validationErrors.cardNumber}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                required
                id="cardName"
                name="cardName"
                label="Name on Card"
                fullWidth
                variant="standard"
                value={formData.cardName}
                onChange={handleInputChange}
                onFocus={handleInputFocus}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                required
                id="expiry"
                name="expiry"
                label="Expiry Date"
                fullWidth
                variant="standard"
                placeholder="MM/YY or MM/YYYY"
                value={formData.expiry}
                onChange={handleInputChange}
                onFocus={handleInputFocus}
                error={!!validationErrors.expiry}
                helperText={validationErrors.expiry}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                required
                id="cvc"
                name="cvc"
                label="CVC"
                fullWidth
                variant="standard"
                value={formData.cvc}
                placeholder="3 or 4 digits"
                onChange={handleInputChange}
                onFocus={handleInputFocus}
                error={!!validationErrors.cvc}
                helperText={validationErrors.cvc}
              />
            </Grid>
          </Grid>

          {(loading || submitting) && <CircularProgress sx={{ mt: 2 }} />}
          {errorMessage && (
            <Typography color="error" sx={{ display: 'none' }}>
              {errorMessage}
            </Typography>
          )}

          <Button type="submit" variant="contained" color="primary" sx={{ mt: 4, mb: 4 }} disabled={loading || submitting}>
            Place Order
          </Button>
        </Box>
      )}
    </Box>
  );
}

export default CheckoutForm;
