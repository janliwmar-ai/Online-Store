import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ArrowLeft,
  Home,
  User as UserIcon,
  Package,
  Clock,
  Truck,
  RotateCcw,
  CheckCircle2,
  Mail,
  MapPin,
  Lock,
  Phone,
  FileText,
  AlertCircle,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldCheck,
  KeyRound,
  Check,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import { useAuth, evaluatePasswordStrength } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import { Order, OrderStatus, TransactionalEmail, User } from '../types/index.ts';
import { openCourierTracking } from '../utils/courierDetector.ts';
import {
  getCustomerOrdersFromFirestore,
  getOrderByIdFromFirestore,
  syncOrderToFirestore,
} from '../services/firestoreSync.ts';
import { OrderAttachmentsPanel } from './OrderAttachmentsPanel.tsx';
import {
  formatPaymentStatusLabel,
  getPaymentStatusBadgeClass,
  isPaymentPaid,
} from '../utils/paymentStatus.ts';
import { formatOrderPaymentMethodLabel } from '../utils/paymentMethods.ts';
import { formatProductDisplayName, formatQuantity } from '../utils/productPricing.ts';

interface CustomerAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'login' | 'register' | 'forgot' | 'orders' | 'profile';
  selectedOrderToView?: Order | null;
  onOpenTrackingModal: (waybill: string) => void;
  authNotice?: string | null;
  onAuthSuccess?: () => void;
  resetOobCode?: string | null;
  onClearResetOobCode?: () => void;
}

const ORDER_STATUS_STEPS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Ready for Shipment',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

