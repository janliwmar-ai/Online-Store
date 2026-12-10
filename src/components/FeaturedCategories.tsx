import React from 'react';
import { ArrowRight, ChevronRight, Package } from 'lucide-react';
import { Category, Product } from '../types/index.ts';
import { getProductPrimaryImage } from '../utils/productMedia.ts';

interface FeaturedCategoriesProps {
  categories: Category[];
  products: Product[];
  onSelectCategory: (categoryName: string) => void;
}

const FALLBACK_CATEGORY_IMAGES: Record<string, string> = {
  'dishwashing liquid making kits': '/src/assets/images/hero_diy_dishwashing_kit_1795301150132.jpg',
  'sles and surfactants': '/src/assets/images/promo_apple_degreasing_lab_1794363859376.jpg',
  'labsa and cleaning ingredients': '/src/assets/images/step_choose_kit_1795301144285.jpg',
  'salt and thickening agents': '/src/assets/images/step_receive_ingredients_1795301143781.jpg',
  'fragrance and colorants': '/src/assets/images/step_mix_create_1795301143554.jpg',
  'bottles and packaging': '/src/assets/images/hero_dishwashing_showcase_1793867869925.jpg',
  'ready-made cleaning products': '/src/assets/images/product_multisurface_cleaner_1793867871607.jpg',
  'dishwashing liquid': '/src/assets/images/product_citrus_dishwashing_1793867869885.jpg',
  'dishwashing concentrate': '/src/assets/images/product_concentrate_formula_1793867872635.jpg',
  'dishwashing refills': '/src/assets/images/product_antibacterial_refill_1793867870607.jpg',
  'cleaning products': '/src/assets/images/product_multisurface_cleaner_1793867871607.jpg',
  'household products': '/src/assets/images/promo_apple_degreasing_lab_1794363859376.jpg',
  'other merchandise': '/src/assets/images/hero_dishwashing_showcase_1793867869925.jpg',
};

export const FeaturedCategories: React.FC<FeaturedCategoriesProps> = ({
  categories,
  products,
  onSelectCategory,
}) => {
  if (!categories || categories.length === 0) {
    return null;
  }

  return (
    <section
      id="categories-section"
      className="py-14 sm:py-18 bg-[#F5F8F7] border-y border-[#0B4F47]/8"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="space-y-1.5">
            <p className="text-xs font-bold tracking-wider text-[#0B4F47]">
              Browse Product Lines
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#182423] tracking-tight">
              Shop by Category
            </h2>
            <p className="text-sm text-[#4A5D5A] max-w-xl">
              Select a category from our live store inventory to filter kits, formulas, refills, and cleaning supplies.
            </p>
          </div>

          <button
            onClick={() => onSelectCategory('all')}
            className="text-sm font-semibold text-[#0B4F47] hover:text-[#07352F] flex items-center gap-1 cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            <span>View All Products</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Live Database Categories Grid (no fake or duplicate categories) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((cat) => {
            const catNameLower = cat.name.trim().toLowerCase();
            const matchingProducts = products.filter(
              (p) =>
                (p.categoryId && p.categoryId === cat.id) ||
                (p.category || '').trim().toLowerCase() === catNameLower
            );
            const count = matchingProducts.length;
            const imageSrc =
              (cat.imageUrl && cat.imageUrl.trim()) ||
              getProductPrimaryImage(matchingProducts[0]) ||
              FALLBACK_CATEGORY_IMAGES[catNameLower] ||
              '/src/assets/images/hero_diy_dishwashing_kit_1795301150132.jpg';

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.name)}
                className="group text-left bg-white rounded-2xl border border-neutral-200/90 hover:border-[#0B4F47]/35 shadow-xs hover:shadow-lg transition-all duration-200 overflow-hidden flex flex-col justify-between cursor-pointer hover:-translate-y-0.5"
              >
                <div className="relative aspect-4/3 w-full bg-[#F8FAFA] flex items-center justify-center p-3 border-b border-neutral-100">
                  {imageSrc ? (
                    <img
                      src={imageSrc}
                      alt={cat.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full max-w-full max-h-full object-contain object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#0B4F47]">
                      <Package className="w-8 h-8 opacity-50" />
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#526461]">
                      <span className="font-semibold text-[#0B4F47] tabular-nums">
                        {count} {count === 1 ? 'Product' : 'Products'}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-[#182423] group-hover:text-[#0B4F47] transition-colors">
                      {cat.name}
                    </h3>

                    {cat.description && (
                      <p className="text-xs text-[#4A5D5A] leading-relaxed line-clamp-2">
                        {cat.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-xs font-bold text-[#0B4F47]">
                    <span>Explore Category</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
