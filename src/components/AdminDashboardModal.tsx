import React, { useState, useEffect } from 'react';
import {
  X,
  Shield,
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Boxes,
  Tag,
  Settings as SettingsIcon,
  FileText,
  Mail,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Search,
  Filter,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  TrendingUp,
  Truck,
  Eye,
  Check,
  ExternalLink,
  Key,
  UserPlus,
  UserCheck,
  UserX,
  Lock,
  RefreshCw,
  AlertCircle,
  Image as ImageIcon,
  Upload,
  ArrowUp,
  ArrowDown,
  Paperclip,
  Wallet,
  Banknote,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useStore } from '../context/StoreContext.tsx';
import {
  Product,
  Category,
  Order,
  OrderStatus,
  InventoryMovement,
  DiscountCode,
  WebsiteSettings,
  AuditLog,
  TransactionalEmail,
  AdministratorRecord,
  SlideshowSettings,
  SlideshowPhoto,
  PaymentMethodConfig,
  User,
} from '../types/index.ts';
import { detectCourierFromWaybill, openCourierTracking } from '../utils/courierDetector.ts';
import { syncOrderToFirestore, syncProductToFirestore } from '../services/firestoreSync.ts';
import { AdminProductMediaSection } from './AdminProductMediaSection.tsx';
import { AdminStorefrontSettingsPanel } from './AdminStorefrontSettingsPanel.tsx';
import { OrderAttachmentsPanel } from './OrderAttachmentsPanel.tsx';
import { normalizeOrderAttachments } from '../utils/paymentAttachmentUpload.ts';
import {
  getProductPrimaryImage,
  normalizeProductMedia,
  parseProductVideoUrl,
} from '../utils/productMedia.ts';
import { mergeStoreSettings, validateMessengerUrl } from '../utils/storeSettings.ts';
import {
  formatPaymentStatusLabel,
  getPaymentStatusBadgeClass,
  isPaymentPaid,
  isPaymentPendingOrProcessing,
} from '../utils/paymentStatus.ts';
import {
  formatOrderPaymentMethodLabel,
  getPaymentTypeLabel,
  getStorePaymentMethods,
} from '../utils/paymentMethods.ts';
import {
  PACKAGE_UNIT_OPTIONS,
  SELLING_UNIT_OPTIONS,
  formatPackageSize,
  formatProductDisplayName,
  formatQuantity,
  formatSellingUnitLabel,
  formatStockPackageDisplay,
  formatUnitPrice,
} from '../utils/productPricing.ts';
import {
  generateUniqueProductSku,
  sanitizeSkuString,
  validateSkuFormat,
} from '../utils/skuGenerator.ts';

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTrackingModal: (waybill: string) => void;
}

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  onOpenTrackingModal,
}) => {
  const {
    user,
    isAdmin,
    isSuperAdmin,
    login,
    loginWithGoogle,
    updateProfile,
    changeEmail,
    changePassword,
    getAdminAccounts,
    createAdminAccount,
    updateAdminAccount,
    resetAdminPassword,
    deleteUserAccount,
    deleteCustomerOrder,
    getAllUsers,
  } = useAuth();
  const { settings, slideshow, setSlideshow, allCategories, refreshStoreData, showToast } = useStore();

  // Admin login states if not authenticated as admin
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Active Admin Sub-tab
  const [adminTab, setAdminTab] = useState<
    | 'overview'
    | 'orders'
    | 'products'
    | 'inventory'
    | 'customers'
    | 'discounts'
    | 'settings'
    | 'audit'
    | 'emails'
    | 'admin_accounts'
  >('overview');

  // Overview / Analytics data
  const [analytics, setAnalytics] = useState<any>(null);
  const [salesTimeframe, setSalesTimeframe] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');

  // Orders data
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedOrderForAction, setSelectedOrderForAction] = useState<Order | null>(null);
  const [statusUpdateVal, setStatusUpdateVal] = useState<OrderStatus>('Confirmed');
  const [statusNoteVal, setStatusNoteVal] = useState('');
  const [trackingNumberVal, setTrackingNumberVal] = useState('');
  const [trackingCarrierVal, setTrackingCarrierVal] = useState('J&T Express');
  const [addCheckpointEnabled, setAddCheckpointEnabled] = useState(false);
  const [checkpointStatusVal, setCheckpointStatusVal] = useState('In Transit');
  const [checkpointLocationVal, setCheckpointLocationVal] = useState('');
  const [checkpointDescVal, setCheckpointDescVal] = useState('');

  // Products & Categories data
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminCategories, setAdminCategories] = useState<Category[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  const [productMediaValidation, setProductMediaValidation] = useState<{
    hasErrors: boolean;
    message?: string;
  }>({ hasErrors: false });
  const [isSkuManuallyEdited, setIsSkuManuallyEdited] = useState(false);
  const [isRegeneratingSku, setIsRegeneratingSku] = useState(false);
  const [skuValidationError, setSkuValidationError] = useState<string | null>(null);
  const [originalSavedSku, setOriginalSavedSku] = useState('');
  const [packageQuantityInput, setPackageQuantityInput] = useState('');
  const [packageUnitSelection, setPackageUnitSelection] = useState('g');
  const [packageCustomUnitInput, setPackageCustomUnitInput] = useState('');
  const [packageSizeError, setPackageSizeError] = useState<string | null>(null);
  const [stockQtyInput, setStockQtyInput] = useState('50');

  const initPackageSizeFormState = (qty?: number | null, unit?: string | null) => {
    const hasQty =
      qty !== undefined &&
      qty !== null &&
      Number.isFinite(Number(qty)) &&
      Number(qty) > 0;
    setPackageQuantityInput(hasQty ? String(Number(Number(qty).toFixed(4))) : '');

    const rawUnit = typeof unit === 'string' ? unit.trim() : '';
    if (!rawUnit) {
      setPackageUnitSelection('g');
      setPackageCustomUnitInput('');
    } else {
      const matchedPreset = PACKAGE_UNIT_OPTIONS.find(
        (opt) => opt.value.toLowerCase() === rawUnit.toLowerCase()
      );
      if (matchedPreset) {
        setPackageUnitSelection(matchedPreset.value);
        setPackageCustomUnitInput('');
      } else {
        setPackageUnitSelection('other');
        setPackageCustomUnitInput(rawUnit);
      }
    }
    setPackageSizeError(null);
  };

  // Inventory data
  const [inventoryLedger, setInventoryLedger] = useState<InventoryMovement[]>([]);
  const [adjustModalProduct, setAdjustModalProduct] = useState<Product | null>(null);
  const [adjustQtyInput, setAdjustQtyInput] = useState<string>('20');
  const [adjustReasonVal, setAdjustReasonVal] = useState('Manual stock replenishment');

  // Customers data & individual payment permissions
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerForPermissions, setSelectedCustomerForPermissions] =
    useState<User | null>(null);
  const [permCodEnabled, setPermCodEnabled] = useState(false);
  const [permAllowedIds, setPermAllowedIds] = useState<string[]>([]);
  const [permBlockedIds, setPermBlockedIds] = useState<string[]>([]);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);

  // Discounts data
  const [discounts, setDiscounts] = useState<DiscountCode[]>([]);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percentage' | 'fixed' | 'free_shipping'>('percentage');
  const [newPromoValue, setNewPromoValue] = useState(15);
  const [newPromoMin, setNewPromoMin] = useState(500);

  // Settings form
  const [settingsForm, setSettingsForm] = useState<WebsiteSettings>(() =>
    mergeStoreSettings(settings)
  );
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsForm(mergeStoreSettings(settings));
  }, [settings]);

  // Audit and Email logs
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [emailLogs, setEmailLogs] = useState<TransactionalEmail[]>([]);

  // Manage Administrator Accounts states
  const [administrators, setAdministrators] = useState<AdministratorRecord[]>([]);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminFilterRole, setAdminFilterRole] = useState<'all' | 'super_admin' | 'admin'>('all');
  const [adminAccountsSubView, setAdminAccountsSubView] = useState<'directory' | 'all_users' | 'my_security' | 'activity'>('directory');

  // Unified User Management states
  const [allUsersList, setAllUsersList] = useState<any[]>([]);
  const [allUsersSearch, setAllUsersSearch] = useState('');
  const [allUsersTypeFilter, setAllUsersTypeFilter] = useState<'all' | 'Super Administrator' | 'Administrator' | 'Customer'>('all');
  const [deleteTargetUser, setDeleteTargetUser] = useState<{
    id: string;
    name: string;
    email: string;
    accountType: string;
  } | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState('');

  // Delete Customer Order Confirmation states (Super Admin)
  const [deleteTargetOrder, setDeleteTargetOrder] = useState<Order | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [deleteOrderError, setDeleteOrderError] = useState('');

  // My Account (Change Email)
  const [myNewEmail, setMyNewEmail] = useState('');
  const [confirmMyNewEmail, setConfirmMyNewEmail] = useState('');
  const [myEmailCurrentPassword, setMyEmailCurrentPassword] = useState('');
  const [myEmailError, setMyEmailError] = useState('');
  const [myEmailSuccess, setMyEmailSuccess] = useState('');
  const [isUpdatingMyEmail, setIsUpdatingMyEmail] = useState(false);

  // My Account (Change Password)
  const [myCurrentPassword, setMyCurrentPassword] = useState('');
  const [myNewPassword, setMyNewPassword] = useState('');
  const [confirmMyNewPassword, setConfirmMyNewPassword] = useState('');
  const [myPasswordError, setMyPasswordError] = useState('');
  const [myPasswordSuccess, setMyPasswordSuccess] = useState('');
  const [isUpdatingMyPassword, setIsUpdatingMyPassword] = useState(false);

  // My Account (Profile details)
  const [myAdminName, setMyAdminName] = useState(user?.name || '');
  const [myAdminPhone, setMyAdminPhone] = useState(user?.phone || '');
  const [myProfileError, setMyProfileError] = useState('');
  const [myProfileSuccess, setMyProfileSuccess] = useState('');
  const [isUpdatingMyProfile, setIsUpdatingMyProfile] = useState(false);

  // Create Administrator Dialog
  const [isCreateAdminModalOpen, setIsCreateAdminModalOpen] = useState(false);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [confirmNewAdminPassword, setConfirmNewAdminPassword] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'super_admin' | 'admin'>('admin');
  const [createAdminError, setCreateAdminError] = useState('');
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);

  // Edit Administrator Dialog
  const [editingAdmin, setEditingAdmin] = useState<AdministratorRecord | null>(null);
  const [editAdminName, setEditAdminName] = useState('');
  const [editAdminRole, setEditAdminRole] = useState<'super_admin' | 'admin'>('admin');
  const [editAdminPhone, setEditAdminPhone] = useState('');
  const [isEditingAdmin, setIsEditingAdmin] = useState(false);
  const [editAdminError, setEditAdminError] = useState('');

  // Toggle Status Confirmation Dialog
  const [statusConfirmAdmin, setStatusConfirmAdmin] = useState<AdministratorRecord | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  // Reset Administrator Password Dialog
  const [resetPassAdmin, setResetPassAdmin] = useState<AdministratorRecord | null>(null);
  const [adminResetNewPass, setAdminResetNewPass] = useState('');
  const [confirmAdminResetNewPass, setConfirmAdminResetNewPass] = useState('');
  const [resetAdminPassError, setResetAdminPassError] = useState('');
  const [isResettingAdminPass, setIsResettingAdminPass] = useState(false);
  const [checkingGatewayOrderId, setCheckingGatewayOrderId] = useState<string | null>(null);
  const [duplicatingProductId, setDuplicatingProductId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && isAdmin) {
      loadAllAdminData();
    }
  }, [isOpen, isAdmin]);

  useEffect(() => {
    if (user) {
      setMyAdminName(user.name);
      setMyAdminPhone(user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    setSettingsForm(mergeStoreSettings(settings));
  }, [settings]);

  const loadAdministrators = async () => {
    try {
      const res = await getAdminAccounts();
      setAdministrators(res);
    } catch (err) {
      console.error('Failed to load administrators:', err);
    }
  };

  const loadAllUsersList = async () => {
    try {
      const users = await getAllUsers();
      setAllUsersList(users);
    } catch (err) {
      console.error('Failed to load all users list:', err);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setIsDeletingUser(true);
    setDeleteUserError('');

    try {
      const res = await deleteUserAccount(deleteTargetUser.id, deleteTargetUser.accountType);
      if (!res.success) {
        setDeleteUserError(res.error || 'Failed to delete user account.');
        setIsDeletingUser(false);
        return;
      }

      showToast(
        res.message || `User account (${deleteTargetUser.email}) was permanently deleted.`,
        'success'
      );
      setDeleteTargetUser(null);
      setIsDeletingUser(false);

      // Refresh administrators, customers, and all-users list
      await Promise.all([
        loadAdministrators(),
        loadAllUsersList(),
        (async () => {
          try {
            const custRes = await fetch('/api/customers');
            if (custRes.ok) setCustomers(await custRes.json());
          } catch {}
        })(),
      ]);
    } catch (err: any) {
      setDeleteUserError(err.message || 'An error occurred while deleting account.');
      setIsDeletingUser(false);
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deleteTargetOrder) return;
    setIsDeletingOrder(true);
    setDeleteOrderError('');

    try {
      const res = await deleteCustomerOrder(deleteTargetOrder.id);
      if (!res.success) {
        setDeleteOrderError(res.error || 'Failed to delete order.');
        setIsDeletingOrder(false);
        return;
      }

      showToast(
        res.message || `Order #${deleteTargetOrder.orderNumber} was permanently deleted.`,
        'success'
      );
      setDeleteTargetOrder(null);
      setIsDeletingOrder(false);

      if (selectedOrderForAction && selectedOrderForAction.id === deleteTargetOrder.id) {
        setSelectedOrderForAction(null);
      }

      // Automatically refresh orders and analytics
      try {
        const [ordRes, anRes] = await Promise.all([
          fetch('/api/orders'),
          fetch('/api/analytics'),
        ]);
        if (ordRes.ok) setOrders(await ordRes.json());
        if (anRes.ok) setAnalytics(await anRes.json());
      } catch (err) {
        console.error('Failed to reload orders after deletion:', err);
      }
    } catch (err: any) {
      setDeleteOrderError(err.message || 'An error occurred while deleting the order.');
      setIsDeletingOrder(false);
    }
  };

  const effectiveAdminCategories = adminCategories.length > 0 ? adminCategories : allCategories;

  const loadAllAdminData = async () => {
    try {
      loadAdministrators();
      loadAllUsersList();
      const adminHeaders: Record<string, string> = {};
      if (user?.id) adminHeaders['x-admin-id'] = user.id;
      if (user?.email) adminHeaders['x-admin-email'] = user.email;

      const [anRes, ordRes, prodRes, catRes, invRes, custRes, discRes, audRes, emRes] = await Promise.all([
        fetch('/api/analytics', { cache: 'no-store' }),
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/products?admin=true', { cache: 'no-store' }),
        fetch('/api/categories?admin=true', { cache: 'no-store', headers: adminHeaders }),
        fetch('/api/inventory', { cache: 'no-store' }),
        fetch('/api/customers', { cache: 'no-store' }),
        fetch('/api/discounts', { cache: 'no-store' }),
        fetch('/api/audit-logs', { cache: 'no-store' }),
        fetch('/api/emails', { cache: 'no-store' }),
      ]);

      if (anRes.ok) setAnalytics(await anRes.json());
      if (ordRes.ok) setOrders(await ordRes.json());
      if (prodRes.ok) setAdminProducts(await prodRes.json());
      if (catRes.ok) setAdminCategories(await catRes.json());
      if (invRes.ok) setInventoryLedger(await invRes.json());
      if (custRes.ok) setCustomers(await custRes.json());
      if (discRes.ok) setDiscounts(await discRes.json());
      if (audRes.ok) setAuditLogs(await audRes.json());
      if (emRes.ok) setEmailLogs(await emRes.json());
    } catch (err) {
      console.error('Error loading admin data:', err);
    }
  };

  const handleUpdateMyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setMyEmailError('');
    setMyEmailSuccess('');

    if (myNewEmail.trim().toLowerCase() !== confirmMyNewEmail.trim().toLowerCase()) {
      setMyEmailError('New email and confirmation do not match.');
      return;
    }
    if (myNewEmail.trim().toLowerCase() === user?.email.toLowerCase()) {
      setMyEmailError('New email must be different from current email.');
      return;
    }

    setIsUpdatingMyEmail(true);
    const res = await changeEmail(myEmailCurrentPassword, myNewEmail.trim());
    setIsUpdatingMyEmail(false);

    if (!res.success) {
      setMyEmailError(res.error || 'Failed to update email.');
    } else {
      setMyEmailSuccess(res.message || 'Administrator email updated successfully!');
      showToast('Administrator email updated successfully!', 'success');
      setMyNewEmail('');
      setConfirmMyNewEmail('');
      setMyEmailCurrentPassword('');
      loadAdministrators();
    }
  };

  const handleUpdateMyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMyPasswordError('');
    setMyPasswordSuccess('');

    if (myNewPassword.length < 6) {
      setMyPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (myNewPassword !== confirmMyNewPassword) {
      setMyPasswordError('New password and confirmation do not match.');
      return;
    }

    setIsUpdatingMyPassword(true);
    const res = await changePassword(myCurrentPassword, myNewPassword);
    setIsUpdatingMyPassword(false);

    if (!res.success) {
      setMyPasswordError(res.error || 'Failed to change password.');
    } else {
      setMyPasswordSuccess('Password updated successfully!');
      showToast('Administrator password updated successfully!', 'success');
      setMyCurrentPassword('');
      setMyNewPassword('');
      setConfirmMyNewPassword('');
    }
  };

  const handleUpdateMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMyProfileError('');
    setMyProfileSuccess('');

    setIsUpdatingMyProfile(true);
    const res = await updateProfile({
      name: myAdminName.trim(),
      phone: myAdminPhone.trim(),
    });
    setIsUpdatingMyProfile(false);

    if (!res.success) {
      setMyProfileError(res.error || 'Failed to update profile.');
    } else {
      setMyProfileSuccess('Profile details saved successfully!');
      showToast('Profile details updated.', 'success');
      loadAdministrators();
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateAdminError('');

    if (!newAdminName.trim() || !newAdminEmail.trim() || !newAdminPassword) {
      setCreateAdminError('Please fill in all required fields.');
      return;
    }
    if (newAdminPassword.length < 6) {
      setCreateAdminError('Password must be at least 6 characters long.');
      return;
    }
    if (newAdminPassword !== confirmNewAdminPassword) {
      setCreateAdminError('Password and confirmation do not match.');
      return;
    }

    setIsCreatingAdmin(true);
    const res = await createAdminAccount({
      fullName: newAdminName.trim(),
      email: newAdminEmail.trim(),
      password: newAdminPassword,
      adminRole: newAdminRole,
    });
    setIsCreatingAdmin(false);

    if (!res.success) {
      setCreateAdminError(res.error || 'Failed to create administrator account.');
    } else {
      showToast(`Administrator account for ${newAdminName} created successfully!`, 'success');
      setIsCreateAdminModalOpen(false);
      setNewAdminName('');
      setNewAdminEmail('');
      setNewAdminPassword('');
      setConfirmNewAdminPassword('');
      loadAdministrators();
    }
  };

  const handleToggleStatus = async () => {
    if (!statusConfirmAdmin) return;
    const isTargetSuper =
      statusConfirmAdmin.adminRole === 'super_admin' ||
      statusConfirmAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
      statusConfirmAdmin.email.toLowerCase() === 'admin@luminaclean.com';

    if (!isSuperAdmin && isTargetSuper) {
      showToast('Access denied. Operations Admins cannot deactivate Super Administrator accounts.', 'error');
      setStatusConfirmAdmin(null);
      return;
    }

    setIsTogglingStatus(true);
    const targetStatus = statusConfirmAdmin.accountStatus === 'active' ? 'inactive' : 'active';
    const res = await updateAdminAccount(statusConfirmAdmin.adminUid, { status: targetStatus });
    setIsTogglingStatus(false);

    if (!res.success) {
      showToast(res.error || 'Failed to update status', 'error');
    } else {
      showToast(
        `Administrator account ${targetStatus === 'active' ? 'activated' : 'deactivated'} successfully.`,
        'success'
      );
      setStatusConfirmAdmin(null);
      loadAdministrators();
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassAdmin) return;
    setResetAdminPassError('');

    const isTargetSuper =
      resetPassAdmin.adminRole === 'super_admin' ||
      resetPassAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
      resetPassAdmin.email.toLowerCase() === 'admin@luminaclean.com';

    if (!isSuperAdmin && isTargetSuper) {
      setResetAdminPassError('Access denied. Operations Admins cannot reset Super Administrator passwords.');
      return;
    }

    if (adminResetNewPass.length < 6) {
      setResetAdminPassError('Password must be at least 6 characters long.');
      return;
    }
    if (adminResetNewPass !== confirmAdminResetNewPass) {
      setResetAdminPassError('Passwords do not match.');
      return;
    }

    setIsResettingAdminPass(true);
    const res = await resetAdminPassword(resetPassAdmin.adminUid, adminResetNewPass);
    setIsResettingAdminPass(false);

    if (!res.success) {
      setResetAdminPassError(res.error || 'Failed to reset password.');
    } else {
      showToast(`Password for ${resetPassAdmin.fullName} has been reset.`, 'success');
      setResetPassAdmin(null);
      setAdminResetNewPass('');
      setConfirmAdminResetNewPass('');
    }
  };

  const handleSaveEditAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setEditAdminError('');

    const isTargetSuper =
      editingAdmin.adminRole === 'super_admin' ||
      editingAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
      editingAdmin.email.toLowerCase() === 'admin@luminaclean.com';

    if (!isSuperAdmin && isTargetSuper) {
      setEditAdminError('Access denied. Operations Admins cannot edit Super Administrator details, roles, or account information.');
      return;
    }

    setIsEditingAdmin(true);
    const res = await updateAdminAccount(editingAdmin.adminUid, {
      name: editAdminName.trim(),
      adminRole: isSuperAdmin ? editAdminRole : 'admin',
      phone: editAdminPhone.trim(),
    });
    setIsEditingAdmin(false);

    if (!res.success) {
      setEditAdminError(res.error || 'Failed to update administrator details.');
    } else {
      showToast('Administrator details updated successfully.', 'success');
      setEditingAdmin(null);
      loadAdministrators();
    }
  };

  if (!isOpen) return null;

  const isSystemAdmin =
    user?.email?.toLowerCase() === 'janliwmar@gmail.com' ||
    user?.email?.toLowerCase() === 'admin@luminaclean.com';
  const hasAdminAccess = isAdmin || isSystemAdmin;

  // --- Admin Login View if unauthenticated ---
  if (!hasAdminAccess) {
    const handleAdminLogin = async (e: React.FormEvent) => {
      e.preventDefault();
      setLoginError('');
      setIsLoggingIn(true);
      const res = await login(adminEmail.trim(), adminPassword);
      setIsLoggingIn(false);
      if (!res.success) {
        setLoginError(res.error || 'Invalid administrator credentials');
      } else {
        showToast('Administrator authenticated successfully.', 'success');
        loadAllAdminData();
      }
    };

    const handleAdminGoogleLogin = async () => {
      setLoginError('');
      setIsLoggingIn(true);
      const res = await loginWithGoogle();
      setIsLoggingIn(false);
      if (!res.success) {
        setLoginError(res.error || 'Google administrator sign-in failed');
      } else {
        showToast('Administrator authenticated successfully via Google.', 'success');
        loadAllAdminData();
      }
    };

    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div
          className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden p-6 sm:p-8 animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex justify-between items-start mb-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-white flex items-center justify-center">
              <Shield className="w-6 h-6 text-emerald-400" />
            </div>
            <button
              onClick={onClose}
              className="text-neutral-400 hover:text-neutral-700 p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h2 className="text-xl font-bold text-neutral-900">Administrator Access Portal</h2>
          <p className="text-xs text-neutral-500 mt-1 mb-6">
            Authorized personnel only. Enter administrator credentials to manage products, inventory, orders, and sales analytics.
          </p>

          {loginError && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="Enter your administrator email"
                className="w-full px-3.5 py-2.5 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Admin Password
              </label>
              <input
                type="password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Enter your administrator password"
                className="w-full px-3.5 py-2.5 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-3 bg-neutral-900 text-white font-bold text-xs rounded-xl hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoggingIn ? 'Verifying Credentials...' : 'Sign In as Administrator'}
            </button>

            <div className="relative my-3">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-neutral-200" />
              </div>
              <div className="relative flex justify-center text-[10px] uppercase">
                <span className="bg-white px-3 text-neutral-400 font-semibold tracking-wider">Or authenticate with</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAdminGoogleLogin}
              disabled={isLoggingIn}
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
              <span>Sign In with Google (Firebase Auth)</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- ORDER MANAGEMENT ACTIONS ---
  const handleUpdateOrderStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderForAction) return;

    try {
      const cleanW = trackingNumberVal.trim().replace(/\s+/g, '');
      const detected = cleanW ? detectCourierFromWaybill(cleanW) : null;
      const finalCarrier = detected?.isSupported && detected.courier ? detected.courier : trackingCarrierVal;

      const res = await fetch(`/api/orders/${selectedOrderForAction.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({
          status: statusUpdateVal,
          note: statusNoteVal,
          trackingNumber: cleanW,
          trackingCarrier: finalCarrier,
        }),
      });

      if (cleanW) {
        await fetch(`/api/orders/${selectedOrderForAction.id}/waybill`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-id': user?.id || '',
            'x-admin-email': user?.email || '',
          },
          body: JSON.stringify({
            waybillNumber: cleanW,
            courierName: finalCarrier,
            trackingStatus: addCheckpointEnabled ? checkpointStatusVal : undefined,
            location: addCheckpointEnabled ? checkpointLocationVal : undefined,
            note: addCheckpointEnabled ? checkpointDescVal : undefined,
          }),
        });
      }

      if (res.ok) {
        const updatedOrdData = await res.json();
        if (updatedOrdData) {
          syncOrderToFirestore(updatedOrdData).catch(() => {});
        }
        showToast(`Order #${selectedOrderForAction.orderNumber} logistics & status updated!`, 'success');
        setSelectedOrderForAction(null);
        await loadAllAdminData();
        await refreshStoreData();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };



  const handleVerifyPayment = async (orderId: string, status: 'verified' | 'failed') => {
    try {
      const res = await fetch(`/api/orders/${orderId}/payment`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({ paymentStatus: status }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data) {
          syncOrderToFirestore(data).catch(() => {});
        }
        showToast(`Payment marked as ${formatPaymentStatusLabel(data?.paymentStatus || status)}.`, 'success');
        loadAllAdminData();
      } else {
        showToast(data?.error || 'Unable to update payment status.', 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleCheckGcashGatewayStatus = async (orderId: string) => {
    setCheckingGatewayOrderId(orderId);
    try {
      const res = await fetch('/api/payments/gcash/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({ orderId, action: 'sync' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Failed to query GCash payment provider.', 'error');
        return;
      }
      if (data.order) {
        syncOrderToFirestore(data.order).catch(() => {});
        setSelectedOrderForAction((prev) => (prev?.id === data.order.id ? data.order : prev));
      }
      await loadAllAdminData();
      if (data.verified) {
        showToast(`GCash payment verified for #${data.order?.orderNumber || ''}!`, 'success');
      } else {
        showToast(
          `Gateway status: ${formatPaymentStatusLabel(data.order?.paymentStatus || data.status)}`,
          'info'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to check GCash gateway status.', 'error');
    } finally {
      setCheckingGatewayOrderId(null);
    }
  };

  // CSV export for orders
  const handleExportOrdersCSV = () => {
    const headers = [
      'Order Number',
      'Date',
      'Customer',
      'Email',
      'Phone',
      'Total',
      'Payment Method',
      'Payment Status',
      'GCash Reference',
      'Payment Date',
      'Order Status',
    ];
    const rows = orders.map((o) => [
      o.orderNumber,
      o.createdAt,
      `"${o.customerName}"`,
      o.customerEmail,
      o.customerPhone,
      o.totalAmount,
      o.paymentMethod === 'gcash' ? 'GCash' : o.paymentMethod,
      formatPaymentStatusLabel(o.paymentStatus),
      o.gcashReferenceNumber || o.paymentTransactionId || '',
      o.paymentPaidAt || '',
      o.orderStatus,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `bubblesclean_orders_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Orders exported to CSV.', 'success');
  };

  const validateLocalSkuInput = (
    rawSku: string,
    editingId?: string,
    savedSku?: string
  ): string | null => {
    const cleanInput = rawSku.trim().toUpperCase();
    const cleanSaved = (savedSku || '').trim().toUpperCase();

    if (editingId && cleanSaved && cleanInput === cleanSaved) {
      return null;
    }

    const formatCheck = validateSkuFormat(rawSku);
    if (!formatCheck.valid) {
      return formatCheck.error || 'SKU must begin with BUB- and use uppercase letters, numbers, and hyphens.';
    }

    const duplicate = adminProducts.find(
      (p) =>
        p.id !== editingId &&
        sanitizeSkuString(p.sku || '', false) === formatCheck.normalized
    );
    if (duplicate) {
      return `SKU "${formatCheck.normalized}" is already used by "${duplicate.name}".`;
    }

    return null;
  };

  const updateEditingProductTextWithAutoSku = (
    field: 'name' | 'description',
    nextValue: string
  ) => {
    setEditingProduct((prev) => {
      if (!prev) return prev;
      const nextName = field === 'name' ? nextValue : prev.name || '';
      const nextDescription = field === 'description' ? nextValue : prev.description || '';
      const shouldAutoGenerate = !prev.id && !isSkuManuallyEdited;
      if (!shouldAutoGenerate) {
        return { ...prev, [field]: nextValue };
      }
      const nextSku = generateUniqueProductSku(
        nextName,
        nextDescription,
        adminProducts.map((p) => p.sku)
      );
      setSkuValidationError(null);
      return {
        ...prev,
        [field]: nextValue,
        sku: nextSku,
      };
    });
  };

  const handleRegenerateSku = async () => {
    if (!editingProduct || isRegeneratingSku) return;
    setIsRegeneratingSku(true);
    try {
      const res = await fetch('/api/products/sku/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({
          name: editingProduct.name || '',
          description: editingProduct.description || '',
          excludeProductId: editingProduct.id || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      const generatedSku =
        res.ok && typeof data?.sku === 'string' && data.sku.trim()
          ? data.sku.trim()
          : generateUniqueProductSku(
              editingProduct.name || '',
              editingProduct.description || '',
              adminProducts
                .filter((p) => p.id !== editingProduct.id)
                .map((p) => p.sku)
            );

      setEditingProduct((prev) => (prev ? { ...prev, sku: generatedSku } : prev));
      setSkuValidationError(null);
      setIsSkuManuallyEdited(Boolean(editingProduct.id));
      showToast(`Generated unique SKU: ${generatedSku}`, 'info');
    } catch {
      const fallbackSku = generateUniqueProductSku(
        editingProduct.name || '',
        editingProduct.description || '',
        adminProducts
          .filter((p) => p.id !== editingProduct.id)
          .map((p) => p.sku)
      );
      setEditingProduct((prev) => (prev ? { ...prev, sku: fallbackSku } : prev));
      setSkuValidationError(null);
      setIsSkuManuallyEdited(Boolean(editingProduct.id));
    } finally {
      setIsRegeneratingSku(false);
    }
  };

  // --- PRODUCT MANAGEMENT ACTIONS ---
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    if (productMediaValidation.hasErrors) {
      showToast(
        productMediaValidation.message ||
          'Please fix invalid product photo or video links before saving.',
        'error'
      );
      return;
    }

    const media = normalizeProductMedia({
      image: editingProduct.image,
      mainImage: editingProduct.mainImage,
      images: editingProduct.images,
      videoUrl: editingProduct.videoUrl,
    });

    if (media.images.length === 0) {
      showToast('Please add at least one valid product photo.', 'error');
      return;
    }

    const videoCheck = parseProductVideoUrl(media.videoUrl);
    if (!videoCheck.valid) {
      showToast(videoCheck.error || 'Please enter a valid Product Video URL.', 'error');
      return;
    }

    try {
      const isNew = !editingProduct.id;
      const url = isNew ? '/api/products' : `/api/products/${editingProduct.id}`;
      const method = isNew ? 'POST' : 'PUT';

      const rawSkuInput = (editingProduct.sku || '').trim();
      const candidateSku =
        isNew && !rawSkuInput
          ? generateUniqueProductSku(
              editingProduct.name || '',
              editingProduct.description || '',
              adminProducts.map((p) => p.sku)
            )
          : isNew || rawSkuInput.toUpperCase() !== originalSavedSku.trim().toUpperCase()
          ? sanitizeSkuString(rawSkuInput, false)
          : originalSavedSku;

      const localSkuError = validateLocalSkuInput(
        candidateSku,
        editingProduct.id,
        originalSavedSku
      );
      if (localSkuError) {
        setSkuValidationError(localSkuError);
        showToast(localSkuError, 'error');
        return;
      }
      setSkuValidationError(null);

      const selectedUnit = typeof editingProduct.unit === 'string' && editingProduct.unit.trim()
        ? editingProduct.unit.trim()
        : 'pc';

      const trimmedPkgQty = packageQuantityInput.trim();
      const resolvedPkgUnit =
        packageUnitSelection === 'other'
          ? packageCustomUnitInput.trim()
          : packageUnitSelection;

      let parsedPkgQty: number | null = null;
      let finalPkgUnit = '';

      if (trimmedPkgQty !== '') {
        const numericPkgQty = Number(trimmedPkgQty);
        if (!Number.isFinite(numericPkgQty) || numericPkgQty <= 0) {
          const msg = 'Product quantity must be a valid number greater than 0.';
          setPackageSizeError(msg);
          showToast(msg, 'error');
          return;
        }
        if (!resolvedPkgUnit) {
          const msg = 'Please select or enter a unit of measurement for the package size.';
          setPackageSizeError(msg);
          showToast(msg, 'error');
          return;
        }
        if (resolvedPkgUnit.length > 50) {
          const msg = 'Package unit of measurement must be 50 characters or fewer.';
          setPackageSizeError(msg);
          showToast(msg, 'error');
          return;
        }
        parsedPkgQty = Math.round(numericPkgQty * 10000) / 10000;
        finalPkgUnit = resolvedPkgUnit;
      }
      setPackageSizeError(null);

      const trimmedStockStr = stockQtyInput.trim();
      const parsedStockQty = Number(trimmedStockStr);
      if (trimmedStockStr === '' || !Number.isFinite(parsedStockQty) || parsedStockQty < 0) {
        showToast('Please enter a valid Stock Quantity (QTY) of 0 or greater.', 'error');
        return;
      }
      const cleanStockQty = Math.round(parsedStockQty * 10000) / 10000;

      const cleanSlugBase =
        editingProduct.name
          ?.toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'product';

      const categoryNameVal = editingProduct.category || 'Uncategorized';
      const matchedCategory = effectiveAdminCategories.find(
        (c) => c.id === editingProduct.categoryId || c.name.trim().toLowerCase() === categoryNameVal.trim().toLowerCase()
      );

      const payload = {
        name: editingProduct.name,
        slug: cleanSlugBase,
        image: media.image,
        mainImage: media.mainImage,
        images: media.images,
        videoUrl: media.videoUrl,
        description: editingProduct.description || '',
        category: matchedCategory?.name || categoryNameVal,
        categoryId: editingProduct.categoryId || matchedCategory?.id || '',
        sku: candidateSku,
        price: Number(editingProduct.price) || 0,
        originalPrice: editingProduct.originalPrice ? Number(editingProduct.originalPrice) : undefined,
        stock: cleanStockQty,
        unit: selectedUnit,
        packageQuantity: parsedPkgQty,
        packageUnit: finalPkgUnit,
        status: editingProduct.status || 'active',
        isFeatured: !!editingProduct.isFeatured,
        isBestSeller: !!editingProduct.isBestSeller,
        promotionalDiscount: editingProduct.promotionalDiscount ? Number(editingProduct.promotionalDiscount) : undefined,
      };

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const savedData: Product = await res.json().catch(() => ({
          id: editingProduct.id || '',
          ...payload,
          packageQuantity: parsedPkgQty ?? undefined,
          packageUnit: finalPkgUnit || undefined,
        }));
        if (savedData && savedData.id) {
          await syncProductToFirestore({
            ...savedData,
            unit: selectedUnit,
            packageQuantity: parsedPkgQty ?? undefined,
            packageUnit: finalPkgUnit || undefined,
          });
        }
        showToast(`Product ${isNew ? 'created' : 'updated'} successfully!`, 'success');
        setEditingProduct(null);
        setIsNewProductModalOpen(false);
        setSkuValidationError(null);
        setPackageSizeError(null);
        setOriginalSavedSku('');
        setIsSkuManuallyEdited(false);
        await loadAllAdminData();
        await refreshStoreData();
      } else {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error || 'Failed to save product.';
        if (/sku/i.test(msg)) {
          setSkuValidationError(msg);
        }
        showToast(msg, 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteProduct = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete "${name}"?`)) return;

    try {
      const res = await fetch(`/api/products/${id}`, {
        method: 'DELETE',
        headers: {
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
      });
      if (res.ok) {
        showToast(`Product "${name}" deleted.`, 'info');
        loadAllAdminData();
        refreshStoreData();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDuplicateProduct = async (sourceProduct: Product) => {
    if (!sourceProduct?.id || duplicatingProductId) return;
    setDuplicatingProductId(sourceProduct.id);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(sourceProduct.id)}/duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Failed to duplicate product.', 'error');
        return;
      }

      const duplicated: Product = data;
      if (duplicated && duplicated.id) {
        await syncProductToFirestore(duplicated);
      }

      await loadAllAdminData();
      await refreshStoreData();

      showToast(
        `Duplicated "${sourceProduct.name}" as "${duplicated.name}" (Draft / Inactive, Stock: 0). You can edit and activate it now.`,
        'success'
      );

      const mediaSummary = normalizeProductMedia({
        image: duplicated.image,
        mainImage: duplicated.mainImage,
        images: duplicated.images,
        videoUrl: duplicated.videoUrl,
      });

      setEditingProduct({
        ...duplicated,
        unit: duplicated.unit || 'pc',
        image: mediaSummary.image,
        mainImage: mediaSummary.mainImage,
        images: mediaSummary.images,
        videoUrl: mediaSummary.videoUrl,
      });
      initPackageSizeFormState(duplicated.packageQuantity, duplicated.packageUnit);
      setStockQtyInput(String(Number(Number(duplicated.stock ?? 0).toFixed(4))));
      setOriginalSavedSku(duplicated.sku || '');
      setIsSkuManuallyEdited(true);
      setSkuValidationError(null);
      setProductMediaValidation({ hasErrors: false });
      setIsNewProductModalOpen(true);
    } catch (err: any) {
      showToast(err?.message || 'Failed to duplicate product.', 'error');
    } finally {
      setDuplicatingProductId(null);
    }
  };

  // --- MANUAL INVENTORY ADJUSTMENT ---
  const handleInventoryAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalProduct) return;

    const parsedAdj = Number(adjustQtyInput.trim());
    if (!Number.isFinite(parsedAdj) || parsedAdj === 0) {
      showToast('Please enter a valid non-zero adjustment quantity.', 'error');
      return;
    }
    const cleanAdj = Math.round(parsedAdj * 10000) / 10000;

    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({
          productId: adjustModalProduct.id,
          adjustment: cleanAdj,
          reason: adjustReasonVal,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(`Adjusted inventory for ${adjustModalProduct.name}!`, 'success');
        setAdjustModalProduct(null);
        setAdjustQtyInput('0');
        await loadAllAdminData();
        await refreshStoreData();
      } else {
        showToast(data?.error || 'Failed to update stock.', 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // --- CUSTOMER MANAGEMENT ---
  const handleToggleCustomerStatus = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    try {
      const res = await fetch(`/api/customers/${id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        showToast(`Customer status updated to ${newStatus}.`, 'info');
        loadAllAdminData();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const openCustomerPermissionsModal = (customer: any) => {
    setSelectedCustomerForPermissions(customer as User);
    setPermCodEnabled(customer?.codEnabled === true);
    setPermAllowedIds(
      Array.isArray(customer?.allowedPaymentMethodIds)
        ? [...customer.allowedPaymentMethodIds]
        : []
    );
    setPermBlockedIds(
      Array.isArray(customer?.blockedPaymentMethodIds)
        ? [...customer.blockedPaymentMethodIds]
        : []
    );
  };

  const handleToggleCustomerMethodAccess = (method: PaymentMethodConfig) => {
    if (method.type === 'cod') {
      setPermCodEnabled((prev) => !prev);
      return;
    }

    const isDefaultVisible =
      method.type === 'gcash' ||
      method.type === 'maya' ||
      method.isDefaultForCustomers === true;

    if (isDefaultVisible) {
      // Toggle blocked state for default-visible methods
      setPermBlockedIds((prev) =>
        prev.includes(method.id)
          ? prev.filter((id) => id !== method.id)
          : [...prev, method.id]
      );
      // Ensure it's not simultaneously in allowedIds if blocked
      setPermAllowedIds((prev) => prev.filter((id) => id !== method.id));
    } else {
      // Toggle explicit grant for non-default methods (other, bank_transfer, etc.)
      setPermAllowedIds((prev) =>
        prev.includes(method.id)
          ? prev.filter((id) => id !== method.id)
          : [...prev, method.id]
      );
      setPermBlockedIds((prev) => prev.filter((id) => id !== method.id));
    }
  };

  const handleSaveCustomerPermissions = async () => {
    if (!selectedCustomerForPermissions) return;
    setIsSavingPermissions(true);
    try {
      const res = await fetch(
        `/api/admin/customers/${selectedCustomerForPermissions.id}/payment-permissions`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-id': user?.id || '',
            'x-admin-email': user?.email || '',
          },
          body: JSON.stringify({
            codEnabled: permCodEnabled,
            allowedPaymentMethodIds: permAllowedIds,
            blockedPaymentMethodIds: permBlockedIds,
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Failed to update customer payment permissions.', 'error');
        return;
      }

      const updatedCustomer = data.customer || {
        ...selectedCustomerForPermissions,
        codEnabled: permCodEnabled,
        allowedPaymentMethodIds: permAllowedIds,
        blockedPaymentMethodIds: permBlockedIds,
      };

      setCustomers((prev) =>
        prev.map((c) => (c.id === selectedCustomerForPermissions.id ? { ...c, ...updatedCustomer } : c))
      );
      showToast(
        `Updated payment permissions for ${selectedCustomerForPermissions.name} (COD ${
          permCodEnabled ? 'Enabled' : 'Disabled'
        }).`,
        'success'
      );
      setSelectedCustomerForPermissions(null);
      await loadAllAdminData();
    } catch (err: any) {
      showToast(err.message || 'Network error updating payment permissions.', 'error');
    } finally {
      setIsSavingPermissions(false);
    }
  };

  // --- DISCOUNTS MANAGEMENT ---
  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromoCode.trim()) return;

    try {
      const res = await fetch('/api/discounts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({
          code: newPromoCode.trim().toUpperCase(),
          type: newPromoType,
          value: Number(newPromoValue),
          minOrder: Number(newPromoMin),
          validFrom: new Date().toISOString(),
          validUntil: new Date(Date.now() + 86400000 * 90).toISOString(),
          active: true,
        }),
      });

      if (res.ok) {
        showToast(`Created promo code ${newPromoCode.toUpperCase()}!`, 'success');
        setNewPromoCode('');
        loadAllAdminData();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteDiscount = async (id: string) => {
    try {
      const res = await fetch(`/api/discounts/${id}`, {
        method: 'DELETE',
        headers: {
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
      });
      if (res.ok) {
        showToast('Promo code removed.', 'info');
        loadAllAdminData();
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  // --- SETTINGS FORM SAVE ---
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate Facebook Messenger URL when enabled or provided
    const rawMessengerUrl = (settingsForm.messengerUrl || '').trim();
    if (settingsForm.messengerEnabled !== false || rawMessengerUrl.length > 0) {
      const messengerCheck = validateMessengerUrl(rawMessengerUrl);
      if (!messengerCheck.valid) {
        showToast(
          messengerCheck.error ||
            'Please enter a valid Facebook Messenger URL (e.g., https://m.me/YourFacebookPageUsername).',
          'error'
        );
        return;
      }
    }

    setIsSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify(settingsForm),
      });

      if (res.ok) {
        const saved = await res.json().catch(() => settingsForm);
        setSettingsForm(mergeStoreSettings(saved));
        showToast('Store settings saved permanently and synced to storefront!', 'success');
        await refreshStoreData();
        await loadAllAdminData();
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast(errData.error || 'Failed to save store settings.', 'error');
      }
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handlePersistPaymentMethods = async (nextMethods: PaymentMethodConfig[]) => {
    const nextSettings: WebsiteSettings = {
      ...settingsForm,
      paymentMethods: nextMethods,
    };

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify(nextSettings),
      });

      const saved = await res.json().catch(() => nextSettings);
      if (!res.ok) {
        showToast(saved.error || 'Failed to save payment methods.', 'error');
        return;
      }

      setSettingsForm(mergeStoreSettings(saved));
      await refreshStoreData();
      showToast('Payment methods saved permanently to Firestore.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Network error saving payment methods.', 'error');
    }
  };

  const handlePersistProductAvailability = async (nextShowAvailability: boolean): Promise<boolean> => {
    const previousValue = settingsForm.showProductAvailability !== false;
    setSettingsForm((prev) => ({
      ...prev,
      showProductAvailability: nextShowAvailability,
    }));

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
        body: JSON.stringify({ showProductAvailability: nextShowAvailability }),
      });

      const saved = await res.json().catch(() => null);
      if (!res.ok) {
        setSettingsForm((prev) => ({
          ...prev,
          showProductAvailability: previousValue,
        }));
        showToast(
          saved?.error || 'Failed to save Product Availability setting to Firebase Firestore.',
          'error'
        );
        return false;
      }

      setSettingsForm((prev) => ({
        ...prev,
        showProductAvailability:
          saved && typeof saved.showProductAvailability === 'boolean'
            ? saved.showProductAvailability
            : nextShowAvailability,
      }));
      await refreshStoreData();
      showToast(
        nextShowAvailability
          ? 'Product availability is now visible on the customer storefront.'
          : 'Product availability is now hidden from customers. Inventory tracking stays active.',
        'success'
      );
      return true;
    } catch (err: any) {
      setSettingsForm((prev) => ({
        ...prev,
        showProductAvailability: previousValue,
      }));
      showToast(err?.message || 'Network error saving Product Availability setting.', 'error');
      return false;
    }
  };

  // Filtered lists
  const filteredOrders = orders.filter((o) => {
    const matchesSearch =
      o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customerName.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customerEmail.toLowerCase().includes(orderSearch.toLowerCase());
    const matchesStatus = orderStatusFilter === 'all' || o.orderStatus === orderStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredAdminProducts = adminProducts.filter((p) => {
    const q = productSearch.toLowerCase();
    const pkgText = formatPackageSize(p.packageQuantity, p.packageUnit).toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.unit || '').toLowerCase().includes(q) ||
      pkgText.includes(q)
    );
  });

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      c.email.toLowerCase().includes(customerSearch.toLowerCase()) ||
      (c.phone && c.phone.toLowerCase().includes(customerSearch.toLowerCase()))
  );

  const displayAllUsers =
    allUsersList.length > 0
      ? allUsersList
      : [
          ...administrators.map((a) => ({
            id: a.adminUid,
            name: a.fullName,
            email: a.email,
            role: 'admin',
            adminRole: a.adminRole,
            accountType:
              a.adminRole === 'super_admin' ? 'Super Administrator' : 'Administrator',
            status: a.accountStatus,
            phone: a.phone || '',
            createdAt: a.createdAt,
          })),
          ...customers.map((c) => ({
            id: c.id,
            name: c.name,
            email: c.email,
            role: 'customer',
            accountType: 'Customer',
            status: c.status,
            phone: c.phone || '',
            createdAt: c.createdAt,
          })),
        ];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div
        className="w-full max-w-7xl bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden my-4 sm:my-6 flex flex-col h-[94vh] animate-in fade-in zoom-in-95 duration-200 text-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between bg-neutral-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">BubblesClean Enterprise Administration</h2>
              <span className="text-[11px] text-neutral-400">Authenticated: {user?.email}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                loadAllAdminData();
                showToast('Synchronized with online database.', 'info');
              }}
              className="text-xs text-neutral-300 hover:text-white px-2.5 py-1 bg-neutral-800 rounded-md transition-colors"
            >
              Refresh DB
            </button>
            <button
              onClick={onClose}
              aria-label="Close admin dashboard"
              className="w-8 h-8 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div className="px-6 border-b border-neutral-200 flex gap-4 text-xs font-semibold text-neutral-600 bg-neutral-50 overflow-x-auto shrink-0">
          <button
            onClick={() => setAdminTab('overview')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'overview' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Dashboard Overview</span>
          </button>

          <button
            onClick={() => setAdminTab('orders')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'orders' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Orders ({orders.length})</span>
          </button>

          <button
            onClick={() => setAdminTab('products')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'products' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Products ({adminProducts.length})</span>
          </button>

          <button
            onClick={() => setAdminTab('inventory')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'inventory' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Inventory & Stock Alerts</span>
          </button>

          <button
            onClick={() => setAdminTab('customers')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'customers' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Customers ({customers.length})</span>
          </button>

          <button
            onClick={() => setAdminTab('discounts')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'discounts' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Discounts & Promos</span>
          </button>

          <button
            onClick={() => setAdminTab('settings')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'settings' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <SettingsIcon className="w-4 h-4" />
            <span>Store Settings</span>
          </button>

          <button
            onClick={() => setAdminTab('audit')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'audit' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Audit History</span>
          </button>

          <button
            onClick={() => setAdminTab('emails')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'emails' ? 'border-emerald-800 text-emerald-950 font-bold' : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>System Emails ({emailLogs.length})</span>
          </button>

          <button
            onClick={() => setAdminTab('admin_accounts')}
            className={`py-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              adminTab === 'admin_accounts'
                ? 'border-emerald-800 text-emerald-950 font-bold'
                : 'border-transparent hover:text-neutral-900'
            }`}
          >
            <Shield className="w-4 h-4 text-emerald-700" />
            <span>Manage Administrator Accounts ({administrators.length})</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB: DASHBOARD OVERVIEW */}
          {adminTab === 'overview' && analytics && (
            <div className="space-y-6">
              {/* Top KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
                  <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">Total Sales Revenue</span>
                  <p className="text-2xl font-black font-mono text-emerald-950 mt-1 tabular-nums">
                    {settings.currency}{analytics.totalSales.toLocaleString()}
                  </p>
                  <span className="text-[10px] text-emerald-700">Valid confirmed & delivered orders</span>
                </div>

                <div className="p-4 bg-white border border-neutral-200 rounded-2xl">
                  <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide">Total Orders</span>
                  <p className="text-2xl font-black font-mono text-neutral-900 mt-1 tabular-nums">
                    {analytics.totalOrders}
                  </p>
                  <span className="text-[10px] text-neutral-500">{analytics.pendingOrders} pending confirmation</span>
                </div>

                <div className="p-4 bg-white border border-neutral-200 rounded-2xl">
                  <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide">Registered Customers</span>
                  <p className="text-2xl font-black font-mono text-neutral-900 mt-1 tabular-nums">
                    {analytics.totalCustomers}
                  </p>
                  <span className="text-[10px] text-neutral-500">Active customer profiles</span>
                </div>

                <div className="p-4 bg-white border border-neutral-200 rounded-2xl">
                  <span className="text-[11px] font-semibold text-neutral-500 uppercase tracking-wide">Low Stock Warnings</span>
                  <p className={`text-2xl font-black font-mono mt-1 tabular-nums ${analytics.lowStockCount > 0 ? 'text-amber-600' : 'text-neutral-900'}`}>
                    {analytics.lowStockCount} items
                  </p>
                  <span className="text-[10px] text-neutral-500">Less than 10 units in warehouse</span>
                </div>
              </div>

              {/* Order Status Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs">
                  <span className="text-amber-800 font-semibold">Pending Orders</span>
                  <p className="text-lg font-bold font-mono text-amber-950 mt-0.5">{analytics.pendingOrders}</p>
                </div>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs">
                  <span className="text-blue-800 font-semibold">In Processing / Transit</span>
                  <p className="text-lg font-bold font-mono text-blue-950 mt-0.5">{analytics.processingOrders}</p>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs">
                  <span className="text-emerald-800 font-semibold">Completed Delivered</span>
                  <p className="text-lg font-bold font-mono text-emerald-950 mt-0.5">{analytics.deliveredOrders}</p>
                </div>
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs">
                  <span className="text-rose-800 font-semibold">Cancelled Orders</span>
                  <p className="text-lg font-bold font-mono text-rose-950 mt-0.5">{analytics.cancelledOrders}</p>
                </div>
              </div>

              {/* Sales Reports Chart */}
              <div className="p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900">Revenue & Sales Performance Report</h3>
                    <p className="text-xs text-neutral-500">Daily sales breakdown over the last 7 days</p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg text-xs font-medium">
                    <button
                      onClick={() => setSalesTimeframe('daily')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        salesTimeframe === 'daily' ? 'bg-white text-neutral-900 shadow-xs font-bold' : 'text-neutral-600'
                      }`}
                    >
                      Daily
                    </button>
                    <button
                      onClick={() => setSalesTimeframe('weekly')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        salesTimeframe === 'weekly' ? 'bg-white text-neutral-900 shadow-xs font-bold' : 'text-neutral-600'
                      }`}
                    >
                      Weekly
                    </button>
                    <button
                      onClick={() => setSalesTimeframe('monthly')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        salesTimeframe === 'monthly' ? 'bg-white text-neutral-900 shadow-xs font-bold' : 'text-neutral-600'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      onClick={() => setSalesTimeframe('yearly')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        salesTimeframe === 'yearly' ? 'bg-white text-neutral-900 shadow-xs font-bold' : 'text-neutral-600'
                      }`}
                    >
                      Yearly
                    </button>
                  </div>
                </div>

                {/* Visual Bar Chart */}
                <div className="pt-4 grid grid-cols-7 gap-2 sm:gap-4 items-end h-48 border-b border-neutral-200 pb-2">
                  {analytics.recentDailySales.map((day: any) => {
                    const maxAmount = Math.max(...analytics.recentDailySales.map((d: any) => d.amount), 1000);
                    const heightPercent = Math.max(12, (day.amount / maxAmount) * 100);

                    return (
                      <div key={day.date} className="flex flex-col items-center h-full justify-end gap-1.5">
                        <span className="text-[10px] font-mono font-bold text-neutral-700 tabular-nums">
                          {settings.currency}{day.amount.toLocaleString()}
                        </span>
                        <div
                          style={{ height: `${heightPercent}%` }}
                          className="w-full max-w-[48px] bg-emerald-800 rounded-t-lg transition-all duration-300 hover:bg-emerald-700"
                        />
                        <span className="text-[10px] text-neutral-500 font-medium">
                          {new Date(day.date).toLocaleDateString(undefined, { weekday: 'short' })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB: ORDERS MANAGEMENT */}
          {adminTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search Order # or customer name..."
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                  >
                    <option value="all">All Statuses</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Processing">Processing</option>
                    <option value="Ready for Shipment">Ready for Shipment</option>
                    <option value="Shipped">Shipped</option>
                    <option value="Out for Delivery">Out for Delivery</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportOrdersCSV}
                    className="px-3.5 py-1.5 border border-neutral-300 rounded-xl text-xs font-semibold hover:bg-neutral-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Orders Table */}
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
                      <tr>
                        <th className="p-3.5">Order #</th>
                        <th className="p-3.5">Customer</th>
                        <th className="p-3.5">Amount</th>
                        <th className="p-3.5">Payment</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5">Carrier / Tracking</th>
                        <th className="p-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-neutral-400">
                            No orders match search criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-neutral-50/80 transition-colors">
                            <td className="p-3.5 font-mono font-bold text-neutral-900">
                              {ord.orderNumber}
                            </td>
                            <td className="p-3.5">
                              <p className="font-semibold text-neutral-900">{ord.customerName}</p>
                              <p className="text-[11px] text-neutral-500">{ord.customerPhone}</p>
                            </td>
                            <td className="p-3.5 font-mono font-bold tabular-nums text-neutral-900">
                              {settings.currency}{ord.totalAmount.toLocaleString()}
                            </td>
                            <td className="p-3.5">
                              <span className="font-semibold text-neutral-800">
                                {formatOrderPaymentMethodLabel(ord)}
                              </span>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${getPaymentStatusBadgeClass(
                                    ord.paymentStatus
                                  )}`}
                                >
                                  {formatPaymentStatusLabel(ord.paymentStatus)}
                                </span>
                                {normalizeOrderAttachments(ord).length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedOrderForAction(ord);
                                      setStatusUpdateVal(ord.orderStatus);
                                      const initialWaybill = ord.waybillNumber || ord.trackingNumber || '';
                                      setTrackingNumberVal(initialWaybill);
                                      const detected = detectCourierFromWaybill(initialWaybill);
                                      setTrackingCarrierVal(
                                        detected.isSupported && detected.courier
                                          ? detected.courier
                                          : ord.courierName || ord.trackingCarrier || 'J&T Express'
                                      );
                                    }}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                    title="View uploaded payment attachment(s)"
                                  >
                                    <Paperclip className="w-2.5 h-2.5" />
                                    <span>View Attachment ({normalizeOrderAttachments(ord).length})</span>
                                  </button>
                                )}
                              </div>
                              {(ord.gcashReferenceNumber || ord.paymentTransactionId) && (
                                <p className="mt-1 text-[10px] font-mono text-neutral-600 truncate max-w-[180px]" title={ord.gcashReferenceNumber || ord.paymentTransactionId}>
                                  Ref: {ord.gcashReferenceNumber || ord.paymentTransactionId}
                                </p>
                              )}
                              {ord.paymentPaidAt && (
                                <p className="text-[10px] text-neutral-500">
                                  Paid: {new Date(ord.paymentPaidAt).toLocaleString()}
                                </p>
                              )}
                            </td>
                            <td className="p-3.5">
                              <span
                                className={`text-[11px] px-2.5 py-1 rounded-md font-semibold ${
                                  ord.orderStatus === 'Delivered'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : ord.orderStatus === 'Cancelled'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {ord.orderStatus}
                              </span>
                            </td>
                            <td className="p-3.5">
                              {(ord.waybillNumber || ord.trackingNumber) ? (
                                <div className="space-y-1">
                                  <button
                                    onClick={() => openCourierTracking(ord.waybillNumber || ord.trackingNumber || '', (msg) => showToast(msg, 'error'))}
                                    className="font-mono text-[11px] font-bold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs text-left"
                                    title="Click to track waybill on official courier site"
                                  >
                                    <Truck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>{ord.waybillNumber || ord.trackingNumber} ↗</span>
                                  </button>
                                  <span className="text-[10px] text-neutral-500 block font-medium">
                                    {ord.courierName || ord.trackingCarrier || 'Assigned Courier'}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-neutral-400 font-mono text-[11px]">None assigned</span>
                              )}
                            </td>
                            <td className="p-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setSelectedOrderForAction(ord);
                                    setStatusUpdateVal(ord.orderStatus);
                                    const initialWaybill = ord.waybillNumber || ord.trackingNumber || '';
                                    setTrackingNumberVal(initialWaybill);
                                    const detected = detectCourierFromWaybill(initialWaybill);
                                    setTrackingCarrierVal(
                                      detected.isSupported && detected.courier
                                        ? detected.courier
                                        : ord.courierName || ord.trackingCarrier || 'J&T Express'
                                    );
                                  }}
                                  className="px-2.5 py-1 bg-emerald-800 text-white rounded-lg font-semibold hover:bg-emerald-900 transition-colors cursor-pointer"
                                >
                                  Manage
                                </button>
                                {ord.paymentMethod !== 'gcash' &&
                                  isPaymentPendingOrProcessing(ord.paymentStatus) && (
                                    <button
                                      onClick={() => handleVerifyPayment(ord.id, 'verified')}
                                      className="px-2 py-1 bg-neutral-100 text-neutral-800 rounded-lg font-medium hover:bg-neutral-200 cursor-pointer"
                                      title="Verify Payment"
                                    >
                                      Verify $
                                    </button>
                                  )}
                                {ord.paymentMethod === 'gcash' &&
                                  !isPaymentPaid(ord.paymentStatus) &&
                                  ord.paymentGatewaySessionId && (
                                    <button
                                      type="button"
                                      disabled={checkingGatewayOrderId === ord.id}
                                      onClick={() => handleCheckGcashGatewayStatus(ord.id)}
                                      className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                      title="Verify GCash payment status directly with gateway provider"
                                    >
                                      <RefreshCw
                                        className={`w-3 h-3 ${
                                          checkingGatewayOrderId === ord.id ? 'animate-spin' : ''
                                        }`}
                                      />
                                      <span>Check Gateway</span>
                                    </button>
                                  )}
                                {isSuperAdmin && (
                                  <button
                                    onClick={() => {
                                      setDeleteOrderError('');
                                      setDeleteTargetOrder(ord);
                                    }}
                                    className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800 border border-rose-200 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1 shadow-2xs"
                                    title="Permanently Delete Customer Order"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* MANAGE ORDER MODAL POPUP */}
          {selectedOrderForAction && (
            <div className="fixed inset-0 z-60 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div
                className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex justify-between items-center border-b border-neutral-200 pb-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-neutral-500">Manage Order & Logistics</span>
                    <h3 className="text-base font-extrabold font-mono text-neutral-900">
                      {selectedOrderForAction.orderNumber}
                    </h3>
                  </div>
                  <button
                    onClick={() => setSelectedOrderForAction(null)}
                    className="p-1 rounded-md text-neutral-400 hover:text-neutral-700"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-3.5 bg-neutral-50 rounded-xl text-xs space-y-1.5 border border-neutral-200">
                  <p><strong>Order Number:</strong> <span className="font-mono">{selectedOrderForAction.orderNumber}</span></p>
                  <p><strong>Customer:</strong> {selectedOrderForAction.customerName} ({selectedOrderForAction.customerEmail})</p>
                  <p><strong>Delivery:</strong> {selectedOrderForAction.deliveryAddress}, {selectedOrderForAction.city}</p>
                  {selectedOrderForAction.items && selectedOrderForAction.items.length > 0 && (
                    <div className="pt-1 pb-1 border-t border-b border-neutral-200/80 space-y-1">
                      <p className="font-bold text-neutral-700 text-[11px]">Ordered Items:</p>
                      {selectedOrderForAction.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between text-[11px] text-neutral-700">
                          <span className="truncate pr-2">
                            {formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit)} ({formatQuantity(it.quantity, it.unit)})
                          </span>
                          <span className="font-mono font-semibold text-neutral-900 shrink-0">
                            {settings.currency}{(it.total || it.price * it.quantity).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span>
                      <strong>Payment Method:</strong>{' '}
                      {formatOrderPaymentMethodLabel(selectedOrderForAction)}
                    </span>
                    <span>·</span>
                    <span>
                      <strong>Total Amount:</strong> {settings.currency}{selectedOrderForAction.totalAmount.toLocaleString()}
                    </span>
                    <span>·</span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getPaymentStatusBadgeClass(
                        selectedOrderForAction.paymentStatus
                      )}`}
                    >
                      {formatPaymentStatusLabel(selectedOrderForAction.paymentStatus)}
                    </span>
                  </div>
                  {selectedOrderForAction.paymentMerchantAccount && (
                    <p>
                      <strong>Merchant Account:</strong>{' '}
                      <span>{selectedOrderForAction.paymentMerchantAccount}</span>
                    </p>
                  )}
                  {(selectedOrderForAction.gcashReferenceNumber || selectedOrderForAction.paymentTransactionId) && (
                    <p>
                      <strong>GCash Transaction Reference:</strong>{' '}
                      <span className="font-mono font-semibold text-neutral-900">
                        {selectedOrderForAction.gcashReferenceNumber || selectedOrderForAction.paymentTransactionId}
                      </span>
                    </p>
                  )}
                  {selectedOrderForAction.paymentPaidAt && (
                    <p>
                      <strong>Payment Date &amp; Time:</strong>{' '}
                      <span>{new Date(selectedOrderForAction.paymentPaidAt).toLocaleString()}</span>
                    </p>
                  )}
                  {selectedOrderForAction.paymentMethod === 'gcash' &&
                    !isPaymentPaid(selectedOrderForAction.paymentStatus) &&
                    selectedOrderForAction.paymentGatewaySessionId && (
                      <div className="pt-1.5">
                        <button
                          type="button"
                          disabled={checkingGatewayOrderId === selectedOrderForAction.id}
                          onClick={() => handleCheckGcashGatewayStatus(selectedOrderForAction.id)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-[11px] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              checkingGatewayOrderId === selectedOrderForAction.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Verify Status with GCash Gateway</span>
                        </button>
                      </div>
                    )}
                </div>

                {/* Customer Uploaded Payment Receipts & Attachments */}
                <OrderAttachmentsPanel order={selectedOrderForAction} viewerRole="admin" />

                <form onSubmit={handleUpdateOrderStatus} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-bold text-neutral-800 mb-1">
                      Update Order Status:
                    </label>
                    <select
                      value={statusUpdateVal}
                      onChange={(e) => setStatusUpdateVal(e.target.value as OrderStatus)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white font-medium"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Processing">Processing</option>
                      <option value="Ready for Shipment">Ready for Shipment</option>
                      <option value="Shipped">Shipped</option>
                      <option value="Out for Delivery">Out for Delivery</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Cancelled">Cancelled (Restores Inventory)</option>
                    </select>
                  </div>

                  {/* Waybill & Courier with Automatic Detection */}
                  <div className="p-3.5 bg-neutral-50 rounded-2xl border border-neutral-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-neutral-800 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-emerald-700" />
                        <span>Courier Waybill & Logistics</span>
                      </span>
                      {trackingNumberVal && (
                        <button
                          type="button"
                          onClick={() => openCourierTracking(trackingNumberVal, (msg) => showToast(msg, 'error'))}
                          className="font-mono text-[11px] text-emerald-800 font-bold hover:underline bg-emerald-50 border border-emerald-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-xs"
                          title="Open official courier tracking site"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Track Waybill on Official Site: {trackingNumberVal} ↗</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Waybill Number *
                        </label>
                        <input
                          type="text"
                          value={trackingNumberVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTrackingNumberVal(val);
                            const detected = detectCourierFromWaybill(val);
                            if (detected.isSupported && detected.courier) {
                              setTrackingCarrierVal(detected.courier);
                            }
                          }}
                          placeholder="e.g. JT988421004 or PH260948112"
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono uppercase bg-white focus:outline-none focus:ring-1 focus:ring-emerald-700"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Assigned Courier
                        </label>
                        <input
                          type="text"
                          value={trackingCarrierVal}
                          onChange={(e) => setTrackingCarrierVal(e.target.value)}
                          placeholder="J&T Express or Shopee Express"
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-medium focus:outline-none focus:ring-1 focus:ring-emerald-700"
                        />
                      </div>
                    </div>

                    {/* Real-time Courier Detection Feedback */}
                    {trackingNumberVal && (
                      <div className="pt-0.5">
                        {detectCourierFromWaybill(trackingNumberVal).isSupported ? (
                          <div className="flex items-center gap-2 text-[11px] text-emerald-800 font-semibold bg-emerald-50/80 p-2 rounded-xl border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Auto-detected Courier: <strong>{detectCourierFromWaybill(trackingNumberVal).courier}</strong> (Prefix: <code>{detectCourierFromWaybill(trackingNumberVal).prefix}</code>)
                            </span>
                            <button
                              type="button"
                              onClick={() => openCourierTracking(trackingNumberVal, (msg) => showToast(msg, 'error'))}
                              className="ml-auto underline font-bold text-emerald-900 cursor-pointer"
                            >
                              Track on Official Site ↗
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-[11px] text-rose-800 font-medium bg-rose-50 p-2 rounded-xl border border-rose-200">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>
                              Prefix '{trackingNumberVal.trim().substring(0, 2).toUpperCase()}' not recognized. Use <strong>JT</strong> (J&T Express) or <strong>PH</strong> (Shopee Express).
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Checkpoint logging section */}
                    <div className="pt-2 border-t border-neutral-200 space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addCheckpointEnabled}
                          onChange={(e) => setAddCheckpointEnabled(e.target.checked)}
                          className="rounded text-emerald-700 focus:ring-emerald-600"
                        />
                        <span className="font-bold text-neutral-800 text-xs">
                          Record New Courier Checkpoint to Waybill Tracking History
                        </span>
                      </label>

                      {addCheckpointEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1.5 animate-in fade-in duration-150">
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-600 mb-0.5">
                              Checkpoint Status
                            </label>
                            <select
                              value={checkpointStatusVal}
                              onChange={(e) => setCheckpointStatusVal(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-neutral-300 rounded-lg bg-white"
                            >
                              <option value="Order Received">Order Received</option>
                              <option value="Parcel Picked Up">Parcel Picked Up</option>
                              <option value="Arrived at Sorting Facility">Arrived at Sorting Facility</option>
                              <option value="In Transit">In Transit</option>
                              <option value="Out for Delivery">Out for Delivery</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Delivery Failed">Delivery Failed</option>
                              <option value="Returned to Sender">Returned to Sender</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-600 mb-0.5">
                              Location / Facility
                            </label>
                            <input
                              type="text"
                              value={checkpointLocationVal}
                              onChange={(e) => setCheckpointLocationVal(e.target.value)}
                              placeholder="e.g. Pasig Sorting Hub"
                              className="w-full px-2.5 py-1.5 text-xs border border-neutral-300 rounded-lg bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-neutral-600 mb-0.5">
                              Scan Details / Description
                            </label>
                            <input
                              type="text"
                              value={checkpointDescVal}
                              onChange={(e) => setCheckpointDescVal(e.target.value)}
                              placeholder="e.g. Dispatched to delivery station"
                              className="w-full px-2.5 py-1.5 text-xs border border-neutral-300 rounded-lg bg-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Internal Note / Customer Notification Note
                    </label>
                    <input
                      type="text"
                      value={statusNoteVal}
                      onChange={(e) => setStatusNoteVal(e.target.value)}
                      placeholder="e.g. Handed to courier rider at dispatch dock"
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    />
                  </div>

                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 bg-emerald-800 text-white font-bold rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
                    >
                      Save Status & Notify Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2.5 border border-neutral-300 rounded-xl font-semibold hover:bg-neutral-100 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Receipt</span>
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteOrderError('');
                          setDeleteTargetOrder(selectedOrderForAction);
                        }}
                        className="px-4 py-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-semibold hover:bg-rose-100 flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                        title="Permanently Delete Customer Order"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete Order</span>
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL: DELETE CUSTOMER ORDER CONFIRMATION */}
          {deleteTargetOrder && (
            <div
              className="fixed inset-0 z-70 bg-neutral-950/75 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => {
                if (!isDeletingOrder) {
                  setDeleteTargetOrder(null);
                  setDeleteOrderError('');
                }
              }}
            >
              <div
                className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-3 border-b border-neutral-200 pb-3">
                  <div className="p-2.5 rounded-2xl bg-rose-100 text-rose-700">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-neutral-900">
                      Delete Customer Order
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Permanent order removal from online database & system records
                    </p>
                  </div>
                </div>

                <div className="bg-neutral-50 rounded-2xl p-4 border border-neutral-200 text-xs space-y-2.5">
                  <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium">Order Number:</span>
                    <span className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      #{deleteTargetOrder.orderNumber}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium">Customer Name:</span>
                    <span className="font-bold text-neutral-900">{deleteTargetOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium">Customer Email:</span>
                    <span className="font-medium text-neutral-800">{deleteTargetOrder.customerEmail}</span>
                  </div>
                  {deleteTargetOrder.customerPhone && (
                    <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                      <span className="text-neutral-500 font-medium">Customer Phone:</span>
                      <span className="font-medium text-neutral-800">{deleteTargetOrder.customerPhone}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-start py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium shrink-0">Delivery Address:</span>
                    <span className="font-medium text-neutral-800 text-right pl-3">
                      {deleteTargetOrder.deliveryAddress}, {deleteTargetOrder.city}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium">Total Amount:</span>
                    <span className="font-bold text-neutral-900">
                      {settings.currency}{deleteTargetOrder.totalAmount.toLocaleString()} (
                      {deleteTargetOrder.paymentMethod === 'gcash'
                        ? 'GCash'
                        : deleteTargetOrder.paymentMethod.toUpperCase()}{' '}
                      · {formatPaymentStatusLabel(deleteTargetOrder.paymentStatus)})
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                    <span className="text-neutral-500 font-medium">Order Status:</span>
                    <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-neutral-200 text-neutral-800">
                      {deleteTargetOrder.orderStatus}
                    </span>
                  </div>

                  {deleteTargetOrder.items && deleteTargetOrder.items.length > 0 && (
                    <div className="pt-1.5 space-y-1">
                      <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider">
                        Ordered Items ({deleteTargetOrder.items.length})
                      </span>
                      <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                        {deleteTargetOrder.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between items-center text-[11px] text-neutral-700">
                            <span className="truncate pr-2">
                              {formatQuantity(it.quantity, it.unit)} × {formatProductDisplayName(it.productName, it.packageQuantity, it.packageUnit)}
                            </span>
                            <span className="font-mono text-neutral-900 shrink-0">
                              {settings.currency}{(it.price * it.quantity).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-3.5 bg-rose-50/80 rounded-2xl border border-rose-200 text-xs text-rose-900 leading-relaxed">
                  <p className="font-bold text-rose-950 mb-1">
                    Are you sure you want to permanently delete order #{deleteTargetOrder.orderNumber}?
                  </p>
                  <p className="text-rose-700 text-[11px]">
                    This operation permanently removes this order and its tracking information from Firebase Firestore and the system database. The customer's account and other orders will not be deleted.
                  </p>
                </div>

                {deleteOrderError && (
                  <div className="p-3 bg-rose-100 text-rose-800 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{deleteOrderError}</span>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isDeletingOrder}
                    onClick={() => {
                      setDeleteTargetOrder(null);
                      setDeleteOrderError('');
                    }}
                    className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 text-xs font-semibold hover:bg-neutral-50 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingOrder}
                    onClick={handleConfirmDeleteOrder}
                    className="px-5 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isDeletingOrder ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Deleting Order...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Confirm Delete Order</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: PRODUCTS MANAGEMENT */}
          {adminTab === 'products' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search product name, SKU, category..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>

                <button
                  onClick={() => {
                    const defaultPhoto = '/src/assets/images/product_citrus_dishwashing_1793867869885.jpg';
                    const defaultCategory = effectiveAdminCategories[0];
                    const initialSku = generateUniqueProductSku(
                      '',
                      '',
                      adminProducts.map((p) => p.sku)
                    );
                    setEditingProduct({
                      name: '',
                      description: '',
                      category: defaultCategory?.name || 'Uncategorized',
                      categoryId: defaultCategory?.id || '',
                      sku: initialSku,
                      price: 199,
                      stock: 50,
                      unit: 'pc',
                      packageQuantity: undefined,
                      packageUnit: 'g',
                      status: 'active',
                      isFeatured: false,
                      isBestSeller: false,
                      image: defaultPhoto,
                      mainImage: defaultPhoto,
                      images: [defaultPhoto],
                      videoUrl: '',
                    });
                    initPackageSizeFormState(undefined, 'g');
                    setStockQtyInput('50');
                    setOriginalSavedSku('');
                    setIsSkuManuallyEdited(false);
                    setSkuValidationError(null);
                    setProductMediaValidation({ hasErrors: false });
                    setIsNewProductModalOpen(true);
                  }}
                  className="px-4 py-2 bg-emerald-800 text-white text-xs font-bold rounded-xl hover:bg-emerald-900 flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Product</span>
                </button>
              </div>

              {/* Single-Line Products Table (horizontal scroll on smaller screens) */}
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1185px] table-fixed text-xs text-left border-collapse">
                    <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
                      <tr>
                        <th className="w-[250px] px-3 py-2.5 whitespace-nowrap">Product</th>
                        <th className="w-[120px] px-3 py-2.5 whitespace-nowrap">SKU</th>
                        <th className="w-[145px] px-3 py-2.5 whitespace-nowrap">Category</th>
                        <th className="w-[72px] px-3 py-2.5 text-center whitespace-nowrap">Unit</th>
                        <th className="w-[105px] px-3 py-2.5 text-right whitespace-nowrap">Price</th>
                        <th className="w-[115px] px-3 py-2.5 text-right whitespace-nowrap">Stock (QTY)</th>
                        <th className="w-[118px] px-3 py-2.5 text-center whitespace-nowrap">Status</th>
                        <th className="w-[260px] px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {filteredAdminProducts.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-neutral-400">
                            No products match your search criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredAdminProducts.map((p) => {
                          const primaryImage = getProductPrimaryImage(p);
                          const mediaSummary = normalizeProductMedia({
                            image: p.image,
                            mainImage: p.mainImage,
                            images: p.images,
                            videoUrl: p.videoUrl,
                          });
                          const isDuplicating = duplicatingProductId === p.id;
                          const openEditModal = () => {
                            setEditingProduct({
                              ...p,
                              unit: p.unit || 'pc',
                              image: mediaSummary.image,
                              mainImage: mediaSummary.mainImage,
                              images: mediaSummary.images,
                              videoUrl: mediaSummary.videoUrl,
                            });
                            initPackageSizeFormState(p.packageQuantity, p.packageUnit);
                            setStockQtyInput(String(Number(Number(p.stock ?? 0).toFixed(4))));
                            setOriginalSavedSku(p.sku || '');
                            setIsSkuManuallyEdited(true);
                            setSkuValidationError(null);
                            setProductMediaValidation({ hasErrors: false });
                            setIsNewProductModalOpen(true);
                          };
                          const rowDisplayName = formatProductDisplayName(
                            p.name,
                            p.packageQuantity,
                            p.packageUnit
                          );
                          const rowStockLabel =
                            p.stock <= 0
                              ? 'Out of Stock'
                              : formatStockPackageDisplay(
                                  p.stock,
                                  p.packageQuantity,
                                  p.packageUnit,
                                  p.unit
                                );
                          return (
                            <tr key={p.id} className="hover:bg-neutral-50/80 transition-colors">
                              <td className="px-3 py-2 align-middle">
                                <button
                                  type="button"
                                  onClick={openEditModal}
                                  title={rowDisplayName}
                                  className="w-full flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
                                >
                                  <div className="w-9 h-9 rounded-lg bg-white border border-neutral-200 p-0.5 flex items-center justify-center shrink-0">
                                    <img
                                      src={primaryImage}
                                      alt={rowDisplayName}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full max-w-full max-h-full object-contain object-center"
                                    />
                                  </div>
                                  <span className="font-bold text-neutral-900 group-hover:text-emerald-800 truncate whitespace-nowrap block min-w-0 flex-1">
                                    {rowDisplayName}
                                  </span>
                                </button>
                              </td>
                              <td
                                title={p.sku}
                                className="px-3 py-2 align-middle font-mono text-[11px] text-neutral-500 truncate whitespace-nowrap"
                              >
                                {p.sku}
                              </td>
                              <td
                                title={p.category}
                                className="px-3 py-2 align-middle text-neutral-600 font-medium truncate whitespace-nowrap"
                              >
                                {p.category}
                              </td>
                              <td className="px-3 py-2 align-middle text-center whitespace-nowrap">
                                <span className="inline-block px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-mono text-[11px] font-semibold">
                                  {p.unit || 'pc'}
                                </span>
                              </td>
                              <td className="px-3 py-2 align-middle text-right font-mono font-bold text-neutral-900 tabular-nums whitespace-nowrap">
                                {formatUnitPrice(p.price, p.unit, p.packageQuantity, p.packageUnit)}
                              </td>
                              <td className="px-3 py-2 align-middle text-right whitespace-nowrap">
                                <span
                                  title={`Available Stock QTY: ${p.stock} (${rowStockLabel})`}
                                  className={`inline-block font-mono font-bold px-2 py-0.5 rounded text-[11px] tabular-nums whitespace-nowrap ${
                                    p.stock <= 0
                                      ? 'bg-rose-100 text-rose-800'
                                      : p.stock <= 10
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-50 text-emerald-800'
                                  }`}
                                >
                                  {rowStockLabel}
                                </span>
                              </td>
                              <td className="px-3 py-2 align-middle text-center whitespace-nowrap">
                                <span
                                  className={`inline-block text-[10px] px-2 py-0.5 rounded font-bold uppercase whitespace-nowrap ${
                                    p.status === 'active'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {p.status === 'active' ? 'Active' : 'Draft / Inactive'}
                                </span>
                              </td>
                              <td className="px-3 py-2 align-middle text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={openEditModal}
                                    className="px-2 py-1 text-neutral-700 hover:text-emerald-800 hover:bg-neutral-100 border border-neutral-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0"
                                    title="Edit Product"
                                  >
                                    <Edit2 className="w-3 h-3 shrink-0" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(duplicatingProductId)}
                                    onClick={() => handleDuplicateProduct(p)}
                                    className="px-2 py-1 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                                    title="Duplicate Product"
                                  >
                                    <Copy className="w-3 h-3 shrink-0" />
                                    <span>{isDuplicating ? 'Duplicating...' : 'Duplicate Product'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProduct(p.id, p.name)}
                                    className="p-1.5 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
                                    title="Delete Product"
                                    aria-label={`Delete ${p.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* EDIT / CREATE PRODUCT MODAL */}
          {isNewProductModalOpen && editingProduct && (
            <div className="fixed inset-0 z-60 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
              <div
                className="w-full max-w-3xl max-h-[90vh] bg-white rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex justify-between items-center border-b border-neutral-200 px-6 sm:px-8 py-4 shrink-0 bg-white">
                  <h3 className="text-base font-bold text-neutral-900">
                    {editingProduct.id
                      ? editingProduct.status === 'inactive'
                        ? 'Edit Draft Product'
                        : 'Edit Product'
                      : 'Add New Product to Store'}
                  </h3>
                  <button
                    onClick={() => {
                      setIsNewProductModalOpen(false);
                      setEditingProduct(null);
                    }}
                    className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveProduct} className="overflow-y-auto px-6 sm:px-8 py-5 space-y-4 text-xs">
                  {editingProduct.id && editingProduct.status === 'inactive' && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        This product is saved as <strong>Draft / Inactive</strong> (hidden from customers, stock set to {editingProduct.stock ?? 0}). Update details and check <strong>Active on Public Store</strong> when ready to publish.
                      </span>
                    </div>
                  )}
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Product Title *</label>
                    <input
                      type="text"
                      required
                      value={editingProduct.name || ''}
                      onChange={(e) => updateEditingProductTextWithAutoSku('name', e.target.value)}
                      placeholder="e.g. Citrus Degreaser Dishwashing Liquid (500ml)"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block font-semibold text-neutral-700 mb-1">Category *</label>
                      <select
                        value={editingProduct.category || 'Uncategorized'}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          const matchedCat = effectiveAdminCategories.find(
                            (c) => c.name.trim().toLowerCase() === nextVal.trim().toLowerCase()
                          );
                          setEditingProduct({
                            ...editingProduct,
                            category: matchedCat?.name || nextVal,
                            categoryId: nextVal.toLowerCase() === 'uncategorized' ? '' : matchedCat?.id || '',
                          });
                        }}
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                      >
                        {effectiveAdminCategories.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                            {c.status === 'hidden' ? ' (Hidden)' : ''}
                          </option>
                        ))}
                        <option value="Uncategorized">Uncategorized</option>
                        {editingProduct.category &&
                          editingProduct.category.toLowerCase() !== 'uncategorized' &&
                          !effectiveAdminCategories.some(
                            (c) => c.name.trim().toLowerCase() === editingProduct.category!.trim().toLowerCase()
                          ) && (
                            <option value={editingProduct.category}>{editingProduct.category}</option>
                          )}
                      </select>
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block font-semibold text-neutral-700 mb-1">SKU *</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          value={editingProduct.sku || ''}
                          onChange={(e) => {
                            const cleaned = sanitizeSkuString(e.target.value, true);
                            setIsSkuManuallyEdited(true);
                            setEditingProduct({ ...editingProduct, sku: cleaned });
                            setSkuValidationError(
                              validateLocalSkuInput(cleaned, editingProduct.id, originalSavedSku)
                            );
                          }}
                          onBlur={async () => {
                            if (!editingProduct) return;
                            const finalized = sanitizeSkuString(editingProduct.sku || '', false);
                            setEditingProduct((prev) => (prev ? { ...prev, sku: finalized } : prev));
                            const localErr = validateLocalSkuInput(
                              finalized,
                              editingProduct.id,
                              originalSavedSku
                            );
                            if (localErr) {
                              setSkuValidationError(localErr);
                              return;
                            }
                            if (
                              !editingProduct.id ||
                              finalized.toUpperCase() !== originalSavedSku.trim().toUpperCase()
                            ) {
                              try {
                                const res = await fetch('/api/products/sku/validate', {
                                  method: 'POST',
                                  headers: {
                                    'Content-Type': 'application/json',
                                    'x-admin-id': user?.id || '',
                                    'x-admin-email': user?.email || '',
                                  },
                                  body: JSON.stringify({
                                    sku: finalized,
                                    excludeProductId: editingProduct.id || '',
                                  }),
                                });
                                const data = await res.json().catch(() => ({}));
                                if (res.ok && data.valid === false) {
                                  setSkuValidationError(
                                    data.error || 'SKU is invalid or already in use.'
                                  );
                                } else {
                                  setSkuValidationError(null);
                                }
                              } catch {
                                // Keep local validation state
                              }
                            } else {
                              setSkuValidationError(null);
                            }
                          }}
                          placeholder="BUB-DISH-LIQ"
                          className={`flex-1 min-w-0 px-3 py-2 border rounded-xl font-mono uppercase focus:ring-1 focus:outline-none ${
                            skuValidationError
                              ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40 text-rose-900'
                              : 'border-neutral-300 focus:ring-emerald-700'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={handleRegenerateSku}
                          disabled={isRegeneratingSku}
                          title="Generate a fresh unique BUB- SKU from product name and description"
                          className="px-2.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-[11px] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 shrink-0 ${isRegeneratingSku ? 'animate-spin' : ''}`}
                          />
                          <span>{isRegeneratingSku ? 'Generating...' : 'Regenerate SKU'}</span>
                        </button>
                      </div>
                      {skuValidationError ? (
                        <p className="mt-1 text-[11px] text-rose-600 font-medium">
                          {skuValidationError}
                        </p>
                      ) : (
                        <p className="mt-1 text-[10px] text-neutral-400">
                          {editingProduct.id
                            ? 'Existing SKU stays unchanged unless edited or regenerated.'
                            : 'Auto-generated from name & description (must start with BUB-).'}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block font-semibold text-neutral-700 mb-1">
                        Selling Unit *
                      </label>
                      <select
                        value={
                          SELLING_UNIT_OPTIONS.some(
                            (opt) => opt.value === (editingProduct.unit || 'pc')
                          ) || editingProduct.unit === 'mg'
                            ? editingProduct.unit || 'pc'
                            : 'other'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'other') {
                            setEditingProduct({ ...editingProduct, unit: 'gallon' });
                          } else {
                            setEditingProduct({ ...editingProduct, unit: val });
                          }
                        }}
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                      >
                        {SELLING_UNIT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="mg">Milligram (mg)</option>
                        <option value="other">Other (Custom)</option>
                      </select>
                      <p className="mt-1 text-[10px] text-neutral-400">
                        How it is sold &amp; priced (e.g. Per {formatSellingUnitLabel(editingProduct.unit)}).
                      </p>
                    </div>
                  </div>

                  {!SELLING_UNIT_OPTIONS.some(
                    (opt) => opt.value === (editingProduct.unit || 'pc')
                  ) &&
                    editingProduct.unit !== 'mg' && (
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Custom Selling Unit Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={editingProduct.unit || ''}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, unit: e.target.value })
                          }
                          placeholder="e.g. roll, tub, gallon, drum"
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl"
                        />
                      </div>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-neutral-700 mb-1">
                        Selling Price (₱ per {editingProduct.unit || 'pc'}) *
                      </label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        value={editingProduct.price ?? ''}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            price: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-neutral-700 mb-1">
                        Original Price (₱)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={editingProduct.originalPrice ?? ''}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            originalPrice: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-neutral-700 mb-1">
                        Stock Quantity (QTY) *
                      </label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="any"
                        value={stockQtyInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setStockQtyInput(raw);
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            setEditingProduct({
                              ...editingProduct,
                              stock: Math.round(parsed * 10000) / 10000,
                            });
                          }
                        }}
                        placeholder="e.g. 65 or 12.5"
                        className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                      />
                      <p className="mt-1 text-[10px] text-neutral-400">
                        Available {editingProduct.unit || 'pc'}s in stock (whole numbers &amp; decimals).
                      </p>
                    </div>
                  </div>

                  {/* PRODUCT QUANTITY / PACKAGE SIZE SECTION (SEPARATE FROM SELLING UNIT) */}
                  <div className="p-4 rounded-2xl border border-neutral-200 bg-neutral-50/80 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-neutral-900 text-xs">
                          Product Quantity / Package Size
                        </h4>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          Actual product content inside one package (e.g., 100 g, 500 mL, 1 L, 12 pcs). Separate from Selling Unit.
                        </p>
                      </div>
                      {packageQuantityInput.trim() !== '' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPackageQuantityInput('');
                            setPackageSizeError(null);
                          }}
                          className="text-[11px] font-semibold text-neutral-500 hover:text-rose-600 cursor-pointer"
                        >
                          Clear Package Size
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Product Quantity
                        </label>
                        <input
                          type="number"
                          min="0.0001"
                          step="any"
                          value={packageQuantityInput}
                          onChange={(e) => {
                            setPackageQuantityInput(e.target.value);
                            setPackageSizeError(null);
                          }}
                          placeholder="e.g. 100, 250, 500, 1, 12"
                          className={`w-full px-3 py-2 border rounded-xl font-mono bg-white focus:ring-1 focus:outline-none ${
                            packageSizeError
                              ? 'border-rose-400 focus:ring-rose-500'
                              : 'border-neutral-300 focus:ring-emerald-700'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Unit of Measurement
                        </label>
                        <select
                          value={packageUnitSelection}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPackageUnitSelection(val);
                            if (val !== 'other') {
                              setPackageCustomUnitInput('');
                            }
                            setPackageSizeError(null);
                          }}
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                        >
                          {PACKAGE_UNIT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                          <option value="other">Other (custom unit)</option>
                        </select>
                      </div>
                    </div>

                    {packageUnitSelection === 'other' && (
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">
                          Custom Measurement Unit *
                        </label>
                        <input
                          type="text"
                          value={packageCustomUnitInput}
                          onChange={(e) => {
                            setPackageCustomUnitInput(e.target.value);
                            setPackageSizeError(null);
                          }}
                          placeholder="e.g. sachet, gallon, bar, capsule"
                          className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>
                    )}

                    {packageSizeError && (
                      <p className="text-[11px] font-medium text-rose-600">{packageSizeError}</p>
                    )}

                    {(() => {
                      const previewQty = Number(packageQuantityInput.trim());
                      const previewUnit =
                        packageUnitSelection === 'other'
                          ? packageCustomUnitInput.trim()
                          : packageUnitSelection;
                      const previewPkg =
                        packageQuantityInput.trim() !== '' &&
                        Number.isFinite(previewQty) &&
                        previewQty > 0 &&
                        previewUnit
                          ? formatPackageSize(previewQty, previewUnit)
                          : '';
                      const previewDisplay = formatProductDisplayName(
                        editingProduct.name || 'Sample Product',
                        previewPkg ? previewQty : undefined,
                        previewPkg ? previewUnit : undefined
                      );
                      return (
                        <div className="pt-2 border-t border-neutral-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-600">
                          <span className="truncate max-w-full">
                            Storefront Display:{' '}
                            <strong className="text-neutral-900">{previewDisplay}</strong>
                          </span>
                          <span className="font-mono font-semibold text-emerald-800 shrink-0">
                            {formatUnitPrice(
                              editingProduct.price || 0,
                              editingProduct.unit || 'pc',
                              previewPkg ? previewQty : undefined,
                              previewPkg ? previewUnit : undefined
                            )}{' '}
                            · Sold per{' '}
                            {formatSellingUnitLabel(
                              editingProduct.unit || 'pc',
                              previewPkg ? previewQty : undefined,
                              previewPkg ? previewUnit : undefined
                            )}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  <AdminProductMediaSection
                    images={
                      editingProduct.images && editingProduct.images.length > 0
                        ? editingProduct.images
                        : editingProduct.image
                        ? [editingProduct.image]
                        : []
                    }
                    mainImage={editingProduct.mainImage || editingProduct.image || ''}
                    videoUrl={editingProduct.videoUrl || ''}
                    adminEmail={user?.email}
                    onChangeMedia={(next) =>
                      setEditingProduct((prev) =>
                        prev
                          ? {
                              ...prev,
                              images: next.images,
                              mainImage: next.mainImage,
                              image: next.image,
                              videoUrl: next.videoUrl,
                            }
                          : prev
                      )
                    }
                    onValidationChange={setProductMediaValidation}
                    onNotify={(msg, type = 'info') => showToast(msg, type)}
                  />

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block font-semibold text-neutral-700">Product Description & Sections</label>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const cur = editingProduct.description || '';
                            const added = cur ? `${cur}\n\n### Key Features:\n- High efficiency cleaning\n- Safe and eco-friendly formula\n- Long-lasting freshness` : `### Product Overview\nProfessional-grade formula designed for superior cleaning performance.\n\n### Key Features:\n- High efficiency cutting through grease and grime\n- Safe on hands and skin-friendly formula\n- Long-lasting freshness and pleasant scent\n\n### How to Use:\n1. Apply a small amount to sponge or directly onto surfaces.\n2. Scrub gently to remove stubborn stains and grease.\n3. Rinse thoroughly with clean water.\n\n### Important Notes:\n- Store in a cool, dry place away from direct sunlight.\n- Keep out of reach of children.`;
                            updateEditingProductTextWithAutoSku('description', added);
                          }}
                          className="px-2 py-1 rounded bg-[#0B4F47]/10 hover:bg-[#0B4F47]/20 text-[#0B4F47] font-bold cursor-pointer"
                        >
                          + Insert Professional Template
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cur = editingProduct.description || '';
                            updateEditingProductTextWithAutoSku('description', cur + (cur ? '\n' : '') + '- ');
                          }}
                          className="px-2 py-1 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold cursor-pointer"
                        >
                          + Bullet
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cur = editingProduct.description || '';
                            updateEditingProductTextWithAutoSku('description', cur + (cur ? '\n' : '') + '### Section Name:');
                          }}
                          className="px-2 py-1 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-semibold cursor-pointer"
                        >
                          + Heading
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={6}
                      value={editingProduct.description || ''}
                      onChange={(e) => updateEditingProductTextWithAutoSku('description', e.target.value)}
                      placeholder="Enter professional product description with headings, bullet points, and usage instructions..."
                      className="w-full px-3.5 py-2.5 border border-neutral-300 rounded-xl leading-relaxed text-xs font-sans"
                    />
                    <p className="text-[11px] text-neutral-400 mt-1">
                      Use <code className="bg-neutral-100 px-1 py-0.5 rounded">### Heading</code> for sections and <code className="bg-neutral-100 px-1 py-0.5 rounded">- Bullet</code> for bullet lists.
                    </p>
                  </div>

                  {/* Toggles */}
                  <div className="pt-2 flex flex-wrap gap-4 text-xs font-semibold text-neutral-700">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingProduct.status === 'active'}
                        onChange={(e) => setEditingProduct({ ...editingProduct, status: e.target.checked ? 'active' : 'inactive' })}
                        className="rounded text-emerald-700"
                      />
                      <span>Active on Public Store (Uncheck for Draft / Inactive)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!editingProduct.isFeatured}
                        onChange={(e) => setEditingProduct({ ...editingProduct, isFeatured: e.target.checked })}
                        className="rounded text-emerald-700"
                      />
                      <span>Featured Product</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!editingProduct.isBestSeller}
                        onChange={(e) => setEditingProduct({ ...editingProduct, isBestSeller: e.target.checked })}
                        className="rounded text-emerald-700"
                      />
                      <span>Best Seller Tag</span>
                    </label>
                  </div>

                  <div className="pt-4 border-t border-neutral-100 flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsNewProductModalOpen(false);
                        setEditingProduct(null);
                      }}
                      className="px-4 py-2 border border-neutral-300 rounded-xl font-semibold hover:bg-neutral-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-6 py-2 bg-emerald-800 text-white font-bold rounded-xl hover:bg-emerald-900 transition-colors shadow-sm"
                    >
                      Save Product
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB: INVENTORY MANAGEMENT */}
          {adminTab === 'inventory' && (
            <div className="space-y-6">
              {/* Low Stock Warning Banner */}
              {adminProducts.filter((p) => p.stock <= 10).length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 text-xs text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-bold">Inventory Low-Stock Alerts</h4>
                    <p className="mt-0.5">
                      The following items have 10 or fewer units remaining in warehouse storage:
                    </p>
                    <ul className="mt-1 list-disc list-inside space-y-0.5 font-medium">
                      {adminProducts
                        .filter((p) => p.stock <= 10)
                        .map((p) => (
                          <li key={p.id}>
                            <strong>{formatProductDisplayName(p.name, p.packageQuantity, p.packageUnit)}</strong> ({p.sku}):{' '}
                            <span className="font-mono font-bold text-amber-800">
                              {p.stock <= 0
                                ? 'Out of Stock'
                                : formatStockPackageDisplay(p.stock, p.packageQuantity, p.packageUnit, p.unit)}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Stock Levels & Quick Adjustment */}
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="p-4 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Warehouse Real-Time Stock Count
                  </h3>
                  <span className="text-xs text-neutral-500">
                    Auto-deducted on order &amp; auto-restored on cancellation
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
                      <tr>
                        <th className="p-3.5">Product Name</th>
                        <th className="p-3.5">SKU</th>
                        <th className="p-3.5">Stock Quantity (QTY)</th>
                        <th className="p-3.5">Status</th>
                        <th className="p-3.5 text-right">Quick Stock Adjustment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {adminProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-neutral-50/80 transition-colors">
                          <td className="p-3.5 font-bold text-neutral-900">
                            {formatProductDisplayName(p.name, p.packageQuantity, p.packageUnit)}
                          </td>
                          <td className="p-3.5 font-mono text-[11px] text-neutral-500">{p.sku}</td>
                          <td className="p-3.5">
                            <span
                              className={`font-mono font-black text-sm tabular-nums ${
                                p.stock <= 0 ? 'text-rose-600' : p.stock <= 10 ? 'text-amber-600' : 'text-emerald-800'
                              }`}
                            >
                              {p.stock <= 0
                                ? 'Out of Stock'
                                : formatStockPackageDisplay(p.stock, p.packageQuantity, p.packageUnit, p.unit)}
                            </span>
                          </td>
                          <td className="p-3.5">
                            {p.stock <= 0 ? (
                              <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded">
                                Out of Stock
                              </span>
                            ) : p.stock <= 10 ? (
                              <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                                Low Stock
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                                Sufficient
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => {
                                setAdjustModalProduct(p);
                                setAdjustQtyInput('20');
                                setAdjustReasonVal('Warehouse delivery replenishment');
                              }}
                              className="px-3 py-1.5 bg-neutral-900 text-white rounded-lg text-xs font-semibold hover:bg-neutral-800 transition-colors cursor-pointer"
                            >
                              Adjust Stock
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Movement Ledger */}
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="p-4 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Stock Movement Audit Trail
                  </h3>
                  <span className="text-xs text-neutral-500">
                    Ledger of stock-ins, order deductions, and restorations
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-neutral-50 text-neutral-500 font-semibold border-b border-neutral-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">Product</th>
                        <th className="p-3">Change</th>
                        <th className="p-3">Balance</th>
                        <th className="p-3">Reason / Context</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {inventoryLedger.map((inv) => (
                        <tr key={inv.id} className="hover:bg-neutral-50">
                          <td className="p-3 text-[11px] text-neutral-500 whitespace-nowrap">
                            {new Date(inv.timestamp).toLocaleString()}
                          </td>
                          <td className="p-3 font-semibold text-neutral-900 line-clamp-1">
                            {inv.productName}
                          </td>
                          <td className="p-3 font-mono font-bold tabular-nums">
                            <span className={inv.quantityChange > 0 ? 'text-emerald-700' : 'text-rose-700'}>
                              {inv.quantityChange > 0 ? `+${inv.quantityChange}` : inv.quantityChange}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-neutral-600 tabular-nums">
                            {inv.stockBefore} → {inv.stockAfter}
                          </td>
                          <td className="p-3 text-neutral-600">{inv.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ADJUST STOCK POPUP MODAL */}
          {adjustModalProduct && (
            <div className="fixed inset-0 z-60 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div
                className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden p-6 space-y-4 animate-in fade-in zoom-in-95"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex justify-between items-center border-b border-neutral-200 pb-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-neutral-500">Inventory Adjustment</span>
                    <h3 className="text-sm font-bold text-neutral-900">{adjustModalProduct.name}</h3>
                  </div>
                  <button onClick={() => setAdjustModalProduct(null)} className="p-1 text-neutral-400">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-3 bg-neutral-50 rounded-xl text-xs flex justify-between items-center font-mono">
                  <span>Current Stock (QTY):</span>
                  <span className="font-bold text-sm text-neutral-900">
                    {adjustModalProduct.stock <= 0
                      ? 'Out of Stock'
                      : formatStockPackageDisplay(
                          adjustModalProduct.stock,
                          adjustModalProduct.packageQuantity,
                          adjustModalProduct.packageUnit,
                          adjustModalProduct.unit
                        )}
                  </span>
                </div>

                <form onSubmit={handleInventoryAdjustSubmit} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Adjustment Quantity (+ to add, - to subtract, supports decimals)
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={adjustQtyInput}
                      onChange={(e) => setAdjustQtyInput(e.target.value)}
                      placeholder="+25, +2.5, or -5"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl font-mono text-sm"
                    />
                    {(() => {
                      const delta = Number(adjustQtyInput);
                      const validDelta = Number.isFinite(delta) ? delta : 0;
                      const previewStock = Math.max(
                        0,
                        Math.round((adjustModalProduct.stock + validDelta) * 10000) / 10000
                      );
                      return (
                        <p className="text-[11px] text-neutral-500 mt-1">
                          New stock will be:{' '}
                          <strong className="font-mono">
                            {previewStock <= 0
                              ? 'Out of Stock (0)'
                              : formatStockPackageDisplay(
                                  previewStock,
                                  adjustModalProduct.packageQuantity,
                                  adjustModalProduct.packageUnit,
                                  adjustModalProduct.unit
                                )}
                          </strong>
                        </p>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">
                      Reason / Reference Note *
                    </label>
                    <input
                      type="text"
                      required
                      value={adjustReasonVal}
                      onChange={(e) => setAdjustReasonVal(e.target.value)}
                      placeholder="e.g. Received new pallet from plant"
                      className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl"
                    />
                  </div>

                  <div className="pt-2 flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setAdjustModalProduct(null)}
                      className="px-4 py-2 border border-neutral-300 rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-emerald-800 text-white font-bold rounded-xl hover:bg-emerald-900"
                    >
                      Confirm Stock Change
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB: CUSTOMERS MANAGEMENT */}
          {adminTab === 'customers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search registered customers by name, email, or phone..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="text-neutral-500 font-medium">
                    Total: <strong className="text-neutral-900">{customers.length}</strong> customers
                  </span>
                  <button
                    onClick={async () => {
                      try {
                        const custRes = await fetch('/api/customers');
                        if (custRes.ok) {
                          setCustomers(await custRes.json());
                          showToast('Customer directory refreshed.', 'info');
                        }
                      } catch {}
                    }}
                    className="p-2 rounded-xl border border-neutral-200 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 transition-colors cursor-pointer"
                    title="Refresh customers list"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="border border-neutral-200 rounded-2xl overflow-x-auto bg-white shadow-xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
                    <tr>
                      <th className="p-3.5">Customer Name</th>
                      <th className="p-3.5">Email</th>
                      <th className="p-3.5">Contact Phone</th>
                      <th className="p-3.5">Default Delivery Address</th>
                      <th className="p-3.5">Registered</th>
                      <th className="p-3.5">Payment Permissions</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Account Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredCustomers.map((c) => {
                      const codActive = c.codEnabled === true;
                      const customAllowedCount = Array.isArray(c.allowedPaymentMethodIds)
                        ? c.allowedPaymentMethodIds.length
                        : 0;
                      const blockedCount = Array.isArray(c.blockedPaymentMethodIds)
                        ? c.blockedPaymentMethodIds.length
                        : 0;
                      return (
                      <tr key={c.id} className="hover:bg-neutral-50/80 transition-colors">
                        <td className="p-3.5 font-bold text-neutral-900">{c.name}</td>
                        <td className="p-3.5 text-neutral-600 font-mono text-[11px]">{c.email}</td>
                        <td className="p-3.5 font-mono">{c.phone || '—'}</td>
                        <td className="p-3.5 text-neutral-600 max-w-xs truncate">
                          {c.address ? `${c.address}, ${c.city}` : 'No address saved yet'}
                        </td>
                        <td className="p-3.5 text-[11px] text-neutral-500 whitespace-nowrap">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded font-bold border ${
                                codActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                              }`}
                            >
                              <Banknote className="w-3 h-3 shrink-0" />
                              <span>{codActive ? 'COD Enabled' : 'COD Disabled'}</span>
                            </span>
                            {customAllowedCount > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                                +{customAllowedCount} Custom
                              </span>
                            )}
                            {blockedCount > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                {blockedCount} Restricted
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                              c.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCustomerPermissionsModal(c)}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                              title="Manage Cash on Delivery and payment method permissions"
                            >
                              <Wallet className="w-3.5 h-3.5 shrink-0" />
                              <span>Payment Permissions</span>
                            </button>
                            <button
                              onClick={() => handleToggleCustomerStatus(c.id, c.status)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                c.status === 'active'
                                  ? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              }`}
                            >
                              {c.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            {isSuperAdmin && (
                              <button
                                onClick={() => {
                                  setDeleteUserError('');
                                  setDeleteTargetUser({
                                    id: c.id,
                                    name: c.name,
                                    email: c.email,
                                    accountType: 'Customer',
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 hover:text-rose-800 border border-rose-200 transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                                title="Permanently Delete Customer Account"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Delete Account</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: DISCOUNTS & PROMOTIONS */}
          {adminTab === 'discounts' && (
            <div className="space-y-6">
              {/* Create Promo Code */}
              <div className="p-5 bg-white border border-neutral-200 rounded-2xl space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Create Promotional Discount Code
                </h3>
                <form onSubmit={handleCreateDiscount} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end">
                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Code</label>
                    <input
                      type="text"
                      required
                      value={newPromoCode}
                      onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                      placeholder="e.g. SUMMER20"
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Discount Type</label>
                    <select
                      value={newPromoType}
                      onChange={(e) => setNewPromoType(e.target.value as any)}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white"
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed Amount (₱)</option>
                      <option value="free_shipping">Free Shipping</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Value (% or ₱)</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={newPromoValue}
                      onChange={(e) => setNewPromoValue(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-700 mb-1">Min Order (₱)</label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={newPromoMin}
                      onChange={(e) => setNewPromoMin(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-neutral-300 rounded-xl font-mono"
                    />
                  </div>

                  <button
                    type="submit"
                    className="py-2.5 px-4 bg-emerald-800 text-white font-bold rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
                  >
                    Add Code
                  </button>
                </form>
              </div>

              {/* Active Codes List */}
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
                    <tr>
                      <th className="p-3.5">Promo Code</th>
                      <th className="p-3.5">Discount Benefit</th>
                      <th className="p-3.5">Min Order Requirement</th>
                      <th className="p-3.5">Redemption Count</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5 text-right">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {discounts.map((d) => (
                      <tr key={d.id} className="hover:bg-neutral-50/80">
                        <td className="p-3.5 font-mono font-bold text-neutral-900 text-sm">
                          {d.code}
                        </td>
                        <td className="p-3.5 font-semibold text-emerald-800">
                          {d.type === 'percentage'
                            ? `${d.value}% Off Cart`
                            : d.type === 'fixed'
                            ? `₱${d.value} Off`
                            : 'Free Delivery Waiver'}
                        </td>
                        <td className="p-3.5 font-mono">₱{d.minOrder.toLocaleString()}</td>
                        <td className="p-3.5 font-mono text-neutral-600 tabular-nums">
                          {d.usedCount} times used
                        </td>
                        <td className="p-3.5">
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                            Active
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => handleDeleteDiscount(d.id)}
                            className="p-1.5 text-neutral-400 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: STORE SETTINGS */}
          {adminTab === 'settings' && (
            <AdminStorefrontSettingsPanel
              settingsForm={settingsForm}
              setSettingsForm={setSettingsForm}
              onSubmit={handleSaveSettings}
              onPersistPaymentMethods={handlePersistPaymentMethods}
              onPersistProductAvailability={handlePersistProductAvailability}
              isSaving={isSavingSettings}
              isSuperAdmin={isSuperAdmin}
              adminId={user?.id}
              adminEmail={user?.email}
              categories={effectiveAdminCategories}
              adminProducts={adminProducts}
              onCategoriesUpdated={async () => {
                await loadAllAdminData();
                await refreshStoreData();
              }}
              showToast={showToast}
            />
          )}

          {/* TAB: AUDIT LOGS */}
          {adminTab === 'audit' && (
            <div className="space-y-4">
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="p-4 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Administrator Security Audit Log
                  </h3>
                  <span className="text-xs text-neutral-500">
                    Chronological audit of sensitive admin operations
                  </span>
                </div>

                <div className="max-h-[500px] overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-neutral-50 text-neutral-500 font-semibold border-b border-neutral-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">Admin</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-neutral-50">
                          <td className="p-3 text-[11px] text-neutral-500 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="p-3 font-semibold text-neutral-900">{log.adminEmail}</td>
                          <td className="p-3 font-mono font-bold text-emerald-800 text-[11px]">
                            {log.action}
                          </td>
                          <td className="p-3 text-neutral-600">{log.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: TRANSACTIONAL EMAILS */}
          {adminTab === 'emails' && (
            <div className="space-y-4">
              <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="p-4 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                    Automated Transactional Emails Dispatched
                  </h3>
                  <span className="text-xs text-neutral-500">
                    Customer registration, order confirmations, receipts & status notifications
                  </span>
                </div>

                <div className="max-h-[500px] overflow-y-auto divide-y divide-neutral-100">
                  {emailLogs.map((em) => (
                    <div key={em.id} className="p-4 hover:bg-neutral-50/80 transition-colors space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-neutral-900">{em.subject}</span>
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded">
                            {em.type}
                          </span>
                        </div>
                        <span className="text-[11px] text-neutral-500">
                          {new Date(em.sentAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="text-neutral-500 text-[11px]">
                        Recipient: <strong>{em.recipientName}</strong> &lt;{em.to}&gt;
                        {em.orderNumber && ` · Order: #${em.orderNumber}`}
                      </div>

                      <div
                        className="mt-2 p-3 bg-neutral-50 border border-neutral-200 rounded-xl prose-xs text-neutral-700 max-w-none"
                        dangerouslySetInnerHTML={{ __html: em.bodyHtml }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: MANAGE ADMINISTRATOR ACCOUNTS */}
          {adminTab === 'admin_accounts' && (
            <div className="space-y-6">
              {/* Header Banner */}
              <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                      <Shield className="w-4 h-4" />
                    </span>
                    <h3 className="text-base font-bold text-neutral-900">Manage Administrator Accounts</h3>
                    <span className="text-[11px] px-2 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {administrators.filter((a) => a.accountStatus === 'active').length} Active
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500">
                    Create new administrators, configure role privileges, and manage security credentials with Firebase Authentication and Firestore.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    onClick={() => {
                      loadAdministrators();
                      showToast('Administrator directory refreshed.', 'info');
                    }}
                    className="p-2.5 rounded-xl border border-neutral-200 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-50 transition-colors cursor-pointer"
                    title="Refresh administrator list"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setCreateAdminError('');
                      setIsCreateAdminModalOpen(true);
                    }}
                    className="py-2.5 px-4 bg-emerald-800 text-white rounded-xl text-xs font-bold hover:bg-emerald-900 transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create New Administrator</span>
                  </button>
                </div>
              </div>

              {/* Sub-navigation Pills */}
              <div className="flex items-center gap-2 border-b border-neutral-200 pb-3 text-xs font-semibold overflow-x-auto">
                <button
                  onClick={() => setAdminAccountsSubView('directory')}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    adminAccountsSubView === 'directory'
                      ? 'bg-neutral-900 text-white'
                      : 'text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Administrator Directory ({administrators.length})</span>
                </button>
                {isSuperAdmin && (
                  <button
                    onClick={() => {
                      setAdminAccountsSubView('all_users');
                      loadAllUsersList();
                    }}
                    className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                      adminAccountsSubView === 'all_users'
                        ? 'bg-neutral-900 text-white'
                        : 'text-neutral-600 hover:bg-neutral-100'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5 text-purple-400" />
                    <span>All Registered Users ({displayAllUsers.length})</span>
                  </button>
                )}
                <button
                  onClick={() => setAdminAccountsSubView('my_security')}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    adminAccountsSubView === 'my_security'
                      ? 'bg-neutral-900 text-white'
                      : 'text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>My Account Security (Email & Password)</span>
                </button>
                <button
                  onClick={() => setAdminAccountsSubView('activity')}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    adminAccountsSubView === 'activity'
                      ? 'bg-neutral-900 text-white'
                      : 'text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Administrator Activity Logs</span>
                </button>
              </div>

              {/* SUBVIEW 1: DIRECTORY */}
              {adminAccountsSubView === 'directory' && (
                <div className="space-y-4">
                  {/* Search and Filters */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="relative w-full sm:w-80">
                      <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        placeholder="Search by name, email, or role..."
                        value={adminSearch}
                        onChange={(e) => setAdminSearch(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                      />
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto text-xs">
                      <span className="text-neutral-500 font-medium">Filter Role:</span>
                      <select
                        value={adminFilterRole}
                        onChange={(e: any) => setAdminFilterRole(e.target.value)}
                        className="px-3 py-1.5 border border-neutral-300 rounded-lg bg-white text-xs focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                      >
                        <option value="all">All Roles</option>
                        <option value="super_admin">Super Administrators</option>
                        <option value="admin">Operations Admins</option>
                      </select>
                    </div>
                  </div>

                  {/* Administrators List Table */}
                  <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                            <th className="py-3 px-4">Administrator</th>
                            <th className="py-3 px-4">Login Email</th>
                            <th className="py-3 px-4">Role Privileges</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">Created Date</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {administrators
                            .filter((adm) => {
                              const matchSearch =
                                !adminSearch ||
                                adm.fullName.toLowerCase().includes(adminSearch.toLowerCase()) ||
                                adm.email.toLowerCase().includes(adminSearch.toLowerCase());
                              const matchRole =
                                adminFilterRole === 'all' || adm.adminRole === adminFilterRole;
                              return matchSearch && matchRole;
                            })
                            .map((adm) => {
                              const isCurrentUser = adm.adminUid === user?.id;
                              const isTargetSuperAdmin =
                                adm.adminRole === 'super_admin' ||
                                adm.email.toLowerCase() === 'janliwmar@gmail.com' ||
                                adm.email.toLowerCase() === 'admin@luminaclean.com';
                              const canManageThisAdmin = isSuperAdmin || !isTargetSuperAdmin;

                              return (
                                <tr key={adm.adminUid} className="hover:bg-neutral-50/70 transition-colors">
                                  <td className="py-3.5 px-4">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-8 h-8 rounded-full bg-emerald-800 text-white font-bold flex items-center justify-center text-xs shrink-0">
                                        {adm.fullName.charAt(0).toUpperCase()}
                                      </div>
                                      <div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-bold text-neutral-900">{adm.fullName}</span>
                                          {isCurrentUser && (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-900 text-white">
                                              You
                                            </span>
                                          )}
                                        </div>
                                        {adm.phone && (
                                          <p className="text-[11px] text-neutral-500">{adm.phone}</p>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4 font-mono text-[11px] text-neutral-700">
                                    {adm.email}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    {adm.adminRole === 'super_admin' ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                                        <Shield className="w-3 h-3 text-purple-600" />
                                        Super Administrator
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                                        <UserCheck className="w-3 h-3 text-blue-600" />
                                        Operations Admin
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    {adm.accountStatus === 'active' ? (
                                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                        Active
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 text-neutral-500 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-neutral-400" />
                                        Deactivated
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4 text-neutral-500 text-[11px]">
                                    {new Date(adm.createdAt).toLocaleDateString()}
                                  </td>

                                  <td className="py-3.5 px-4 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      {canManageThisAdmin ? (
                                        <button
                                          onClick={() => {
                                            setEditingAdmin(adm);
                                            setEditAdminName(adm.fullName);
                                            setEditAdminRole(adm.adminRole || 'admin');
                                            setEditAdminPhone(adm.phone || '');
                                            setEditAdminError('');
                                          }}
                                          className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer"
                                          title="Edit details"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <button
                                          disabled
                                          className="p-1.5 rounded-lg text-neutral-300 cursor-not-allowed opacity-30"
                                          title="Restricted: Operations Admins cannot edit Super Administrator details"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}

                                      {canManageThisAdmin ? (
                                        <button
                                          onClick={() => {
                                            setResetPassAdmin(adm);
                                            setAdminResetNewPass('');
                                            setConfirmAdminResetNewPass('');
                                            setResetAdminPassError('');
                                          }}
                                          className="p-1.5 rounded-lg text-neutral-500 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                                          title="Reset Password"
                                        >
                                          <Key className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <button
                                          disabled
                                          className="p-1.5 rounded-lg text-neutral-300 cursor-not-allowed opacity-30"
                                          title="Restricted: Operations Admins cannot reset Super Administrator passwords"
                                        >
                                          <Key className="w-3.5 h-3.5" />
                                        </button>
                                      )}

                                      {canManageThisAdmin ? (
                                        <button
                                          onClick={() => setStatusConfirmAdmin(adm)}
                                          disabled={
                                            adm.accountStatus === 'active' &&
                                            (isCurrentUser ||
                                              (isTargetSuperAdmin &&
                                                administrators.filter(
                                                  (a) =>
                                                    a.accountStatus === 'active' &&
                                                    (a.adminRole === 'super_admin' ||
                                                      a.email.toLowerCase() === 'janliwmar@gmail.com' ||
                                                      a.email.toLowerCase() === 'admin@luminaclean.com')
                                                ).length <= 1))
                                          }
                                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                            adm.accountStatus === 'active'
                                              ? 'text-rose-700 hover:bg-rose-50'
                                              : 'text-emerald-700 hover:bg-emerald-50'
                                          }`}
                                          title={
                                            isCurrentUser
                                              ? 'You cannot deactivate your own account'
                                              : adm.accountStatus === 'active'
                                              ? 'Deactivate Administrator'
                                              : 'Activate Administrator'
                                          }
                                        >
                                          {adm.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                                        </button>
                                      ) : (
                                        <button
                                          disabled
                                          className="px-2 py-1 rounded-lg text-[11px] font-semibold text-neutral-300 bg-neutral-50 border border-neutral-200 cursor-not-allowed opacity-40"
                                          title="Restricted: Operations Admins cannot deactivate Super Administrator accounts"
                                        >
                                          Deactivate
                                        </button>
                                      )}

                                      {isSuperAdmin && (
                                        <button
                                          onClick={() => {
                                            setDeleteUserError('');
                                            setDeleteTargetUser({
                                              id: adm.adminUid,
                                              name: adm.fullName,
                                              email: adm.email,
                                              accountType:
                                                adm.adminRole === 'super_admin'
                                                  ? 'Super Administrator'
                                                  : 'Administrator',
                                            });
                                          }}
                                          disabled={isCurrentUser}
                                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                            isCurrentUser
                                              ? 'text-neutral-300 cursor-not-allowed opacity-40'
                                              : 'text-rose-600 hover:text-rose-800 hover:bg-rose-50'
                                          }`}
                                          title={
                                            isCurrentUser
                                              ? 'You cannot delete your own active account'
                                              : 'Permanently Delete Administrator Account'
                                          }
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SUBVIEW: ALL REGISTERED USERS (SUPER ADMINISTRATOR) */}
              {adminAccountsSubView === 'all_users' && isSuperAdmin && (
                <div className="space-y-4">
                  {/* Search and Filters */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="relative w-full sm:w-80">
                      <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        placeholder="Search users by name or email..."
                        value={allUsersSearch}
                        onChange={(e) => setAllUsersSearch(e.target.value)}
                        className="w-full pl-9 pr-3.5 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                      />
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto text-xs">
                      <span className="text-neutral-500 font-medium">Account Type:</span>
                      <select
                        value={allUsersTypeFilter}
                        onChange={(e: any) => setAllUsersTypeFilter(e.target.value)}
                        className="px-3 py-1.5 border border-neutral-300 rounded-lg bg-white text-xs focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                      >
                        <option value="all">All Account Types</option>
                        <option value="Super Administrator">Super Administrators</option>
                        <option value="Administrator">Operations Administrators</option>
                        <option value="Customer">Customers</option>
                      </select>
                    </div>
                  </div>

                  {/* Users Table */}
                  <div className="border border-neutral-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 font-semibold uppercase tracking-wider text-[11px]">
                            <th className="py-3 px-4">User</th>
                            <th className="py-3 px-4">Email Address</th>
                            <th className="py-3 px-4">Account Type</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">Registered Date</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100">
                          {displayAllUsers
                            .filter((u) => {
                              const matchSearch =
                                !allUsersSearch ||
                                u.name?.toLowerCase().includes(allUsersSearch.toLowerCase()) ||
                                u.email?.toLowerCase().includes(allUsersSearch.toLowerCase());
                              const matchType =
                                allUsersTypeFilter === 'all' || u.accountType === allUsersTypeFilter;
                              return matchSearch && matchType;
                            })
                            .map((u) => {
                              const isCurrentUser = Boolean(
                                u.id === user?.id ||
                                  (user?.email && u.email?.toLowerCase() === user.email.toLowerCase())
                              );
                              return (
                                <tr key={u.id} className="hover:bg-neutral-50/70 transition-colors">
                                  <td className="py-3.5 px-4">
                                    <div className="flex items-center gap-2.5">
                                      <div
                                        className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-xs shrink-0 ${
                                          u.accountType === 'Super Administrator'
                                            ? 'bg-purple-800 text-white'
                                            : u.accountType === 'Administrator'
                                            ? 'bg-blue-700 text-white'
                                            : 'bg-emerald-800 text-white'
                                        }`}
                                      >
                                        {(u.name || u.email || 'U').charAt(0).toUpperCase()}
                                      </div>
                                      <div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-bold text-neutral-900">{u.name || 'Unnamed'}</span>
                                          {isCurrentUser && (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-neutral-900 text-white">
                                              You
                                            </span>
                                          )}
                                        </div>
                                        {u.phone && (
                                          <p className="text-[11px] text-neutral-500">{u.phone}</p>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4 font-mono text-[11px] text-neutral-700">
                                    {u.email}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    {u.accountType === 'Super Administrator' ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                                        <Shield className="w-3 h-3 text-purple-600" />
                                        Super Administrator
                                      </span>
                                    ) : u.accountType === 'Administrator' ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                                        <UserCheck className="w-3 h-3 text-blue-600" />
                                        Operations Admin
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                        <Users className="w-3 h-3 text-emerald-600" />
                                        Customer
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    {u.status === 'active' ? (
                                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                        Active
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 text-neutral-500 font-semibold">
                                        <span className="w-2 h-2 rounded-full bg-neutral-400" />
                                        Deactivated
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4 text-neutral-500 text-[11px]">
                                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                                  </td>

                                  <td className="py-3.5 px-4 text-right">
                                    {(!isSuperAdmin && (u.accountType === 'Super Administrator' || (u.email && (u.email.toLowerCase() === 'janliwmar@gmail.com' || u.email.toLowerCase() === 'admin@luminaclean.com')))) ? (
                                      <button
                                        disabled
                                        className="px-3 py-1.5 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 bg-neutral-100 text-neutral-400 cursor-not-allowed opacity-40 border border-neutral-200"
                                        title="Restricted: Operations Admins cannot delete Super Administrator accounts"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Delete Account</span>
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => {
                                          setDeleteUserError('');
                                          setDeleteTargetUser({
                                            id: u.id,
                                            name: u.name,
                                            email: u.email,
                                            accountType: u.accountType,
                                          });
                                        }}
                                        disabled={isCurrentUser}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                                          isCurrentUser
                                            ? 'bg-neutral-100 text-neutral-400 cursor-not-allowed opacity-50'
                                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-900 border border-rose-200'
                                        }`}
                                        title={
                                          isCurrentUser
                                            ? 'You cannot delete your own active account'
                                            : 'Permanently Delete User Account'
                                        }
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Delete Account</span>
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SUBVIEW 2: MY SECURITY (CHANGE EMAIL & PASSWORD) */}
              {adminAccountsSubView === 'my_security' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Card 1: Change Administrator Email */}
                  <div className="p-6 bg-white rounded-2xl border border-neutral-200 shadow-xs space-y-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-emerald-800" />
                        <h4 className="text-sm font-bold text-neutral-900">Change Administrator Email</h4>
                      </div>
                      <p className="text-xs text-neutral-500">
                        Current login email: <span className="font-mono font-bold text-neutral-800">{user?.email}</span>
                      </p>
                    </div>

                    {myEmailError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{myEmailError}</span>
                      </div>
                    )}
                    {myEmailSuccess && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>{myEmailSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleUpdateMyEmail} className="space-y-3.5 text-xs">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">New Email Address *</label>
                        <input
                          type="email"
                          required
                          value={myNewEmail}
                          onChange={(e) => setMyNewEmail(e.target.value)}
                          placeholder="e.g. administrator@bubblesclean.com"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Confirm New Email *</label>
                        <input
                          type="email"
                          required
                          value={confirmMyNewEmail}
                          onChange={(e) => setConfirmMyNewEmail(e.target.value)}
                          placeholder="Re-enter your new email address"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Current Password (Reauthentication) *</label>
                        <input
                          type="password"
                          required
                          value={myEmailCurrentPassword}
                          onChange={(e) => setMyEmailCurrentPassword(e.target.value)}
                          placeholder="Enter current password for verification"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isUpdatingMyEmail}
                        className="py-2.5 px-5 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors cursor-pointer"
                      >
                        {isUpdatingMyEmail ? 'Updating Email...' : 'Update Administrator Email'}
                      </button>
                    </form>
                  </div>

                  {/* Card 2: Change Administrator Password */}
                  <div className="p-6 bg-white rounded-2xl border border-neutral-200 shadow-xs space-y-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4 text-emerald-800" />
                        <h4 className="text-sm font-bold text-neutral-900">Change Administrator Password</h4>
                      </div>
                      <p className="text-xs text-neutral-500">
                        Update your password credentials. Passwords are never stored in plaintext.
                      </p>
                    </div>

                    {myPasswordError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{myPasswordError}</span>
                      </div>
                    )}
                    {myPasswordSuccess && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>{myPasswordSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleUpdateMyPassword} className="space-y-3.5 text-xs">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Current Password *</label>
                        <input
                          type="password"
                          required
                          value={myCurrentPassword}
                          onChange={(e) => setMyCurrentPassword(e.target.value)}
                          placeholder="Enter your current password"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">New Password (Min. 6 characters) *</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={myNewPassword}
                          onChange={(e) => setMyNewPassword(e.target.value)}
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
                          value={confirmMyNewPassword}
                          onChange={(e) => setConfirmMyNewPassword(e.target.value)}
                          placeholder="Confirm new password"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isUpdatingMyPassword}
                        className="py-2.5 px-5 bg-emerald-900 text-white font-bold text-xs rounded-xl hover:bg-emerald-950 transition-colors cursor-pointer"
                      >
                        {isUpdatingMyPassword ? 'Updating Password...' : 'Update Password'}
                      </button>
                    </form>
                  </div>

                  {/* Card 3: Administrator Profile Info */}
                  <div className="p-6 bg-white rounded-2xl border border-neutral-200 shadow-xs space-y-4 md:col-span-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-emerald-800" />
                        <h4 className="text-sm font-bold text-neutral-900">Administrator Profile Information</h4>
                      </div>
                      <p className="text-xs text-neutral-500">
                        Manage your display identity and contact telephone.
                      </p>
                    </div>

                    {myProfileError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{myProfileError}</span>
                      </div>
                    )}
                    {myProfileSuccess && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>{myProfileSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleUpdateMyProfile} className="space-y-3.5 text-xs max-w-lg">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Administrator Full Name</label>
                        <input
                          type="text"
                          required
                          value={myAdminName}
                          onChange={(e) => setMyAdminName(e.target.value)}
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Contact Telephone / Mobile</label>
                        <input
                          type="tel"
                          value={myAdminPhone}
                          onChange={(e) => setMyAdminPhone(e.target.value)}
                          placeholder="+63 917 554 9912"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isUpdatingMyProfile}
                        className="py-2.5 px-5 bg-neutral-900 text-white font-bold text-xs rounded-xl hover:bg-neutral-800 transition-colors cursor-pointer"
                      >
                        {isUpdatingMyProfile ? 'Saving Profile...' : 'Save Profile Details'}
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* SUBVIEW 3: ACTIVITY AUDIT LOG */}
              {adminAccountsSubView === 'activity' && (
                <div className="space-y-4">
                  <div className="p-4 bg-white rounded-2xl border border-neutral-200 shadow-xs">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-600 mb-3">
                      Administrator Security & Account Audit History
                    </h4>
                    <div className="max-h-[500px] overflow-y-auto divide-y divide-neutral-100">
                      {auditLogs
                        .filter(
                          (log) =>
                            log.targetType === 'ADMINISTRATOR' ||
                            log.action.includes('ADMIN') ||
                            log.action.includes('EMAIL') ||
                            log.action.includes('PASSWORD')
                        )
                        .map((log) => (
                          <div key={log.id} className="py-3 px-2 text-xs space-y-1 hover:bg-neutral-50 rounded-lg">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-neutral-900 font-mono text-[11px] bg-neutral-100 px-2 py-0.5 rounded">
                                {log.action}
                              </span>
                              <span className="text-[11px] text-neutral-400">
                                {new Date(log.timestamp).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-neutral-700 text-xs">{log.details}</p>
                            <p className="text-[11px] text-neutral-500">
                              By: {log.adminEmail} {log.targetId && `· Target ID: ${log.targetId}`}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              {/* MODAL: CREATE NEW ADMINISTRATOR */}
              {isCreateAdminModalOpen && (
                <div className="fixed inset-0 z-60 bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                  <div
                    className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-5 h-5 text-emerald-800" />
                        <h3 className="text-base font-bold text-neutral-900">Create Administrator Account</h3>
                      </div>
                      <button
                        onClick={() => setIsCreateAdminModalOpen(false)}
                        className="text-neutral-400 hover:text-neutral-900"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <p className="text-xs text-neutral-500">
                      Creates an administrative login account stored in Firestore. The active session will not be disrupted.
                    </p>

                    {createAdminError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{createAdminError}</span>
                      </div>
                    )}

                    <form onSubmit={handleCreateAdmin} className="space-y-3.5 text-xs">
                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Full Name *</label>
                        <input
                          type="text"
                          required
                          value={newAdminName}
                          onChange={(e) => setNewAdminName(e.target.value)}
                          placeholder="e.g. Michael Chen"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Email Address *</label>
                        <input
                          type="email"
                          required
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder="m.chen@bubblesclean.com"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Role Privileges *</label>
                        {isSuperAdmin ? (
                          <select
                            value={newAdminRole}
                            onChange={(e: any) => setNewAdminRole(e.target.value)}
                            className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                          >
                            <option value="admin">Operations Admin (Orders, Inventory & Products)</option>
                            <option value="super_admin">Super Administrator (Full System & User Control)</option>
                          </select>
                        ) : (
                          <div className="w-full px-3.5 py-2 border border-neutral-200 rounded-xl bg-neutral-100 text-neutral-600 font-medium">
                            Operations Admin (Only Super Administrators can create Super Administrators)
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Initial Password (Min. 6 chars) *</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={newAdminPassword}
                          onChange={(e) => setNewAdminPassword(e.target.value)}
                          placeholder="Enter temporary or permanent password"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Confirm Password *</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={confirmNewAdminPassword}
                          onChange={(e) => setConfirmNewAdminPassword(e.target.value)}
                          placeholder="Confirm password"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div className="pt-2 flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => setIsCreateAdminModalOpen(false)}
                          className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 hover:bg-neutral-50 transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isCreatingAdmin}
                          className="px-4 py-2 bg-emerald-800 text-white rounded-xl font-bold hover:bg-emerald-900 transition-colors shadow-xs"
                        >
                          {isCreatingAdmin ? 'Creating...' : 'Create Account'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* MODAL: EDIT ADMINISTRATOR */}
              {editingAdmin && (
                <div className="fixed inset-0 z-60 bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                  <div
                    className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                      <h3 className="text-base font-bold text-neutral-900">Edit Administrator Details</h3>
                      <button onClick={() => setEditingAdmin(null)} className="text-neutral-400 hover:text-neutral-900">
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {!isSuperAdmin &&
                    (editingAdmin.adminRole === 'super_admin' ||
                      editingAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
                      editingAdmin.email.toLowerCase() === 'admin@luminaclean.com') ? (
                      <div className="p-4 bg-rose-50 border border-rose-300 rounded-2xl text-xs text-rose-800 space-y-2">
                        <p className="font-bold">Access Restricted</p>
                        <p>
                          Operations Admins are not permitted to edit Super Administrator details, roles, or account information.
                          Only an authorized Super Administrator may manage Super Administrator accounts.
                        </p>
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setEditingAdmin(null)}
                            className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 hover:bg-neutral-50 transition-colors font-semibold"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {editAdminError && (
                          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{editAdminError}</span>
                          </div>
                        )}

                        <form onSubmit={handleSaveEditAdmin} className="space-y-3.5 text-xs">
                          <div>
                            <label className="block font-semibold text-neutral-700 mb-1">Full Name</label>
                            <input
                              type="text"
                              required
                              value={editAdminName}
                              onChange={(e) => setEditAdminName(e.target.value)}
                              className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block font-semibold text-neutral-700 mb-1">Assigned Role</label>
                            {isSuperAdmin ? (
                              <select
                                value={editAdminRole}
                                onChange={(e: any) => setEditAdminRole(e.target.value)}
                                className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none bg-white"
                              >
                                <option value="admin">Operations Admin</option>
                                <option value="super_admin">Super Administrator</option>
                              </select>
                            ) : (
                              <div className="w-full px-3.5 py-2 border border-neutral-200 rounded-xl bg-neutral-100 text-neutral-600 font-medium">
                                Operations Admin (Only Super Administrators can change roles)
                              </div>
                            )}
                          </div>

                      <div>
                        <label className="block font-semibold text-neutral-700 mb-1">Contact Phone</label>
                        <input
                          type="tel"
                          value={editAdminPhone}
                          onChange={(e) => setEditAdminPhone(e.target.value)}
                          placeholder="+63 917 554 9912"
                          className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                        />
                      </div>

                      <div className="pt-2 flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => setEditingAdmin(null)}
                          className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 hover:bg-neutral-50 transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isEditingAdmin}
                          className="px-4 py-2 bg-emerald-800 text-white rounded-xl font-bold hover:bg-emerald-900 transition-colors shadow-xs"
                        >
                          {isEditingAdmin ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}

              {/* MODAL: RESET ADMINISTRATOR PASSWORD */}
              {resetPassAdmin && (
                <div className="fixed inset-0 z-60 bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                  <div
                    className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
                      <div className="flex items-center gap-2">
                        <Key className="w-5 h-5 text-amber-700" />
                        <h3 className="text-base font-bold text-neutral-900">Reset Administrator Password</h3>
                      </div>
                      <button onClick={() => setResetPassAdmin(null)} className="text-neutral-400 hover:text-neutral-900">
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {!isSuperAdmin &&
                    (resetPassAdmin.adminRole === 'super_admin' ||
                      resetPassAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
                      resetPassAdmin.email.toLowerCase() === 'admin@luminaclean.com') ? (
                      <div className="p-4 bg-rose-50 border border-rose-300 rounded-2xl text-xs text-rose-800 space-y-2">
                        <p className="font-bold">Access Restricted</p>
                        <p>
                          Operations Admins are not permitted to reset Super Administrator passwords.
                          Only an authorized Super Administrator may perform this action.
                        </p>
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setResetPassAdmin(null)}
                            className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 hover:bg-neutral-50 transition-colors font-semibold"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-xs text-neutral-500">
                          Resetting password for <span className="font-bold text-neutral-900">{resetPassAdmin.fullName}</span> ({resetPassAdmin.email}).
                        </p>

                        {resetAdminPassError && (
                          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{resetAdminPassError}</span>
                          </div>
                        )}

                        <form onSubmit={handleResetPassword} className="space-y-3.5 text-xs">
                          <div>
                            <label className="block font-semibold text-neutral-700 mb-1">New Password (Min. 6 chars) *</label>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={adminResetNewPass}
                              onChange={(e) => setAdminResetNewPass(e.target.value)}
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
                              value={confirmAdminResetNewPass}
                              onChange={(e) => setConfirmAdminResetNewPass(e.target.value)}
                              placeholder="Confirm new password"
                              className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-emerald-700 focus:outline-none"
                            />
                          </div>

                          <div className="pt-2 flex items-center justify-end gap-2.5">
                            <button
                              type="button"
                              onClick={() => setResetPassAdmin(null)}
                              className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 hover:bg-neutral-50 transition-colors"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={isResettingAdminPass}
                              className="px-4 py-2 bg-amber-700 text-white rounded-xl font-bold hover:bg-amber-800 transition-colors shadow-xs"
                            >
                              {isResettingAdminPass ? 'Resetting...' : 'Reset Password'}
                            </button>
                          </div>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* MODAL: TOGGLE STATUS CONFIRMATION */}
              {statusConfirmAdmin && (
                <div className="fixed inset-0 z-60 bg-neutral-950/70 backdrop-blur-xs flex items-center justify-center p-4">
                  <div
                    className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-2.5 text-neutral-900 border-b border-neutral-200 pb-3">
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                      <h3 className="text-base font-bold">
                        {statusConfirmAdmin.accountStatus === 'active' ? 'Deactivate' : 'Activate'} Administrator
                      </h3>
                    </div>

                    {/* Security check: Operations Admin cannot deactivate Super Admin */}
                    {!isSuperAdmin &&
                    (statusConfirmAdmin.adminRole === 'super_admin' ||
                      statusConfirmAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
                      statusConfirmAdmin.email.toLowerCase() === 'admin@luminaclean.com') ? (
                      <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800 space-y-1">
                        <p className="font-bold">Action Prohibited</p>
                        <p>
                          Operations Admins are not permitted to deactivate Super Administrator accounts.
                          Only an authorized Super Administrator may manage Super Administrator accounts.
                        </p>
                      </div>
                    ) : statusConfirmAdmin.adminUid === user?.id && statusConfirmAdmin.accountStatus === 'active' ? (
                      <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800 space-y-1">
                        <p className="font-bold">Action Prohibited</p>
                        <p>You cannot deactivate your own administrator account. Another Super Administrator must make this change.</p>
                      </div>
                    ) : statusConfirmAdmin.accountStatus === 'active' &&
                      administrators.filter((a) => a.accountStatus === 'active').length <= 1 ? (
                      <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-800 space-y-1">
                        <p className="font-bold">Action Prohibited</p>
                        <p>Cannot deactivate the last active administrator account. The platform requires at least one active administrator.</p>
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        Are you sure you want to{' '}
                        <strong className={statusConfirmAdmin.accountStatus === 'active' ? 'text-rose-700' : 'text-emerald-700'}>
                          {statusConfirmAdmin.accountStatus === 'active' ? 'deactivate' : 'activate'}
                        </strong>{' '}
                        access for{' '}
                        <strong>{statusConfirmAdmin.fullName}</strong> ({statusConfirmAdmin.email})?
                        {statusConfirmAdmin.accountStatus === 'active'
                          ? ' They will no longer be able to log in to the Administrator Access Portal.'
                          : ' They will be able to log in and perform administrative duties according to their role.'}
                      </p>
                    )}

                    <div className="pt-2 flex items-center justify-end gap-2.5">
                      <button
                        onClick={() => setStatusConfirmAdmin(null)}
                        className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 text-xs hover:bg-neutral-50 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleToggleStatus}
                        disabled={
                          isTogglingStatus ||
                          (!isSuperAdmin &&
                            (statusConfirmAdmin.adminRole === 'super_admin' ||
                              statusConfirmAdmin.email.toLowerCase() === 'janliwmar@gmail.com' ||
                              statusConfirmAdmin.email.toLowerCase() === 'admin@luminaclean.com')) ||
                          (statusConfirmAdmin.accountStatus === 'active' &&
                            (statusConfirmAdmin.adminUid === user?.id ||
                              administrators.filter((a) => a.accountStatus === 'active').length <= 1))
                        }
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-white shadow-xs ${
                          statusConfirmAdmin.accountStatus === 'active'
                            ? 'bg-rose-700 hover:bg-rose-800'
                            : 'bg-emerald-800 hover:bg-emerald-900'
                        }`}
                      >
                        {isTogglingStatus
                          ? 'Processing...'
                          : statusConfirmAdmin.accountStatus === 'active'
                          ? 'Confirm Deactivation'
                          : 'Confirm Activation'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MODAL: DELETE USER ACCOUNT CONFIRMATION */}
              {deleteTargetUser && (
                <div className="fixed inset-0 z-60 bg-neutral-950/75 backdrop-blur-xs flex items-center justify-center p-4">
                  <div
                    className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-3 border-b border-neutral-200 pb-3">
                      <div className="p-2.5 rounded-2xl bg-rose-100 text-rose-700">
                        <Trash2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-neutral-900">
                          {deleteTargetUser.accountType === 'Customer'
                            ? 'Delete Customer Account'
                            : 'Delete User Account'}
                        </h3>
                        <p className="text-xs text-neutral-500">Permanent account removal from system & database</p>
                      </div>
                    </div>

                    <div className="bg-neutral-50 rounded-2xl p-4 border border-neutral-200 text-xs space-y-2.5">
                      <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                        <span className="text-neutral-500 font-medium">Customer Name:</span>
                        <span className="font-bold text-neutral-900">{deleteTargetUser.name}</span>
                      </div>
                      <div className="flex justify-between items-center py-1 border-b border-neutral-200">
                        <span className="text-neutral-500 font-medium">Customer Email:</span>
                        <span className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {deleteTargetUser.email}
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-1">
                        <span className="text-neutral-500 font-medium">Account Type:</span>
                        <span className="px-2.5 py-0.5 rounded-full font-bold text-[11px] bg-rose-50 text-rose-800 border border-rose-200">
                          {deleteTargetUser.accountType}
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 bg-rose-50/80 rounded-2xl border border-rose-200 text-xs text-rose-900 leading-relaxed">
                      <p className="font-bold text-rose-950 mb-1">
                        Are you sure you want to permanently delete this {deleteTargetUser.accountType.toLowerCase()} account?
                      </p>
                      <p className="text-rose-700 text-[11px]">
                        This operation securely deletes the customer account from Firebase Authentication and Cloud Firestore. Existing order records and waybills remain intact in system history.
                      </p>
                    </div>

                    {deleteUserError && (
                      <div className="p-3 bg-rose-100 text-rose-800 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{deleteUserError}</span>
                      </div>
                    )}

                    <div className="pt-2 flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        disabled={isDeletingUser}
                        onClick={() => {
                          setDeleteTargetUser(null);
                          setDeleteUserError('');
                        }}
                        className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 text-xs font-semibold hover:bg-neutral-50 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingUser}
                        onClick={handleConfirmDeleteUser}
                        className="px-5 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isDeletingUser ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Deleting Account...</span>
                          </>
                        ) : (
                          <>
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Confirm Delete</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODAL: CUSTOMER PAYMENT PERMISSIONS (COD & INDIVIDUAL PAYMENT METHODS) */}
          {selectedCustomerForPermissions && (
            <div className="fixed inset-0 z-60 bg-neutral-950/75 backdrop-blur-xs flex items-center justify-center p-4">
              <div
                className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-neutral-200 p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between border-b border-neutral-200 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-emerald-100 text-emerald-800">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-neutral-900">
                        Customer Payment Permissions
                      </h3>
                      <p className="text-xs text-neutral-500">
                        {selectedCustomerForPermissions.name} ({selectedCustomerForPermissions.email})
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerForPermissions(null)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Primary Cash on Delivery Switch */}
                <div
                  className={`p-4 rounded-2xl border transition-colors ${
                    permCodEnabled
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-neutral-50 border-neutral-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Banknote
                          className={`w-4 h-4 ${
                            permCodEnabled ? 'text-emerald-700' : 'text-neutral-500'
                          }`}
                        />
                        <span className="text-xs font-bold text-neutral-900">
                          Cash on Delivery (COD) Permission
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                            permCodEnabled
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-neutral-200 text-neutral-700 border-neutral-300'
                          }`}
                        >
                          {permCodEnabled ? 'COD Enabled' : 'COD Disabled'}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-600">
                        Cash on Delivery is disabled by default for new customers. Only customers with COD enabled here can select COD at checkout. You can revoke access anytime.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPermCodEnabled((v) => !v)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                        permCodEnabled
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
                          : 'bg-[#0B4F47] hover:bg-[#093d37] text-white'
                      }`}
                    >
                      {permCodEnabled ? 'Revoke COD Access' : 'Enable Cash on Delivery'}
                    </button>
                  </div>
                </div>

                {/* Per-Method Availability Overrides */}
                <div className="space-y-2.5">
                  <div>
                    <h4 className="text-xs font-bold text-neutral-900 uppercase tracking-wide">
                      Configured Payment Methods Availability
                    </h4>
                    <p className="text-[11px] text-neutral-500">
                      GCash &amp; Maya are visible to all customers by default unless restricted. Other/custom methods remain hidden until granted here.
                    </p>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {getStorePaymentMethods(settingsForm).map((m) => {
                      const isCod = m.type === 'cod';
                      const isDefaultVisible =
                        m.type === 'gcash' ||
                        m.type === 'maya' ||
                        m.isDefaultForCustomers === true;
                      const isAllowed = isCod
                        ? permCodEnabled
                        : isDefaultVisible
                        ? !permBlockedIds.includes(m.id)
                        : permAllowedIds.includes(m.id);

                      return (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl border border-neutral-200 bg-white flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-neutral-900">{m.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 font-semibold">
                                {getPaymentTypeLabel(m.type)}
                              </span>
                              {!m.active && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                                  Store Inactive
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-neutral-500 mt-0.5 truncate">
                              {isCod
                                ? 'Controlled by customer Cash on Delivery permission above'
                                : isDefaultVisible
                                ? 'Default customer method (visible unless restricted)'
                                : 'Hidden from customers by default (requires admin grant)'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleCustomerMethodAccess(m)}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0 border ${
                              isAllowed
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                : 'bg-neutral-100 text-neutral-700 border-neutral-300 hover:bg-neutral-200'
                            }`}
                          >
                            {isAllowed ? 'Allowed at Checkout' : 'Hidden / Restricted'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-200 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isSavingPermissions}
                    onClick={() => setSelectedCustomerForPermissions(null)}
                    className="px-4 py-2 border border-neutral-300 rounded-xl text-neutral-700 text-xs font-semibold hover:bg-neutral-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingPermissions}
                    onClick={handleSaveCustomerPermissions}
                    className="px-5 py-2 bg-[#0B4F47] hover:bg-[#093d37] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isSavingPermissions ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving Permissions...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Save Payment Permissions</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
