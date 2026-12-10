export const PACKAGE_UNIT_OPTIONS = [
  { value: 'g', label: 'Gram (g)' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'mg', label: 'Milligram (mg)' },
  { value: 'mL', label: 'Milliliter (mL)' },
  { value: 'L', label: 'Liter (L)' },
  { value: 'pc', label: 'Piece (pc)' },
  { value: 'pack', label: 'Pack' },
  { value: 'bottle', label: 'Bottle' },
  { value: 'set', label: 'Set' },
  { value: 'box', label: 'Box' },
] as const;

export const SELLING_UNIT_OPTIONS = [
  { value: 'pc', label: 'Piece (pc)' },
  { value: 'bottle', label: 'Bottle' },
  { value: 'pack', label: 'Pack' },
  { value: 'box', label: 'Box' },
  { value: 'set', label: 'Set' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'g', label: 'Gram (g)' },
  { value: 'L', label: 'Liter (L)' },
  { value: 'mL', label: 'Milliliter (mL)' },
] as const;

export function formatSellingUnitLabel(
  unit?: string,
  packageQuantity?: number | null,
  packageUnit?: string | null
): string {
  const trimmed = (unit || 'pc').trim();
  const lower = trimmed.toLowerCase();
  const compactPkg = formatCompactPackageSize(packageQuantity, packageUnit);
  if (compactPkg && isWeightOrVolumeUnit(trimmed)) {
    return compactPkg;
  }
  if (!lower || lower === 'pc' || lower === 'piece') {
    return 'piece';
  }
  return trimmed;
}

export function formatUnitPrice(
  price: number,
  unit?: string,
  packageQuantity?: number | null,
  packageUnit?: string | null
): string {
  const safePrice = Number.isFinite(Number(price)) ? Number(price) : 0;
  const formattedPrice = `₱${safePrice.toLocaleString()}`;
  const compactPkg = formatCompactPackageSize(packageQuantity, packageUnit);
  if (compactPkg) {
    return `${formattedPrice} / ${compactPkg}`;
  }
  const trimmed = (unit || 'pc').trim();
  const lower = trimmed.toLowerCase();
  if (!lower || lower === 'pc' || lower === 'piece') {
    return `${formattedPrice} / pc`;
  }
  return `${formattedPrice} / ${trimmed}`;
}

export function formatQuantity(quantity: number, unit?: string): string {
  const trimmed = (unit || 'pc').trim();
  const lower = trimmed.toLowerCase();
  const safeQty = Number.isFinite(Number(quantity)) ? Number(quantity) : 0;
  const qtyStr = Number(safeQty.toFixed(4)).toString();
  if (!lower || lower === 'pc' || lower === 'piece') {
    return `${qtyStr} ${safeQty === 1 ? 'pc' : 'pcs'}`;
  }
  return `${qtyStr} ${trimmed}`;
}

export function formatPackageSize(
  packageQuantity?: number | null,
  packageUnit?: string | null
): string {
  if (
    packageQuantity === undefined ||
    packageQuantity === null ||
    !Number.isFinite(Number(packageQuantity)) ||
    Number(packageQuantity) <= 0
  ) {
    return '';
  }
  const trimmedUnit = typeof packageUnit === 'string' ? packageUnit.trim() : '';
  if (!trimmedUnit) return '';

  const qty = Number(packageQuantity);
  const qtyStr = Number(qty.toFixed(4)).toString();
  const lower = trimmedUnit.toLowerCase();

  if (lower === 'pc' || lower === 'piece' || lower === 'pcs') {
    return `${qtyStr} ${qty === 1 ? 'pc' : 'pcs'}`;
  }
  return `${qtyStr} ${trimmedUnit}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatProductDisplayName(
  name: string,
  packageQuantity?: number | null,
  packageUnit?: string | null
): string {
  const cleanName = (name || '').trim();
  if (!cleanName) return '';
  const pkgSize = formatPackageSize(packageQuantity, packageUnit);
  if (!pkgSize) return cleanName;

  const qtyStr = Number(Number(packageQuantity).toFixed(4)).toString();
  const unitClean = (packageUnit || '').trim();
  const unitVariants =
    unitClean.toLowerCase() === 'pc' || unitClean.toLowerCase() === 'piece'
      ? '(?:pcs?|pieces?)'
      : escapeRegExp(unitClean);
  const alreadyIncludedPattern = new RegExp(
    `(?:^|\\s|\\()${escapeRegExp(qtyStr)}\\s*${unitVariants}\\)?$`,
    'i'
  );
  if (alreadyIncludedPattern.test(cleanName)) {
    return cleanName;
  }

  return `${cleanName} ${pkgSize}`;
}

export function formatCompactPackageSize(
  packageQuantity?: number | null,
  packageUnit?: string | null
): string {
  if (
    packageQuantity === undefined ||
    packageQuantity === null ||
    !Number.isFinite(Number(packageQuantity)) ||
    Number(packageQuantity) <= 0
  ) {
    return '';
  }
  const trimmedUnit = typeof packageUnit === 'string' ? packageUnit.trim() : '';
  if (!trimmedUnit) return '';

  const qty = Number(packageQuantity);
  const qtyStr = Number(qty.toFixed(4)).toString();
  const lower = trimmedUnit.toLowerCase();

  if (lower === 'pc' || lower === 'piece' || lower === 'pcs') {
    return `${qtyStr}${qty === 1 ? 'pc' : 'pcs'}`;
  }
  if (['g', 'kg', 'mg', 'ml', 'l', 'oz', 'lb'].includes(lower)) {
    return `${qtyStr}${trimmedUnit}`;
  }
  return `${qtyStr} ${trimmedUnit}`;
}

export function formatStockPackageDisplay(
  stock: number,
  packageQuantity?: number | null,
  packageUnit?: string | null,
  sellingUnit?: string | null
): string {
  const safeStock = Number.isFinite(Number(stock)) ? Math.max(0, Number(stock)) : 0;
  const stockStr = Number(safeStock.toFixed(4)).toString();
  const compactPkg = formatCompactPackageSize(packageQuantity, packageUnit);
  if (compactPkg) {
    return `${stockStr} / ${compactPkg}`;
  }
  return formatQuantity(safeStock, sellingUnit ?? undefined);
}

export function isWeightOrVolumeUnit(unit?: string): boolean {
  const lower = (unit || 'pc').trim().toLowerCase();
  return ['kg', 'g', 'mg', 'l', 'ml', 'gram', 'kilogram', 'milligram', 'liter', 'milliliter'].includes(lower);
}
