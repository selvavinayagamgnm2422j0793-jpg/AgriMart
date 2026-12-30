import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const LANG_STORAGE_KEY = 'uzhavan_lang';

const savedLang = (() => {
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'ta' ? 'ta' : 'en';
  } catch {
    return 'en';
  }
})();

const resources = {
  en: {
    translation: {
      brand: 'Uzhavan Harvest',
      home: 'Home',
      back: 'Back',
      allProducts: 'All Products',
      searchPlaceholder: 'Search vegetables, rice, millets, farmer, state, or district...',
      search: 'Search',
      clearSearch: 'Clear',
      filter: 'Filter',
      applyFilters: 'Apply Filters',
      clearAll: 'Clear All',
      cart: 'Cart',
      wishlist: 'Wishlist',
      signIn: 'Sign in',
      logout: 'Logout',
      logoutConfirmTitle: 'Confirm Logout',
      logoutConfirmDesc: 'Are you sure you want to sign out? Private sessions and live listeners will be cleared.',
      cancel: 'Cancel',
      confirm: 'Confirm',
      darkMode: 'Dark Mode',
      lightMode: 'Light Mode',
      language: 'Language',
      support: 'Customer Support',
      assistant: 'Assistant',
      sellOnPlatform: 'Sell on Uzhavan Harvest',
      // Customer Buttons
      addToCart: 'Add to Cart',
      buyNow: 'Buy Now',
      addToWishlist: 'Add to Wishlist',
      savedInWishlist: 'Saved in Wishlist',
      moveToCart: 'Move to Cart',
      trackOrder: 'Track Order',
      cancelOrder: 'Cancel Order',
      contactFarmer: 'Contact Farmer',
      giveFeedback: 'Give Feedback',
      downloadInvoice: 'Download Invoice',
      reorder: 'Reorder',
      // Farmer Buttons
      farmerWelcome: 'Welcome to Farmer Dashboard',
      addProduct: 'Add Product',
      editProduct: 'Edit Product',
      deleteProduct: 'Delete Product',
      archiveProduct: 'Archive Product',
      updateStock: 'Update Stock',
      updatePrice: 'Update Price',
      viewOrders: 'View Orders',
      messages: 'Messages',
      // Admin Buttons
      manageUsers: 'Manage Users',
      manageProducts: 'Manage Products',
      blockUser: 'Block User',
      unblockUser: 'Unblock User',
      viewReports: 'View Reports',
      exportCsv: 'Export CSV',
      exportPdf: 'Export PDF',
      // Tracking Stages
      stagePlaced: 'Order Placed',
      stagePayment: 'Payment Confirmed',
      stageConfirmed: 'Order Confirmed',
      stageAssigned: 'Delivery Partner Assigned',
      stagePickedUp: 'Picked Up',
      stageOutForDelivery: 'Out for Delivery',
      stageDelivered: 'Delivered',
      // Support Categories
      supportOrder: 'Order Related Support',
      supportPayment: 'Payment Related Support',
      supportDelivery: 'Delivery Related Support',
      supportFaq: 'Frequently Asked Questions',
      submitTicket: 'Submit Support Ticket',
      // Dashboards
      customerAccount: 'Customer Account',
      adminConsole: 'Admin Marketplace Console',
      farmerDashboard: 'Farmer Dashboard',
      deliveryDashboard: 'Delivery Dashboard',
      noResults: 'No matching products found',
      outOfStock: 'Out of Stock',
      inStockOnly: 'In stock only',
      apply: 'Apply',
      save: 'Save',
      close: 'Close',
      loading: 'Loading...',
      submit: 'Submit',
      verifiedPurchase: 'Verified Purchase',
    },
  },
  ta: {
    translation: {
      brand: 'உழவன் அறுவடை',
      home: 'முகப்பு',
      back: 'பின்செல்',
      allProducts: 'அனைத்துப் பொருட்கள்',
      searchPlaceholder: 'காய்கறிகள், அரிசி, சிறுதானியம், விவசாயி, மாநிலம் அல்லது மாவட்டம் தேடுக...',
      search: 'தேடு',
      clearSearch: 'அழி',
      filter: 'வடிகட்டு',
      applyFilters: 'வடிகட்டலைப் பயன்படுத்து',
      clearAll: 'அனைத்தையும் அழி',
      cart: 'கூடை',
      wishlist: 'விருப்பப் பட்டியல்',
      signIn: 'உள்நுழைக',
      logout: 'வெளியேறு',
      logoutConfirmTitle: 'வெளியேறுவதை உறுதிசெய்க',
      logoutConfirmDesc: 'நிச்சயமாக வெளியேற விரும்புகிறீர்களா? உங்கள் அமர்வு பாதுகாப்பாக மூடப்படும்.',
      cancel: 'ரத்து செய்',
      confirm: 'உறுதிசெய்',
      darkMode: 'இருண்ட பயன்முறை',
      lightMode: 'ஒளி பயன்முறை',
      language: 'மொழி',
      support: 'வாடிக்கையாளர் உதவி',
      assistant: 'உதவியாளர்',
      sellOnPlatform: 'விவசாயியாக விற்கவும்',
      // Customer Buttons
      addToCart: 'கூடையில் சேர்',
      buyNow: 'இப்போதே வாங்கு',
      addToWishlist: 'விருப்பத்தில் சேர்',
      savedInWishlist: 'விருப்பத்தில் சேமிக்கப்பட்டது',
      moveToCart: 'கூடைக்கு நகர்த்து',
      trackOrder: 'ஆர்டரைக் கண்காணி',
      cancelOrder: 'ஆர்டரை ரத்து செய்',
      contactFarmer: 'விவசாயியைத் தொடர்புகொள்',
      giveFeedback: 'கருத்துத் தெரிவி',
      downloadInvoice: 'ரசீதைப் பதிவிறக்கு',
      reorder: 'மீண்டும் ஆர்டர் செய்',
      // Farmer Buttons
      farmerWelcome: 'விவசாயி டாஷ்போர்டுக்கு வரவேற்கிறோம்',
      addProduct: 'பொருள் சேர்',
      editProduct: 'பொருளைத் திருத்து',
      deleteProduct: 'பொருளை நீக்கு',
      archiveProduct: 'காப்பகப்படுத்து',
      updateStock: 'இருப்பைப் புதுப்பி',
      updatePrice: 'விலையைப் புதுப்பி',
      viewOrders: 'ஆர்டர்களைப் பார்',
      messages: 'செய்திகள்',
      // Admin Buttons
      manageUsers: 'பயனர் மேலாண்மை',
      manageProducts: 'பொருள் மேலாண்மை',
      blockUser: 'பயனரைத் தடு',
      unblockUser: 'தடையை நீக்கு',
      viewReports: 'அறிக்கைகளைப் பார்',
      exportCsv: 'CSV பதிவிறக்கு',
      exportPdf: 'PDF பதிவிறக்கு',
      // Tracking Stages
      stagePlaced: 'ஆர்டர் செய்யப்பட்டது',
      stagePayment: 'கட்டணம் உறுதி',
      stageConfirmed: 'ஆர்டர் உறுதி',
      stageAssigned: 'டெலிவரி நபர் நியமனம்',
      stagePickedUp: 'பெறப்பட்டது',
      stageOutForDelivery: 'வழியில் உள்ளது',
      stageDelivered: 'விநியோகிக்கப்பட்டது',
      // Support Categories
      supportOrder: 'ஆர்டர் தொடர்பான உதவி',
      supportPayment: 'கட்டணம் தொடர்பான உதவி',
      supportDelivery: 'டெலிவரி தொடர்பான உதவி',
      supportFaq: 'அடிக்கடி கேட்கப்படும் கேள்விகள்',
      submitTicket: 'உதவி டிக்கெட் சமர்ப்பி',
      // Dashboards
      customerAccount: 'வாடிக்கையாளர் கணக்கு',
      adminConsole: 'நிர்வாகி கட்டுப்பாட்டு அறை',
      farmerDashboard: 'விவசாயி டாஷ்போர்டு',
      deliveryDashboard: 'டெலிவரி டாஷ்போர்டு',
      noResults: 'பொருந்தும் பொருட்கள் இல்லை',
      outOfStock: 'இருப்பு இல்லை',
      inStockOnly: 'இருப்பில் உள்ளவை மட்டும்',
      apply: 'பயன்படுத்து',
      save: 'சேமி',
      close: 'மூடு',
      loading: 'ஏற்றுகிறது...',
      submit: 'சமர்ப்பி',
      verifiedPurchase: 'சரிபார்க்கப்பட்ட கொள்முதல்',
    },
  },
};

void i18n.use(initReactI18next).init({
  resources,
  lng: savedLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export function setAppLanguage(lng: 'en' | 'ta'): void {
  void i18n.changeLanguage(lng);
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lng);
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
}

export default i18n;
