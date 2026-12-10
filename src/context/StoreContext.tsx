import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db as firestoreDb } from '../firebase/config.ts';
import { Product, Category, WebsiteSettings, SlideshowSettings } from '../types/index.ts';
import { normalizeProductMedia } from '../utils/productMedia.ts';
import { DEFAULT_STORE_SETTINGS, mergeStoreSettings } from '../utils/storeSettings.ts';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface StoreContextType {
  settings: WebsiteSettings;
  slideshow: SlideshowSettings;
  setSlideshow: React.Dispatch<React.SetStateAction<SlideshowSettings>>;
  products: Product[];
  categories: Category[];
  allCategories: Category[];
  isLoading: boolean;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  sortBy: 'featured' | 'price-asc' | 'price-desc' | 'name' | 'newest';
  setSortBy: (sort: 'featured' | 'price-asc' | 'price-desc' | 'name' | 'newest') => void;
  selectedProductForModal: Product | null;
  setSelectedProductForModal: (product: Product | null) => void;
  refreshStoreData: () => Promise<void>;
  toasts: ToastMessage[];
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  removeToast: (id: string) => void;
}

const DEFAULT_SLIDESHOW: SlideshowSettings = {
  photos: [],
  intervalSeconds: 5,
  enabled: true,
  updatedAt: new Date().toISOString(),
};