export const CustomerAccountModal: React.FC<CustomerAccountModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'login',
  selectedOrderToView,
  onOpenTrackingModal,
  authNotice,
  onAuthSuccess,
  resetOobCode,
  onClearResetOobCode,
}) => {
  const {
    user,
    login,
    loginWithGoogle,
    register,
    logout,
    updateProfile,
    requestPasswordResetVerification,
    verifyResetEmailCode,
    completePasswordReset,
    changeEmail,
    changePassword,
  } = useAuth();
  const { addToCart } = useCart();
  const { settings, products, showToast } = useStore();

  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'forgot' | 'orders' | 'profile' | 'emails'>(
    user
      ? initialTab === 'profile'
        ? 'profile'
        : 'orders'
      : initialTab === 'register'
      ? 'register'
      : initialTab === 'forgot'
      ? 'forgot'
      : 'login'
  );

  // Sync tab when modal opens or initialTab changes
  useEffect(() => {
    if (isOpen) {
      if (user) {
        setActiveTab(initialTab === 'profile' ? 'profile' : 'orders');
      } else if (resetOobCode) {
        setActiveTab('forgot');
      } else {
        setActiveTab(
          initialTab === 'register' ? 'register' : initialTab === 'forgot' ? 'forgot' : 'login'
        );
      }
      setAuthError('');
      setAuthSuccess('');
    }
  }, [isOpen, initialTab, user, resetOobCode]);

  // Form states for login/register
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regCity, setRegCity] = useState('Pasig City');
  const [regProvince, setRegProvince] = useState('Metro Manila');
  const [regPostal, setRegPostal] = useState('1600');

  // Secure Forgot Password 4-step workflow state
  type ForgotStep = 'verify_identity' | 'email_sent' | 'verifying_code' | 'create_password' | 'success';
  const [forgotStep, setForgotStep] = useState<ForgotStep>('verify_identity');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotLocation, setForgotLocation] = useState('');
  const [manualResetCodeInput, setManualResetCodeInput] = useState('');
  const [showManualCodeBox, setShowManualCodeBox] = useState(false);
  const [verifiedResetCode, setVerifiedResetCode] = useState<string | null>(null);
  const [verifiedResetEmail, setVerifiedResetEmail] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  // Countdown timer for Resend Verification Email cooldown
  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  // Automatically verify Firebase Auth oobCode when arriving from an email password reset link
  useEffect(() => {
    if (!isOpen || user || !resetOobCode) return;
    let cancelled = false;
    setActiveTab('forgot');
    setForgotStep('verifying_code');
    setAuthError('');
    setAuthSuccess('');

    verifyResetEmailCode(resetOobCode).then((res) => {
      if (cancelled) return;
      if (res.success && res.email) {
        setVerifiedResetCode(resetOobCode);
        setVerifiedResetEmail(res.email);
        setForgotEmail(res.email);
        setNewPassword('');
        setConfirmNewPassword('');
        setForgotStep('create_password');
      } else {
        setVerifiedResetCode(null);
        setVerifiedResetEmail('');
        setForgotStep('verify_identity');
        setAuthError(
          res.error || 'This password reset link is invalid or has expired. Please request a new one.'
        );
        onClearResetOobCode?.();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, user, resetOobCode]);

  // Profile edit form
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileCity, setProfileCity] = useState('');
  const [profileProvince, setProfileProvince] = useState('');
  const [profilePostal, setProfilePostal] = useState('');

  // Change email form states
  const [newEmailVal, setNewEmailVal] = useState('');
  const [confirmEmailVal, setConfirmEmailVal] = useState('');
  const [currentPassForEmailVal, setCurrentPassForEmailVal] = useState('');
  const [emailChangeError, setEmailChangeError] = useState('');
  const [emailChangeSuccess, setEmailChangeSuccess] = useState('');
  const [isChangingEmail, setIsChangingEmail] = useState(false);

  // Change password form states
  const [currentPassForPassVal, setCurrentPassForPassVal] = useState('');
  const [newPassVal, setNewPassVal] = useState('');
  const [confirmPassVal, setConfirmPassVal] = useState('');
  const [passChangeError, setPassChangeError] = useState('');
  const [passChangeSuccess, setPassChangeSuccess] = useState('');
  const [isChangingPass, setIsChangingPass] = useState(false);

  // Orders and Tracking states
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [activeOrderDetails, setActiveOrderDetails] = useState<Order | null>(selectedOrderToView || null);
  const [customerEmails, setCustomerEmails] = useState<TransactionalEmail[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [gcashActionOrderId, setGcashActionOrderId] = useState<string | null>(null);
  const [gcashCheckoutLink, setGcashCheckoutLink] = useState<{ orderId: string; url: string } | null>(null);
  const [gcashActionError, setGcashActionError] = useState('');

  // Track last synced user snapshot so background refreshes preserve unsaved draft edits
  const lastSyncedUserRef = useRef<User | null>(null);
  const [showUnsavedNotice, setShowUnsavedNotice] = useState(false);
  const modalHistoryTokenRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (user) {
      const prev = lastSyncedUserRef.current;
      const isDifferentUser = !prev || prev.id !== user.id;
      const hasLocalProfileEdits =
        !isDifferentUser &&
        (profileName.trim() !== (prev.name || '').trim() ||
          profilePhone.trim() !== (prev.phone || '').trim() ||
          profileAddress.trim() !== (prev.address || '').trim() ||
          profileCity.trim() !== (prev.city || '').trim() ||
          profileProvince.trim() !== (prev.province || '').trim() ||
          profilePostal.trim() !== (prev.postalCode || '').trim());

      if (isDifferentUser || !hasLocalProfileEdits) {
        setProfileName(user.name);
        setProfilePhone(user.phone || '');
        setProfileAddress(user.address || '');
        setProfileCity(user.city || '');
        setProfileProvince(user.province || '');
        setProfilePostal(user.postalCode || '');
      }
      lastSyncedUserRef.current = user;

      if (['login', 'register', 'forgot'].includes(activeTab)) {
        setActiveTab('orders');
      }
      fetchCustomerOrders();
      fetchCustomerEmails();
    } else {
      lastSyncedUserRef.current = null;
      if (['orders', 'profile', 'emails'].includes(activeTab)) {
        setActiveTab('login');
      }
    }
  }, [user]);

  useEffect(() => {
    if (selectedOrderToView) {
      setActiveOrderDetails(selectedOrderToView);
      setActiveTab('orders');
    }
  }, [selectedOrderToView]);

  const fetchCustomerOrders = async (forceOrder?: Order | null) => {
    if (!user) return;
    setIsLoadingOrders(true);
    try {
      // 1. Fetch fresh order records directly from Firestore
      let orders = await getCustomerOrdersFromFirestore(user.id);

      // If Firestore has no records yet, retrieve from server API and sync them to Firestore
      if (orders.length === 0) {
        const res = await fetch(`/api/orders?customerId=${user.id}`);
        if (res.ok) {
          const data: Order[] = await res.json();
          if (data && data.length > 0) {
            for (const ord of data) {
              await syncOrderToFirestore(ord);
            }
            orders = data;
          }
        }
      }

      setCustomerOrders(orders);

      if (forceOrder) {
        const fresh = await getOrderByIdFromFirestore(forceOrder.id);
        setActiveOrderDetails(fresh || forceOrder);
      } else if (!activeOrderDetails && orders.length > 0) {
        setActiveOrderDetails(orders[0]);
      } else if (activeOrderDetails) {
        const matching = orders.find((o) => o.id === activeOrderDetails.id);
        if (matching) {
          setActiveOrderDetails(matching);
        }
      }
    } catch (err) {
      console.error('Failed to load customer orders from Firestore:', err);
    } finally {
      setIsLoadingOrders(false);
    }
  };

  const fetchCustomerEmails = async () => {
    if (!user) return;
    try {
      const res = await fetch(`/api/emails?customerEmail=${encodeURIComponent(user.email)}`);
      if (res.ok) {
        const data = await res.json();
        setCustomerEmails(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const applyUpdatedOrderLocally = (updated: Order) => {
    setActiveOrderDetails((prev) => (prev?.id === updated.id ? updated : prev));
    setCustomerOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    syncOrderToFirestore(updated).catch(() => {});
  };

  const handleCheckGcashStatus = async (ord: Order) => {
    if (!user) return;
    setGcashActionOrderId(ord.id);
    setGcashActionError('');
    try {
      const res = await fetch('/api/payments/gcash/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': user.id,
          'x-user-email': user.email,
        },
        body: JSON.stringify({ orderId: ord.id, action: 'sync' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Unable to verify GCash payment status with provider.';
        setGcashActionError(msg);
        showToast(msg, 'error');
        return;
      }
      if (data.order) {
        applyUpdatedOrderLocally(data.order);
      }
      if (data.verified) {
        setGcashCheckoutLink(null);
        showToast(`GCash payment verified for #${ord.orderNumber}!`, 'success');
      } else {
        showToast(
          `Payment status: ${formatPaymentStatusLabel(data.order?.paymentStatus || data.status || ord.paymentStatus)}`,
          'info'
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to check payment status right now.';
      setGcashActionError(msg);
      showToast(msg, 'error');
    } finally {
      setGcashActionOrderId(null);
    }
  };

  const handleRetryGcashPayment = async (ord: Order) => {
    if (!user) return;
    setGcashActionOrderId(ord.id);
    setGcashActionError('');
    try {
      const shouldForceNew =
        ord.paymentStatus === 'failed' ||
        ord.paymentStatus === 'cancelled' ||
        !ord.paymentGatewayCheckoutUrl;
      const res = await fetch('/api/payments/gcash/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': user.id,
          'x-user-email': user.email,
        },
        body: JSON.stringify({
          orderId: ord.id,
          forceNewSession: shouldForceNew,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Failed to initiate GCash checkout session.';
        setGcashActionError(msg);
        showToast(msg, 'error');
        return;
      }
      if (data.order) {
        applyUpdatedOrderLocally(data.order);
      }
      const checkoutUrl = String(data.checkoutUrl || '');
      if (!checkoutUrl) {
        setGcashActionError('GCash gateway did not provide a checkout URL.');
        return;
      }
      setGcashCheckoutLink({ orderId: ord.id, url: checkoutUrl });

      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      if (!inIframe) {
        window.location.assign(checkoutUrl);
      } else {
        showToast('Official GCash authorization link ready below.', 'info');
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to connect to GCash payment gateway.';
      setGcashActionError(msg);
      showToast(msg, 'error');
    } finally {
      setGcashActionOrderId(null);
    }
  };

  const hasProfileUnsavedChanges = Boolean(
    user &&
      (profileName.trim() !== (user.name || '').trim() ||
        profilePhone.trim() !== (user.phone || '').trim() ||
        profileAddress.trim() !== (user.address || '').trim() ||
        profileCity.trim() !== (user.city || '').trim() ||
        profileProvince.trim() !== (user.province || '').trim() ||
        profilePostal.trim() !== (user.postalCode || '').trim())
  );

  const hasSecurityUnsavedChanges = Boolean(
    user &&
      (newEmailVal.trim() !== '' ||
        confirmEmailVal.trim() !== '' ||
        currentPassForEmailVal !== '' ||
        currentPassForPassVal !== '' ||
        newPassVal !== '' ||
        confirmPassVal !== '')
  );

  const hasRegisterUnsavedChanges = Boolean(
    !user &&
      activeTab === 'register' &&
      (regName.trim() !== '' ||
        regEmail.trim() !== '' ||
        regPassword !== '' ||
        regPhone.trim() !== '' ||
        regAddress.trim() !== '')
  );

  const hasUnsavedChanges =
    hasProfileUnsavedChanges || hasSecurityUnsavedChanges || hasRegisterUnsavedChanges;

  useEffect(() => {
    if (!hasUnsavedChanges && showUnsavedNotice) {
      setShowUnsavedNotice(false);
    }
  }, [hasUnsavedChanges, showUnsavedNotice]);

  useEffect(() => {
    if (!isOpen) {
      setShowUnsavedNotice(false);
    }
  }, [isOpen]);

  const executeClose = (scrollToHomeTop = false) => {
    setShowUnsavedNotice(false);
    const activeToken = modalHistoryTokenRef.current;
    if (activeToken) {
      modalHistoryTokenRef.current = null;
      try {
        if (window.history.state?.accountModalToken === activeToken) {
          window.history.back();
        }
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
    }
    onCloseRef.current();
    if (scrollToHomeTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleDiscardAndClose = (scrollToHomeTop = false) => {
    if (user) {
      setProfileName(user.name);
      setProfilePhone(user.phone || '');
      setProfileAddress(user.address || '');
      setProfileCity(user.city || '');
      setProfileProvince(user.province || '');
      setProfilePostal(user.postalCode || '');
      setNewEmailVal('');
      setConfirmEmailVal('');
      setCurrentPassForEmailVal('');
      setCurrentPassForPassVal('');
      setNewPassVal('');
      setConfirmPassVal('');
    } else {
      setRegName('');
      setRegEmail('');
      setRegPassword('');
      setRegPhone('');
      setRegAddress('');
    }
    executeClose(scrollToHomeTop);
  };

  const handleRequestClose = (source: 'close-button' | 'back-to-home' | 'backdrop' | 'escape') => {
    const scrollToHomeTop = source === 'back-to-home';
    if (hasUnsavedChanges) {
      if (source === 'backdrop') {
        setShowUnsavedNotice(true);
        return;
      }
      if (!showUnsavedNotice) {
        setShowUnsavedNotice(true);
        return;
      }
    }
    executeClose(scrollToHomeTop);
  };

  const handleRequestCloseRef = useRef(handleRequestClose);
  handleRequestCloseRef.current = handleRequestClose;

  // Lock background page scroll while Account modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Support Escape key to close Account screen
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleRequestCloseRef.current('escape');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Support browser Back button to return to previous screen without logging out
  useEffect(() => {
    if (!isOpen) return;
    const token = `acct_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    modalHistoryTokenRef.current = token;

    try {
      window.history.pushState(
        { ...(window.history.state || {}), accountModalToken: token },
        '',
        window.location.href
      );
    } catch {
      modalHistoryTokenRef.current = null;
    }

    const handlePopState = () => {
      if (
        modalHistoryTokenRef.current === token &&
        window.history.state?.accountModalToken !== token
      ) {
        modalHistoryTokenRef.current = null;
        setShowUnsavedNotice(false);
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (modalHistoryTokenRef.current === token) {
        modalHistoryTokenRef.current = null;
        try {
          if (window.history.state?.accountModalToken === token) {
            window.history.back();
          }
        } catch {
          // Ignore history restrictions
        }
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsSubmitting(true);
    const res = await login(loginEmail.trim(), loginPassword);
    setIsSubmitting(false);
    if (!res.success) {
      setAuthError(res.error || 'Login failed');
    } else {
      showToast('Welcome back!', 'success');
      if (onAuthSuccess) {
        onAuthSuccess();
      } else {
        setActiveTab('orders');
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setIsSubmitting(true);
    setAuthError('');
    const res = await loginWithGoogle();
    setIsSubmitting(false);
    if (!res.success) {
      setAuthError(res.error || 'Google sign-in failed');
    } else {
      showToast('Signed in with Google successfully!', 'success');
      if (onAuthSuccess) {
        onAuthSuccess();
      } else {
        setActiveTab('orders');
      }
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsSubmitting(true);
    const res = await register({
      name: regName.trim(),
      email: regEmail.trim(),
      password: regPassword,
      phone: regPhone.trim(),
      address: regAddress.trim(),
      city: regCity.trim(),
      province: regProvince.trim(),
      postalCode: regPostal.trim(),
    });
    setIsSubmitting(false);
    if (!res.success) {
      setAuthError(res.error || 'Registration failed');
    } else {
      showToast('Registration successful! Welcome to BubblesClean Essentials.', 'success');
      if (onAuthSuccess) {
        onAuthSuccess();
      } else {
        setActiveTab('orders');
      }
    }
  };

  const extractOobCodeFromInput = (rawInput: string): string => {
    const trimmed = rawInput.trim();
    if (!trimmed) return '';
    try {
      if (trimmed.includes('oobCode=')) {
        const maybeUrl = trimmed.startsWith('http')
          ? new URL(trimmed)
          : new URL(`https://placeholder.local/?${trimmed.replace(/^\?/, '')}`);
        const extracted = maybeUrl.searchParams.get('oobCode');
        if (extracted) return extracted.trim();
      }
    } catch {
      // Fallback to raw code extraction below
    }
    return trimmed;
  };

  const resetForgotFlowState = () => {
    setForgotStep('verify_identity');
    setAuthError('');
    setAuthSuccess('');
    setManualResetCodeInput('');
    setShowManualCodeBox(false);
    setVerifiedResetCode(null);
    setVerifiedResetEmail('');
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    onClearResetOobCode?.();
  };

  // Step 1: Verify Email + Contact Number + (Postal Code OR City) against Firestore, then send Firebase Auth link
  const handleVerifyResetIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    if (!forgotEmail.trim() || !forgotPhone.trim() || !forgotLocation.trim()) {
      setAuthError('Please fill in your registered email address, contact number, and postal code or city.');
      return;
    }

    setIsSubmitting(true);
    const res = await requestPasswordResetVerification({
      email: forgotEmail.trim(),
      phone: forgotPhone.trim(),
      location: forgotLocation.trim(),
    });
    setIsSubmitting(false);

    if (!res.success) {
      setAuthError(
        res.error ||
          'The information provided does not match our records. Please check your details and try again.'
      );
      return;
    }

    setForgotStep('email_sent');
    setResendCooldownSec(60);
    setAuthSuccess('Verification complete! We sent a secure password reset link to your registered email address.');
  };

  const handleResendResetEmail = async () => {
    if (resendCooldownSec > 0 || isSubmitting) return;
    setAuthError('');
    setAuthSuccess('');
    setIsSubmitting(true);
    const res = await requestPasswordResetVerification({
      email: forgotEmail.trim(),
      phone: forgotPhone.trim(),
      location: forgotLocation.trim(),
    });
    setIsSubmitting(false);

    if (!res.success) {
      setAuthError(res.error || 'Unable to resend the verification email right now.');
    } else {
      setResendCooldownSec(60);
      setAuthSuccess('A new password reset verification link has been sent to your registered email address.');
    }
  };

  // Step 2 (Optional in-app code verification): Verify oobCode pasted from the Firebase reset email
  const handleVerifyManualResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    const extractedCode = extractOobCodeFromInput(manualResetCodeInput);
    if (!extractedCode) {
      setAuthError('Please paste the password reset link or verification code from your email.');
      return;
    }

    setIsSubmitting(true);
    const res = await verifyResetEmailCode(extractedCode);
    setIsSubmitting(false);

    if (!res.success || !res.email) {
      setAuthError(res.error || 'Invalid or expired reset link. Please request a new verification email.');
      return;
    }

    setVerifiedResetCode(extractedCode);
    setVerifiedResetEmail(res.email);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setForgotStep('create_password');
  };

  // Step 3: Save new password ONLY after verified Firebase Auth email link/code
  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    if (!verifiedResetCode) {
      setAuthError('Email verification is required before creating a new password.');
      setForgotStep('verify_identity');
      return;
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.valid) {
      setAuthError('Please make sure your new password meets all strong password requirements.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setAuthError('New Password and Confirm New Password do not match.');
      return;
    }

    setIsSubmitting(true);
    const res = await completePasswordReset(verifiedResetCode, newPassword);
    setIsSubmitting(false);

    if (!res.success) {
      setAuthError(res.error || 'Unable to update your password. Please request a new reset link.');
      return;
    }

    const emailToPrefill = verifiedResetEmail || forgotEmail.trim();
    if (emailToPrefill) {
      setLoginEmail(emailToPrefill);
    }
    setNewPassword('');
    setConfirmNewPassword('');
    setVerifiedResetCode(null);
    setManualResetCodeInput('');
    onClearResetOobCode?.();
    setForgotStep('success');
    showToast('Password updated successfully! You can now sign in.', 'success');
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    const res = await updateProfile({
      name: profileName.trim(),
      phone: profilePhone.trim(),
      address: profileAddress.trim(),
      city: profileCity.trim(),
      province: profileProvince.trim(),
      postalCode: profilePostal.trim(),
    });
    setIsSubmitting(false);
    if (res.success) {
      if (user) {
        lastSyncedUserRef.current = {
          ...user,
          name: profileName.trim(),
          phone: profilePhone.trim(),
          address: profileAddress.trim(),
          city: profileCity.trim(),
          province: profileProvince.trim(),
          postalCode: profilePostal.trim(),
        };
      }
      setShowUnsavedNotice(false);
      showToast('Profile updated successfully!', 'success');
    } else {
      showToast(res.error || 'Profile update failed', 'error');
    }
  };

  const handleChangeEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailChangeError('');
    setEmailChangeSuccess('');

    if (newEmailVal.trim().toLowerCase() !== confirmEmailVal.trim().toLowerCase()) {
      setEmailChangeError('New email address and confirmation do not match.');
      return;
    }
    if (newEmailVal.trim().toLowerCase() === user?.email.toLowerCase()) {
      setEmailChangeError('New email address must be different from current email.');
      return;
    }

    setIsChangingEmail(true);
    const res = await changeEmail(currentPassForEmailVal, newEmailVal.trim());
    setIsChangingEmail(false);

    if (!res.success) {
      setEmailChangeError(res.error || 'Failed to update email address.');
    } else {
      setEmailChangeSuccess(res.message || 'Email address updated successfully!');
      showToast('Email address updated successfully!', 'success');
      setNewEmailVal('');
      setConfirmEmailVal('');
      setCurrentPassForEmailVal('');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassChangeError('');
    setPassChangeSuccess('');

    if (newPassVal.length < 6) {
      setPassChangeError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassVal !== confirmPassVal) {
      setPassChangeError('New password and confirmation do not match.');
      return;
    }

    setIsChangingPass(true);
    const res = await changePassword(currentPassForPassVal, newPassVal);
    setIsChangingPass(false);

    if (!res.success) {
      setPassChangeError(res.error || 'Failed to change password.');
    } else {
      setPassChangeSuccess('Password updated successfully!');
      showToast('Account password updated successfully!', 'success');
      setCurrentPassForPassVal('');
      setNewPassVal('');
      setConfirmPassVal('');
    }
  };

  const handleReorder = (order: Order) => {
    let count = 0;
    for (const item of order.items) {
      const live = products.find((p) => p.id === item.productId || p.sku === item.sku);
      if (!live || live.stock <= 0) continue;
      const added = addToCart(
        {
          productId: live.id,
          productName: live.name || item.productName,
          productImage: item.productImage,
          price: live.price ?? item.price,
          unit: live.unit || item.unit || 'pc',
          packageQuantity: live.packageQuantity,
          packageUnit: live.packageUnit,
          sku: live.sku || item.sku,
          maxStock: live.stock,
        },
        Math.min(item.quantity, live.stock)
      );
      if (added) count += 1;
    }
    if (count > 0) {
      showToast(`Added ${count} item${count === 1 ? '' : 's'} from Order #${order.orderNumber} to cart!`, 'success');
      executeClose(false);
    } else {
      showToast('No items from this order are currently in stock.', 'error');
    }
  };

  const getStepIndex = (status: OrderStatus) => {
    if (status === 'Cancelled') return -1;
    return ORDER_STATUS_STEPS.indexOf(status);
  };

  return (
    <div
      onClick={() => handleRequestClose('backdrop')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-hidden"
    >
      <div
        className="w-full max-w-4xl max-h-[92dvh] sm:max-h-[90vh] bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Top Header — Always visible on desktop, tablet, and mobile */}
        <div className="shrink-0 px-3 sm:px-6 py-3 sm:py-4 border-b border-neutral-200 flex items-center justify-between gap-2 sm:gap-3 bg-[#F5F8F7]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => handleRequestClose('back-to-home')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-[#0B4F47]/25 bg-white hover:bg-[#E6F7F2] text-[#0B4F47] text-xs font-bold transition-colors shadow-2xs shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Back to Home</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <div className="hidden sm:flex w-8 h-8 rounded-xl bg-[#E6F7F2] text-[#0B4F47] items-center justify-center shrink-0">
                <UserIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2
                  id="account-modal-title"
                  className="text-sm sm:text-base font-bold text-[#182423] truncate"
                >
                  {user ? `My Account · ${user.name}` : 'Customer Portal'}
                </h2>
                {user && (
                  <p className="hidden sm:block text-[11px] text-[#526461] truncate">
                    {user.email}
                  </p>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleRequestClose('close-button')}
            aria-label="Close account screen"
            title="Close (Esc)"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 hover:border-neutral-400 flex items-center justify-center transition-colors shadow-2xs shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Unsaved Changes Guard Banner (Always visible when triggered) */}
        {showUnsavedNotice && hasUnsavedChanges && (
          <div className="shrink-0 px-4 sm:px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-950 animate-in fade-in duration-150">
            <div className="flex items-start sm:items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>You have unsaved changes.</strong> Keep editing, exit while keeping your draft, or discard your changes.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowUnsavedNotice(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => executeClose(true)}
                className="px-3 py-1.5 rounded-lg bg-[#0B4F47] text-white font-semibold hover:bg-[#083C36] transition-colors cursor-pointer"
              >
                Exit &amp; Keep Draft
              </button>
              <button
                type="button"
                onClick={() => handleDiscardAndClose(true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Discard &amp; Exit
              </button>
            </div>
          </div>
        )}

        {/* Pinned User Navigation Tabs — Horizontally scrollable on small screens */}
        {user ? (
          <div className="shrink-0 px-3 sm:px-6 border-b border-neutral-200 flex items-center gap-4 sm:gap-6 text-xs font-semibold text-neutral-600 bg-white overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                activeTab === 'orders'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>My Orders &amp; Tracking ({customerOrders.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                activeTab === 'profile'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span>Profile &amp; Delivery Address</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('emails')}
              className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                activeTab === 'emails'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>Notifications Inbox ({customerEmails.length})</span>
            </button>

            <div className="ml-auto flex items-center gap-4 pl-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  showToast('Refreshing records from Firebase Firestore...', 'info');
                  await fetchCustomerOrders();
                  showToast('Orders and tracking refreshed from Firebase!', 'success');
                }}
                disabled={isLoadingOrders}
                className="py-3 text-[#0B4F47] hover:text-[#07352F] font-semibold cursor-pointer flex items-center gap-1.5 transition-colors disabled:opacity-50"
                title="Refresh latest records from Firebase Firestore"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh Data</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="py-3 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
              >
                Log Out
              </button>
            </div>
          </div>
        ) : (
          <div className="shrink-0 px-3 sm:px-6 border-b border-neutral-200 flex gap-5 sm:gap-6 text-xs font-semibold text-neutral-600 bg-white overflow-x-auto whitespace-nowrap">
            <button
              type="button"
              onClick={() => {
                setActiveTab('login');
                setAuthError('');
              }}
              className={`py-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'login'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              Customer Log In
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('register');
                setAuthError('');
              }}
              className={`py-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'register'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              Register New Account
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('forgot');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-3 border-b-2 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'forgot'
                  ? 'border-[#0B4F47] text-[#0B4F47] font-bold'
                  : 'border-transparent hover:text-neutral-900'
              }`}
            >
              Forgot Password
            </button>
          </div>
        )}

        {/* Scrollable Tab Body — Scrolls independently while header and footer remain accessible */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 md:p-8">
          {authNotice && !user && (
            <div className="max-w-md mx-auto mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-3 shadow-xs animate-in fade-in duration-200">
              <div className="w-8 h-8 rounded-xl bg-amber-200/80 text-amber-900 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4 text-amber-800" />
              </div>
              <div className="flex-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Authentication Required
                </h4>
                <p className="text-xs font-semibold mt-0.5 text-amber-950">
                  {authNotice}
                </p>
                <p className="text-[11px] text-amber-700 mt-1">
                  Your selected items, cart quantities, and promotional discounts are safely saved. You will return directly to checkout after signing in or registering.
                </p>
              </div>
            </div>
          )}

          {/* TAB: LOGIN */}
          {activeTab === 'login' && !user && (
            <div className="max-w-md mx-auto space-y-5">
              <div className="text-center space-y-1">
                <h3 className="text-lg font-bold text-neutral-900">Sign In to Your Account</h3>
                <p className="text-xs text-neutral-500">
                  Access your delivery details, previous purchases, and order tracking.
                </p>
              </div>

              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="w-full px-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-neutral-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('forgot');
                        setAuthError('');
                        setAuthSuccess('');
                        if (forgotStep === 'success') {
                          resetForgotFlowState();
                        }
                      }}
                      className="text-[11px] text-emerald-700 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Signing In...' : 'Sign In'}
                </button>

                <div className="relative my-3">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-neutral-200" />
                  </div>
                  <div className="relative flex justify-center text-[10px] uppercase">
                    <span className="bg-white px-3 text-neutral-400 font-semibold tracking-wider">Or continue with</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 border border-neutral-300 rounded-xl flex items-center justify-center gap-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </form>
            </div>
          )}

          {/* TAB: REGISTER */}
          {activeTab === 'register' && !user && (
            <div className="max-w-xl mx-auto space-y-5">
              <div className="text-center space-y-1">
                <h3 className="text-lg font-bold text-neutral-900">Create a BubblesClean Account</h3>
                <p className="text-xs text-neutral-500">
                  Register to track shipments, get member-only discounts, and enjoy seamless reorders.
                </p>
              </div>

              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Maria Santos"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Contact Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+63 9XX XXX XXXX"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Create Password *
                    </label>
                    <input
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Complete Delivery Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Unit / House No, Street, Barangay"
                    className="w-full px-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Province</label>
                    <input
                      type="text"
                      required
                      value={regProvince}
                      onChange={(e) => setRegProvince(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Postal Code</label>
                    <input
                      type="text"
                      required
                      value={regPostal}
                      onChange={(e) => setRegPostal(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Registering Account...' : 'Complete Registration'}
                </button>
              </form>
            </div>
          )}

          {/* TAB: SECURE FORGOT PASSWORD */}
          {activeTab === 'forgot' && !user && (() => {
            const strength = evaluatePasswordStrength(newPassword);
            const passwordsMatch = newPassword.length > 0 && newPassword === confirmNewPassword;
            const currentStepNumber =
              forgotStep === 'verify_identity'
                ? 1
                : forgotStep === 'email_sent' || forgotStep === 'verifying_code'
                ? 2
                : 3;

            return (
              <div className="max-w-md mx-auto space-y-5">
                {/* Step Indicator */}
                <div className="flex items-center justify-between gap-2 px-1">
                  {[
                    { num: 1, label: 'Verify Details' },
                    { num: 2, label: 'Email Link' },
                    { num: 3, label: 'New Password' },
                  ].map((s, idx) => {
                    const isCompleted =
                      forgotStep === 'success' || currentStepNumber > s.num;
                    const isCurrent =
                      forgotStep !== 'success' && currentStepNumber === s.num;
                    return (
                      <React.Fragment key={s.num}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 transition-colors ${
                              isCompleted
                                ? 'bg-[#0B4F47] text-white'
                                : isCurrent
                                ? 'bg-[#E6F7F2] text-[#0B4F47] ring-2 ring-[#0B4F47]'
                                : 'bg-neutral-100 text-neutral-400'
                            }`}
                          >
                            {isCompleted ? <Check className="w-3.5 h-3.5" /> : s.num}
                          </span>
                          <span
                            className={`text-[11px] font-semibold truncate ${
                              isCompleted || isCurrent ? 'text-neutral-900' : 'text-neutral-400'
                            }`}
                          >
                            {s.label}
                          </span>
                        </div>
                        {idx < 2 && (
                          <div
                            className={`flex-1 h-0.5 rounded-full ${
                              isCompleted ? 'bg-[#0B4F47]' : 'bg-neutral-200'
                            }`}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Global Error / Info Banners */}
                {authError && (
                  <div
                    role="alert"
                    className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{authError}</span>
                  </div>
                )}

                {authSuccess && forgotStep !== 'success' && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span className="leading-relaxed">{authSuccess}</span>
                  </div>
                )}

                {/* STEP 1: IDENTITY VERIFICATION FORM */}
                {forgotStep === 'verify_identity' && (
                  <div className="space-y-5">
                    <div className="text-center space-y-1.5">
                      <div className="w-11 h-11 rounded-2xl bg-[#E6F7F2] text-[#0B4F47] flex items-center justify-center mx-auto">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <h3 className="text-lg font-bold text-neutral-900">Verify Your Account</h3>
                      <p className="text-xs text-neutral-500 leading-relaxed">
                        Before resetting your password, confirm your registered account details. Once matched, we will send a secure verification link to your email.
                      </p>
                    </div>

                    <form onSubmit={handleVerifyResetIdentity} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Registered Email Address <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            placeholder="e.g. maria@example.com"
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Registered Contact Number <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="tel"
                            required
                            autoComplete="tel"
                            value={forgotPhone}
                            onChange={(e) => setForgotPhone(e.target.value)}
                            placeholder="e.g. +63 917 123 4567 or 09171234567"
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Registered Postal Code or City <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            required
                            value={forgotLocation}
                            onChange={(e) => setForgotLocation(e.target.value)}
                            placeholder="Enter your registered postal code OR city (e.g. 1600 or Pasig City)"
                            className="w-full pl-10 pr-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                          />
                        </div>
                        <p className="text-[11px] text-neutral-500 mt-1">
                          Enter either your registered postal code or registered city.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 bg-[#0B4F47] text-white font-bold text-xs rounded-xl hover:bg-[#07352F] transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        {isSubmitting ? 'Verifying Account Details...' : 'Verify & Send Reset Link'}
                      </button>

                      <div className="text-center pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('login');
                            setAuthError('');
                            setAuthSuccess('');
                          }}
                          className="text-xs font-semibold text-neutral-500 hover:text-[#0B4F47] cursor-pointer"
                        >
                          Back to Sign In
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* STEP 2: EMAIL VERIFICATION LINK SENT */}
                {forgotStep === 'email_sent' && (
                  <div className="space-y-5">
                    <div className="p-5 bg-[#F5FAF8] border border-[#C6E8DF] rounded-2xl text-center space-y-2.5">
                      <div className="w-12 h-12 rounded-2xl bg-[#0B4F47] text-white flex items-center justify-center mx-auto shadow-sm">
                        <Mail className="w-6 h-6" />
                      </div>
                      <h3 className="text-base font-bold text-neutral-900">Check Your Email Inbox</h3>
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        We sent a secure, time-limited password reset verification link to{' '}
                        <span className="font-bold text-neutral-900">{forgotEmail.trim()}</span>.
                      </p>
                      <p className="text-[11px] text-neutral-500 leading-relaxed">
                        Open the email and click the verification link to securely set your new password. Be sure to check your Spam or Promotions folder if it doesn&apos;t arrive within a minute.
                      </p>
                    </div>

                    {/* Optional In-App Verification Code / Link Input */}
                    <div className="border border-neutral-200 rounded-2xl p-4 bg-white space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowManualCodeBox((prev) => !prev)}
                        className="w-full flex items-center justify-between text-xs font-semibold text-[#0B4F47] cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <KeyRound className="w-4 h-4" />
                          <span>Have your reset link or code from the email?</span>
                        </span>
                        <span className="text-[11px] underline">
                          {showManualCodeBox ? 'Hide' : 'Enter here'}
                        </span>
                      </button>

                      {showManualCodeBox && (
                        <form onSubmit={handleVerifyManualResetCode} className="space-y-3 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                              Paste Reset Link or Verification Code
                            </label>
                            <input
                              type="text"
                              required
                              value={manualResetCodeInput}
                              onChange={(e) => setManualResetCodeInput(e.target.value)}
                              placeholder="Paste the password reset URL or code from your email"
                              className="w-full px-3.5 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="w-full py-2.5 bg-[#0B4F47] text-white font-bold text-xs rounded-xl hover:bg-[#07352F] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isSubmitting ? 'Verifying Link...' : 'Verify Email Link & Continue'}
                          </button>
                        </form>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handleResendResetEmail}
                        disabled={resendCooldownSec > 0 || isSubmitting}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {resendCooldownSec > 0
                          ? `Resend Link (${resendCooldownSec}s)`
                          : 'Resend Verification Email'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          resetForgotFlowState();
                          setActiveTab('login');
                        }}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 transition-colors cursor-pointer"
                      >
                        Return to Login
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2B: VERIFYING EMAIL LINK CODE */}
                {forgotStep === 'verifying_code' && (
                  <div className="py-10 text-center space-y-3">
                    <RefreshCw className="w-8 h-8 text-[#0B4F47] animate-spin mx-auto" />
                    <h3 className="text-sm font-bold text-neutral-900">
                      Verifying Your Password Reset Link...
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Please wait while we validate your secure Firebase Authentication verification code.
                    </p>
                  </div>
                )}

                {/* STEP 3: CREATE NEW PASSWORD (ONLY AFTER EMAIL VERIFICATION) */}
                {forgotStep === 'create_password' && verifiedResetCode && (
                  <div className="space-y-5">
                    <div className="text-center space-y-1.5">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
                        <Lock className="w-5 h-5" />
                      </div>
                      <h3 className="text-lg font-bold text-neutral-900">Create New Password</h3>
                      <p className="text-xs text-neutral-500">
                        Email verified for{' '}
                        <span className="font-semibold text-neutral-800">{verifiedResetEmail}</span>.
                        Choose a strong new password below.
                      </p>
                    </div>

                    <form onSubmit={handleSaveNewPassword} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          New Password <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Enter a strong new password"
                            className="w-full pl-3.5 pr-11 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((prev) => !prev)}
                            aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800 p-1 cursor-pointer"
                          >
                            {showNewPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Confirm New Password <span className="text-rose-600">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type={showConfirmNewPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Re-enter your new password"
                            className="w-full pl-3.5 pr-11 py-2.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:border-[#0B4F47] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                            aria-label={
                              showConfirmNewPassword
                                ? 'Hide confirm new password'
                                : 'Show confirm new password'
                            }
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-800 p-1 cursor-pointer"
                          >
                            {showConfirmNewPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Strong Password Requirements Checklist */}
                      <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                        <p className="text-[11px] font-bold text-neutral-700">
                          Password Requirements
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          {[
                            { ok: strength.minLength, label: 'At least 8 characters' },
                            { ok: strength.hasUppercase, label: 'One uppercase letter (A–Z)' },
                            { ok: strength.hasLowercase, label: 'One lowercase letter (a–z)' },
                            { ok: strength.hasNumber, label: 'One number (0–9)' },
                            { ok: strength.hasSpecial, label: 'One special character (!@#$)' },
                            { ok: passwordsMatch, label: 'Passwords match' },
                          ].map((rule) => (
                            <div
                              key={rule.label}
                              className={`flex items-center gap-1.5 ${
                                rule.ok ? 'text-emerald-700 font-semibold' : 'text-neutral-500'
                              }`}
                            >
                              <CheckCircle2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  rule.ok ? 'text-emerald-600' : 'text-neutral-300'
                                }`}
                              />
                              <span>{rule.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting || !strength.valid || !passwordsMatch}
                        className="w-full py-3 bg-[#0B4F47] text-white font-bold text-xs rounded-xl hover:bg-[#07352F] transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isSubmitting ? 'Saving New Password...' : 'Save New Password'}
                      </button>
                    </form>
                  </div>
                )}

                {/* STEP 4: PASSWORD UPDATED SUCCESS */}
                {forgotStep === 'success' && (
                  <div className="space-y-5 text-center py-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-lg font-bold text-neutral-900">
                        Password Updated Successfully
                      </h3>
                      <p className="text-xs text-neutral-600 leading-relaxed max-w-sm mx-auto">
                        Your account password has been securely updated through Firebase Authentication. You can now sign in with your new password.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetForgotFlowState();
                        setActiveTab('login');
                      }}
                      className="w-full py-3 bg-[#0B4F47] text-white font-bold text-xs rounded-xl hover:bg-[#07352F] transition-colors shadow-sm cursor-pointer"
                    >
                      Return to Login
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB: ORDERS & TRACKING */}
          {activeTab === 'orders' && user && (
            <div className="space-y-6">
              {isLoadingOrders ? (
                <div className="text-center py-10 text-xs text-neutral-500">
                  Loading your orders...
                </div>
              ) : customerOrders.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <Package className="w-12 h-12 text-neutral-300 mx-auto" />
                  <h4 className="text-sm font-bold text-neutral-800">No Orders Yet</h4>
                  <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                    You haven't placed any orders with this account yet. Add products to cart and checkout!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left Column: Orders list */}
                  <div className="lg:col-span-5 space-y-3 max-h-[500px] overflow-y-auto pr-1">
                    {customerOrders.map((ord) => (
                      <div
                        key={ord.id}
                        onClick={() => setActiveOrderDetails(ord)}
                        className={`p-4 rounded-2xl border text-xs cursor-pointer transition-all ${
                          activeOrderDetails?.id === ord.id
                            ? 'border-emerald-700 bg-emerald-50/50 shadow-sm ring-1 ring-emerald-700'
                            : 'border-neutral-200 bg-white hover:border-neutral-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-neutral-900">{ord.orderNumber}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            ord.orderStatus === 'Delivered'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ord.orderStatus === 'Cancelled'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {ord.orderStatus}
                          </span>
                        </div>

                        <div className="mt-2 text-[11px] text-neutral-500 flex items-center justify-between gap-2">
                          <span>{new Date(ord.createdAt).toLocaleDateString()}</span>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${getPaymentStatusBadgeClass(
                                ord.paymentStatus
                              )}`}
                            >
                              {formatOrderPaymentMethodLabel(ord)} · {formatPaymentStatusLabel(ord.paymentStatus)}
                            </span>
                            <span className="font-mono font-bold text-neutral-900 tabular-nums">
                              {settings.currency}{ord.totalAmount.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 text-[11px] text-neutral-600 truncate">
                          {ord.items
                            .map(
                              (i) =>
                                `${formatProductDisplayName(i.productName, i.packageQuantity, i.packageUnit)} (${formatQuantity(i.quantity, i.unit)})`
                            )
                            .join(', ')}
                        </div>

                        {(ord.waybillNumber || ord.trackingNumber) && (
                          <div className="mt-2.5 pt-2 border-t border-neutral-100 flex items-center justify-between">
                            <span className="text-[10px] text-neutral-500">{ord.courierName || ord.trackingCarrier || 'Courier'}</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openCourierTracking(ord.waybillNumber || ord.trackingNumber || '', (msg) => showToast(msg, 'error'));
                              }}
                              className="font-mono text-[10px] font-bold text-emerald-800 bg-emerald-100/70 hover:bg-emerald-200/80 px-2 py-0.5 rounded transition-colors"
                            >
                              {ord.waybillNumber || ord.trackingNumber} ↗
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Right Column: Active Order Tracking & Details */}
                  {activeOrderDetails && (
                    <div className="lg:col-span-7 bg-neutral-50 p-5 rounded-2xl border border-neutral-200 space-y-5 text-xs">
                      {/* Tracking Header */}
                      <div className="flex items-start justify-between pb-3 border-b border-neutral-200">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-neutral-500">
                            Tracking Order
                          </span>
                          <h3 className="text-base font-extrabold font-mono text-neutral-950">
                            {activeOrderDetails.orderNumber}
                          </h3>
                          <p className="text-[11px] text-neutral-500">
                            Placed on {new Date(activeOrderDetails.createdAt).toLocaleString()}
                          </p>
                        </div>

                        <div className="flex gap-2">
                          {(activeOrderDetails.waybillNumber || activeOrderDetails.trackingNumber) && (
                            <button
                              onClick={() => openCourierTracking(activeOrderDetails.waybillNumber || activeOrderDetails.trackingNumber || '', (msg) => showToast(msg, 'error'))}
                              className="px-3 py-1.5 bg-emerald-800 text-white rounded-lg font-semibold text-[11px] hover:bg-emerald-900 flex items-center gap-1 cursor-pointer shadow-xs"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Live Tracking</span>
                            </button>
                          )}
                          <button
                            onClick={() => handleReorder(activeOrderDetails)}
                            className="px-3 py-1.5 bg-neutral-900 text-white rounded-lg font-semibold text-[11px] hover:bg-neutral-800 flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reorder</span>
                          </button>
                        </div>
                      </div>

                      {/* 8-Stage Visual Timeline Progress */}
                      <div className="p-4 bg-white rounded-xl border border-neutral-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-neutral-800 text-xs">Shipment Progress</span>
                          <span className="text-[11px] text-emerald-800 font-bold">
                            Current: {activeOrderDetails.orderStatus}
                          </span>
                        </div>

                        {activeOrderDetails.orderStatus === 'Cancelled' ? (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                            <span>This order was cancelled and inventory was safely restored.</span>
                          </div>
                        ) : (
                          <div>
                            {/* Step indicators */}
                            <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-semibold text-neutral-500">
                              {ORDER_STATUS_STEPS.map((step, idx) => {
                                const currentStepIdx = getStepIndex(activeOrderDetails.orderStatus);
                                const isPassed = currentStepIdx >= idx;
                                const isCurrent = currentStepIdx === idx;

                                return (
                                  <div key={step} className="flex flex-col items-center">
                                    <div
                                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold mb-1 transition-colors ${
                                        isCurrent
                                          ? 'bg-emerald-700 text-white ring-2 ring-emerald-300'
                                          : isPassed
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-neutral-200 text-neutral-400'
                                      }`}
                                    >
                                      {isPassed ? '✓' : idx + 1}
                                    </div>
                                    <span className={`truncate w-full ${isCurrent ? 'text-emerald-900 font-bold' : ''}`}>
                                      {step.split(' ')[0]}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {(activeOrderDetails.waybillNumber || activeOrderDetails.trackingNumber) && (
                          <div className="mt-3 pt-3 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-600 flex items-center gap-1.5 font-medium">
                              <Truck className="w-4 h-4 text-emerald-700" />
                              Courier: <strong>{activeOrderDetails.courierName || activeOrderDetails.trackingCarrier || 'Standard Courier'}</strong>
                            </span>
                            <button
                              onClick={() => openCourierTracking(activeOrderDetails.waybillNumber || activeOrderDetails.trackingNumber || '', (msg) => showToast(msg, 'error'))}
                              className="font-mono text-emerald-900 hover:text-emerald-950 font-bold bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs text-xs self-start sm:self-auto"
                            >
                              <span>Waybill: {activeOrderDetails.waybillNumber || activeOrderDetails.trackingNumber}</span>
                              <span className="text-[10px] bg-emerald-800 text-white px-1.5 py-0.2 rounded font-sans font-medium">Track</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Items & Receipt breakdown */}
                      <div className="space-y-2">
                        <h4 className="font-bold text-neutral-800 text-xs">Items in this Order</h4>
                        <div className="bg-white rounded-xl border border-neutral-200 divide-y divide-neutral-100 overflow-hidden">
                          {activeOrderDetails.items.map((it, idx) => (
                            <div key={idx} className="p-3 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <div className="w-12 h-12 rounded-lg bg-white border border-neutral-200 p-1 flex items-center justify-center shrink-0">
                                  <img
                                    src={it.productImage}
                                    alt={formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit)}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full max-w-full max-h-full object-contain object-center"
                                  />
                                </div>
                                <div>
                                  <p className="font-bold text-neutral-900 line-clamp-1">
                                    {formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit)}
                                  </p>
                                  <p className="text-[10px] text-neutral-500 font-mono">
                                    {formatQuantity(it.quantity, it.unit)} (SKU: {it.sku})
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono font-bold text-neutral-900 tabular-nums">
                                {settings.currency}{it.total.toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Delivery Address & Payment Breakdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-neutral-600">
                        <div>
                          <p className="font-bold text-neutral-800 mb-0.5">Shipping Destination:</p>
                          <p>{activeOrderDetails.deliveryAddress}</p>
                          <p>{activeOrderDetails.city}, {activeOrderDetails.province} {activeOrderDetails.postalCode}</p>
                          <p className="mt-1">Contact: {activeOrderDetails.customerPhone}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="font-bold text-neutral-800 mb-0.5">Payment Details:</p>
                          <p>
                            Order Number:{' '}
                            <span className="font-mono font-semibold text-neutral-900">
                              {activeOrderDetails.orderNumber}
                            </span>
                          </p>
                          <p>
                            Payment Method:{' '}
                            <span className="font-semibold text-neutral-900">
                              {formatOrderPaymentMethodLabel(activeOrderDetails)}
                            </span>
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>Payment Status:</span>
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${getPaymentStatusBadgeClass(
                                activeOrderDetails.paymentStatus
                              )}`}
                            >
                              {formatPaymentStatusLabel(activeOrderDetails.paymentStatus)}
                            </span>
                          </div>
                          {activeOrderDetails.paymentMerchantAccount && (
                            <p className="text-[11px]">
                              Merchant Account:{' '}
                              <span className="font-medium text-neutral-900">
                                {activeOrderDetails.paymentMerchantAccount}
                              </span>
                            </p>
                          )}
                          {(activeOrderDetails.gcashReferenceNumber || activeOrderDetails.paymentTransactionId) && (
                            <p className="text-[11px]">
                              GCash Transaction Ref:{' '}
                              <span className="font-mono font-semibold text-neutral-900">
                                {activeOrderDetails.gcashReferenceNumber || activeOrderDetails.paymentTransactionId}
                              </span>
                            </p>
                          )}
                          {activeOrderDetails.paymentPaidAt && (
                            <p className="text-[11px]">
                              Payment Date &amp; Time:{' '}
                              <span className="font-medium text-neutral-900">
                                {new Date(activeOrderDetails.paymentPaidAt).toLocaleString()}
                              </span>
                            </p>
                          )}
                          <p className="font-bold text-neutral-950 pt-1">
                            Total Amount: {settings.currency}{activeOrderDetails.totalAmount.toLocaleString()}
                          </p>
                        </div>
                      </div>

                      {activeOrderDetails.paymentMethod === 'gcash' &&
                        !isPaymentPaid(activeOrderDetails.paymentStatus) &&
                        activeOrderDetails.orderStatus !== 'Cancelled' && (
                          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl space-y-2.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <Smartphone className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-bold text-blue-950">
                                    {activeOrderDetails.paymentStatus === 'failed' ||
                                    activeOrderDetails.paymentStatus === 'cancelled'
                                      ? 'GCash Payment Incomplete — Retry on This Order'
                                      : 'GCash Payment Authorization & Verification'}
                                  </p>
                                  <p className="text-[11px] text-blue-800 mt-0.5">
                                    Retry or verify payment directly with our GCash gateway without creating duplicate orders.
                                  </p>
                                </div>
                              </div>
                            </div>

                            {gcashActionError && (
                              <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px]">
                                {gcashActionError}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={gcashActionOrderId === activeOrderDetails.id}
                                onClick={() => handleRetryGcashPayment(activeOrderDetails)}
                                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                                <span>
                                  {gcashActionOrderId === activeOrderDetails.id
                                    ? 'Connecting...'
                                    : activeOrderDetails.paymentStatus === 'failed' ||
                                      activeOrderDetails.paymentStatus === 'cancelled'
                                    ? 'Retry GCash Payment'
                                    : 'Pay with GCash'}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={gcashActionOrderId === activeOrderDetails.id}
                                onClick={() => handleCheckGcashStatus(activeOrderDetails)}
                                className="px-3.5 py-2 rounded-lg border border-blue-300 bg-white hover:bg-blue-100 text-blue-900 font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    gcashActionOrderId === activeOrderDetails.id ? 'animate-spin' : ''
                                  }`}
                                />
                                <span>Check Payment Status</span>
                              </button>

                              {(gcashCheckoutLink?.orderId === activeOrderDetails.id
                                ? gcashCheckoutLink.url
                                : activeOrderDetails.paymentGatewayCheckoutUrl) && (
                                <a
                                  href={
                                    gcashCheckoutLink?.orderId === activeOrderDetails.id
                                      ? gcashCheckoutLink.url
                                      : activeOrderDetails.paymentGatewayCheckoutUrl
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3.5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-[11px] flex items-center gap-1.5"
                                >
                                  <span>Open Official GCash Page</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          </div>
                        )}

                      {/* Customer Uploaded Payment Receipts & Attachments */}
                      <OrderAttachmentsPanel order={activeOrderDetails} viewerRole="customer" />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB: PROFILE & DELIVERY ADDRESS */}
          {activeTab === 'profile' && user && (
            <div className="max-w-xl mx-auto space-y-5">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-neutral-900">Delivery Profile Settings</h3>
                <p className="text-xs text-neutral-500">
                  Update your contact phone and default delivery address for faster checkout.
                </p>
              </div>

              <form onSubmit={handleProfileSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Your Full Name</label>
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Contact Phone</label>
                  <input
                    type="tel"
                    required
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Default Street Address</label>
                  <input
                    type="text"
                    required
                    value={profileAddress}
                    onChange={(e) => setProfileAddress(e.target.value)}
                    className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={profileCity}
                      onChange={(e) => setProfileCity(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Province</label>
                    <input
                      type="text"
                      required
                      value={profileProvince}
                      onChange={(e) => setProfileProvince(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Postal Code</label>
                    <input
                      type="text"
                      required
                      value={profilePostal}
                      onChange={(e) => setProfilePostal(e.target.value)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-3 px-6 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors cursor-pointer"
                >
                  {isSubmitting ? 'Saving Changes...' : 'Save Profile Changes'}
                </button>
              </form>

              {/* CHANGE REGISTERED EMAIL SECTION */}
              <div className="pt-6 border-t border-neutral-200 space-y-4">
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-neutral-900">Change Registered Email Address</h4>
                  <p className="text-xs text-neutral-500">
                    Your current email is <span className="font-semibold text-neutral-800">{user.email}</span>. A password verification is required to update your email.
                  </p>
                </div>

                {emailChangeError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{emailChangeError}</span>
                  </div>
                )}
                {emailChangeSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{emailChangeSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleChangeEmailSubmit} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">New Email Address *</label>
                    <input
                      type="email"
                      required
                      value={newEmailVal}
                      onChange={(e) => setNewEmailVal(e.target.value)}
                      placeholder="e.g. maria.newemail@gmail.com"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Confirm New Email Address *</label>
                    <input
                      type="email"
                      required
                      value={confirmEmailVal}
                      onChange={(e) => setConfirmEmailVal(e.target.value)}
                      placeholder="Re-enter your new email address"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Current Password (Reauthentication) *</label>
                    <input
                      type="password"
                      required
                      value={currentPassForEmailVal}
                      onChange={(e) => setCurrentPassForEmailVal(e.target.value)}
                      placeholder="Enter current password to verify identity"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isChangingEmail}
                    className="py-2.5 px-5 bg-neutral-900 text-white font-bold text-xs rounded-xl hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    {isChangingEmail ? 'Updating Email...' : 'Update Email Address'}
                  </button>
                </form>
              </div>

              {/* CHANGE PASSWORD SECTION */}
              <div className="pt-6 border-t border-neutral-200 space-y-4">
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-neutral-900">Change Account Password</h4>
                  <p className="text-xs text-neutral-500">
                    Passwords must be at least 6 characters. Enter your current password for security verification.
                  </p>
                </div>

                {passChangeError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{passChangeError}</span>
                  </div>
                )}
                {passChangeSuccess && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>{passChangeSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleChangePasswordSubmit} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Current Password *</label>
                    <input
                      type="password"
                      required
                      value={currentPassForPassVal}
                      onChange={(e) => setCurrentPassForPassVal(e.target.value)}
                      placeholder="Enter your current password"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">New Password (Min. 6 chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassVal}
                      onChange={(e) => setNewPassVal(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Confirm New Password *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassVal}
                      onChange={(e) => setConfirmPassVal(e.target.value)}
                      placeholder="Confirm new password"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isChangingPass}
                    className="py-2.5 px-5 bg-neutral-900 text-white font-bold text-xs rounded-xl hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    {isChangingPass ? 'Changing Password...' : 'Update Password'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB: TRANSACTIONAL EMAILS INBOX */}
          {activeTab === 'emails' && user && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-neutral-900">Your Notifications & Receipts</h3>
                <p className="text-xs text-neutral-500">
                  Real-time record of all confirmation emails, shipment dispatches, and account alerts sent to {user.email}.
                </p>
              </div>

              {customerEmails.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-400">
                  No notifications recorded yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {customerEmails.map((em) => (
                    <div key={em.id} className="p-4 bg-neutral-50 rounded-2xl border border-neutral-200 text-xs space-y-2">
                      <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
                        <div className="flex items-center gap-2">
                          <Mail className="w-4 h-4 text-emerald-800" />
                          <span className="font-bold text-neutral-900">{em.subject}</span>
                        </div>
                        <span className="text-[10px] text-neutral-500">
                          {new Date(em.sentAt).toLocaleString()}
                        </span>
                      </div>

                      <div
                        className="text-neutral-600 prose-xs leading-relaxed max-w-none"
                        dangerouslySetInnerHTML={{ __html: em.bodyHtml }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pinned Bottom Action Bar — Ensures easy exit from bottom of long forms on any device */}
        <div className="shrink-0 px-3 sm:px-6 py-3 border-t border-neutral-200 bg-[#F5F8F7] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleRequestClose('back-to-home')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold transition-colors shadow-2xs cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span>Back to Home</span>
          </button>

          <button
            type="button"
            onClick={() => handleRequestClose('close-button')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700 hover:text-neutral-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
};
