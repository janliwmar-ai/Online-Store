import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ChevronRight, AlertCircle, Package } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { CartProvider, useCart } from './context/CartContext.tsx';
import { Header } from './components/Header.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { FeaturedCategories } from './components/FeaturedCategories.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { OrderConfirmationModal } from './components/OrderConfirmationModal.tsx';
import { CustomerAccountModal } from './components/CustomerAccountModal.tsx';
import { AdminDashboardModal } from './components/AdminDashboardModal.tsx';
import { WaybillTrackingModal } from './components/WaybillTrackingModal.tsx';
import { AboutModal } from './components/AboutModal.tsx';
import { ContactModal } from './components/ContactModal.tsx';
import { Footer } from './components/Footer.tsx';
import { MessengerChatButton } from './components/MessengerChatButton.tsx';
import {
  CategoryListingPage,
  CategoryFiltersState,
  CategorySortOption,
  PriceRangeFilter,
  DEFAULT_CATEGORY_FILTERS,
} from './components/CategoryListingPage.tsx';
import {
  WhyChooseUsSection,
  HowItWorksSection,
  PromoCouponBar,
  CustomerTrustSection,
} from './components/BrandExperienceSections.tsx';
import { RefreshLoadingModal } from './components/RefreshLoadingModal.tsx';
import { Category, Order, Product } from './types/index.ts';
import { openCourierTracking } from './utils/courierDetector.ts';
import {
  extractProductIdentifierFromUrl,
  updateClientProductMetaTags,
} from './utils/productShare.ts';
import {
  getCustomerOrdersFromFirestore,
  getOrderByIdFromFirestore,
  syncOrderToFirestore,
} from './services/firestoreSync.ts';
import { formatPaymentStatusLabel } from './utils/paymentStatus.ts';

function slugifyCategory(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveCategoryParam(raw: string | null, categories: Category[]): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'all') return 'all';

  const byId = categories.find((c) => c.id.toLowerCase() === trimmed.toLowerCase());
  if (byId) return byId.name;

  const byExactName = categories.find((c) => c.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (byExactName) return byExactName.name;

  const bySlug = categories.find(
    (c) =>
      c.slug.toLowerCase() === trimmed.toLowerCase() ||
      slugifyCategory(c.name) === trimmed.toLowerCase()
  );
  if (bySlug) return bySlug.name;

  return trimmed;
}

function readRouteFromUrl(categories: Category[]): {
  categoryView: string | null;
  filters: CategoryFiltersState;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const catParam = params.get('category');
    const categoryView = resolveCategoryParam(catParam, categories);

    const rawSort = params.get('sort') as CategorySortOption | null;
    const validSorts: CategorySortOption[] = ['featured', 'price-asc', 'price-desc', 'newest', 'name'];
    const sortBy: CategorySortOption =
      rawSort && validSorts.includes(rawSort) ? rawSort : 'featured';

    const rawPrice = params.get('price') as PriceRangeFilter | null;
    const validPrices: PriceRangeFilter[] = ['all', 'under-250', '250-500', '500-1000', 'over-1000'];
    const priceRange: PriceRangeFilter =
      rawPrice && validPrices.includes(rawPrice) ? rawPrice : 'all';

    const sizesParam = params.get('sizes');
    const selectedSizes = sizesParam
      ? sizesParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    return {
      categoryView,
      filters: {
        search: params.get('q') || '',
        sortBy,
        inStockOnly: params.get('inStock') === '1',
        onSaleOnly: params.get('onSale') === '1',
        featuredOnly: params.get('featured') === '1',
        priceRange,
        selectedSizes,
      },
    };
  } catch {
    return { categoryView: null, filters: { ...DEFAULT_CATEGORY_FILTERS } };
  }
}

