import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Home,
  Package,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
  Check,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { ProductCard } from './ProductCard.tsx';
import { Product, Category } from '../types/index.ts';
import { formatPackageSize } from '../utils/productPricing.ts';

export type CategorySortOption = 'featured' | 'price-asc' | 'price-desc' | 'newest' | 'name';
export type PriceRangeFilter = 'all' | 'under-250' | '250-500' | '500-1000' | 'over-1000';

export interface CategoryFiltersState {
  search: string;
  sortBy: CategorySortOption;
  inStockOnly: boolean;
  onSaleOnly: boolean;
  featuredOnly: boolean;
  priceRange: PriceRangeFilter;
  selectedSizes: string[];
}

export const DEFAULT_CATEGORY_FILTERS: CategoryFiltersState = {
  search: '',
  sortBy: 'featured',
  inStockOnly: false,
  onSaleOnly: false,
  featuredOnly: false,
  priceRange: 'all',
  selectedSizes: [],
};

interface CategoryListingPageProps {
  activeCategory: string;
  filters: CategoryFiltersState;
  onChangeFilters: (next: CategoryFiltersState) => void;
  onSelectCategory: (categoryName: string) => void;
  onBackToHome: () => void;
}

const PRICE_RANGE_OPTIONS: { value: PriceRangeFilter; label: string }[] = [
  { value: 'all', label: 'All Prices' },
  { value: 'under-250', label: 'Under ₱250' },
  { value: '250-500', label: '₱250 – ₱500' },
  { value: '500-1000', label: '₱500 – ₱1,000' },
  { value: 'over-1000', label: 'Over ₱1,000' },
];

