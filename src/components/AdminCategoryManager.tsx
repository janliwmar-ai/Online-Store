import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  FolderOpen,
  Upload,
  X,
  AlertTriangle,
  CheckCircle2,
  ArrowUpDown,
  Package,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import { Category, CategoryStatus, Product } from '../types/index.ts';
import { uploadCategoryImage } from '../utils/categoryMedia.ts';

interface AdminCategoryManagerProps {
  categories: Category[];
  adminProducts: Product[];
  adminId?: string;
  adminEmail?: string;
  onCategoriesUpdated: () => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type StatusFilter = 'all' | 'active' | 'hidden';
type SortOption = 'name-asc' | 'name-desc' | 'products-desc' | 'products-asc' | 'status';

export const AdminCategoryManager: React.FC<AdminCategoryManagerProps> = ({
  categories,
  adminProducts,
  adminId,
  adminEmail,
  onCategoriesUpdated,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');

  // Add / Edit modal state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formImageStoragePath, setFormImageStoragePath] = useState('');
  const [formStatus, setFormStatus] = useState<CategoryStatus>('active');
  const [formError, setFormError] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Visibility toggle busy state
  const [togglingCategoryId, setTogglingCategoryId] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [reassignmentMode, setReassignmentMode] = useState<'reassign' | 'uncategorized'>('reassign');
  const [targetCategoryId, setTargetCategoryId] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);

  // Count assigned products (including drafts/inactive) per category
  const productCountsByCategoryId = useMemo(() => {
    const counts = new Map<string, { total: number; active: number; draft: number }>();
    for (const cat of categories) {
      let active = 0;
      let draft = 0;
      for (const p of adminProducts) {
        const matchesId = Boolean(p.categoryId && p.categoryId === cat.id);
        const matchesName =
          (p.category || '').trim().toLowerCase() === (cat.name || '').trim().toLowerCase();
        if (matchesId || matchesName) {
          if (p.status === 'inactive') draft += 1;
          else active += 1;
        }
      }
      counts.set(cat.id, { total: active + draft, active, draft });
    }
    return counts;
  }, [categories, adminProducts]);

  const summaryCounts = useMemo(() => {
    let active = 0;
    let hidden = 0;
    for (const cat of categories) {
      if (cat.status === 'hidden') hidden += 1;
      else active += 1;
    }
    return { total: categories.length, active, hidden };
  }, [categories]);

  const filteredAndSortedCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = categories.filter((cat) => {
      const normalizedStatus: CategoryStatus = cat.status === 'hidden' ? 'hidden' : 'active';
      if (statusFilter !== 'all' && normalizedStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        cat.name.toLowerCase().includes(q) ||
        (cat.description || '').toLowerCase().includes(q) ||
        (cat.slug || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const countA = productCountsByCategoryId.get(a.id)?.total ?? 0;
      const countB = productCountsByCategoryId.get(b.id)?.total ?? 0;
      const statusA = a.status === 'hidden' ? 1 : 0;
      const statusB = b.status === 'hidden' ? 1 : 0;

      switch (sortBy) {
        case 'name-desc':
          return b.name.localeCompare(a.name);
        case 'products-desc':
          if (countB !== countA) return countB - countA;
          return a.name.localeCompare(b.name);
        case 'products-asc':
          if (countA !== countB) return countA - countB;
          return a.name.localeCompare(b.name);
        case 'status':
          if (statusA !== statusB) return statusA - statusB;
          return a.name.localeCompare(b.name);
        case 'name-asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [categories, searchQuery, statusFilter, sortBy, productCountsByCategoryId]);

  const openAddModal = () => {
    setEditingCategory(null);
    setFormName('');
    setFormDescription('');
    setFormImageUrl('');
    setFormImageStoragePath('');
    setFormStatus('active');
    setFormError('');
    setIsEditorOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategory(cat);
    setFormName(cat.name || '');
    setFormDescription(cat.description || '');
    setFormImageUrl(cat.imageUrl || '');
    setFormImageStoragePath(cat.imageStoragePath || '');
    setFormStatus(cat.status === 'hidden' ? 'hidden' : 'active');
    setFormError('');
    setIsEditorOpen(true);
  };

  const closeEditorModal = () => {
    if (isSavingCategory || isUploadingImage) return;
    setIsEditorOpen(false);
    setEditingCategory(null);
    setFormError('');
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError('');
    setIsUploadingImage(true);
    try {
      const uploaded = await uploadCategoryImage(file, {
        id: adminId,
        email: adminEmail,
      });
      setFormImageUrl(uploaded.url);
      setFormImageStoragePath(uploaded.storagePath);
      showToast('Category image uploaded.', 'success');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to upload category image.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleSaveCategory = async () => {
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Please enter a category name.');
      return;
    }
    if (cleanName.length > 150) {
      setFormError('Category name must be 150 characters or fewer.');
      return;
    }
    if (cleanName.toLowerCase() === 'uncategorized') {
      setFormError('"Uncategorized" is reserved for unassigned products.');
      return;
    }

    setFormError('');
    setIsSavingCategory(true);
    try {
      const isEditing = Boolean(editingCategory);
      const url = isEditing
        ? `/api/categories/${encodeURIComponent(editingCategory!.id)}`
        : '/api/categories';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'x-admin-id': adminId || '',
          'x-admin-email': adminEmail || '',
        },
        body: JSON.stringify({
          name: cleanName,
          description: formDescription.trim(),
          imageUrl: formImageUrl.trim(),
          imageStoragePath: formImageUrl.trim() ? formImageStoragePath.trim() : '',
          status: formStatus,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data?.error || 'Failed to save category to Firebase.');
        return;
      }

      await onCategoriesUpdated();
      setIsEditorOpen(false);
      setEditingCategory(null);
      showToast(
        isEditing
          ? `Category "${data.name || cleanName}" updated across the store.`
          : `Category "${data.name || cleanName}" created and saved.`,
        'success'
      );
    } catch (err: any) {
      setFormError(err?.message || 'Network error while saving category.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleToggleVisibility = async (cat: Category) => {
    if (togglingCategoryId) return;
    const nextStatus: CategoryStatus = cat.status === 'hidden' ? 'active' : 'hidden';
    setTogglingCategoryId(cat.id);
    try {
      const res = await fetch(
        `/api/categories/${encodeURIComponent(cat.id)}/visibility`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-id': adminId || '',
            'x-admin-email': adminEmail || '',
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Failed to update category visibility.', 'error');
        return;
      }

      await onCategoriesUpdated();
      showToast(
        nextStatus === 'hidden'
          ? `"${cat.name}" is now hidden from customers. Its products remain safe in your catalog.`
          : `"${cat.name}" is now active and visible on the customer store.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update category visibility.', 'error');
    } finally {
      setTogglingCategoryId(null);
    }
  };

  const openDeleteModal = (cat: Category) => {
    const otherCategories = categories.filter((c) => c.id !== cat.id);
    setDeleteTarget(cat);
    setDeleteError('');
    if (otherCategories.length > 0) {
      setReassignmentMode('reassign');
      setTargetCategoryId(otherCategories[0].id);
    } else {
      setReassignmentMode('uncategorized');
      setTargetCategoryId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeletingCategory) return;
    const assignedCount = productCountsByCategoryId.get(deleteTarget.id)?.total ?? 0;

    if (assignedCount > 0 && reassignmentMode === 'reassign' && !targetCategoryId) {
      setDeleteError('Please select a destination category for the assigned products.');
      return;
    }

    setDeleteError('');
    setIsDeletingCategory(true);
    try {
      const bodyPayload =
        assignedCount > 0
          ? {
              reassignmentMode,
              ...(reassignmentMode === 'reassign' ? { targetCategoryId } : {}),
            }
          : {};

      const res = await fetch(
        `/api/categories/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-id': adminId || '',
            'x-admin-email': adminEmail || '',
          },
          body: JSON.stringify(bodyPayload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data?.error || 'Failed to delete category.');
        return;
      }

      await onCategoriesUpdated();
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      showToast(
        data?.reassignedCount > 0
          ? `Deleted "${deletedName}" and moved ${data.reassignedCount} product(s) to "${data.targetCategoryName || 'Uncategorized'}".`
          : `Deleted category "${deletedName}".`,
        'success'
      );
    } catch (err: any) {
      setDeleteError(err?.message || 'Network error while deleting category.');
    } finally {
      setIsDeletingCategory(false);
    }
  };

  const deleteTargetCounts = deleteTarget
    ? productCountsByCategoryId.get(deleteTarget.id) || { total: 0, active: 0, draft: 0 }
    : { total: 0, active: 0, draft: 0 };
  const otherReassignOptions = deleteTarget
    ? categories.filter((c) => c.id !== deleteTarget.id)
    : [];

  return (
    <div className="space-y-5">
      {/* Header & Summary Card */}
      <div className="p-5 sm:p-6 bg-white border border-neutral-200 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800">
                Category Management
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#0B4F47] border border-emerald-200 text-[10px] font-bold tabular-nums">
                {summaryCounts.active} Active
              </span>
              {summaryCounts.hidden > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold tabular-nums">
                  {summaryCounts.hidden} Hidden
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-500">
              Create, edit, hide, show, and organize product categories. Changes save immediately to Firebase Firestore and update your storefront navigation, homepage sections, and product listings in real time.
            </p>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 bg-[#0B4F47] hover:bg-[#07352F] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-sm shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#A3E635]" />
            <span>Add New Category</span>
          </button>
        </div>

        {/* Search, Filter & Sort Toolbar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-neutral-100">
          <div className="md:col-span-6 relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search category name, description, or slug..."
              className="w-full pl-9 pr-8 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear category search"
                className="p-1 text-neutral-400 hover:text-neutral-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter categories by status"
              className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl bg-white focus:ring-1 focus:ring-[#0B4F47] focus:outline-none"
            >
              <option value="all">All Statuses ({summaryCounts.total})</option>
              <option value="active">Active Only ({summaryCounts.active})</option>
              <option value="hidden">Hidden Only ({summaryCounts.hidden})</option>
            </select>
          </div>

          <div className="md:col-span-3 relative">
            <div className="flex items-center gap-1.5 px-3 py-2 text-xs border border-neutral-300 rounded-xl bg-white">
              <ArrowUpDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort categories"
                className="w-full bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="name-asc">Sort: Name (A–Z)</option>
                <option value="name-desc">Sort: Name (Z–A)</option>
                <option value="products-desc">Sort: Most Products</option>
                <option value="products-asc">Sort: Fewest Products</option>
                <option value="status">Sort: Status (Active First)</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Category Management Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-xs text-left border-collapse">
            <thead className="bg-neutral-50 text-neutral-600 font-semibold border-b border-neutral-200">
              <tr>
                <th className="w-[76px] px-4 py-3 whitespace-nowrap">Image</th>
                <th className="px-4 py-3 whitespace-nowrap">Category Name</th>
                <th className="w-[140px] px-4 py-3 text-center whitespace-nowrap">Products</th>
                <th className="w-[110px] px-4 py-3 text-center whitespace-nowrap">Status</th>
                <th className="w-[270px] px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredAndSortedCategories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-neutral-500">
                    {categories.length === 0
                      ? 'No product categories found yet. Click "Add New Category" to create your first category.'
                      : 'No categories match your current search or filter.'}
                  </td>
                </tr>
              ) : (
                filteredAndSortedCategories.map((cat) => {
                  const counts = productCountsByCategoryId.get(cat.id) || {
                    total: 0,
                    active: 0,
                    draft: 0,
                  };
                  const isHidden = cat.status === 'hidden';
                  const isToggling = togglingCategoryId === cat.id;

                  return (
                    <tr
                      key={cat.id}
                      className={`transition-colors ${
                        isHidden ? 'bg-amber-50/30 hover:bg-amber-50/50' : 'hover:bg-neutral-50/80'
                      }`}
                    >
                      {/* Category Image */}
                      <td className="px-4 py-3 align-middle">
                        <div className="w-11 h-11 rounded-xl bg-[#F7FAF9] border border-neutral-200 flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                          {cat.imageUrl ? (
                            <img
                              src={cat.imageUrl}
                              alt={cat.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain object-center"
                            />
                          ) : (
                            <FolderOpen className="w-4 h-4 text-[#0B4F47]/60" />
                          )}
                        </div>
                      </td>

                      {/* Category Name & Description */}
                      <td className="px-4 py-3 align-middle">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-neutral-900 text-xs">
                              {cat.name}
                            </span>
                            <span className="text-[10px] font-mono text-neutral-400">
                              /{cat.slug}
                            </span>
                          </div>
                          {cat.description ? (
                            <p className="text-[11px] text-neutral-500 line-clamp-1 max-w-md">
                              {cat.description}
                            </p>
                          ) : (
                            <p className="text-[11px] text-neutral-400 italic">
                              No description added
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Number of Assigned Products */}
                      <td className="px-4 py-3 align-middle text-center">
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-800 font-bold tabular-nums">
                            <Package className="w-3 h-3 text-[#0B4F47]" />
                            <span>{counts.total}</span>
                          </span>
                          {counts.draft > 0 && (
                            <span className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">
                              {counts.active} live · {counts.draft} draft
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3 align-middle text-center">
                        {isHidden ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold text-[11px]">
                            <EyeOff className="w-3 h-3" />
                            <span>Hidden</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Active</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(cat)}
                            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#0B4F47]" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleVisibility(cat)}
                            className={`px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                              isHidden
                                ? 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                                : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isToggling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isHidden ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                            <span>{isHidden ? 'Show' : 'Hide'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openDeleteModal(cat)}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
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

      {/* Add / Edit Category Modal (no nested <form> tag inside Settings form) */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeEditorModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-editor-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="px-6 py-4 border-b border-neutral-200 bg-[#F7FAF9] flex items-center justify-between">
              <div>
                <h4
                  id="category-editor-title"
                  className="text-sm font-extrabold text-neutral-900"
                >
                  {editingCategory ? `Edit Category: ${editingCategory.name}` : 'Add New Category'}
                </h4>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  Saved directly to Firebase Firestore and synced live to your storefront.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditorModal}
                aria-label="Close category editor"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  value={formName}
                  maxLength={150}
                  onChange={(e) => setFormName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveCategory();
                    }
                  }}
                  placeholder="e.g. Heavy Duty Degreasers"
                  className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:outline-none"
                />
                {editingCategory &&
                  formName.trim() &&
                  formName.trim() !== editingCategory.name && (
                    <p className="text-[11px] text-[#0B4F47] mt-1">
                      Renaming this category automatically updates all{' '}
                      {productCountsByCategoryId.get(editingCategory.id)?.total ?? 0}{' '}
                      linked product(s) and storefront displays.
                    </p>
                  )}
              </div>

              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Category Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={formDescription}
                  maxLength={2000}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Briefly describe what products belong in this category..."
                  className="w-full px-3.5 py-2 border border-neutral-300 rounded-xl focus:ring-1 focus:ring-[#0B4F47] focus:outline-none"
                />
              </div>

              {/* Optional Category Image Upload / URL */}
              <div className="space-y-2">
                <label className="block font-semibold text-neutral-700">
                  Category Image (Optional)
                </label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-3 rounded-2xl bg-[#F7FAF9] border border-neutral-200">
                  <div className="w-16 h-16 rounded-xl bg-white border border-neutral-200 flex items-center justify-center overflow-hidden p-1 shrink-0">
                    {formImageUrl ? (
                      <img
                        src={formImageUrl}
                        alt="Category preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain object-center"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-neutral-300" />
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleImageFileSelect}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isUploadingImage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B4F47]" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-[#0B4F47]" />
                        )}
                        <span>{isUploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                      </button>

                      {formImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormImageUrl('');
                            setFormImageStoragePath('');
                          }}
                          className="px-2.5 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer"
                        >
                          Remove Image
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={formImageUrl}
                      onChange={(e) => {
                        setFormImageUrl(e.target.value);
                        setFormImageStoragePath('');
                      }}
                      placeholder="Or paste image URL (https://... or /assets/...)"
                      className="w-full px-3 py-1.5 border border-neutral-300 rounded-xl bg-white text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block font-semibold text-neutral-700 mb-1">
                  Storefront Status
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormStatus('active')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      formStatus === 'active'
                        ? 'border-[#0B4F47] bg-[#E6F7F2] text-[#0B4F47]'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Active</span>
                    </div>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      Visible in navigation &amp; storefront
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormStatus('hidden')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      formStatus === 'hidden'
                        ? 'border-amber-600 bg-amber-50 text-amber-900'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hidden</span>
                    </div>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      Removed from customer views only
                    </p>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-neutral-200 bg-[#F7FAF9] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingCategory}
                onClick={closeEditorModal}
                className="px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingCategory || isUploadingImage}
                onClick={handleSaveCategory}
                className="px-5 py-2 rounded-xl bg-[#0B4F47] hover:bg-[#07352F] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingCategory && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isSavingCategory
                    ? 'Saving...'
                    : editingCategory
                    ? 'Save Category Changes'
                    : 'Create Category'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Category Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-neutral-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingCategory) setDeleteTarget(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-delete-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-neutral-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="px-6 py-4 border-b border-neutral-200 bg-rose-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h4 id="category-delete-title" className="text-sm font-extrabold">
                  Delete Category &ldquo;{deleteTarget.name}&rdquo;
                </h4>
              </div>
              <button
                type="button"
                disabled={isDeletingCategory}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete confirmation"
                className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {deleteError}
                </div>
              )}

              {deleteTargetCounts.total > 0 ? (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                    <strong>{deleteTargetCounts.total}</strong>{' '}
                    {deleteTargetCounts.total === 1 ? 'product is' : 'products are'} currently assigned to{' '}
                    <strong>{deleteTarget.name}</strong>. Products and order history will never be deleted. Choose how to handle these products before removing this category:
                  </div>

                  <div className="space-y-2.5">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        otherReassignOptions.length === 0
                          ? 'opacity-50 cursor-not-allowed bg-neutral-50 border-neutral-200'
                          : reassignmentMode === 'reassign'
                          ? 'border-[#0B4F47] bg-[#E6F7F2]/60'
                          : 'border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="category-delete-mode"
                        disabled={otherReassignOptions.length === 0}
                        checked={reassignmentMode === 'reassign'}
                        onChange={() => setReassignmentMode('reassign')}
                        className="mt-0.5 accent-[#0B4F47]"
                      />
                      <div className="flex-1 space-y-2">
                        <div>
                          <p className="font-bold text-neutral-900">
                            Reassign products to another category
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            Moves all {deleteTargetCounts.total} product(s) to the selected category immediately.
                          </p>
                        </div>

                        {reassignmentMode === 'reassign' && otherReassignOptions.length > 0 && (
                          <select
                            value={targetCategoryId}
                            onChange={(e) => setTargetCategoryId(e.target.value)}
                            className="w-full px-3 py-2 border border-neutral-300 rounded-xl bg-white font-semibold text-neutral-800"
                          >
                            {otherReassignOptions.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.name}
                                {opt.status === 'hidden' ? ' (Hidden)' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        reassignmentMode === 'uncategorized'
                          ? 'border-[#0B4F47] bg-[#E6F7F2]/60'
                          : 'border-neutral-200 hover:bg-neutral-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="category-delete-mode"
                        checked={reassignmentMode === 'uncategorized'}
                        onChange={() => setReassignmentMode('uncategorized')}
                        className="mt-0.5 accent-[#0B4F47]"
                      />
                      <div>
                        <p className="font-bold text-neutral-900">
                          Keep products as &ldquo;Uncategorized&rdquo;
                        </p>
                        <p className="text-[11px] text-neutral-500">
                          Products remain available and editable under Uncategorized.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              ) : (
                <p className="text-neutral-600 leading-relaxed">
                  Are you sure you want to permanently delete the category{' '}
                  <strong>{deleteTarget.name}</strong>? No products are currently assigned to this category, and existing order history will remain untouched.
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-neutral-200 bg-[#F7FAF9] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeletingCategory}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingCategory}
                onClick={handleConfirmDelete}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingCategory && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isDeletingCategory
                    ? 'Deleting...'
                    : deleteTargetCounts.total > 0
                    ? 'Apply & Delete Category'
                    : 'Delete Category'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