function buildUrlForCategoryView(
  categoryView: string | null,
  filters: CategoryFiltersState,
  categories: Category[]
): string {
  const url = new URL(window.location.href);
  const params = new URLSearchParams();

  if (categoryView !== null) {
    if (categoryView === 'all') {
      params.set('category', 'all');
    } else {
      const matched = categories.find(
        (c) => c.name.toLowerCase() === categoryView.toLowerCase()
      );
      params.set('category', matched?.slug || slugifyCategory(categoryView));
    }

    if (filters.search.trim()) params.set('q', filters.search.trim());
    if (filters.sortBy !== 'featured') params.set('sort', filters.sortBy);
    if (filters.inStockOnly) params.set('inStock', '1');
    if (filters.onSaleOnly) params.set('onSale', '1');
    if (filters.featuredOnly) params.set('featured', '1');
    if (filters.priceRange !== 'all') params.set('price', filters.priceRange);
    if (filters.selectedSizes.length > 0) params.set('sizes', filters.selectedSizes.join(','));
  }

  const query = params.toString();
  return `${url.pathname}${query ? `?${query}` : ''}`;
}

function MainStoreContent() {
  const {
    settings,
    products,
    categories,
    isLoading: isStoreLoading,
    selectedProductForModal,
    setSelectedProductForModal,
    toasts,
    removeToast,
    showToast,
    refreshStoreData,
  } = useStore();

  const { user, refreshCustomerProfileFromFirestore } = useAuth();
  const { setIsCartOpen, clearCart } = useCart();

  // Firestore Refresh System State
  const [isRefreshingData, setIsRefreshingData] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState('Refreshing your account and order information...');
  const [refreshSubMessage, setRefreshSubMessage] = useState('Fetching the latest records directly from Firebase Firestore...');
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [pendingRefreshAction, setPendingRefreshAction] = useState<(() => Promise<void>) | null>(null);
  const refreshRequestIdRef = useRef(0);

  // Core Refresh Execution for Navigation and Tracking
  const executeRefreshAndNavigate = async (
    target: 'profile' | 'orders' | 'track_order',
    targetOrder?: Order | null
  ) => {
    if (!user) {
      setAuthNoticeMessage('Please log in or create an account to continue.');
      setAuthModalTab('login');
      setIsAuthModalOpen(true);
      return;
    }

    const requestId = ++refreshRequestIdRef.current;

    if (target === 'profile') {
      setRefreshMessage('Refreshing your account information...');
      setRefreshSubMessage('Retrieving verified profile details directly from Firebase Firestore...');
    } else if (target === 'orders') {
      setRefreshMessage('Refreshing your order history records...');
      setRefreshSubMessage('Retrieving latest order statuses and history from Firebase Firestore...');
    } else if (target === 'track_order') {
      setRefreshMessage('Refreshing order tracking and delivery status...');
      setRefreshSubMessage('Retrieving live courier waybill and tracking updates from Firebase Firestore...');
    }

    setRefreshError(null);
    setIsRefreshingData(true);

    const performRefresh = async () => {
      try {
        // 1. Fetch fresh customer profile from Firestore
        if (target === 'profile' || target === 'orders') {
          await refreshCustomerProfileFromFirestore();
        }

        // 2. Fetch fresh order records belonging to logged-in customer directly from Firestore
        let freshOrders = await getCustomerOrdersFromFirestore(user.id);
        if (freshOrders.length === 0) {
          try {
            const apiRes = await fetch(`/api/orders?customerId=${user.id}`);
            if (apiRes.ok) {
              const apiOrders: Order[] = await apiRes.json();
              if (apiOrders.length > 0) {
                for (const ord of apiOrders) {
                  await syncOrderToFirestore(ord);
                }
                freshOrders = apiOrders;
              }
            }
          } catch (e) {
            console.warn('Backend orders fallback:', e);
          }
        }

        // 3. If targetOrder specified (Track Order & View History), fetch its latest details
        let freshTargetOrder: Order | null = null;
        if (targetOrder) {
          const fetchedTarget = await getOrderByIdFromFirestore(targetOrder.id);
          freshTargetOrder = fetchedTarget || targetOrder;
        } else if (freshOrders.length > 0) {
          freshTargetOrder = freshOrders[0];
        }

        // Smooth transition duration for clear feedback without flickering
        await new Promise((r) => setTimeout(r, 450));

        // If the user cancelled/dismissed while refreshing, do not open the modal
        if (refreshRequestIdRef.current !== requestId) return;

        setIsRefreshingData(false);
        setRefreshError(null);

        // Display requested page or results only after the refresh is completed
        if (target === 'profile') {
          setAuthModalTab('profile');
          setSelectedOrderForTracking(null);
          setIsAuthModalOpen(true);
          showToast('Customer account information refreshed from Firebase!', 'success');
        } else if (target === 'orders') {
          setAuthModalTab('orders');
          setSelectedOrderForTracking(freshTargetOrder);
          setIsAuthModalOpen(true);
          showToast('Order records refreshed from Firebase!', 'success');
        } else if (target === 'track_order') {
          setAuthModalTab('orders');
          setSelectedOrderForTracking(freshTargetOrder);
          setIsAuthModalOpen(true);
          showToast('Order tracking refreshed from Firebase!', 'success');
        }
      } catch (err: any) {
        if (refreshRequestIdRef.current !== requestId) return;
        console.error('Firebase refresh error:', err);
        setRefreshError(err.message || 'Failed to refresh records from Firebase Firestore.');
      }
    };

    setPendingRefreshAction(() => performRefresh);
    await performRefresh();
  };

  // Modals state
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'forgot' | 'orders' | 'profile'>('login');
  const [authNoticeMessage, setAuthNoticeMessage] = useState<string | null>(null);
  const [pendingCheckoutAfterAuth, setPendingCheckoutAfterAuth] = useState(false);
  const [selectedOrderForTracking, setSelectedOrderForTracking] = useState<Order | null>(null);
  const [pendingResetOobCode, setPendingResetOobCode] = useState<string | null>(null);

  const clearResetUrlParams = useCallback(() => {
    setPendingResetOobCode(null);
    try {
      const url = new URL(window.location.href);
      const hadResetParams =
        url.searchParams.has('mode') ||
        url.searchParams.has('oobCode') ||
        url.searchParams.has('apiKey') ||
        url.searchParams.has('continueUrl') ||
        url.searchParams.has('lang') ||
        url.searchParams.has('resetVerified');
      if (hadResetParams) {
        url.searchParams.delete('mode');
        url.searchParams.delete('oobCode');
        url.searchParams.delete('apiKey');
        url.searchParams.delete('continueUrl');
        url.searchParams.delete('lang');
        url.searchParams.delete('resetVerified');
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore URL restrictions
    }
  }, []);

  // Detect Firebase Authentication password reset email links (?mode=resetPassword&oobCode=...) or return (?resetVerified=1)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      const oobCode = params.get('oobCode');
      const resetVerified = params.get('resetVerified');

      if (mode === 'resetPassword' && oobCode && oobCode.trim()) {
        setPendingResetOobCode(oobCode.trim());
        setAuthModalTab('forgot');
        setIsAuthModalOpen(true);
      } else if (resetVerified === '1') {
        clearResetUrlParams();
        setAuthModalTab('login');
        setIsAuthModalOpen(true);
        showToast('Password updated! You can now sign in with your new password.', 'success');
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [clearResetUrlParams]);

  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [lastProductBeforeCheckout, setLastProductBeforeCheckout] = useState<Product | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const [pendingGcashReturn, setPendingGcashReturn] = useState<{
    mode: 'return' | 'cancel';
    orderId: string;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('gcash_payment');
      const orderId = params.get('orderId');
      if ((mode === 'return' || mode === 'cancel') && orderId?.trim()) {
        return { mode, orderId: orderId.trim() };
      }
    } catch {
      // Ignore URL parsing errors
    }
    return null;
  });
  const processedGcashReturnRef = useRef<string | null>(null);

  const clearGcashReturnUrlParams = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      const hadParams =
        url.searchParams.has('gcash_payment') ||
        url.searchParams.has('orderId') ||
        url.searchParams.has('orderNumber');
      if (hadParams) {
        url.searchParams.delete('gcash_payment');
        url.searchParams.delete('orderId');
        url.searchParams.delete('orderNumber');
        window.history.replaceState(
          window.history.state,
          '',
          `${url.pathname}${url.search}${url.hash}`
        );
      }
    } catch {
      // Ignore URL restrictions
    }
  }, []);

  useEffect(() => {
    if (!pendingGcashReturn) return;

    if (!user) {
      setAuthNoticeMessage('Please sign in to verify your GCash payment status and view your order.');
      setAuthModalTab('login');
      setIsAuthModalOpen(true);
      return;
    }

    const key = `${pendingGcashReturn.orderId}:${pendingGcashReturn.mode}`;
    if (processedGcashReturnRef.current === key) return;
    processedGcashReturnRef.current = key;

    let cancelled = false;
    (async () => {
      try {
        clearGcashReturnUrlParams();
        const res = await fetch('/api/payments/gcash/verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-id': user.id,
            'x-user-email': user.email,
          },
          body: JSON.stringify({
            orderId: pendingGcashReturn.orderId,
            action: pendingGcashReturn.mode === 'cancel' ? 'cancel' : 'sync',
          }),
        });
        if (cancelled) return;
        const data = await res.json().catch(() => ({}));
        setPendingGcashReturn(null);

        if (!res.ok) {
          showToast(
            data?.error || 'Unable to verify GCash payment status. Check your Order History.',
            'error'
          );
          return;
        }

        if (data.order) {
          await syncOrderToFirestore(data.order).catch(() => {});
        }
        await refreshStoreData().catch(() => {});

        if (data.verified && data.order) {
          clearCart();
          setConfirmedOrder(data.order);
          showToast(
            `GCash payment verified for Order #${data.order.orderNumber}!`,
            'success'
          );
        } else if (data.order) {
          const status = data.order.paymentStatus || data.status;
          if (status === 'cancelled') {
            showToast(
              'GCash payment was cancelled. You can retry payment anytime from Order History.',
              'info'
            );
          } else {
            showToast(
              `GCash payment status: ${formatPaymentStatusLabel(status)}`,
              status === 'failed' ? 'error' : 'info'
            );
          }
          setAuthModalTab('orders');
          setSelectedOrderForTracking(data.order);
          setIsAuthModalOpen(true);
        }
      } catch (err: any) {
        if (!cancelled) {
          setPendingGcashReturn(null);
          showToast(err?.message || 'Unable to verify GCash payment status.', 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingGcashReturn, user, clearGcashReturnUrlParams, clearCart, refreshStoreData, showToast]);

  const handleInitiateCheckout = () => {
    if (!user) {
      setAuthNoticeMessage('Please log in or create an account to continue with your purchase.');
      setPendingCheckoutAfterAuth(true);
      setAuthModalTab('login');
      setIsAuthModalOpen(true);
      showToast('Please log in or create an account to continue with your purchase.', 'info');
    } else {
      setIsCheckoutModalOpen(true);
    }
  };

  const handleAuthSuccess = () => {
    if (pendingCheckoutAfterAuth) {
      setPendingCheckoutAfterAuth(false);
      setAuthNoticeMessage(null);
      setIsAuthModalOpen(false);
      setIsCheckoutModalOpen(true);
      showToast('Signed in successfully! Resuming your checkout.', 'success');
    }
  };

  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);

  // Real-Time Waybill Tracking Modal State
  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);
  const [activeWaybillForTracking, setActiveWaybillForTracking] = useState('');

  const handleOpenTrackingModal = (waybill?: string) => {
    if (waybill && waybill.trim()) {
      openCourierTracking(waybill, (msg) => showToast(msg, 'error'));
      return;
    }
    setActiveWaybillForTracking('');
    setIsTrackingModalOpen(true);
  };

  // Active Promo Code Copy State
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    showToast(`Code ${code} copied to clipboard!`, 'info');
    setTimeout(() => setCopiedCode(null), 2500);
  };

  // Bestselling products pulled strictly from live database records
  const bestSellerProducts = (() => {
    const tagged = products.filter((p) => p.isBestSeller || p.isFeatured);
    return (tagged.length > 0 ? tagged : products).slice(0, 6);
  })();

  // Dedicated Category Listing View & Filter State (synced with browser Back/Forward history)
  const [activeCategoryView, setActiveCategoryView] = useState<string | null>(
    () => readRouteFromUrl([]).categoryView
  );
  const [categoryFilters, setCategoryFilters] = useState<CategoryFiltersState>(
    () => readRouteFromUrl([]).filters
  );

  // Resolve URL category slug to exact live Firebase category name once categories load
  useEffect(() => {
    if (!activeCategoryView || activeCategoryView === 'all' || categories.length === 0) return;
    const resolved = resolveCategoryParam(activeCategoryView, categories);
    if (resolved && resolved !== activeCategoryView) {
      setActiveCategoryView(resolved);
    }
  }, [categories, activeCategoryView]);

  // Permanent direct product URL routing (/product/:id or ?product=:id) & friendly unavailable state
  const [pendingProductRouteId, setPendingProductRouteId] = useState<string | null>(() =>
    extractProductIdentifierFromUrl(window.location.pathname, window.location.search)
  );
  const [unavailableProductId, setUnavailableProductId] = useState<string | null>(null);
  const returnUrlBeforeProductRef = useRef<string>(
    extractProductIdentifierFromUrl(window.location.pathname, window.location.search)
      ? '/'
      : `${window.location.pathname}${window.location.search}` || '/'
  );

  // Resolve direct product URL from live products state or backend API
  useEffect(() => {
    if (!pendingProductRouteId) return;

    const targetLower = pendingProductRouteId.toLowerCase();
    const matched = products.find(
      (p) =>
        p.status !== 'inactive' &&
        (p.id === pendingProductRouteId ||
          p.id.toLowerCase() === targetLower ||
          (p.slug || '').toLowerCase() === targetLower)
    );

    if (matched) {
      setUnavailableProductId(null);
      setSelectedProductForModal(matched);
      setPendingProductRouteId(null);
      return;
    }

    if (isStoreLoading && products.length === 0) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/products/${encodeURIComponent(pendingProductRouteId)}`, {
          cache: 'no-store',
        });
        if (cancelled) return;
        if (res.ok) {
          const fetched: Product = await res.json();
          if (fetched && fetched.status !== 'inactive') {
            setUnavailableProductId(null);
            setSelectedProductForModal(fetched);
            setPendingProductRouteId(null);
            return;
          }
        }
        setSelectedProductForModal(null);
        setUnavailableProductId(pendingProductRouteId);
        setPendingProductRouteId(null);
      } catch {
        if (cancelled) return;
        if (products.length > 0 || !isStoreLoading) {
          setSelectedProductForModal(null);
          setUnavailableProductId(pendingProductRouteId);
          setPendingProductRouteId(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingProductRouteId, products, isStoreLoading, setSelectedProductForModal]);

  // Sync URL and dynamic Open Graph / Twitter / JSON-LD meta tags whenever selectedProductForModal changes
  useEffect(() => {
    updateClientProductMetaTags(selectedProductForModal, settings);

    if (!selectedProductForModal) return;

    try {
      const targetUrl = `/product/${encodeURIComponent(selectedProductForModal.id)}`;
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (window.location.pathname !== targetUrl) {
        if (!extractProductIdentifierFromUrl(window.location.pathname, window.location.search)) {
          returnUrlBeforeProductRef.current = currentFull || '/';
        }
        window.history.pushState(
          { view: 'product', productId: selectedProductForModal.id },
          '',
          targetUrl
        );
      }
    } catch {
      // Ignore history restrictions in sandboxed environments
    }
  }, [selectedProductForModal, settings]);

  const handleCloseProductModal = useCallback(() => {
    setSelectedProductForModal(null);
    setUnavailableProductId(null);
    try {
      if (extractProductIdentifierFromUrl(window.location.pathname, window.location.search)) {
        const fallbackUrl = returnUrlBeforeProductRef.current || '/';
        window.history.pushState(
          { view: activeCategoryView ? 'category' : 'home' },
          '',
          fallbackUrl
        );
      }
    } catch {
      // Ignore history restrictions
    }
  }, [activeCategoryView, setSelectedProductForModal]);

  const handleDismissUnavailableProduct = useCallback(
    (openAllCatalog = false) => {
      setUnavailableProductId(null);
      setPendingProductRouteId(null);
      try {
        window.history.replaceState({ view: 'home' }, '', '/');
      } catch {
        // Ignore history restrictions
      }
      if (openAllCatalog) {
        setActiveCategoryView('all');
        setCategoryFilters({ ...DEFAULT_CATEGORY_FILTERS });
        try {
          window.history.pushState(
            { view: 'category', category: 'all', filters: DEFAULT_CATEGORY_FILTERS },
            '',
            '/?category=all'
          );
        } catch {
          // Ignore history restrictions
        }
      } else {
        setActiveCategoryView(null);
      }
    },
    []
  );

  // Listen for browser Back and Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const productFromUrl = extractProductIdentifierFromUrl(
        window.location.pathname,
        window.location.search
      );
      if (productFromUrl) {
        setPendingProductRouteId(productFromUrl);
      } else {
        setPendingProductRouteId(null);
        setUnavailableProductId(null);
        setSelectedProductForModal(null);
      }

      const next = readRouteFromUrl(categories);
      setActiveCategoryView((prev) => {
        if (prev !== next.categoryView) {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        return next.categoryView;
      });
      setCategoryFilters(next.filters);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [categories, setSelectedProductForModal]);

  const openCategoryPage = useCallback(
    (categoryName: string, searchOverride?: string) => {
      const resolvedName =
        categoryName.toLowerCase() === 'all'
          ? 'all'
          : resolveCategoryParam(categoryName, categories) || categoryName;

      const isChangingCategory =
        activeCategoryView === null ||
        activeCategoryView.toLowerCase() !== resolvedName.toLowerCase();

      const nextFilters: CategoryFiltersState = isChangingCategory
        ? {
            ...DEFAULT_CATEGORY_FILTERS,
            sortBy: categoryFilters.sortBy,
            search: searchOverride !== undefined ? searchOverride : '',
          }
        : {
            ...categoryFilters,
            search: searchOverride !== undefined ? searchOverride : categoryFilters.search,
          };

      setActiveCategoryView(resolvedName);
      setCategoryFilters(nextFilters);

      try {
        const nextUrl = buildUrlForCategoryView(resolvedName, nextFilters, categories);
        if (isChangingCategory) {
          window.history.pushState(
            { view: 'category', category: resolvedName, filters: nextFilters },
            '',
            nextUrl
          );
        } else {
          window.history.replaceState(
            { view: 'category', category: resolvedName, filters: nextFilters },
            '',
            nextUrl
          );
        }
      } catch {
        // Ignore history restrictions in sandboxed environments
      }

      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [activeCategoryView, categories, categoryFilters]
  );

  const handleUpdateCategoryFilters = useCallback(
    (nextFilters: CategoryFiltersState) => {
      setCategoryFilters(nextFilters);
      if (activeCategoryView !== null) {
        try {
          const nextUrl = buildUrlForCategoryView(activeCategoryView, nextFilters, categories);
          window.history.replaceState(
            { view: 'category', category: activeCategoryView, filters: nextFilters },
            '',
            nextUrl
          );
        } catch {
          // Ignore history restrictions
        }
      }
    },
    [activeCategoryView, categories]
  );

  const navigateToHome = useCallback(() => {
    const wasOnCategoryView = activeCategoryView !== null;
    setActiveCategoryView(null);

    if (wasOnCategoryView) {
      try {
        const homeUrl = buildUrlForCategoryView(null, DEFAULT_CATEGORY_FILTERS, categories);
        window.history.pushState({ view: 'home' }, '', homeUrl);
      } catch {
        // Ignore history restrictions
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeCategoryView, categories]);

  const handleHeaderSearchSubmit = useCallback(
    (query: string) => {
      const targetCategory = activeCategoryView !== null ? activeCategoryView : 'all';
      openCategoryPage(targetCategory, query.trim());
    },
    [activeCategoryView, openCategoryPage]
  );

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#182423]">
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-4 sm:right-5 left-4 sm:left-auto z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            className={`pointer-events-auto px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold flex items-center justify-between gap-3 animate-in slide-in-from-bottom-3 duration-200 cursor-pointer ${
              t.type === 'error'
                ? 'bg-rose-950 text-white border-rose-800'
                : t.type === 'info'
                ? 'bg-[#072E29] text-white border-[#0B4F47]'
                : 'bg-[#0B4F47] text-[#E6F7F2] border-[#1D8A7B]'
            }`}
          >
            <span>{t.message}</span>
            <span className="text-[10px] text-white/60 font-normal">dismiss</span>
          </div>
        ))}
      </div>

      {/* 1. Main Top Navigation Header */}
      <Header
        activeCategoryView={activeCategoryView}
        onNavigateHome={navigateToHome}
        onOpenCategoryPage={(cat) => openCategoryPage(cat)}
        onHeaderSearchSubmit={handleHeaderSearchSubmit}
        onOpenAuth={(view) => {
          setAuthNoticeMessage(null);
          setPendingCheckoutAfterAuth(false);
          setAuthModalTab(view || 'login');
          setIsAuthModalOpen(true);
        }}
        onOpenMyAccount={() => executeRefreshAndNavigate('profile')}
        onOpenOrderHistory={() => executeRefreshAndNavigate('orders')}
        onOpenAdmin={() => setIsAdminModalOpen(true)}
        onOpenAbout={() => setIsAboutModalOpen(true)}
        onOpenContact={() => setIsContactModalOpen(true)}
        onOpenTracking={handleOpenTrackingModal}
      />

      <main className="flex-1">
        {activeCategoryView !== null ? (
          /* Dedicated Category Product Listing Page View */
          <CategoryListingPage
            activeCategory={activeCategoryView}
            filters={categoryFilters}
            onChangeFilters={handleUpdateCategoryFilters}
            onSelectCategory={(cat) => openCategoryPage(cat)}
            onBackToHome={navigateToHome}
          />
        ) : (
          <>
            {/* 2. Hero Banner / Main Promotional Section */}
            <HeroSection
              onShopClick={(cat) => openCategoryPage(cat || 'all')}
              onExploreKitsClick={() => openCategoryPage('all')}
            />

            {/* Active Voucher Code Strip */}
            <PromoCouponBar onCopyCode={handleCopyCode} copiedCode={copiedCode} />

            {/* 3. Featured Products — Our Bestselling Products (Live Database Records) */}
            <section className="py-14 sm:py-18 bg-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
                      Featured Store Selection
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#182423] tracking-tight">
                      Our Bestselling Products
                    </h2>
                    <p className="text-sm text-[#4A5D5A] max-w-xl">
                      Real stock and live pricing directly from our store catalog—ready to ship nationwide.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCategoryPage('all')}
                    className="text-sm font-semibold text-[#0B4F47] hover:text-[#07352F] flex items-center gap-1 cursor-pointer self-start sm:self-auto whitespace-nowrap"
                  >
                    <span>Browse All {products.length} Products</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {bestSellerProducts.length === 0 ? (
                  <div className="py-14 text-center bg-[#F5F8F7] rounded-2xl border border-neutral-200 px-6">
                    <p className="text-sm font-semibold text-[#182423]">Loading products from catalog...</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
                    {bestSellerProducts.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 4. Shop by Category (Live Active Categories) */}
            <FeaturedCategories
              categories={categories}
              products={products}
              onSelectCategory={(cat) => openCategoryPage(cat)}
            />

            {/* 5. Why Choose Us? */}
            <WhyChooseUsSection />

            {/* 5. How It Works (3-Step Visual Guide) */}
            <HowItWorksSection onShopClick={() => openCategoryPage('all')} />

            {/* 6. Customer Trust Section (Honest, genuine records only — zero fake reviews) */}
            <CustomerTrustSection
              onContactClick={() => setIsContactModalOpen(true)}
              onTrackClick={() => handleOpenTrackingModal('')}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <Footer
        onOpenAbout={() => setIsAboutModalOpen(true)}
        onOpenContact={() => setIsContactModalOpen(true)}
        onOpenAdmin={() => setIsAdminModalOpen(true)}
        onCategorySelect={(cat) => openCategoryPage(cat)}
        onOpenTracking={() => handleOpenTrackingModal('')}
      />

      {/* MODALS */}
      {selectedProductForModal && (
        <ProductDetailModal
          product={selectedProductForModal}
          onClose={handleCloseProductModal}
          onBuyNow={() => {
            setLastProductBeforeCheckout(selectedProductForModal);
            handleInitiateCheckout();
          }}
        />
      )}

      {unavailableProductId && !selectedProductForModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/65 backdrop-blur-xs"
          onClick={() => handleDismissUnavailableProduct(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="unavailable-product-title"
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 sm:p-8 text-center space-y-4 animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 id="unavailable-product-title" className="text-lg font-extrabold text-[#182423]">
                Product Unavailable
              </h2>
              <p className="text-sm text-[#4A5D5A] leading-relaxed">
                Sorry, the product link you opened is currently unavailable or may have been removed from our catalog.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleDismissUnavailableProduct(true)}
                className="flex-1 py-3 px-4 rounded-xl bg-[#0B4F47] hover:bg-[#07352F] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Package className="w-4 h-4 text-[#A3E635]" />
                <span>Browse Available Products</span>
              </button>
              <button
                type="button"
                onClick={() => handleDismissUnavailableProduct(false)}
                className="flex-1 py-3 px-4 rounded-xl border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                Return to Store
              </button>
            </div>
          </div>
        </div>
      )}

      <CartDrawer
        onOpenCheckout={() => {
          setLastProductBeforeCheckout(null);
          handleInitiateCheckout();
        }}
      />

      <CheckoutModal
        isOpen={isCheckoutModalOpen}
        onClose={() => {
          setIsCheckoutModalOpen(false);
          setLastProductBeforeCheckout(null);
        }}
        onBack={() => {
          setIsCheckoutModalOpen(false);
          if (lastProductBeforeCheckout) {
            setSelectedProductForModal(lastProductBeforeCheckout);
            setLastProductBeforeCheckout(null);
          }
        }}
        backLabel={lastProductBeforeCheckout ? 'Back to Product' : 'Back to Shop'}
        onOrderSuccess={(ord) => {
          setLastProductBeforeCheckout(null);
          setConfirmedOrder(ord);
        }}
        onRequireLogin={() => {
          setIsCheckoutModalOpen(false);
          handleInitiateCheckout();
        }}
      />

      {confirmedOrder && (
        <OrderConfirmationModal
          order={confirmedOrder}
          onClose={() => setConfirmedOrder(null)}
          onTrackOrder={(ord) => {
            setConfirmedOrder(null);
            executeRefreshAndNavigate('track_order', ord);
          }}
        />
      )}

      <CustomerAccountModal
        isOpen={isAuthModalOpen}
        onClose={() => {
          setIsAuthModalOpen(false);
          setSelectedOrderForTracking(null);
          setPendingCheckoutAfterAuth(false);
          setAuthNoticeMessage(null);
          if (pendingResetOobCode) {
            clearResetUrlParams();
          }
        }}
        initialTab={authModalTab}
        selectedOrderToView={selectedOrderForTracking}
        onOpenTrackingModal={handleOpenTrackingModal}
        authNotice={authNoticeMessage}
        onAuthSuccess={handleAuthSuccess}
        resetOobCode={pendingResetOobCode}
        onClearResetOobCode={clearResetUrlParams}
      />

      {/* Firebase Firestore Loading & Refresh Overlay Modal */}
      <RefreshLoadingModal
        isOpen={isRefreshingData}
        message={refreshMessage}
        subMessage={refreshSubMessage}
        error={refreshError}
        onRetry={() => {
          if (pendingRefreshAction) {
            setRefreshError(null);
            pendingRefreshAction();
          }
        }}
        onCancel={() => {
          refreshRequestIdRef.current += 1;
          setIsRefreshingData(false);
          setRefreshError(null);
          if (authModalTab) {
            setIsAuthModalOpen(true);
          }
        }}
        onDismiss={() => {
          refreshRequestIdRef.current += 1;
          setIsRefreshingData(false);
          setRefreshError(null);
        }}
      />

      <AdminDashboardModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onOpenTrackingModal={handleOpenTrackingModal}
      />

      <WaybillTrackingModal
        isOpen={isTrackingModalOpen}
        waybillNumber={activeWaybillForTracking}
        onClose={() => {
          setIsTrackingModalOpen(false);
          setActiveWaybillForTracking('');
        }}
      />

      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
        onShopClick={() => {
          setIsAboutModalOpen(false);
          openCategoryPage('all');
        }}
      />

      <ContactModal
        isOpen={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
      />

      {/* Floating Facebook Messenger Live Chat Support (Live Customer Storefront Only) */}
      <MessengerChatButton hidden={isAdminModalOpen} />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AuthProvider>
        <CartProvider>
          <MainStoreContent />
        </CartProvider>
      </AuthProvider>
    </StoreProvider>
  );
}