const SORT_OPTIONS: { value: CategorySortOption; label: string }[] = [
  { value: 'featured', label: 'Most Popular' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name: A to Z' },
];

function getProductEffectivePrice(product: Product): number {
  if (product.variations && product.variations.length > 0) {
    return Math.min(...product.variations.map((v) => v.price));
  }
  return product.price;
}

function getProductTotalStock(product: Product): number {
  if (product.variations && product.variations.length > 0) {
    return product.variations.reduce((sum, v) => sum + v.stock, 0);
  }
  return product.stock;
}

function isProductOnSale(product: Product): boolean {
  if (product.promotionalDiscount && product.promotionalDiscount > 0) return true;
  if (product.originalPrice && product.originalPrice > product.price) return true;
  if (
    product.variations &&
    product.variations.some((v) => v.originalPrice && v.originalPrice > v.price)
  ) {
    return true;
  }
  return false;
}

function matchesPriceRange(price: number, range: PriceRangeFilter): boolean {
  if (range === 'all') return true;
  if (range === 'under-250') return price < 250;
  if (range === '250-500') return price >= 250 && price <= 500;
  if (range === '500-1000') return price > 500 && price <= 1000;
  if (range === 'over-1000') return price > 1000;
  return true;
}

function getProductSizes(product: Product): string[] {
  const sizes = new Set<string>();
  if (product.sizeVariant && product.sizeVariant.trim()) {
    sizes.add(product.sizeVariant.trim());
  }
  if (product.variations && product.variations.length > 0) {
    for (const v of product.variations) {
      if (v.name && v.name.trim()) {
        sizes.add(v.name.trim());
      }
    }
  }
  return Array.from(sizes);
}

function doesProductMatchCategory(product: Product, cat: Category): boolean {
  if (product.categoryId && product.categoryId === cat.id) return true;
  return (product.category || '').trim().toLowerCase() === cat.name.trim().toLowerCase();
}

export const CategoryListingPage: React.FC<CategoryListingPageProps> = ({
  activeCategory,
  filters,
  onChangeFilters,
  onSelectCategory,
  onBackToHome,
}) => {
  const { products, categories, allCategories, isLoading } = useStore();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Collapsible filter sections inside the sidebar
  const [openSections, setOpenSections] = useState({
    categories: true,
    availability: true,
    price: true,
    sizes: true,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Lock page scroll while mobile filter drawer is open
  useEffect(() => {
    if (!mobileFilterOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFilterOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileFilterOpen]);

  const isAllProducts = activeCategory === 'all';

  const activeCategoryRecord = useMemo(() => {
    if (isAllProducts) return null;
    const target = activeCategory.trim().toLowerCase();
    return (
      categories.find((c) => c.id.toLowerCase() === target) ||
      categories.find((c) => c.name.trim().toLowerCase() === target) ||
      categories.find((c) => c.slug.trim().toLowerCase() === target) ||
      null
    );
  }, [categories, activeCategory, isAllProducts]);

  const hiddenCategoryRecord = useMemo(() => {
    if (isAllProducts || activeCategoryRecord) return null;
    const target = activeCategory.trim().toLowerCase();
    return (
      allCategories.find(
        (c) =>
          c.status === 'hidden' &&
          (c.id.toLowerCase() === target ||
            c.name.trim().toLowerCase() === target ||
            c.slug.trim().toLowerCase() === target)
      ) || null
    );
  }, [allCategories, activeCategory, isAllProducts, activeCategoryRecord]);

  const displayCategoryName = isAllProducts
    ? 'All Products'
    : activeCategoryRecord?.name || hiddenCategoryRecord?.name || activeCategory;

  const displayCategoryDescription = isAllProducts
    ? 'Browse our complete range of DIY dishwashing liquid making kits, surfactants, concentrates, eco-refills, and cleaning supplies.'
    : activeCategoryRecord?.description ||
      `Explore verified ${displayCategoryName} items available directly from our live store inventory.`;

  // Products belonging strictly to the selected category (before secondary sidebar filters)
  const categoryProducts = useMemo(() => {
    if (isAllProducts) return products;
    if (hiddenCategoryRecord) return [];
    if (activeCategoryRecord) {
      return products.filter((p) => doesProductMatchCategory(p, activeCategoryRecord));
    }
    const targetName = displayCategoryName.trim().toLowerCase();
    return products.filter((p) => (p.category || '').trim().toLowerCase() === targetName);
  }, [products, isAllProducts, hiddenCategoryRecord, activeCategoryRecord, displayCategoryName]);

  // Distinct sizes / variations genuinely available in the current category
  const availableSizes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of categoryProducts) {
      for (const s of getProductSizes(p)) {
        counts.set(s, (counts.get(s) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [categoryProducts]);

  // Live facet counts within the selected category
  const facetCounts = useMemo(() => {
    const inStock = categoryProducts.filter((p) => getProductTotalStock(p) > 0).length;
    const onSale = categoryProducts.filter((p) => isProductOnSale(p)).length;
    const featured = categoryProducts.filter((p) => p.isBestSeller || p.isFeatured).length;
    const priceCounts: Record<PriceRangeFilter, number> = {
      all: categoryProducts.length,
      'under-250': 0,
      '250-500': 0,
      '500-1000': 0,
      'over-1000': 0,
    };
    for (const p of categoryProducts) {
      const price = getProductEffectivePrice(p);
      if (price < 250) priceCounts['under-250'] += 1;
      else if (price <= 500) priceCounts['250-500'] += 1;
      else if (price <= 1000) priceCounts['500-1000'] += 1;
      else priceCounts['over-1000'] += 1;
    }
    return { inStock, onSale, featured, priceCounts };
  }, [categoryProducts]);

  // Filtered and sorted products
  const filteredProducts = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = categoryProducts.filter((p) => {
      if (q) {
        const pkgSize = formatPackageSize(p.packageQuantity, p.packageUnit).toLowerCase();
        const matchText =
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.unit || '').toLowerCase().includes(q) ||
          pkgSize.includes(q);
        if (!matchText) return false;
      }

      if (filters.inStockOnly && getProductTotalStock(p) <= 0) return false;
      if (filters.onSaleOnly && !isProductOnSale(p)) return false;
      if (filters.featuredOnly && !p.isBestSeller && !p.isFeatured) return false;

      if (filters.priceRange !== 'all') {
        const effPrice = getProductEffectivePrice(p);
        if (!matchesPriceRange(effPrice, filters.priceRange)) return false;
      }

      if (filters.selectedSizes.length > 0) {
        const sizes = getProductSizes(p).map((s) => s.toLowerCase());
        const hasMatch = filters.selectedSizes.some((sel) => sizes.includes(sel.toLowerCase()));
        if (!hasMatch) return false;
      }

      return true;
    });

    const sorted = [...list].sort((a, b) => {
      if (filters.sortBy === 'price-asc') {
        return getProductEffectivePrice(a) - getProductEffectivePrice(b);
      }
      if (filters.sortBy === 'price-desc') {
        return getProductEffectivePrice(b) - getProductEffectivePrice(a);
      }
      if (filters.sortBy === 'newest') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (filters.sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      // 'featured' -> Most Popular (Bestsellers & Featured first)
      const scoreA = (a.isBestSeller ? 2 : 0) + (a.isFeatured ? 1 : 0);
      const scoreB = (b.isBestSeller ? 2 : 0) + (b.isFeatured ? 1 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return sorted;
  }, [categoryProducts, filters]);

  // Active filter chips for clear visibility and one-click removal
  const activeFilterItems = useMemo(() => {
    const items: { id: string; label: string; onRemove: () => void }[] = [];

    if (filters.search.trim()) {
      items.push({
        id: 'search',
        label: `Search: "${filters.search.trim()}"`,
        onRemove: () => onChangeFilters({ ...filters, search: '' }),
      });
    }
    if (filters.inStockOnly) {
      items.push({
        id: 'in-stock',
        label: 'In Stock Only',
        onRemove: () => onChangeFilters({ ...filters, inStockOnly: false }),
      });
    }
    if (filters.onSaleOnly) {
      items.push({
        id: 'on-sale',
        label: 'On Sale / Offer',
        onRemove: () => onChangeFilters({ ...filters, onSaleOnly: false }),
      });
    }
    if (filters.featuredOnly) {
      items.push({
        id: 'featured',
        label: 'Bestsellers & Featured',
        onRemove: () => onChangeFilters({ ...filters, featuredOnly: false }),
      });
    }
    if (filters.priceRange !== 'all') {
      const opt = PRICE_RANGE_OPTIONS.find((o) => o.value === filters.priceRange);
      items.push({
        id: `price-${filters.priceRange}`,
        label: `Price: ${opt?.label || filters.priceRange}`,
        onRemove: () => onChangeFilters({ ...filters, priceRange: 'all' }),
      });
    }
    for (const size of filters.selectedSizes) {
      items.push({
        id: `size-${size}`,
        label: `Option: ${size}`,
        onRemove: () =>
          onChangeFilters({
            ...filters,
            selectedSizes: filters.selectedSizes.filter((s) => s !== size),
          }),
      });
    }
    return items;
  }, [filters, onChangeFilters]);

  const hasActiveFilters = activeFilterItems.length > 0;

  const handleResetAll = () => {
    onChangeFilters({
      ...DEFAULT_CATEGORY_FILTERS,
      sortBy: filters.sortBy,
    });
  };

  const toggleSizeFilter = (size: string) => {
    const exists = filters.selectedSizes.includes(size);
    const nextSizes = exists
      ? filters.selectedSizes.filter((s) => s !== size)
      : [...filters.selectedSizes, size];
    onChangeFilters({ ...filters, selectedSizes: nextSizes });
  };

  // Shared sidebar filter controls used for both desktop left rail and mobile drawer
  const renderFilterControls = (isDrawer = false) => (
    <div className="space-y-6">
      {/* Sidebar Heading & Reset All */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#0B4F47]" />
          <h2 className="text-sm font-bold text-[#182423]">Filter By</h2>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetAll}
            className="text-xs font-semibold text-[#0B4F47] hover:text-[#07352F] hover:underline cursor-pointer"
          >
            Reset All
          </button>
        )}
      </div>

      {/* Product Search within Category */}
      <div className="space-y-2">
        <label
          htmlFor={isDrawer ? 'category-search-mobile' : 'category-search-desktop'}
          className="block text-xs font-bold text-[#182423]"
        >
          Search Products
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-[#526461] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={isDrawer ? 'category-search-mobile' : 'category-search-desktop'}
            type="text"
            value={filters.search}
            onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
            placeholder={`Search ${isAllProducts ? 'all products' : displayCategoryName}...`}
            className="w-full pl-9 pr-8 py-2.5 text-xs bg-white text-[#182423] border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0B4F47]/20 focus:border-[#0B4F47] transition-colors"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, search: '' })}
              aria-label="Clear search query"
              className="w-6 h-6 flex items-center justify-center text-neutral-400 hover:text-neutral-800 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Categories Switcher */}
      <div className="border-t border-neutral-200 pt-4">
        <button
          type="button"
          onClick={() => toggleSection('categories')}
          className="w-full flex items-center justify-between text-xs font-bold text-[#182423] py-1 cursor-pointer"
        >
          <span>Categories</span>
          {openSections.categories ? (
            <ChevronUp className="w-4 h-4 text-[#526461]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#526461]" />
          )}
        </button>

        {openSections.categories && (
          <div className="mt-2.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                if (isDrawer) setMobileFilterOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer text-left ${
                isAllProducts
                  ? 'bg-[#E6F7F2] text-[#0B4F47] font-bold'
                  : 'text-[#2A3B39] hover:bg-[#F5F8F7] hover:text-[#0B4F47] font-medium'
              }`}
            >
              <span className="truncate">All Products</span>
              <span className="text-[11px] tabular-nums opacity-75 shrink-0">
                {products.length}
              </span>
            </button>

            {categories.map((cat) => {
              const count = products.filter((p) => doesProductMatchCategory(p, cat)).length;
              const isSelected =
                !isAllProducts &&
                (activeCategoryRecord?.id === cat.id ||
                  displayCategoryName.toLowerCase() === cat.name.toLowerCase());

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.name);
                    if (isDrawer) setMobileFilterOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer text-left ${
                    isSelected
                      ? 'bg-[#E6F7F2] text-[#0B4F47] font-bold'
                      : 'text-[#2A3B39] hover:bg-[#F5F8F7] hover:text-[#0B4F47] font-medium'
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                  <span className="text-[11px] tabular-nums opacity-75 shrink-0">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Availability & Offers Filter */}
      <div className="border-t border-neutral-200 pt-4">
        <button
          type="button"
          onClick={() => toggleSection('availability')}
          className="w-full flex items-center justify-between text-xs font-bold text-[#182423] py-1 cursor-pointer"
        >
          <span>Availability &amp; Highlights</span>
          {openSections.availability ? (
            <ChevronUp className="w-4 h-4 text-[#526461]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#526461]" />
          )}
        </button>

        {openSections.availability && (
          <div className="mt-3 space-y-2.5 text-xs text-[#2A3B39]">
            <label className="flex items-center justify-between gap-2 cursor-pointer group">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={filters.inStockOnly}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, inStockOnly: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-neutral-300 text-[#0B4F47] focus:ring-[#0B4F47] accent-[#0B4F47] cursor-pointer"
                />
                <span className="group-hover:text-[#0B4F47] font-medium">In Stock Only</span>
              </span>
              <span className="text-[11px] text-[#6B7D7A] tabular-nums">
                {facetCounts.inStock}
              </span>
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer group">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={filters.onSaleOnly}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, onSaleOnly: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-neutral-300 text-[#0B4F47] focus:ring-[#0B4F47] accent-[#0B4F47] cursor-pointer"
                />
                <span className="group-hover:text-[#0B4F47] font-medium">On Sale / Special Offer</span>
              </span>
              <span className="text-[11px] text-[#6B7D7A] tabular-nums">
                {facetCounts.onSale}
              </span>
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer group">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={filters.featuredOnly}
                  onChange={(e) =>
                    onChangeFilters({ ...filters, featuredOnly: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-neutral-300 text-[#0B4F47] focus:ring-[#0B4F47] accent-[#0B4F47] cursor-pointer"
                />
                <span className="group-hover:text-[#0B4F47] font-medium">Bestsellers &amp; Featured</span>
              </span>
              <span className="text-[11px] text-[#6B7D7A] tabular-nums">
                {facetCounts.featured}
              </span>
            </label>
          </div>
        )}
      </div>

      {/* Price Range Filter */}
      <div className="border-t border-neutral-200 pt-4">
        <button
          type="button"
          onClick={() => toggleSection('price')}
          className="w-full flex items-center justify-between text-xs font-bold text-[#182423] py-1 cursor-pointer"
        >
          <span>Price Range (₱)</span>
          {openSections.price ? (
            <ChevronUp className="w-4 h-4 text-[#526461]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#526461]" />
          )}
        </button>

        {openSections.price && (
          <div className="mt-2.5 space-y-1">
            {PRICE_RANGE_OPTIONS.map((opt) => {
              const isSelected = filters.priceRange === opt.value;
              const count = facetCounts.priceCounts[opt.value];
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, priceRange: opt.value })}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer text-left ${
                    isSelected
                      ? 'bg-[#E6F7F2] text-[#0B4F47] font-bold'
                      : 'text-[#2A3B39] hover:bg-[#F5F8F7] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'border-[#0B4F47] bg-[#0B4F47] text-white'
                          : 'border-neutral-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span>{opt.label}</span>
                  </span>
                  <span className="text-[11px] tabular-nums opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );

  return (
    <div className="bg-white min-h-[75vh]">
      {/* Top Category Header & Breadcrumb Bar */}
      <section className="bg-[#F5F8F7] border-b border-neutral-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-5">
          {/* Breadcrumb Trail & Back to Home Action */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center flex-wrap gap-1.5 text-xs text-[#526461]"
            >
              <button
                type="button"
                onClick={onBackToHome}
                className="inline-flex items-center gap-1 hover:text-[#0B4F47] font-medium transition-colors cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className={`hover:text-[#0B4F47] transition-colors cursor-pointer ${
                  isAllProducts ? 'font-bold text-[#182423]' : 'font-medium'
                }`}
              >
                Categories
              </button>
              {!isAllProducts && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span className="font-bold text-[#182423]">{displayCategoryName}</span>
                </>
              )}
            </nav>

            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0B4F47]/20 bg-white hover:bg-[#E6F7F2] text-[#0B4F47] text-xs font-bold transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Back to Home</span>
            </button>
          </div>

          {/* Category Title, Short Description & Live Product Count */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#182423] tracking-tight [text-wrap:balance]">
                {displayCategoryName}
              </h1>
              <p className="text-sm text-[#4A5D5A] leading-relaxed">
                {displayCategoryDescription}
              </p>
            </div>

            <div className="text-xs font-semibold text-[#526461] tabular-nums whitespace-nowrap">
              {isLoading ? (
                <span>Loading catalog...</span>
              ) : (
                <span>
                  <strong className="text-[#182423]">{filteredProducts.length}</strong>{' '}
                  {filteredProducts.length === 1 ? 'Product' : 'Products'}
                  {hasActiveFilters && filteredProducts.length !== categoryProducts.length
                    ? ` (of ${categoryProducts.length} in ${displayCategoryName})`
                    : ''}
                </span>
              )}
            </div>
          </div>

          {/* Quick Category Switcher Strip on Mobile/Tablet so users can switch categories without opening the drawer */}
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isAllProducts
                  ? 'bg-[#0B4F47] text-white'
                  : 'bg-white text-[#2A3B39] border border-neutral-200 hover:border-[#0B4F47]/40'
              }`}
            >
              All ({products.length})
            </button>
            {categories.map((cat) => {
              const count = products.filter((p) => doesProductMatchCategory(p, cat)).length;
              const isSelected =
                !isAllProducts &&
                (activeCategoryRecord?.id === cat.id ||
                  displayCategoryName.toLowerCase() === cat.name.toLowerCase());
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.name)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#0B4F47] text-white'
                      : 'bg-white text-[#2A3B39] border border-neutral-200 hover:border-[#0B4F47]/40'
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Two-Column Content: Left Sidebar Filters + Right Product Listing Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 items-start">
          {/* Desktop Left Sidebar */}
          <aside
            aria-label="Product filters"
            className="hidden lg:block lg:col-span-3 sticky top-24 pr-2"
          >
            {renderFilterControls(false)}
          </aside>

          {/* Right Main Listing Area */}
          <div className="lg:col-span-9 space-y-6">
            {/* Top Utility Bar: Mobile Filter Button + Result Summary + Sort Dropdown */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200">
              <div className="flex items-center gap-3">
                {/* Mobile / Tablet Filter Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-[#F5F8F7] text-[#182423] text-xs font-bold transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#0B4F47]" />
                  <span>Filter By</span>
                  {activeFilterItems.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#0B4F47] text-white text-[10px] font-bold tabular-nums leading-none">
                      {activeFilterItems.length}
                    </span>
                  )}
                </button>

                <p className="text-xs text-[#526461] tabular-nums">
                  Showing{' '}
                  <span className="font-bold text-[#182423]">{filteredProducts.length}</span>{' '}
                  {filteredProducts.length === 1 ? 'item' : 'items'}
                </p>
              </div>

              {/* Sort Dropdown */}
              <div className="flex items-center gap-2 text-xs font-semibold text-[#4A5D5A] bg-[#F5F8F7] border border-neutral-200 rounded-xl px-3.5 py-2">
                <label htmlFor="category-sort-select" className="text-[#526461] whitespace-nowrap">
                  Sort by:
                </label>
                <select
                  id="category-sort-select"
                  value={filters.sortBy}
                  onChange={(e) =>
                    onChangeFilters({
                      ...filters,
                      sortBy: e.target.value as CategorySortOption,
                    })
                  }
                  className="bg-transparent font-bold text-[#182423] focus:outline-none cursor-pointer pr-1"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Active Filters Bar with Individual Removal & Reset All */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 bg-[#F5F8F7] border border-neutral-200/80 rounded-2xl px-4 py-3">
                <span className="text-xs font-bold text-[#526461] mr-1">Active Filters:</span>

                {activeFilterItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onRemove}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#0B4F47]/25 text-xs font-semibold text-[#0B4F47] hover:bg-[#E6F7F2] transition-colors cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <X className="w-3.5 h-3.5 shrink-0" />
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleResetAll}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-[#0B4F47] hover:text-[#07352F] hover:underline cursor-pointer whitespace-nowrap px-1 py-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset All</span>
                </button>
              </div>
            )}

            {/* Product Grid or Empty States */}
            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-neutral-200 bg-[#F5F8F7] h-96 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="py-16 px-6 text-center bg-[#F5F8F7] rounded-2xl border border-neutral-200 space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-white border border-[#0B4F47]/15 text-[#0B4F47] mx-auto flex items-center justify-center">
                  <Package className="w-6 h-6" />
                </div>

                {hiddenCategoryRecord ? (
                  <>
                    <h3 className="text-base font-bold text-[#182423]">
                      Category Currently Unavailable
                    </h3>
                    <p className="text-xs text-[#4A5D5A] max-w-md mx-auto leading-relaxed">
                      The {displayCategoryName} category is currently hidden from the storefront. Browse another category or view all available products.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectCategory('all')}
                        className="px-5 py-2.5 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                      >
                        Browse All Products
                      </button>
                      <button
                        type="button"
                        onClick={onBackToHome}
                        className="px-5 py-2.5 bg-white border border-neutral-300 hover:bg-neutral-50 text-[#182423] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                      >
                        Back to Home
                      </button>
                    </div>
                  </>
                ) : categoryProducts.length === 0 ? (
                  <>
                    <h3 className="text-base font-bold text-[#182423]">
                      No products listed in {displayCategoryName} yet
                    </h3>
                    <p className="text-xs text-[#4A5D5A] max-w-md mx-auto leading-relaxed">
                      Switch to another category from the menu or browse all available products in our live store catalog.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectCategory('all')}
                        className="px-5 py-2.5 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                      >
                        Browse All Products
                      </button>
                      <button
                        type="button"
                        onClick={onBackToHome}
                        className="px-5 py-2.5 bg-white border border-neutral-300 hover:bg-neutral-50 text-[#182423] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                      >
                        Back to Home
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="text-base font-bold text-[#182423]">
                      No products match your selected filters
                    </h3>
                    <p className="text-xs text-[#4A5D5A] max-w-md mx-auto leading-relaxed">
                      Try clearing one or more active filters, or reset all filters to view all{' '}
                      {categoryProducts.length}{' '}
                      {categoryProducts.length === 1 ? 'product' : 'products'} in{' '}
                      {displayCategoryName}.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="px-5 py-2.5 bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset All Filters</span>
                      </button>
                      {!isAllProducts && (
                        <button
                          type="button"
                          onClick={() => onSelectCategory('all')}
                          className="px-5 py-2.5 bg-white border border-neutral-300 hover:bg-neutral-50 text-[#182423] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                        >
                          View All Categories
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Filter Slide-Over Drawer */}
      {mobileFilterOpen && (
        <div
          onClick={() => setMobileFilterOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Filter products"
          className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex justify-start lg:hidden animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs sm:max-w-sm h-full bg-white shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-left duration-200"
          >
            {/* Drawer Header */}
            <div className="shrink-0 px-5 py-4 border-b border-neutral-200 bg-[#F5F8F7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#0B4F47]" />
                <span className="text-sm font-bold text-[#182423]">Filter &amp; Categories</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close filters"
                className="w-9 h-9 rounded-xl border border-neutral-300 bg-white text-neutral-700 hover:text-neutral-950 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Drawer Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">
              {renderFilterControls(true)}
            </div>

            {/* Drawer Footer */}
            <div className="shrink-0 px-5 py-4 border-t border-neutral-200 bg-[#F5F8F7] flex items-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="px-4 py-2.5 rounded-xl border border-neutral-300 bg-white text-xs font-semibold text-[#182423] hover:bg-neutral-100 transition-colors cursor-pointer"
                >
                  Reset All
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0B4F47] hover:bg-[#083C36] text-white text-xs font-bold transition-colors cursor-pointer tabular-nums"
              >
                Show {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'Product' : 'Products'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
