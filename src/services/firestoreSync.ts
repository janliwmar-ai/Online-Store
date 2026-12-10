import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config.ts';
import { AdministratorRecord, AdminActivityLogRecord, User, Order, Product, Category } from '../types/index.ts';

/**
 * Synchronize a product catalog document to Firestore collection 'products/{productId}'
 */
export async function syncProductToFirestore(product: Product): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const productRef = doc(db, 'products', product.id);
    await setDoc(
      productRef,
      {
        id: product.id,
        name: product.name,
        slug: product.slug || product.id,
        image: product.image,
        mainImage: product.mainImage || product.image,
        images: Array.isArray(product.images) ? product.images : [product.image],
        videoUrl: product.videoUrl || '',
        description: product.description || '',
        category: product.category || 'Dishwashing Liquid',
        categoryId: product.categoryId || '',
        sku: product.sku || '',
        price: Number(product.price) || 0,
        originalPrice: product.originalPrice !== undefined ? Number(product.originalPrice) : null,
        stock: Math.max(0, Number(product.stock) || 0),
        sizeVariant: product.sizeVariant || '',
        unit: product.unit || 'pc',
        packageQuantity:
          product.packageQuantity !== undefined &&
          product.packageQuantity !== null &&
          Number.isFinite(Number(product.packageQuantity)) &&
          Number(product.packageQuantity) > 0
            ? Number(product.packageQuantity)
            : null,
        packageUnit:
          product.packageQuantity !== undefined &&
          product.packageQuantity !== null &&
          Number(product.packageQuantity) > 0 &&
          typeof product.packageUnit === 'string' &&
          product.packageUnit.trim()
            ? product.packageUnit.trim().slice(0, 50)
            : '',
        status: product.status === 'inactive' ? 'inactive' : 'active',
        isFeatured: Boolean(product.isFeatured),
        isBestSeller: Boolean(product.isBestSeller),
        promotionalDiscount: product.promotionalDiscount !== undefined ? Number(product.promotionalDiscount) : null,
        ...(Array.isArray(product.tags) ? { tags: product.tags } : {}),
        ...(product.createdAt ? { createdAt: product.createdAt } : {}),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Synchronize a customer profile to Firestore collection 'customers/{uid}'
 */
export async function syncCustomerToFirestore(customer: User): Promise<void> {
  const path = `customers/${customer.id}`;
  try {
    const customerRef = doc(db, 'customers', customer.id);
    await setDoc(
      customerRef,
      {
        uid: customer.id,
        fullName: customer.name,
        email: customer.email,
        accountType: 'customer',
        phone: customer.phone || '',
        address: customer.address || '',
        city: customer.city || '',
        province: customer.province || '',
        postalCode: customer.postalCode || '',
        accountStatus: customer.status || 'active',
        createdAt: customer.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Synchronize an administrator profile to Firestore collection 'administrators/{adminUid}'
 */
export async function syncAdministratorToFirestore(admin: AdministratorRecord): Promise<void> {
  const path = `administrators/${admin.adminUid}`;
  try {
    const adminRef = doc(db, 'administrators', admin.adminUid);
    await setDoc(
      adminRef,
      {
        adminUid: admin.adminUid,
        fullName: admin.fullName,
        email: admin.email,
        accountType: 'administrator',
        role: 'admin',
        adminRole: admin.adminRole,
        accountStatus: admin.accountStatus,
        createdAt: admin.createdAt,
        updatedAt: new Date().toISOString(),
        createdBy: admin.createdBy,
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Fetch all administrator profiles from Firestore 'administrators'
 */
export async function getAdministratorsFromFirestore(): Promise<AdministratorRecord[]> {
  const path = 'administrators';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    const list: AdministratorRecord[] = [];
    querySnapshot.forEach((docSnap) => {
      list.push(docSnap.data() as AdministratorRecord);
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

/**
 * Record an administrator activity log in Firestore 'adminActivityLogs'
 */
export async function logAdminActivityToFirestore(log: {
  adminId: string;
  adminEmail: string;
  action: string;
  targetAccountId?: string;
  targetEmail?: string;
  result: 'SUCCESS' | 'FAILED';
  details: string;
}): Promise<void> {
  const logId = `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const path = `adminActivityLogs/${logId}`;
  try {
    const logRef = doc(db, 'adminActivityLogs', logId);
    await setDoc(logRef, {
      id: logId,
      adminId: log.adminId,
      adminEmail: log.adminEmail,
      action: log.action,
      targetAccountId: log.targetAccountId || '',
      targetEmail: log.targetEmail || '',
      timestamp: new Date().toISOString(),
      result: log.result,
      details: log.details,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Fetch latest customer profile directly from Firestore 'customers/{customerId}'
 * Bypasses cached data to guarantee fresh profile information.
 */
export async function getCustomerFromFirestore(customerId: string): Promise<Partial<User> | null> {
  if (!customerId) return null;
  const path = `customers/${customerId}`;
  try {
    const customerRef = doc(db, 'customers', customerId);
    let snap;
    try {
      snap = await getDocFromServer(customerRef);
    } catch {
      snap = await getDoc(customerRef);
    }

    if (snap && snap.exists()) {
      const data = snap.data();
      return {
        id: customerId,
        name: data.fullName || '',
        email: data.email || '',
        phone: data.phone || '',
        address: data.address || '',
        city: data.city || '',
        province: data.province || '',
        postalCode: data.postalCode || '',
        status: data.accountStatus || 'active',
        codEnabled: Boolean(data.codEnabled === true),
        allowedPaymentMethodIds: Array.isArray(data.allowedPaymentMethodIds)
          ? data.allowedPaymentMethodIds.filter((v: unknown): v is string => typeof v === 'string')
          : [],
        blockedPaymentMethodIds: Array.isArray(data.blockedPaymentMethodIds)
          ? data.blockedPaymentMethodIds.filter((v: unknown): v is string => typeof v === 'string')
          : [],
        paymentPermissionsUpdatedAt: data.paymentPermissionsUpdatedAt || undefined,
        paymentPermissionsUpdatedBy: data.paymentPermissionsUpdatedBy || undefined,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

/**
 * Synchronize an order document to Firestore collection 'orders/{orderId}'
 */
export async function syncOrderToFirestore(order: Order): Promise<void> {
  if (!order || !order.id) return;
  const path = `orders/${order.id}`;
  try {
    const orderRef = doc(db, 'orders', order.id);
    const payload: Record<string, any> = {
      id: order.id,
      orderNumber: order.orderNumber || order.id,
      customerId: order.customerId,
      customerName: order.customerName || '',
      customerEmail: order.customerEmail || '',
      customerPhone: order.customerPhone || '',
      deliveryAddress: order.deliveryAddress || '',
      city: order.city || '',
      province: order.province || '',
      postalCode: order.postalCode || '',
      orderNotes: order.orderNotes || '',
      items: (order.items || []).map((it) => ({
        productId: it.productId,
        productName: it.productName,
        productImage: it.productImage || '',
        sku: it.sku || '',
        sizeVariant: it.sizeVariant || '',
        unit: it.unit || 'pc',
        ...(it.packageQuantity !== undefined &&
        it.packageQuantity !== null &&
        Number.isFinite(Number(it.packageQuantity)) &&
        Number(it.packageQuantity) > 0
          ? { packageQuantity: Number(it.packageQuantity) }
          : {}),
        ...(typeof it.packageUnit === 'string' && it.packageUnit.trim()
          ? { packageUnit: it.packageUnit.trim().slice(0, 50) }
          : {}),
        price: Number(it.price) || 0,
        quantity: Number(it.quantity) || 1,
        total: Number(it.total) || ((Number(it.price) || 0) * (Number(it.quantity) || 1)),
      })),
      subtotal: Number(order.subtotal) || 0,
      discountAmount: Number(order.discountAmount) || 0,
      discountCode: order.discountCode || '',
      deliveryFee: Number(order.deliveryFee) || 0,
      totalAmount: Number(order.totalAmount) || 0,
      paymentMethod: order.paymentMethod || 'gcash',
      ...(order.paymentMethodId ? { paymentMethodId: order.paymentMethodId } : {}),
      ...(order.paymentMethodName ? { paymentMethodName: order.paymentMethodName } : {}),
      ...(order.paymentMethodType ? { paymentMethodType: order.paymentMethodType } : {}),
      paymentStatus: order.paymentStatus || 'pending',
      paymentProofUrl: order.paymentProofUrl || '',
      paymentAttachments: Array.isArray(order.paymentAttachments) ? order.paymentAttachments : [],
      ...(order.paymentProvider ? { paymentProvider: order.paymentProvider } : {}),
      ...(order.paymentMode ? { paymentMode: order.paymentMode } : {}),
      ...(order.paymentGatewaySessionId ? { paymentGatewaySessionId: order.paymentGatewaySessionId } : {}),
      ...(order.paymentGatewayCheckoutUrl ? { paymentGatewayCheckoutUrl: order.paymentGatewayCheckoutUrl } : {}),
      ...(order.paymentTransactionId ? { paymentTransactionId: order.paymentTransactionId } : {}),
      ...(order.gcashReferenceNumber ? { gcashReferenceNumber: order.gcashReferenceNumber } : {}),
      ...(order.paymentPaidAt ? { paymentPaidAt: order.paymentPaidAt } : {}),
      ...(order.paymentVerifiedByProvider !== undefined ? { paymentVerifiedByProvider: Boolean(order.paymentVerifiedByProvider) } : {}),
      ...(order.paymentMerchantAccount ? { paymentMerchantAccount: order.paymentMerchantAccount } : {}),
      ...(order.paymentLastError ? { paymentLastError: order.paymentLastError } : {}),
      orderStatus: order.orderStatus || 'Pending',
      waybillNumber: order.waybillNumber || '',
      courierName: order.courierName || '',
      courierTrackingUrl: order.courierTrackingUrl || '',
      latestTrackingStatus: order.latestTrackingStatus || '',
      lastTrackingUpdate: order.lastTrackingUpdate || '',
      trackingHistory: order.trackingHistory || [],
      statusHistory: order.statusHistory || [],
      createdAt: order.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await setDoc(orderRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Fetch all order records belonging to a customer from Firestore 'orders'
 * Uses getDocsFromServer to ensure freshly updated records without stale cache.
 */
export async function getCustomerOrdersFromFirestore(customerId: string): Promise<Order[]> {
  if (!customerId) return [];
  const path = 'orders';
  try {
    const ordersCol = collection(db, 'orders');
    const q = query(ordersCol, where('customerId', '==', customerId));
    let querySnap;
    try {
      querySnap = await getDocsFromServer(q);
    } catch {
      querySnap = await getDocs(q);
    }

    const list: Order[] = [];
    querySnap.forEach((docSnap) => {
      const data = docSnap.data();
      list.push({
        id: docSnap.id,
        orderNumber: data.orderNumber || docSnap.id,
        customerId: data.customerId || customerId,
        customerName: data.customerName || '',
        customerEmail: data.customerEmail || '',
        customerPhone: data.customerPhone || '',
        deliveryAddress: data.deliveryAddress || '',
        city: data.city || '',
        province: data.province || '',
        postalCode: data.postalCode || '',
        orderNotes: data.orderNotes || '',
        items: data.items || [],
        subtotal: Number(data.subtotal) || 0,
        discountAmount: Number(data.discountAmount) || 0,
        discountCode: data.discountCode,
        deliveryFee: Number(data.deliveryFee) || 0,
        totalAmount: Number(data.totalAmount) || 0,
        paymentMethod: data.paymentMethod || 'cod',
        paymentMethodId: data.paymentMethodId || undefined,
        paymentMethodName: data.paymentMethodName || undefined,
        paymentMethodType: data.paymentMethodType || undefined,
        paymentStatus: data.paymentStatus || 'pending',
        paymentProofUrl: data.paymentProofUrl,
        paymentAttachments: Array.isArray(data.paymentAttachments) ? data.paymentAttachments : [],
        paymentProvider: data.paymentProvider,
        paymentMode: data.paymentMode,
        paymentGatewaySessionId: data.paymentGatewaySessionId,
        paymentGatewayCheckoutUrl: data.paymentGatewayCheckoutUrl,
        paymentTransactionId: data.paymentTransactionId,
        gcashReferenceNumber: data.gcashReferenceNumber,
        paymentPaidAt: data.paymentPaidAt,
        paymentVerifiedByProvider: data.paymentVerifiedByProvider,
        paymentMerchantAccount: data.paymentMerchantAccount,
        paymentLastError: data.paymentLastError,
        orderStatus: data.orderStatus || 'Pending',
        trackingNumber: data.trackingNumber,
        trackingCarrier: data.trackingCarrier,
        waybillNumber: data.waybillNumber,
        courierName: data.courierName,
        courierTrackingUrl: data.courierTrackingUrl,
        latestTrackingStatus: data.latestTrackingStatus,
        lastTrackingUpdate: data.lastTrackingUpdate,
        trackingHistory: data.trackingHistory || [],
        statusHistory: data.statusHistory || [],
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: data.updatedAt || new Date().toISOString(),
      });
    });

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

/**
 * Fetch a single order record with latest status & tracking info from Firestore 'orders/{orderId}'
 */
export async function getOrderByIdFromFirestore(orderId: string): Promise<Order | null> {
  if (!orderId) return null;
  const path = `orders/${orderId}`;
  try {
    const orderRef = doc(db, 'orders', orderId);
    let snap;
    try {
      snap = await getDocFromServer(orderRef);
    } catch {
      snap = await getDoc(orderRef);
    }

    if (snap && snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        orderNumber: data.orderNumber || snap.id,
        customerId: data.customerId || '',
        customerName: data.customerName || '',
        customerEmail: data.customerEmail || '',
        customerPhone: data.customerPhone || '',
        deliveryAddress: data.deliveryAddress || '',
        city: data.city || '',
        province: data.province || '',
        postalCode: data.postalCode || '',
        orderNotes: data.orderNotes || '',
        items: data.items || [],
        subtotal: Number(data.subtotal) || 0,
        discountAmount: Number(data.discountAmount) || 0,
        discountCode: data.discountCode,
        deliveryFee: Number(data.deliveryFee) || 0,
        totalAmount: Number(data.totalAmount) || 0,
        paymentMethod: data.paymentMethod || 'cod',
        paymentMethodId: data.paymentMethodId || undefined,
        paymentMethodName: data.paymentMethodName || undefined,
        paymentMethodType: data.paymentMethodType || undefined,
        paymentStatus: data.paymentStatus || 'pending',
        paymentProofUrl: data.paymentProofUrl,
        paymentAttachments: Array.isArray(data.paymentAttachments) ? data.paymentAttachments : [],
        paymentProvider: data.paymentProvider,
        paymentMode: data.paymentMode,
        paymentGatewaySessionId: data.paymentGatewaySessionId,
        paymentGatewayCheckoutUrl: data.paymentGatewayCheckoutUrl,
        paymentTransactionId: data.paymentTransactionId,
        gcashReferenceNumber: data.gcashReferenceNumber,
        paymentPaidAt: data.paymentPaidAt,
        paymentVerifiedByProvider: data.paymentVerifiedByProvider,
        paymentMerchantAccount: data.paymentMerchantAccount,
        paymentLastError: data.paymentLastError,
        orderStatus: data.orderStatus || 'Pending',
        trackingNumber: data.trackingNumber,
        trackingCarrier: data.trackingCarrier,
        waybillNumber: data.waybillNumber,
        courierName: data.courierName,
        courierTrackingUrl: data.courierTrackingUrl,
        latestTrackingStatus: data.latestTrackingStatus,
        lastTrackingUpdate: data.lastTrackingUpdate,
        trackingHistory: data.trackingHistory || [],
        statusHistory: data.statusHistory || [],
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: data.updatedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

/**
 * Permanently remove customer document from Firestore
 */
export async function deleteCustomerFromFirestoreDoc(customerId: string): Promise<boolean> {
  if (!customerId) return false;
  const path = `customers/${customerId}`;
  try {
    const customerRef = doc(db, 'customers', customerId);
    await deleteDoc(customerRef);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Permanently remove administrator document from Firestore
 */
export async function deleteAdministratorFromFirestoreDoc(adminUid: string): Promise<boolean> {
  if (!adminUid) return false;
  const path = `administrators/${adminUid}`;
  try {
    const adminRef = doc(db, 'administrators', adminUid);
    await deleteDoc(adminRef);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Permanently remove order document from Firestore
 */
export async function deleteOrderFromFirestoreDoc(orderId: string): Promise<boolean> {
  if (!orderId) return false;
  const path = `orders/${orderId}`;
  try {
    const orderRef = doc(db, 'orders', orderId);
    await deleteDoc(orderRef);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

/**
 * Synchronize a category document to Firestore collection 'categories/{categoryId}'
 */
export async function syncCategoryToFirestore(category: Category): Promise<void> {
  if (!category || !category.id) return;
  const path = `categories/${category.id}`;
  try {
    const categoryRef = doc(db, 'categories', category.id);
    const now = new Date().toISOString();
    await setDoc(
      categoryRef,
      {
        id: category.id,
        name: category.name,
        slug: category.slug || category.id,
        description: category.description || '',
        imageUrl: category.imageUrl || '',
        imageStoragePath: category.imageStoragePath || '',
        status: category.status === 'hidden' ? 'hidden' : 'active',
        createdAt: category.createdAt || now,
        updatedAt: category.updatedAt || now,
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Permanently remove category document from Firestore
 */
export async function deleteCategoryFromFirestoreDoc(categoryId: string): Promise<boolean> {
  if (!categoryId) return false;
  const path = `categories/${categoryId}`;
  try {
    const categoryRef = doc(db, 'categories', categoryId);
    await deleteDoc(categoryRef);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}



