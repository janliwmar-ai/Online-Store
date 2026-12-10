import React, { useState } from 'react';
import {
  ShoppingBag,
  User as UserIcon,
  Shield,
  Search,
  X,
  Menu,
  Truck,
  Package,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useStore } from '../context/StoreContext.tsx';

interface HeaderProps {
  activeCategoryView?: string | null;
  onNavigateHome: () => void;
  onOpenCategoryPage: (categoryName: string) => void;
  onHeaderSearchSubmit?: (query: string) => void;
  onOpenAuth: (view?: 'login' | 'register') => void;
  onOpenAdmin: () => void;
  onOpenAbout: () => void;
  onOpenContact: () => void;
  onOpenTracking?: (waybill?: string) => void;
  onOpenMyAccount?: () => void;
  onOpenOrderHistory?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeCategoryView = null,
  onNavigateHome,
  onOpenCategoryPage,
  onHeaderSearchSubmit,
  onOpenAuth,
  onOpenAdmin,
  onOpenAbout,
  onOpenContact,
  onOpenTracking,
  onOpenMyAccount,
  onOpenOrderHistory,
}) => {
  const { user, isAdmin, logout } = useAuth();
  const { totalItemsCount, setIsCartOpen } = useCart();
  const { settings, categories, searchTerm, setSearchTerm } = useStore();

  const [showBanner, setShowBanner] = useState(true);
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [categoriesDropdownOpen, setCategoriesDropdownOpen] = useState(false);

  const handleGoHome = () => {
    setMobileMenuOpen(false);
    setCategoriesDropdownOpen(false);
    onNavigateHome();
  };

  const handleSelectCategory = (categoryName: string) => {
    setMobileMenuOpen(false);
    setCategoriesDropdownOpen(false);
    onOpenCategoryPage(categoryName);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    setCategoriesDropdownOpen(false);
    if (onHeaderSearchSubmit) {
      onHeaderSearchSubmit(searchTerm);
    } else {
      onOpenCategoryPage('all');
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#0B4F47]/10 shadow-2xs">
      {/* Dismissible Store Announcement Bar (from Store Settings) */}
      {showBanner && settings.showAnnouncement && settings.announcementBanner && (
        <div className="bg-[#07352F] text-[#E6F7F2] text-xs py-2 px-4 flex items-center justify-between">
          <div className="w-6 shrink-0" />
          <p className="text-center font-medium truncate px-2 mx-auto tracking-tight">
            {settings.announcementBanner}
          </p>
          <button
            onClick={() => setShowBanner(false)}
            aria-label="Dismiss announcement"
            className="w-6 h-6 flex items-center justify-center text-[#99D6C9] hover:text-white rounded-md transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Single-Row Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-18 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Store Logo & Brand Name */}
        <button
          type="button"
          onClick={handleGoHome}
          className="flex items-center gap-3 text-left rounded-xl shrink-0 group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0B4F47]"
        >
          <div className="h-10 w-12 sm:h-11 sm:w-14 rounded-xl overflow-hidden flex items-center justify-center bg-white border border-[#0B4F47]/15 shadow-2xs group-hover:border-[#0B4F47]/35 transition-colors shrink-0 p-1">
            <img
              src="/assets/aistudio/bubbleogo.png_2K_20261020144829_db75bb48.jpg"
              alt={settings.businessName || 'BubblesClean Essentials'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </div>
          <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#0B4F47] whitespace-nowrap">
            {settings.businessName || 'BubblesClean Essentials'}
          </span>
        </button>

        {/* Zone 2: Primary Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#2A3B39]"
        >
          <button
            type="button"
            onClick={handleGoHome}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategoryView === null
                ? 'border-[#84CC16] text-[#0B4F47] font-semibold'
                : 'border-transparent hover:text-[#0B4F47] hover:border-[#84CC16]'
            }`}
          >
            Home
          </button>

          <button
            type="button"
            onClick={() => handleSelectCategory('all')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategoryView === 'all'
                ? 'border-[#84CC16] text-[#0B4F47] font-semibold'
                : 'border-transparent hover:text-[#0B4F47] hover:border-[#84CC16]'
            }`}
          >
            Shop
          </button>

          {/* Categories Dropdown connected to live DB categories */}
          <div
            className="relative"
            onMouseEnter={() => setCategoriesDropdownOpen(true)}
            onMouseLeave={() => setCategoriesDropdownOpen(false)}
          >
            <button
              type="button"
              onClick={() => handleSelectCategory('all')}
              className={`py-1 flex items-center gap-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeCategoryView !== null && activeCategoryView !== 'all'
                  ? 'border-[#84CC16] text-[#0B4F47] font-semibold'
                  : 'border-transparent hover:text-[#0B4F47] hover:border-[#84CC16]'
              }`}
            >
              <span>Categories</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#526461] transition-transform duration-150 ${
                  categoriesDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {categoriesDropdownOpen && categories.length > 0 && (
              <div className="absolute left-0 top-full pt-2 w-64 z-50">
                <div className="bg-white border border-[#0B4F47]/12 rounded-2xl shadow-xl py-2 animate-in fade-in slide-in-from-top-1 duration-150">
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('all')}
                    className={`w-full text-left px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeCategoryView === 'all'
                        ? 'bg-[#E6F7F2] text-[#0B4F47]'
                        : 'text-[#0B4F47] hover:bg-[#E6F7F2]/60'
                    }`}
                  >
                    All Products
                  </button>
                  <div className="my-1 border-t border-neutral-100" />
                  {categories.map((cat) => {
                    const isCurrent =
                      activeCategoryView !== null &&
                      activeCategoryView.toLowerCase() === cat.name.toLowerCase();
                    return (
                      <button
                        type="button"
                        key={cat.id}
                        onClick={() => handleSelectCategory(cat.name)}
                        className={`w-full text-left px-4 py-2 text-xs transition-colors cursor-pointer truncate ${
                          isCurrent
                            ? 'bg-[#E6F7F2] text-[#0B4F47] font-bold'
                            : 'text-[#2A3B39] hover:bg-[#E6F7F2]/60 hover:text-[#0B4F47]'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onOpenAbout}
            className="py-1 hover:text-[#0B4F47] border-b-2 border-transparent hover:border-[#84CC16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            About Us
          </button>

          <button
            onClick={onOpenContact}
            className="py-1 hover:text-[#0B4F47] border-b-2 border-transparent hover:border-[#84CC16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Contact Us
          </button>
        </nav>

        {/* Zone 3: Search, My Account & Shopping Cart */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Quick Search */}
          {showSearchInput ? (
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <input
                type="text"
                placeholder="Search kits, liquids, supplies..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                autoFocus
                className="w-36 sm:w-56 max-w-[calc(100vw-160px)] pl-8 pr-8 py-1.5 text-xs bg-[#F5F8F7] text-[#182423] border border-[#0B4F47]/20 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0B4F47]/25 focus:bg-white transition-all"
              />
              <Search className="w-3.5 h-3.5 text-[#526461] absolute left-2.5 pointer-events-none" />
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setShowSearchInput(false);
                }}
                aria-label="Close search"
                className="w-5 h-5 flex items-center justify-center text-[#526461] hover:text-[#182423] absolute right-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              onClick={() => setShowSearchInput(true)}
              aria-label="Search products"
              title="Search products"
              className="p-2 text-[#2A3B39] hover:text-[#0B4F47] hover:bg-[#E6F7F2]/70 rounded-xl transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </button>
          )}

          {/* My Account Button / Authenticated User Menu */}
          <div className="relative">
            {user ? (
              <div>
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className="flex items-center gap-2 py-1.5 px-3 rounded-xl border border-[#0B4F47]/15 bg-[#F5F8F7] hover:bg-[#E6F7F2] text-xs font-semibold text-[#182423] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <div className="w-5 h-5 rounded-full bg-[#0B4F47] text-white flex items-center justify-center font-bold text-[10px]">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden sm:inline max-w-[96px] truncate">
                    {user.name.split(' ')[0]}
                  </span>
                </button>

                {userDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white border border-[#0B4F47]/15 rounded-2xl shadow-xl py-2 z-50 text-xs text-[#2A3B39] animate-in fade-in slide-in-from-top-1 duration-150">
                    <div className="px-4 py-2.5 border-b border-neutral-100">
                      <p className="font-bold text-[#182423] truncate">{user.name}</p>
                      <p className="text-[#526461] truncate text-[11px]">{user.email}</p>
                      <p className="mt-1 text-[11px] text-[#0B4F47] font-semibold">
                        {user.role === 'admin' ? 'Administrator Account' : 'Customer Account'}
                      </p>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          if (onOpenMyAccount) {
                            onOpenMyAccount();
                          } else {
                            onOpenAuth('login');
                          }
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-[#E6F7F2]/60 text-[#182423] transition-colors flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <UserIcon className="w-3.5 h-3.5 text-[#0B4F47]" />
                          My Account
                        </span>
                        <span className="text-[10px] text-[#6B7D7A]">Profile</span>
                      </button>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          if (onOpenOrderHistory) {
                            onOpenOrderHistory();
                          } else {
                            onOpenAuth('login');
                          }
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-[#E6F7F2]/60 text-[#182423] transition-colors flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <Package className="w-3.5 h-3.5 text-[#0B4F47]" />
                          Order History
                        </span>
                        <span className="text-[10px] text-[#6B7D7A]">Orders</span>
                      </button>

                      <button
                        onClick={() => {
                          setUserDropdownOpen(false);
                          onOpenTracking?.('');
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-[#E6F7F2]/60 text-[#182423] transition-colors flex items-center gap-2.5 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5 text-[#0B4F47]" />
                        <span>Track Waybill</span>
                      </button>

                      {isAdmin && (
                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            onOpenAdmin();
                          }}
                          className="w-full text-left px-4 py-2 hover:bg-[#E6F7F2] text-[#0B4F47] font-bold flex items-center justify-between cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Shield className="w-3.5 h-3.5" />
                            Admin Dashboard
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="border-t border-neutral-100 my-1" />

                    <button
                      onClick={() => {
                        setUserDropdownOpen(false);
                        logout();
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-rose-50 text-rose-700 font-medium transition-colors cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => onOpenAuth('login')}
                className="flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold text-[#182423] hover:text-[#0B4F47] hover:bg-[#E6F7F2]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserIcon className="w-4 h-4 text-[#0B4F47]" />
                <span className="hidden sm:inline">My Account</span>
              </button>
            )}
          </div>

          {/* Admin Portal Shortcut (shown when logged in as Admin) */}
          {isAdmin && (
            <button
              onClick={onOpenAdmin}
              className="hidden md:flex items-center gap-1.5 py-2 px-3 rounded-xl border border-[#0B4F47]/20 bg-[#E6F7F2]/60 text-xs font-semibold text-[#0B4F47] hover:bg-[#E6F7F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Open Administrator Dashboard"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}

          {/* Shopping Cart Button with Item Count */}
          <button
            onClick={() => setIsCartOpen(true)}
            aria-label="Open shopping cart"
            className="relative flex items-center gap-2 py-2 px-3.5 bg-[#0B4F47] hover:bg-[#083C36] text-white rounded-xl text-xs font-semibold transition-all shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4 text-[#A3E635]" />
            <span className="hidden sm:inline">Cart</span>
            <span className="px-1.5 py-0.5 bg-[#A3E635] text-[#072E29] rounded-md font-bold text-[10px] leading-none tabular-nums">
              {totalItemsCount}
            </span>
          </button>

          {/* Mobile Hamburger Menu Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 text-[#182423] hover:text-[#0B4F47] hover:bg-[#E6F7F2]/70 rounded-xl transition-colors cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Collapsible Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-[#0B4F47]/10 px-4 pt-4 pb-6 space-y-4 shadow-lg animate-in slide-in-from-top-2 duration-150">
          <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#182423]">
            <button
              type="button"
              onClick={handleGoHome}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => handleSelectCategory('all')}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              Shop / Products
            </button>
            <button
              type="button"
              onClick={() => handleSelectCategory('all')}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenTracking?.('');
              }}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              Track Order
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAbout();
              }}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              About Us
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenContact();
              }}
              className="p-3 text-left bg-[#F5F8F7] rounded-xl hover:bg-[#E6F7F2] hover:text-[#0B4F47] transition-colors cursor-pointer"
            >
              Contact Us
            </button>
          </div>

          {categories.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-neutral-100">
              <p className="text-[11px] font-bold text-[#526461] px-1">Shop by Category</p>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat.name)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      activeCategoryView &&
                      activeCategoryView.toLowerCase() === cat.name.toLowerCase()
                        ? 'bg-[#0B4F47] text-white'
                        : 'bg-[#E6F7F2]/60 text-[#0B4F47] hover:bg-[#E6F7F2]'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {user ? (
            <div className="p-3.5 bg-[#E6F7F2]/50 border border-[#0B4F47]/15 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#182423]">
                <span className="truncate">{user.name}</span>
                <span className="text-[11px] text-[#0B4F47] font-medium">
                  {user.role === 'admin' ? 'Administrator' : 'Customer'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (onOpenMyAccount) onOpenMyAccount();
                    else onOpenAuth('login');
                  }}
                  className="p-2.5 bg-white border border-[#0B4F47]/15 rounded-xl text-[#182423] hover:bg-[#F5F8F7] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#0B4F47]" />
                  <span>My Account</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (onOpenOrderHistory) onOpenOrderHistory();
                    else onOpenAuth('login');
                  }}
                  className="p-2.5 bg-white border border-[#0B4F47]/15 rounded-xl text-[#182423] hover:bg-[#F5F8F7] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5 text-[#0B4F47]" />
                  <span>Orders</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth('login');
              }}
              className="w-full py-2.5 px-4 bg-[#0B4F47] text-white text-xs font-semibold rounded-xl hover:bg-[#083C36] transition-colors cursor-pointer"
            >
              Sign In / Create Account
            </button>
          )}

          <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs text-[#526461]">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAdmin();
              }}
              className="text-[#0B4F47] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Administrator Access</span>
            </button>
            {user && (
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="text-rose-700 font-medium cursor-pointer"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
