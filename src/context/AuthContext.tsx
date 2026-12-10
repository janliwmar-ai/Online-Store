import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, AdministratorRecord } from '../types/index.ts';
import {
  syncCustomerToFirestore,
  getCustomerFromFirestore,
  syncAdministratorToFirestore,
  getAdministratorsFromFirestore,
  logAdminActivityToFirestore,
  deleteCustomerFromFirestoreDoc,
  deleteAdministratorFromFirestoreDoc,
  deleteOrderFromFirestoreDoc,
} from '../services/firestoreSync.ts';
import {
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
} from 'firebase/auth';
import { auth } from '../firebase/config.ts';

export interface PasswordStrengthCheck {
  valid: boolean;
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthCheck {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  return {
    valid: minLength && hasUppercase && hasLowercase && hasNumber && hasSpecial,
    minLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSpecial,
  };
}

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  register: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    address?: string;
    city?: string;
    province?: string;
    postalCode?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  updateProfile: (data: Partial<User>) => Promise<{ success: boolean; error?: string }>;
  requestPasswordResetVerification: (data: {
    email: string;
    phone: string;
    location: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    rateLimited?: boolean;
    retryAfterSec?: number;
    providerDisabled?: boolean;
  }>;
  verifyResetEmailCode: (
    oobCode: string
  ) => Promise<{ success: boolean; email?: string; error?: string }>;
  completePasswordReset: (
    oobCode: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  changeEmail: (
    currentPassword: string,
    newEmail: string,
    skipPasswordCheck?: boolean
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  getAdminAccounts: () => Promise<AdministratorRecord[]>;
  createAdminAccount: (data: {
    fullName: string;
    email: string;
    password: string;
    adminRole?: 'super_admin' | 'admin';
  }) => Promise<{ success: boolean; error?: string; administrator?: AdministratorRecord }>;
  updateAdminAccount: (
    id: string,
    updates: {
      name?: string;
      phone?: string;
      adminRole?: 'super_admin' | 'admin';
      status?: 'active' | 'inactive';
      email?: string;
    }
  ) => Promise<{ success: boolean; error?: string; administrator?: AdministratorRecord }>;
  resetAdminPassword: (
    id: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  deleteUserAccount: (
    targetUserId: string,
    accountType: string
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  deleteCustomerOrder: (
    orderId: string
  ) => Promise<{ success: boolean; error?: string; message?: string }>;
  getAllUsers: () => Promise<any[]>;
  refreshCustomerProfileFromFirestore: () => Promise<{ success: boolean; user?: User; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'luminaclean_current_user';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Keep lightweight session cache in localStorage only (never overwrite Firestore from stale localStorage!)
  useEffect(() => {
    if (user) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  }, [user]);

  // On initial mount, verify and refresh the saved session authoritatively from Cloud Firestore via API
  useEffect(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!saved) return;
    let parsed: User | null = null;
    try {
      parsed = JSON.parse(saved);
    } catch {
      return;
    }
    if (!parsed?.id) return;

    fetch(`/api/auth/me/${encodeURIComponent(parsed.id)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (data?.user) {
          if (data.user.status === 'inactive') {
            setUser(null);
            localStorage.removeItem(LOCAL_STORAGE_KEY);
          } else {
            setUser(data.user);
          }
        }
      })
      .catch(() => {});
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const cleanEmail = email.trim().toLowerCase();

      // Quietly obtain a Firebase Authentication ID token when the customer uses Firebase Auth credentials
      let firebaseIdToken: string | undefined;
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        firebaseIdToken = await cred.user.getIdToken(true);
      } catch {
        // Legacy accounts authenticate against their existing server record without disruption
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          ...(firebaseIdToken ? { firebaseIdToken } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Login failed' };
      }
      setUser(data.user);

      // Online Firestore sync on successful login
      if (data.user.role === 'customer') {
        syncCustomerToFirestore(data.user).catch(() => {});
      } else if (data.user.role === 'admin') {
        syncAdministratorToFirestore({
          adminUid: data.user.id,
          fullName: data.user.name,
          email: data.user.email,
          accountType: 'administrator',
          role: 'admin',
          adminRole: data.user.adminRole || 'super_admin',
          accountStatus: data.user.status || 'active',
          createdAt: data.user.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: data.user.createdBy || 'system',
        }).catch(() => {});
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const loginWithGoogle = async () => {
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const gUser = result.user;

      const res = await fetch('/api/auth/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: gUser.uid,
          email: gUser.email,
          name: gUser.displayName || (gUser.email ? gUser.email.split('@')[0] : 'Customer'),
          photoUrl: gUser.photoURL,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Google login failed.' };
      }

      setUser(data.user);

      if (data.user.role === 'customer') {
        syncCustomerToFirestore(data.user).catch(() => {});
      } else if (data.user.role === 'admin') {
        syncAdministratorToFirestore({
          adminUid: data.user.id,
          fullName: data.user.name,
          email: data.user.email,
          accountType: 'administrator',
          role: 'admin',
          adminRole: data.user.adminRole || 'super_admin',
          accountStatus: data.user.status || 'active',
          createdAt: data.user.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: data.user.createdBy || 'google_auth',
        }).catch(() => {});
      }

      return { success: true };
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user') {
        return { success: false, error: 'Sign-in window was closed.' };
      }
      return { success: false, error: err.message || 'Google sign-in failed.' };
    }
  };

  const register = async (userData: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    address?: string;
    city?: string;
    province?: string;
    postalCode?: string;
  }) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Registration failed' };
      }
      setUser(data.user);

      // Save customer profile online in Firestore
      syncCustomerToFirestore(data.user).catch(() => {});

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    firebaseSignOut(auth).catch(() => {});
  };

  const updateProfile = async (data: Partial<User>) => {
    if (!user) return { success: false, error: 'Not logged in' };
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: user.id, ...data }),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Profile update failed' };
      }
      const updatedUser = resData.user;
      setUser(updatedUser);

      // Sync online record to Firestore
      if (updatedUser.role === 'customer') {
        syncCustomerToFirestore(updatedUser).catch(() => {});
      } else if (updatedUser.role === 'admin') {
        syncAdministratorToFirestore({
          adminUid: updatedUser.id,
          fullName: updatedUser.name,
          email: updatedUser.email,
          accountType: 'administrator',
          role: 'admin',
          adminRole: updatedUser.adminRole || 'super_admin',
          accountStatus: updatedUser.status || 'active',
          createdAt: updatedUser.createdAt,
          updatedAt: new Date().toISOString(),
          createdBy: updatedUser.createdBy || 'system',
        }).catch(() => {});
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const changeEmail = async (currentPassword: string, newEmail: string, skipPasswordCheck = false) => {
    if (!user) return { success: false, error: 'Not logged in' };
    try {
      const res = await fetch('/api/auth/change-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: user.id,
          currentPassword,
          newEmail: newEmail.trim(),
          skipPasswordCheck,
        }),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to update email address.' };
      }

      const updatedUser = resData.user;
      setUser(updatedUser);

      // Sync to Firestore online collection
      if (updatedUser.role === 'customer') {
        syncCustomerToFirestore(updatedUser).catch(() => {});
      } else if (updatedUser.role === 'admin') {
        syncAdministratorToFirestore({
          adminUid: updatedUser.id,
          fullName: updatedUser.name,
          email: updatedUser.email,
          accountType: 'administrator',
          role: 'admin',
          adminRole: updatedUser.adminRole || 'super_admin',
          accountStatus: updatedUser.status || 'active',
          createdAt: updatedUser.createdAt,
          updatedAt: new Date().toISOString(),
          createdBy: updatedUser.createdBy || 'system',
        }).catch(() => {});

        logAdminActivityToFirestore({
          adminId: user.id,
          adminEmail: user.email,
          action: 'CHANGE_ADMIN_EMAIL',
          targetAccountId: user.id,
          targetEmail: updatedUser.email,
          result: 'SUCCESS',
          details: `Administrator changed their login email to ${updatedUser.email}`,
        }).catch(() => {});
      }

      return { success: true, message: resData.message || 'Email updated successfully.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!user) return { success: false, error: 'Not logged in' };
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: user.id,
          currentPassword,
          newPassword,
        }),
      });
      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to change password.' };
      }

      if (user.role === 'admin') {
        logAdminActivityToFirestore({
          adminId: user.id,
          adminEmail: user.email,
          action: 'CHANGE_ADMIN_PASSWORD',
          targetAccountId: user.id,
          targetEmail: user.email,
          result: 'SUCCESS',
          details: 'Administrator changed their account password.',
        }).catch(() => {});
      }

      return { success: true, message: resData.message || 'Password updated successfully.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const requestPasswordResetVerification = async (data: {
    email: string;
    phone: string;
    location: string;
  }) => {
    try {
      const cleanEmail = data.email.trim().toLowerCase();
      const res = await fetch('/api/auth/password-reset/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          phone: data.phone.trim(),
          location: data.location.trim(),
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        const retryAfterHeader = res.headers.get('Retry-After');
        const retryAfterSec = retryAfterHeader ? parseInt(retryAfterHeader, 10) : undefined;
        return {
          success: false,
          error:
            resData.error ||
            'The information provided does not match our records. Please check your details and try again.',
          rateLimited: res.status === 429,
          retryAfterSec: Number.isFinite(retryAfterSec) ? retryAfterSec : undefined,
        };
      }

      // Identity matched the same registered customer account; send time-limited Firebase Auth reset link
      try {
        await sendPasswordResetEmail(auth, cleanEmail, {
          url: `${window.location.origin}/?resetVerified=1`,
          handleCodeInApp: false,
        });
      } catch (fbErr: any) {
        const code = fbErr?.code || '';
        if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
          // Retry with Firebase's default authorized action domain when preview origin is not whitelisted
          try {
            await sendPasswordResetEmail(auth, cleanEmail);
          } catch (retryErr: any) {
            const retryCode = retryErr?.code || '';
            if (retryCode === 'auth/operation-not-allowed') {
              return {
                success: false,
                providerDisabled: true,
                error:
                  'Email password reset is currently not enabled in Firebase Authentication. Please contact store support.',
              };
            }
            if (retryCode === 'auth/too-many-requests') {
              return {
                success: false,
                rateLimited: true,
                error: 'Too many reset email requests. Please wait a few minutes and try again.',
              };
            }
            return {
              success: false,
              error:
                'Unable to send the password reset verification email right now. Please try again shortly or contact support.',
            };
          }
        } else if (code === 'auth/operation-not-allowed') {
          return {
            success: false,
            providerDisabled: true,
            error:
              'Email password reset is currently not enabled in Firebase Authentication. Please contact store support.',
          };
        } else if (code === 'auth/too-many-requests') {
          return {
            success: false,
            rateLimited: true,
            error: 'Too many reset email requests. Please wait a few minutes and try again.',
          };
        } else if (code === 'auth/user-not-found') {
          return {
            success: false,
            error:
              'Your account details were verified, however email password reset is not yet linked in Firebase Authentication for this account. Please contact support or sign in with Google.',
          };
        } else {
          return {
            success: false,
            error:
              'Unable to send the password reset verification email right now. Please try again shortly.',
          };
        }
      }

      return { success: true };
    } catch {
      return {
        success: false,
        error: 'Network error while verifying your information. Please try again.',
      };
    }
  };

  const verifyResetEmailCode = async (oobCode: string) => {
    const cleanCode = (oobCode || '').trim();
    if (!cleanCode) {
      return {
        success: false,
        error: 'Please enter a valid verification code or reset link from your email.',
      };
    }
    try {
      const email = await verifyPasswordResetCode(auth, cleanCode);
      return { success: true, email };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/expired-action-code') {
        return {
          success: false,
          error: 'This password reset link has expired. Please request a new verification email.',
        };
      }
      if (code === 'auth/invalid-action-code') {
        return {
          success: false,
          error: 'This password reset link is invalid or has already been used. Please request a new one.',
        };
      }
      return {
        success: false,
        error: 'Unable to verify your reset link. Please request a new password reset email.',
      };
    }
  };

  const completePasswordReset = async (oobCode: string, newPassword: string) => {
    const cleanCode = (oobCode || '').trim();
    if (!cleanCode) {
      return {
        success: false,
        error: 'Email verification is required before creating a new password.',
      };
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.valid) {
      return {
        success: false,
        error:
          'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.',
      };
    }

    try {
      const verifiedEmail = await verifyPasswordResetCode(auth, cleanCode);
      await confirmPasswordReset(auth, cleanCode, newPassword);

      // Obtain a verified Firebase ID token using the newly confirmed password so the backend
      // can clear any legacy Firestore password hash (never storing the new password in Firestore)
      try {
        const cred = await signInWithEmailAndPassword(auth, verifiedEmail, newPassword);
        const firebaseIdToken = await cred.user.getIdToken(true);
        await fetch('/api/auth/password-reset/finalize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firebaseIdToken }),
        });
      } catch {
        // Login will also complete synchronization on the customer's first sign-in with the new password
      } finally {
        await firebaseSignOut(auth).catch(() => {});
      }

      return { success: true };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/expired-action-code') {
        return {
          success: false,
          error: 'This password reset link has expired. Please request a new verification email.',
        };
      }
      if (code === 'auth/invalid-action-code') {
        return {
          success: false,
          error: 'This password reset link is invalid or has already been used.',
        };
      }
      if (code === 'auth/weak-password') {
        return {
          success: false,
          error: 'Please choose a stronger password that meets all security requirements.',
        };
      }
      return {
        success: false,
        error: 'Unable to update your password right now. Please request a new reset link and try again.',
      };
    }
  };

  // --- Administrator Account Management Functions ---
  const getAdminAccounts = async (): Promise<AdministratorRecord[]> => {
    try {
      const res = await fetch('/api/admin/administrators');
      if (res.ok) {
        const data = await res.json();
        return data;
      }
      return getAdministratorsFromFirestore();
    } catch {
      return getAdministratorsFromFirestore();
    }
  };

  const createAdminAccount = async (data: {
    fullName: string;
    email: string;
    password: string;
    adminRole?: 'super_admin' | 'admin';
  }) => {
    if (!user || user.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Only administrators can create administrator accounts.' };
    }

    try {
      const res = await fetch('/api/admin/administrators', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user.id,
          'x-admin-email': user.email,
        },
        body: JSON.stringify({
          ...data,
          creatorAdminId: user.id,
          creatorEmail: user.email,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to create administrator account.' };
      }

      // Sync online profile to Firestore
      if (resData.administrator) {
        syncAdministratorToFirestore(resData.administrator).catch(() => {});
      }

      logAdminActivityToFirestore({
        adminId: user.id,
        adminEmail: user.email,
        action: 'CREATE_ADMIN',
        targetAccountId: resData.administrator?.adminUid,
        targetEmail: data.email,
        result: 'SUCCESS',
        details: `Created administrator account for ${data.fullName} (${data.email})`,
      }).catch(() => {});

      return { success: true, administrator: resData.administrator };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const updateAdminAccount = async (
    id: string,
    updates: {
      name?: string;
      phone?: string;
      adminRole?: 'super_admin' | 'admin';
      status?: 'active' | 'inactive';
      email?: string;
    }
  ) => {
    if (!user || user.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Administrator access required.' };
    }

    try {
      const res = await fetch(`/api/admin/administrators/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user.id,
          'x-admin-email': user.email,
        },
        body: JSON.stringify({
          ...updates,
          requesterAdminId: user.id,
          requesterEmail: user.email,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to update administrator account.' };
      }

      if (resData.administrator) {
        syncAdministratorToFirestore(resData.administrator).catch(() => {});
        // If updating self, update local state
        if (id === user.id) {
          setUser((prev) => (prev ? { ...prev, ...updates } : null));
        }
      }

      logAdminActivityToFirestore({
        adminId: user.id,
        adminEmail: user.email,
        action: 'UPDATE_ADMIN',
        targetAccountId: id,
        targetEmail: resData.administrator?.email || updates.email,
        result: 'SUCCESS',
        details: `Updated administrator account status or information: ${JSON.stringify(updates)}`,
      }).catch(() => {});

      return { success: true, administrator: resData.administrator };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const resetAdminPassword = async (id: string, newPassword: string) => {
    if (!user || user.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Administrator access required.' };
    }

    try {
      const res = await fetch(`/api/admin/administrators/${id}/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user.id,
          'x-admin-email': user.email,
        },
        body: JSON.stringify({
          newPassword,
          requesterAdminId: user.id,
          requesterEmail: user.email,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to reset password.' };
      }

      logAdminActivityToFirestore({
        adminId: user.id,
        adminEmail: user.email,
        action: 'RESET_ADMIN_PASSWORD',
        targetAccountId: id,
        result: 'SUCCESS',
        details: 'Administrator password was reset by authorized admin.',
      }).catch(() => {});

      return { success: true, message: resData.message || 'Password reset successfully.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  };

  const refreshCustomerProfileFromFirestore = async (): Promise<{
    success: boolean;
    user?: User;
    error?: string;
  }> => {
    if (!user) {
      return { success: false, error: 'Customer is not authenticated.' };
    }
    try {
      const freshData = await getCustomerFromFirestore(user.id);
      if (freshData) {
        const merged: User = {
          ...user,
          name: freshData.name || user.name,
          email: freshData.email || user.email,
          phone: freshData.phone !== undefined ? freshData.phone : user.phone,
          address: freshData.address !== undefined ? freshData.address : user.address,
          city: freshData.city !== undefined ? freshData.city : user.city,
          province: freshData.province !== undefined ? freshData.province : user.province,
          postalCode: freshData.postalCode !== undefined ? freshData.postalCode : user.postalCode,
          status: (freshData.status as 'active' | 'inactive') || user.status,
          codEnabled: freshData.codEnabled !== undefined ? Boolean(freshData.codEnabled) : Boolean(user.codEnabled),
          allowedPaymentMethodIds: Array.isArray(freshData.allowedPaymentMethodIds)
            ? freshData.allowedPaymentMethodIds
            : user.allowedPaymentMethodIds || [],
          blockedPaymentMethodIds: Array.isArray(freshData.blockedPaymentMethodIds)
            ? freshData.blockedPaymentMethodIds
            : user.blockedPaymentMethodIds || [],
          paymentPermissionsUpdatedAt:
            freshData.paymentPermissionsUpdatedAt || user.paymentPermissionsUpdatedAt,
          paymentPermissionsUpdatedBy:
            freshData.paymentPermissionsUpdatedBy || user.paymentPermissionsUpdatedBy,
          updatedAt: freshData.updatedAt || new Date().toISOString(),
        };
        setUser(merged);
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        return { success: true, user: merged };
      }
      return { success: true, user };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to refresh customer profile from Firebase Firestore.',
      };
    }
  };

  const deleteUserAccount = async (
    targetUserId: string,
    accountType: string
  ): Promise<{ success: boolean; error?: string; message?: string }> => {
    if (!user || user.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Only Super Administrators can delete user accounts.' };
    }

    // Client-side self-deletion check
    if (user.id === targetUserId || (user.email && user.email.toLowerCase() === targetUserId.toLowerCase())) {
      return { success: false, error: 'Accidental self-deletion prevented: You cannot delete your own Super Administrator account.' };
    }

    try {
      const isAdm =
        accountType.toLowerCase().includes('admin') ||
        accountType.toLowerCase().includes('super');

      const endpoint = isAdm
        ? `/api/admin/administrators/${targetUserId}`
        : `/api/admin/customers/${targetUserId}`;

      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user.id,
          'x-admin-email': user.email,
        },
        body: JSON.stringify({
          requesterAdminId: user.id,
          requesterEmail: user.email,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to delete user account.' };
      }

      // Safeguard: Remove from Cloud Firestore document directly as well
      if (isAdm) {
        deleteAdministratorFromFirestoreDoc(targetUserId).catch(() => {});
      } else {
        deleteCustomerFromFirestoreDoc(targetUserId).catch(() => {});
      }

      // Record audit log
      logAdminActivityToFirestore({
        adminId: user.id,
        adminEmail: user.email,
        action: 'PERMANENT_USER_DELETION',
        targetAccountId: targetUserId,
        result: 'SUCCESS',
        details: `Super Administrator permanently deleted ${accountType} account (${targetUserId})`,
      }).catch(() => {});

      return { success: true, message: resData.message || 'User account successfully deleted.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error occurred while deleting account.' };
    }
  };

  const getAllUsers = async (): Promise<any[]> => {
    try {
      const res = await fetch('/api/admin/all-users', {
        headers: {
          'x-admin-id': user?.id || '',
          'x-admin-email': user?.email || '',
        },
      });
      if (!res.ok) return [];
      return await res.json();
    } catch {
      return [];
    }
  };

  const deleteCustomerOrder = async (
    orderId: string
  ): Promise<{ success: boolean; error?: string; message?: string }> => {
    if (!user || user.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Only Super Administrators can delete customer orders.' };
    }

    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': user.id,
          'x-admin-email': user.email,
        },
        body: JSON.stringify({
          requesterAdminId: user.id,
          requesterEmail: user.email,
        }),
      });

      const resData = await res.json();
      if (!res.ok) {
        return { success: false, error: resData.error || 'Failed to delete order.' };
      }

      // Safeguard: Remove from Cloud Firestore document directly as well
      deleteOrderFromFirestoreDoc(orderId).catch(() => {});

      // Record audit log
      logAdminActivityToFirestore({
        adminId: user.id,
        adminEmail: user.email,
        action: 'PERMANENT_ORDER_DELETION',
        targetAccountId: orderId,
        result: 'SUCCESS',
        details: `Super Administrator permanently deleted customer order (${orderId})`,
      }).catch(() => {});

      return { success: true, message: resData.message || 'Order was permanently deleted.' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error occurred while deleting order.' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin:
          user?.role === 'admin' ||
          user?.email?.toLowerCase() === 'janliwmar@gmail.com' ||
          user?.email?.toLowerCase() === 'admin@luminaclean.com',
        isSuperAdmin:
          user?.email?.toLowerCase() === 'janliwmar@gmail.com' ||
          user?.email?.toLowerCase() === 'admin@luminaclean.com' ||
          user?.role === 'admin' ||
          user?.adminRole === 'super_admin' ||
          !user?.adminRole,
        isAuthenticated: !!user,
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
        getAdminAccounts,
        createAdminAccount,
        updateAdminAccount,
        resetAdminPassword,
        deleteUserAccount,
        deleteCustomerOrder,
        getAllUsers,
        refreshCustomerProfileFromFirestore,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
