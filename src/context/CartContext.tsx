import React, { createContext, useContext, useState, useEffect } from 'react';
import { CartItem, DiscountCode } from '../types/index.ts';
import { useStore } from './StoreContext.tsx';
import {
  formatProductDisplayName,
  formatStockPackageDisplay,
} from '../utils/productPricing.ts';

function roundCartQty(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.round(val * 10000) / 10000);
}

interface CartContextType {
  cart: CartItem[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (item: Omit<CartItem, 'quantity'>, quantity?: number) => boolean;
  updateQuantity: (sku: string, newQty: number) => void;
  removeFromCart: (sku: string) => void;
  clearCart: () => void;
  appliedDiscount: DiscountCode | null;
  discountDeduction: number;
  applyDiscountCode: (codeStr: string) => Promise<{ success: boolean; message: string }>;
  removeDiscount: () => void;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  totalItemsCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);
const CART_STORAGE_KEY = 'luminaclean_cart_items';
const DISCOUNT_STORAGE_KEY = 'luminaclean_discount';

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, products, showToast } = useStore();

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(() => {
    try {
      const saved = localStorage.getItem(DISCOUNT_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Keep cart items' unit, package size, price, and maxStock synchronized with real-time product changes
  useEffect(() => {
    if (!products || products.length === 0) return;
    setCart((prev) => {
      let changed = false;
      const updated = prev.map((item) => {
        const live = products.find((p) => p.id === item.productId || p.sku === item.sku);
        if (!live) return item;

        const nextMaxStock = roundCartQty(Number(live.stock) || 0);
        const clampedQty =
          nextMaxStock > 0 && item.quantity > nextMaxStock ? nextMaxStock : item.quantity;

        if (
          (live.unit && live.unit !== item.unit) ||
          live.name !== item.productName ||
          live.packageQuantity !== item.packageQuantity ||
          live.packageUnit !== item.packageUnit ||
          live.price !== item.price ||
          nextMaxStock !== item.maxStock ||
          clampedQty !== item.quantity
        ) {
          changed = true;
          return {
            ...item,
            productName: live.name || item.productName,
            unit: live.unit || item.unit || 'pc',
            packageQuantity: live.packageQuantity,
            packageUnit: live.packageUnit,
            price: live.price,
            maxStock: nextMaxStock,
            quantity: clampedQty,
          };
        }
        return item;
      });
      return changed ? updated : prev;
    });
  }, [products]);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (appliedDiscount) {
      localStorage.setItem(DISCOUNT_STORAGE_KEY, JSON.stringify(appliedDiscount));
    } else {
      localStorage.removeItem(DISCOUNT_STORAGE_KEY);
    }
  }, [appliedDiscount]);

  const addToCart = (item: Omit<CartItem, 'quantity'>, quantityToAdd: number = 1) => {
    const cleanAddQty = roundCartQty(Number(quantityToAdd) || 0);
    if (cleanAddQty <= 0) return false;

    const live = products.find((p) => p.id === item.productId || p.sku === item.sku);
    const availableStock = roundCartQty(live ? live.stock : item.maxStock);
    const activePkgQty = live ? live.packageQuantity : item.packageQuantity;
    const activePkgUnit = live ? live.packageUnit : item.packageUnit;
    const activeUnit = live?.unit || item.unit || 'pc';
    const displayName = formatProductDisplayName(
      live?.name || item.productName,
      activePkgQty,
      activePkgUnit
    );

    if (availableStock <= 0) {
      showToast(`"${displayName}" is currently Out of Stock.`, 'error');
      return false;
    }

    const existingItem = cart.find((i) => i.sku === item.sku);
    const currentQty = existingItem ? roundCartQty(existingItem.quantity) : 0;
    const targetQty = roundCartQty(currentQty + cleanAddQty);

    if (targetQty > availableStock) {
      if (settings.showProductAvailability === false) {
        showToast(
          existingItem
            ? `Cannot add more of "${displayName}". Requested quantity exceeds available supply.`
            : `Requested quantity for "${displayName}" exceeds available supply.`,
          'error'
        );
        return false;
      }
      const stockLabel = formatStockPackageDisplay(
        availableStock,
        activePkgQty,
        activePkgUnit,
        activeUnit
      );
      showToast(
        existingItem
          ? `Cannot add more. Available stock is ${stockLabel}.`
          : `Cannot add. Only ${stockLabel} in stock.`,
        'error'
      );
      return false;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex((i) => i.sku === item.sku);
      if (existingIdx > -1) {
        const nextQty = roundCartQty(prev[existingIdx].quantity + cleanAddQty);
        if (nextQty > availableStock) return prev;
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          ...item,
          unit: activeUnit,
          packageQuantity: activePkgQty,
          packageUnit: activePkgUnit,
          quantity: nextQty,
          maxStock: availableStock,
        };
        return updated;
      }
      return [
        ...prev,
        {
          ...item,
          unit: activeUnit,
          packageQuantity: activePkgQty,
          packageUnit: activePkgUnit,
          quantity: cleanAddQty,
          maxStock: availableStock,
        },
      ];
    });

    showToast(`Added ${displayName} to your cart.`);
    setIsCartOpen(true);
    return true;
  };

  const updateQuantity = (sku: string, newQty: number) => {
    const cleanNewQty = roundCartQty(Number(newQty) || 0);
    if (cleanNewQty <= 0) {
      removeFromCart(sku);
      return;
    }

    const targetItem = cart.find((i) => i.sku === sku);
    if (!targetItem) return;

    const live = products.find((p) => p.id === targetItem.productId || p.sku === targetItem.sku);
    const availableStock = roundCartQty(live ? live.stock : targetItem.maxStock);
    const activePkgQty = live ? live.packageQuantity : targetItem.packageQuantity;
    const activePkgUnit = live ? live.packageUnit : targetItem.packageUnit;
    const activeUnit = live?.unit || targetItem.unit || 'pc';

    if (availableStock <= 0) {
      showToast('This product is currently Out of Stock.', 'error');
      return;
    }

    if (cleanNewQty > availableStock) {
      if (settings.showProductAvailability === false) {
        showToast('Requested quantity exceeds available supply.', 'error');
      } else {
        const stockLabel = formatStockPackageDisplay(
          availableStock,
          activePkgQty,
          activePkgUnit,
          activeUnit
        );
        showToast(`Available stock limit is ${stockLabel}.`, 'error');
      }
      setCart((prev) =>
        prev.map((item) =>
          item.sku === sku ? { ...item, quantity: availableStock, maxStock: availableStock } : item
        )
      );
      return;
    }

    setCart((prev) =>
      prev.map((item) =>
        item.sku === sku ? { ...item, quantity: cleanNewQty, maxStock: availableStock } : item
      )
    );
  };

  const removeFromCart = (sku: string) => {
    setCart((prev) => prev.filter((item) => item.sku !== sku));
    showToast('Item removed from cart.', 'info');
  };

  const clearCart = () => {
    setCart([]);
    setAppliedDiscount(null);
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  // Delivery fee calculation
  let deliveryFee = 0;
  if (cart.length > 0) {
    if (appliedDiscount?.type === 'free_shipping') {
      deliveryFee = 0;
    } else if (subtotal >= settings.freeDeliveryThreshold) {
      deliveryFee = 0;
    } else {
      deliveryFee = settings.deliveryFee;
    }
  }

  // Discount calculation
  let discountDeduction = 0;
  if (appliedDiscount && subtotal >= appliedDiscount.minOrder) {
    if (appliedDiscount.type === 'percentage') {
      discountDeduction = Math.round(((subtotal * appliedDiscount.value) / 100) * 100) / 100;
    } else if (appliedDiscount.type === 'fixed') {
      discountDeduction = Math.min(subtotal, appliedDiscount.value);
    } else if (appliedDiscount.type === 'free_shipping') {
      discountDeduction = 0;
    }
  }

  const totalAmount = Math.max(0, Math.round((subtotal - discountDeduction + deliveryFee) * 100) / 100);
  const totalItemsCount = cart.reduce((count, item) => count + item.quantity, 0);

  const applyDiscountCode = async (codeStr: string) => {
    try {
      const res = await fetch('/api/discounts/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeStr, subtotal }),
      });
      const data = await res.json();
      if (!data.valid) {
        return { success: false, message: data.message || 'Invalid promo code' };
      }
      setAppliedDiscount(data.discount);
      showToast(data.message, 'success');
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, message: err.message || 'Error validating code' };
    }
  };

  const removeDiscount = () => {
    setAppliedDiscount(null);
    showToast('Promo code removed.', 'info');
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        appliedDiscount,
        discountDeduction,
        applyDiscountCode,
        removeDiscount,
        subtotal,
        deliveryFee,
        totalAmount,
        totalItemsCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