const DEFAULT_SETTINGS: WebsiteSettings = DEFAULT_STORE_SETTINGS;

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [slideshow, setSlideshow] = useState<SlideshowSettings>(DEFAULT_SLIDESHOW);
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [rawCategories, setRawCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLiveCategoriesSnapshotRef = useRef(false);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'name' | 'newest'>('featured');
  const [selectedProductForModal, setSelectedProductForModal] = useState<Product | null>(null);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshStoreData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [settingsRes, productsRes, categoriesRes, slideshowRes] = await Promise.all([
        fetch('/api/settings', { cache: 'no-store' }),
        fetch('/api/products', { cache: 'no-store' }),
        fetch('/api/categories', { cache: 'no-store' }),
        fetch('/api/slideshow', { cache: 'no-store' }),
      ]);

      if (settingsRes.ok) {
        const s = await settingsRes.json();
        setSettings(mergeStoreSettings(s));
      }
      if (productsRes.ok) {
        const p = await productsRes.json();
        setRawProducts(p);
      }
      if (categoriesRes.ok) {
        const c: Category[] = await categoriesRes.json();
        if (!hasLiveCategoriesSnapshotRef.current) {
          setRawCategories(c);
        } else {
          // Keep hidden categories from Firestore snapshot while updating active categories immediately
          setRawCategories((prev) => {
            const hiddenFromPrev = prev.filter((item) => item.status === 'hidden');
            const activeIds = new Set(c.map((item) => item.id));
            return [...c, ...hiddenFromPrev.filter((item) => !activeIds.has(item.id))];
          });
        }
      }
      if (slideshowRes.ok) {
        const sl = await slideshowRes.json();
        if (sl && Array.isArray(sl.photos)) {
          setSlideshow(sl);
        }
      }
    } catch (err) {
      console.error('Failed to load store data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStoreData();
  }, [refreshStoreData]);

  // Real-time Cloud Firestore synchronization across devices and browser sessions
  useEffect(() => {
    const unsubProducts = onSnapshot(
      collection(firestoreDb, 'products'),
      (snap) => {
        if (snap.metadata.fromCache && snap.empty) return;
        const liveProducts: Product[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.status !== 'inactive') {
            const media = normalizeProductMedia({
              image: typeof d.image === 'string' ? d.image : '',
              mainImage: typeof d.mainImage === 'string' ? d.mainImage : '',
              images: Array.isArray(d.images) ? d.images : [],
            });
            liveProducts.push({
              id: d.id || docSnap.id,
              name: d.name || '',
              slug: d.slug || docSnap.id,
              image: media.image,
              mainImage: media.mainImage,
              images: media.images,
              videoUrl: typeof d.videoUrl === 'string' && d.videoUrl.trim() ? d.videoUrl.trim() : undefined,
              description: d.description || '',
              category: d.category || 'Uncategorized',
              categoryId: typeof d.categoryId === 'string' && d.categoryId.trim() ? d.categoryId.trim() : undefined,
              sku: d.sku || '',
              price: Number(d.price) || 0,
              originalPrice: d.originalPrice !== undefined && d.originalPrice !== null ? Number(d.originalPrice) : undefined,
              stock: Number(d.stock) || 0,
              sizeVariant: d.sizeVariant || '',
              unit: typeof d.unit === 'string' && d.unit.trim() ? d.unit.trim() : 'pc',
              packageQuantity:
                d.packageQuantity !== undefined &&
                d.packageQuantity !== null &&
                Number.isFinite(Number(d.packageQuantity)) &&
                Number(d.packageQuantity) > 0
                  ? Number(d.packageQuantity)
                  : undefined,
              packageUnit:
                typeof d.packageUnit === 'string' && d.packageUnit.trim()
                  ? d.packageUnit.trim()
                  : undefined,
              status: 'active',
              isFeatured: Boolean(d.isFeatured),
              isBestSeller: Boolean(d.isBestSeller),
              promotionalDiscount:
                d.promotionalDiscount !== undefined && d.promotionalDiscount !== null
                  ? Number(d.promotionalDiscount)
                  : undefined,
              tags: Array.isArray(d.tags) ? d.tags : undefined,
              variations: Array.isArray(d.variations) ? d.variations : undefined,
              createdAt: d.createdAt || new Date().toISOString(),
              updatedAt: d.updatedAt || new Date().toISOString(),
            });
          }
        });
        liveProducts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setRawProducts(liveProducts);
        setIsLoading(false);
      },
      (err) => {
        console.warn('Firestore live products sync notice:', err.message);
      }
    );

    const unsubCategories = onSnapshot(
      collection(firestoreDb, 'categories'),
      (snap) => {
        if (snap.metadata.fromCache && snap.empty) return;
        hasLiveCategoriesSnapshotRef.current = true;
        const liveCats: Category[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          liveCats.push({
            id: d.id || docSnap.id,
            name: d.name || '',
            slug: d.slug || docSnap.id,
            description: d.description || '',
            imageUrl: typeof d.imageUrl === 'string' && d.imageUrl.trim() ? d.imageUrl.trim() : undefined,
            imageStoragePath:
              typeof d.imageStoragePath === 'string' && d.imageStoragePath.trim()
                ? d.imageStoragePath.trim()
                : undefined,
            status: d.status === 'hidden' ? 'hidden' : 'active',
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : undefined,
            updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
          });
        });
        liveCats.sort((a, b) => a.name.localeCompare(b.name));
        setRawCategories(liveCats);
      },
      (err) => {
        console.warn('Firestore live categories sync notice:', err.message);
      }
    );

    const unsubSettings = onSnapshot(
      doc(firestoreDb, 'settings', 'store'),
      (docSnap) => {
        if (!docSnap.exists()) return;
        const d = docSnap.data() as Partial<WebsiteSettings>;
        setSettings((prev) => mergeStoreSettings(d, prev));
      },
      (err) => {
        console.warn('Firestore live settings sync notice:', err.message);
      }
    );

    const unsubSlideshow = onSnapshot(
      doc(firestoreDb, 'settings', 'slideshow'),
      (docSnap) => {
        if (!docSnap.exists()) return;
        const d = docSnap.data();
        if (Array.isArray(d.photos)) {
          setSlideshow({
            photos: [...d.photos].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
            intervalSeconds: Number(d.intervalSeconds) || 5,
            enabled: d.enabled !== undefined ? Boolean(d.enabled) : true,
            updatedAt: d.updatedAt || new Date().toISOString(),
            updatedBy: d.updatedBy || '',
          });
        }
      },
      (err) => {
        console.warn('Firestore live slideshow sync notice:', err.message);
      }
    );

    return () => {
      unsubProducts();
      unsubCategories();
      unsubSettings();
      unsubSlideshow();
    };
  }, []);

  const allCategories = useMemo(
    () =>
      [...rawCategories].map((c) => ({
        ...c,
        status: (c.status === 'hidden' ? 'hidden' : 'active') as 'active' | 'hidden',
      })),
    [rawCategories]
  );

  // Customer-facing categories exclude hidden categories
  const categories = useMemo(
    () => allCategories.filter((c) => c.status !== 'hidden'),
    [allCategories]
  );

  // Customer-facing products exclude products whose assigned category is currently hidden
  const products = useMemo(() => {
    const hiddenCategories = allCategories.filter((c) => c.status === 'hidden');
    if (hiddenCategories.length === 0) return rawProducts;

    const hiddenIds = new Set(hiddenCategories.map((c) => c.id));
    const hiddenNames = new Set(hiddenCategories.map((c) => c.name.trim().toLowerCase()));

    return rawProducts.filter((p) => {
      if (p.categoryId && hiddenIds.has(p.categoryId)) return false;
      const catNameLower = (p.category || '').trim().toLowerCase();
      if (catNameLower && hiddenNames.has(catNameLower)) return false;
      return true;
    });
  }, [rawProducts, allCategories]);

  // Synchronize active modal product with latest real-time catalog data
  useEffect(() => {
    if (!selectedProductForModal) return;
    const live = products.find((p) => p.id === selectedProductForModal.id);
    if (
      live &&
      (live.unit !== selectedProductForModal.unit ||
        live.packageQuantity !== selectedProductForModal.packageQuantity ||
        live.packageUnit !== selectedProductForModal.packageUnit ||
        live.price !== selectedProductForModal.price ||
        live.stock !== selectedProductForModal.stock ||
        live.name !== selectedProductForModal.name ||
        live.category !== selectedProductForModal.category ||
        live.categoryId !== selectedProductForModal.categoryId ||
        live.description !== selectedProductForModal.description)
    ) {
      setSelectedProductForModal(live);
    }
  }, [products, selectedProductForModal]);

  return (
    <StoreContext.Provider
      value={{
        settings,
        slideshow,
        setSlideshow,
        products,
        categories,
        allCategories,
        isLoading,
        searchTerm,
        setSearchTerm,
        selectedCategory,
        setSelectedCategory,
        sortBy,
        setSortBy,
        selectedProductForModal,
        setSelectedProductForModal,
        refreshStoreData,
        toasts,
        showToast,
        removeToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
