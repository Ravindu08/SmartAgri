/* ==================================================================================
 * SmartAgri — Marketplace  (Real DB-backed via /api/marketplace/*)
 * ================================================================================== */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import useSWR, { mutate } from 'swr';
import CustomSelect from '../components/CustomSelect';
import useDialogDismiss from '../hooks/useDialogDismiss';
import PayDialog from '../components/PayDialog';
import { SkeletonListingGrid, SkeletonRows } from '../components/Skeleton';
import { relativeTime } from '../utils/relativeTime';
import { celebrate } from '../utils/celebrate';
import { tiltHandlers } from '../utils/tilt';
import { CROP_EMOJI } from '../data/cropData';
import {
  request,
  getAuthSession,
  getActiveRole,
  setActiveRole,
  getUserRoles,
} from '../services/api';
import {
  Leaf,
  Tractor,
  Store,
  User,
  Sprout,
  Plus,
  Package,
  MapPin,
  ShoppingCart,
  Send,
  Check,
  X,
  MessageSquare,
  Package2,
  ArrowRight,
  CheckCircle2,
  History,
  Trash2,
  Archive,
  ArchiveRestore,
} from 'lucide-react';
import '../styles/marketplace.css';
import '../styles/marketplace-motion.css';
import { useHelpTour } from '../components/tour/HelpProvider';
import { formatDate, formatDayMonth } from '../utils/formatDate';
import { personName, singularUnit } from '../utils/labels';
import { useLiveEvents } from '../hooks/useLive';
import { useConfirm } from '../components/ConfirmDialog';
import { ORDER_EVENTS } from '../services/live';

// ── constants ─────────────────────────────────────────────────────────────────
const ORDER_STATUS_FLOW = ['Pending', 'Confirmed', 'Delivered', 'Completed'];
const CROP_TYPES = ['Vegetable', 'Grain', 'Fruit', 'Spice', 'Herb', 'Legume', 'Other'];
const PRODUCT_TYPES = [
  'Fertilizer',
  'Pesticide',
  'Herbicide',
  'Fungicide',
  'Seed',
  'Equipment',
  'Other',
];

// ── extra UI strings (filters, reviews, rating, toasts) ──────────────────────
let CUR_LANG = 'en';
const MX = {
  en: {
    newest: 'Newest first',
    priceAsc: 'Price: Low to High',
    priceDesc: 'Price: High to Low',
    rating: 'Seller rating',
    searchName: 'Search by name…',
    minPrice: 'Min price (Rs.)',
    maxPrice: 'Max price (Rs.)',
    districtPh: 'District…',
    allCats: 'All categories',
    clear: '✕ Clear',
    showMore: 'Show more',
    reviewsTitle: 'Seller Reviews',
    reviewsDesc: (r, c) => `${r} ★ average from ${c} rating${c === 1 ? '' : 's'}`,
    loading: 'Loading…',
    noReviews: 'No written reviews yet.',
    locationPh: 'e.g. Anuradhapura',
    descPh: 'Quality, harvest date, grade…',
    imgTooBig: 'Image must be under 2 MB',
    onlyAvail: (q, u) => `Only ${q} ${u} available`,
    deletedToast: (n) => `"${n}" deleted.`,
    typeNote: 'Type a note first',
    noteSent: 'Note sent.',
    pickStar: 'Please select a star rating',
    thanksRating: '⭐ Thanks for rating!',
    rateExp: 'Rate your experience',
    sellerLbl: 'Seller',
    commentPh: 'Leave a comment (optional)…',
    submitting: 'Submitting…',
    submitRating: 'Submit Rating',
    orderMarked: (s) => `Order marked as ${s}`,
    acceptOffer: 'Accept offer',
    sellerOffers: (p) => `The seller offers Rs. ${p}. Accept it, or cancel the order.`,
    awaitingBuyer: (p) => `Waiting for the buyer to accept your offer of Rs. ${p}.`,
    cat: {},
    st: {},
  },
  si: {
    newest: 'අලුත්ම මුලින්',
    priceAsc: 'මිල: අඩු සිට වැඩි',
    priceDesc: 'මිල: වැඩි සිට අඩු',
    rating: 'විකුණුම්කරුගේ ඇගයීම',
    searchName: 'නම අනුව සොයන්න…',
    minPrice: 'අවම මිල (රු.)',
    maxPrice: 'උපරිම මිල (රු.)',
    districtPh: 'දිස්ත්‍රික්කය…',
    allCats: 'සියලු කාණ්ඩ',
    clear: '✕ ඉවත් කරන්න',
    showMore: 'තවත් පෙන්වන්න',
    reviewsTitle: 'විකුණුම්කරුගේ සමාලෝචන',
    reviewsDesc: (r, c) => `ඇගයීම් ${c}කින් සාමාන්‍යය ${r} ★`,
    loading: 'පූරණය වෙමින්…',
    noReviews: 'තවම ලිඛිත සමාලෝචන නැත.',
    locationPh: 'උදා. අනුරාධපුරය',
    descPh: 'ගුණාත්මකභාවය, අස්වනු නෙළූ දිනය, ශ්‍රේණිය…',
    imgTooBig: 'රූපය 2 MB ට අඩු විය යුතුය',
    onlyAvail: (q, u) => `${q} ${u} ක් පමණක් තිබේ`,
    deletedToast: (n) => `"${n}" මකා දමන ලදී.`,
    typeNote: 'පළමුව සටහනක් ටයිප් කරන්න',
    noteSent: 'සටහන යැව්වා.',
    pickStar: 'කරුණාකර තරු ඇගයීමක් තෝරන්න',
    thanksRating: '⭐ ඇගයීමට ස්තූතියි!',
    rateExp: 'ඔබේ අත්දැකීම ඇගයීමට ලක් කරන්න',
    sellerLbl: 'විකුණුම්කරු',
    commentPh: 'අදහසක් දමන්න (අත්‍යවශ්‍ය නොවේ)…',
    submitting: 'යවමින්…',
    submitRating: 'ඇගයීම යවන්න',
    orderMarked: (s) => `ඇණවුම ${s} ලෙස සලකුණු කළා`,
    acceptOffer: 'දීමනාව පිළිගන්න',
    sellerOffers: (p) => `විකුණුම්කරු රු. ${p} ක මිලක් ඉදිරිපත් කරයි. එය පිළිගන්න, නැතහොත් ඇණවුම අවලංගු කරන්න.`,
    awaitingBuyer: (p) => `ඔබේ රු. ${p} දීමනාව ගැනුම්කරු පිළිගන්නා තෙක් රැඳී සිටී.`,
    cat: {
      Vegetable: 'එළවළු',
      Grain: 'ධාන්‍ය',
      Fruit: 'පළතුරු',
      Spice: 'කුළුබඩු',
      Herb: 'ඖෂධීය පැළ',
      Legume: 'රනිල බෝග',
      Other: 'වෙනත්',
      Fertilizer: 'පොහොර',
      Pesticide: 'කෘමිනාශක',
      Herbicide: 'වල් නාශක',
      Fungicide: 'දිලීර නාශක',
      Seed: 'බීජ',
      Equipment: 'උපකරණ',
    },
    st: { Active: 'සක්‍රිය', Reserved: 'වෙන් කළ', Sold: 'විකුණා අවසන්', Archived: 'සංරක්ෂිත' },
  },
  ta: {
    newest: 'புதியவை முதலில்',
    priceAsc: 'விலை: குறைவு முதல் அதிகம்',
    priceDesc: 'விலை: அதிகம் முதல் குறைவு',
    rating: 'விற்பனையாளர் மதிப்பீடு',
    searchName: 'பெயரால் தேடுங்கள்…',
    minPrice: 'குறைந்தபட்ச விலை (ரூ.)',
    maxPrice: 'அதிகபட்ச விலை (ரூ.)',
    districtPh: 'மாவட்டம்…',
    allCats: 'அனைத்து வகைகளும்',
    clear: '✕ அழி',
    showMore: 'மேலும் காட்டு',
    reviewsTitle: 'விற்பனையாளர் மதிப்புரைகள்',
    reviewsDesc: (r, c) => `${c} மதிப்பீடுகளில் சராசரி ${r} ★`,
    loading: 'ஏற்றுகிறது…',
    noReviews: 'இன்னும் எழுத்து மதிப்புரைகள் இல்லை.',
    locationPh: 'எ.கா. அனுராதபுரம்',
    descPh: 'தரம், அறுவடை தேதி, தரநிலை…',
    imgTooBig: 'படம் 2 MB க்கும் குறைவாக இருக்க வேண்டும்',
    onlyAvail: (q, u) => `${q} ${u} மட்டுமே உள்ளது`,
    deletedToast: (n) => `"${n}" நீக்கப்பட்டது.`,
    typeNote: 'முதலில் ஒரு குறிப்பை எழுதுங்கள்',
    noteSent: 'குறிப்பு அனுப்பப்பட்டது.',
    pickStar: 'நட்சத்திர மதிப்பீட்டைத் தேர்வுசெய்யுங்கள்',
    thanksRating: '⭐ மதிப்பிட்டதற்கு நன்றி!',
    rateExp: 'உங்கள் அனுபவத்தை மதிப்பிடுங்கள்',
    sellerLbl: 'விற்பனையாளர்',
    commentPh: 'கருத்து சேர்க்கவும் (விருப்பம்)…',
    submitting: 'சமர்ப்பிக்கிறது…',
    submitRating: 'மதிப்பீட்டைச் சமர்ப்பி',
    orderMarked: (s) => `ஆர்டர் ${s} எனக் குறிக்கப்பட்டது`,
    acceptOffer: 'விலையை ஏற்கவும்',
    sellerOffers: (p) =>
      `விற்பனையாளர் ரூ. ${p} விலையை வழங்குகிறார். அதை ஏற்கவும் அல்லது ஆர்டரை ரத்து செய்யவும்.`,
    awaitingBuyer: (p) => `உங்கள் ரூ. ${p} விலையை வாங்குபவர் ஏற்கும் வரை காத்திருக்கிறது.`,
    cat: {
      Vegetable: 'காய்கறி',
      Grain: 'தானியம்',
      Fruit: 'பழம்',
      Spice: 'மசாலா',
      Herb: 'மூலிகை',
      Legume: 'பயறு வகை',
      Other: 'மற்றவை',
      Fertilizer: 'உரம்',
      Pesticide: 'பூச்சிக்கொல்லி',
      Herbicide: 'களைக்கொல்லி',
      Fungicide: 'பூஞ்சைக்கொல்லி',
      Seed: 'விதை',
      Equipment: 'உபகரணங்கள்',
    },
    st: {
      Active: 'செயலில்',
      Reserved: 'ஒதுக்கப்பட்டது',
      Sold: 'விற்றுத் தீர்ந்தது',
      Archived: 'காப்பகப்படுத்தப்பட்டது',
    },
  },
};
const mx = () => MX[CUR_LANG] || MX.en;
const catLabel = (c) => mx().cat[c] || c;
const stLabel = (s) => mx().st[s] || s;
const catOptions = (list) => list.map((c) => ({ value: c, label: catLabel(c) }));

// ── multilingual strings ───────────────────────────────────────────────────────
const M = {
  en: {
    badge: '🛒 Crop Marketplace',
    title: 'Buying and selling agricultural products',
    sub: 'Connect with farmers and traders. Explore fresh produce, negotiate prices, and manage your orders — all in one place.',
    headerTitle: 'Marketplace',
    headerSub: 'SmartAgri · Crop Marketplace',
    landOwner: 'Land Owner',
    trader: 'Trader',
    guest: 'Guest',
    actAs: 'Acting as',
    loggedInRole: 'Logged in to this role.',
    agriProduct: 'Agricultural Product',
    loginLink: 'Log in',
    registerLink: 'Register',
    demoWarning: '⚠️ You are browsing as a guest. Log in or register to buy or list products.',
    addListingTitle: 'Add a Crop Listing',
    addListingSub: 'List your harvest for traders to browse and purchase.',
    addProductTitle: 'Add a Product Listing',
    addProductSub: 'List fertilizers, pesticides, seeds or other agricultural supplies.',
    cropName: 'Crop name',
    productName: 'Product name',
    cropType: 'Crop type',
    productCategory: 'Category',
    quantity: 'Quantity',
    unit: 'Unit',
    pricePerUnit: 'Price / unit (Rs.)',
    location: 'Location',
    description: 'Description',
    imageLabel: 'Product Image (optional)',
    imageHint: 'Upload photo (max 2MB)',
    publishListing: 'Publish Listing',
    listingInProgress: 'Publishing…',
    requiredFields: 'Name, quantity and price are required.',
    listed: 'listed on the marketplace.',
    yourListing: 'Your listing',
    cannotBuyOwn: 'You cannot buy your own listing',
    noListingsOwner: 'No crop listings yet. Add your first listing above.',
    noListingsTrader: 'No crops listed yet. Check back soon.',
    noProductsTrader: 'No products listed yet. Add your first product above.',
    noProductsOwner: 'No agricultural products listed yet. Check back soon.',
    loadingCrops: 'Loading listings…',
    sendRequest: 'Send Purchase Request',
    sendBuyRequest: 'Send Buy Request',
    soldOut: 'Sold Out',
    sending: 'Sending…',
    sendRequestBtn: 'Send Request',
    requestInvalid: 'Enter a valid quantity and price.',
    estimatedTotal: 'Estimated total',
    available: 'available',
    soldLabel: 'Sold',
    reservedLabel: 'Reserved',
    ownerTabs: ['My Listings', 'Browse', 'Incoming Orders', 'History', 'My Purchases'],
    buyersOfCrops: 'Crops are bought by traders.',
    buyersOfProducts: 'Farm supplies are bought by land owners.',
    traderTabs: ['Browse', 'My Products', 'My Orders', 'History', 'Incoming Requests'],
    availableCrops: 'Crop Listings',
    availableProducts: 'Agricultural Products',
    loadingOrders: 'Loading orders…',
    noOrdersYet: 'No orders yet.',
    noHistoryYet: 'No completed orders yet.',
    buyer: 'Buyer',
    seller: 'Seller',
    qty: 'Qty',
    price: 'Price',
    total: 'Total',
    status: 'Status',
    orderDate: 'Date',
    markDelivered: 'Mark as Delivered',
    rateSeller: 'Rate Seller',
    listedBy: (name) => `Listed by ${name}`,
    optional: '(optional)',
    requestSent: (label) => `${label} sent!`,
    confirmComplete: 'Confirm Receipt',
    histTotal: 'Total Orders',
    histCompleted: 'Completed',
    histValue: 'Total Value',
    negotiate: 'Negotiate / Note',
    viewNotes: 'View notes',
    ratedLabel: 'Rated',
    noNotes: 'No notes yet.',
    buyerNote: "Buyer's Note",
    sellerNote: "Seller's Response",
    counterOffer: 'Counter offer',
    addNote: 'Add Note',
    yourNote: 'Your note…',
    yourCounter: 'Counter price (optional)',
    saving: 'Saving…',
    save: 'Send',
    deleteListing: 'Delete',
    deleteConfirm: 'Delete this listing? This cannot be undone.',
    archiveListing: 'Archive',
    restoreListing: 'Restore',
    archivedToast: 'archived — hidden from buyers.',
    restoredToast: 'is live on the marketplace again.',
    accept: 'Accept',
    reject: 'Reject',
    cancel: 'Cancel',
    confirmCancelOrder: 'Cancel this order? This cannot be undone.',
    confirmRejectOrder: 'Reject this request? This cannot be undone.',
    switchRole: 'Switch Role',
    pendingStatus: 'Pending',
    confirmedStatus: 'Confirmed',
    deliveredStatus: 'Delivered',
    completedStatus: 'Completed',
    rejectedStatus: 'Rejected',
    cancelledStatus: 'Cancelled',
    phoneAfterConfirm: 'Contact number visible once the order is confirmed',
    payNow: 'Pay Now',
    paymentPaid: '✓ Paid',
    awaitingPayment: 'Awaiting Payment',
    downloadReceipt: 'Download Receipt',
  },
  si: {
    badge: '🛒 කෘෂි වෙළඳසැල',
    title: 'කෘෂි නිෂ්පාදන මිලදී ගැනීම සහ විකිණීම',
    sub: 'ගොවීන් සහ වෙළෙන්දන් සමඟ සම්බන්ධ වන්න. නැවුම් නිෂ්පාදන පිරික්සන්න, මිල සාකච්ඡා කරන්න, ඔබේ ඇණවුම් එකම තැනකින් කළමනාකරණය කරන්න.',
    headerTitle: 'වෙළඳසැල',
    headerSub: 'SmartAgri · කෘෂි වෙළඳසැල',
    landOwner: 'ඉඩම් හිමිකරු',
    trader: 'වෙළෙන්දා',
    guest: 'ආගන්තුක',
    actAs: 'ලෙස ක්‍රියා කිරීම',
    loggedInRole: 'මෙම භූමිකාවට පිවිසී ඇත.',
    agriProduct: 'කෘෂි නිෂ්පාදනය',
    loginLink: 'පිවිසෙන්න',
    registerLink: 'ලියාපදිංචි වන්න',
    demoWarning:
      '⚠️ ඔබ ආගන්තුකයෙකු ලෙස පිරික්සමින් සිටී. මිලදී ගැනීමට හෝ නිෂ්පාදන ලැයිස්තුගත කිරීමට පිවිසෙන්න හෝ ලියාපදිංචි වන්න.',
    addListingTitle: 'බෝග ලැයිස්තුවක් එකතු කරන්න',
    addListingSub: 'වෙළෙන්දන්ට බලා මිලදී ගැනීමට ඔබේ අස්වැන්න ලැයිස්තුගත කරන්න.',
    addProductTitle: 'නිෂ්පාදන ලැයිස්තුව එකතු කරන්න',
    addProductSub: 'පොහොර, කෘමිනාශක, බීජ හෝ වෙනත් කෘෂි ද්‍රව්‍ය ලැයිස්තුගත කරන්න.',
    cropName: 'බෝග නම',
    productName: 'නිෂ්පාදන නම',
    cropType: 'බෝග වර්ගය',
    productCategory: 'කාණ්ඩය',
    quantity: 'ප්‍රමාණය',
    unit: 'ඒකකය',
    pricePerUnit: 'මිල / ඒකකය (රු.)',
    location: 'ස්ථානය',
    description: 'විස්තරය',
    imageLabel: 'නිෂ්පාදන රූපය (අත්‍යවශ්‍ය නොවේ)',
    imageHint: 'ඡායාරූපයක් උඩුගත කරන්න (උපරිම 2MB)',
    publishListing: 'ලැයිස්තුව පළ කරන්න',
    listingInProgress: 'පළ කරමින්…',
    requiredFields: 'නම, ප්‍රමාණය සහ මිල අවශ්‍යයි.',
    listed: 'වෙළඳසැලේ ලැයිස්තුගත කරන ලදී.',
    yourListing: 'ඔබේ ලැයිස්තුව',
    cannotBuyOwn: 'ඔබේම ලැයිස්තුව මිලදී ගත නොහැක',
    noListingsOwner: 'ලැයිස්තු නොමැත. ඉහතින් ඔබේ පළමු ලැයිස්තුව එකතු කරන්න.',
    noListingsTrader: 'තවම බෝග ලැයිස්තුගත කර නැත. ඉක්මනින් නැවත බලන්න.',
    noProductsTrader: 'නිෂ්පාදන නොමැත. ඉහතින් ඔබේ පළමු නිෂ්පාදනය එකතු කරන්න.',
    noProductsOwner: 'තවම කෘෂි නිෂ්පාදන ලැයිස්තුගත කර නැත. ඉක්මනින් නැවත බලන්න.',
    loadingCrops: 'ලැයිස්තු පූරණය වෙමින්…',
    sendRequest: 'මිලදී ගැනීමේ ඉල්ලීම යවන්න',
    sendBuyRequest: 'මිලදී ගැනීමේ ඉල්ලීම යවන්න',
    soldOut: 'විකුණා අවසන්',
    sending: 'යවමින්…',
    sendRequestBtn: 'ඉල්ලීම යවන්න',
    requestInvalid: 'වලංගු ප්‍රමාණයක් සහ මිලක් ඇතුළත් කරන්න.',
    estimatedTotal: 'ඇස්තමේන්තුගත මුළු මුදල',
    available: 'ලබා ගත හැකි',
    soldLabel: 'විකිණී',
    reservedLabel: 'වෙන් කළ',
    ownerTabs: ['මගේ ලැයිස්තු', 'පිරික්සන්න', 'ලැබෙන ඇණවුම්', 'ඉතිහාසය', 'මගේ මිලදී ගැනීම්'],
    buyersOfCrops: 'බෝග මිලදී ගන්නේ වෙළෙන්දන්ය.',
    buyersOfProducts: 'කෘෂි ද්‍රව්‍ය මිලදී ගන්නේ ඉඩම් හිමිකරුවන්ය.',
    traderTabs: ['පිරික්සන්න', 'මගේ නිෂ්පාදන', 'මගේ ඇණවුම්', 'ඉතිහාසය', 'එන ඉල්ලීම්'],
    availableCrops: 'බෝග ලැයිස්තු',
    availableProducts: 'කෘෂි නිෂ්පාදන',
    loadingOrders: 'ඇණවුම් පූරණය වෙමින්…',
    noOrdersYet: 'ඇණවුම් නොමැත.',
    noHistoryYet: 'සම්පූර්ණ ඇණවුම් නොමැත.',
    buyer: 'ගැනුම්කරු',
    seller: 'විකුණුම්කරු',
    qty: 'ප්‍රමාණය',
    price: 'මිල',
    total: 'මුළු',
    status: 'තත්ත්වය',
    orderDate: 'දිනය',
    markDelivered: 'භාර දුන් ලෙස සලකුණු කරන්න',
    rateSeller: 'විකුණුම්කරුට ඇගයීමක් දෙන්න',
    listedBy: (name) => `${name} විසින් ලැයිස්තුගත කළ`,
    optional: '(අත්‍යවශ්‍ය නොවේ)',
    requestSent: () => 'ඉල්ලීම යවන ලදී!',
    confirmComplete: 'ලැබුණු බව තහවුරු කරන්න',
    histTotal: 'මුළු ඇණවුම්',
    histCompleted: 'සම්පූර්ණ',
    histValue: 'මුළු වටිනාකම',
    negotiate: 'සාකච්ඡාව / සටහන',
    viewNotes: 'සටහන් බලන්න',
    ratedLabel: 'ඇගයුවා',
    noNotes: 'සටහන් නොමැත.',
    buyerNote: 'ගැනුම්කරුගේ සටහන',
    sellerNote: 'විකුණුම්කරුගේ ප්‍රතිචාරය',
    counterOffer: 'ප්‍රති-දීමනාව',
    addNote: 'සටහනක් එකතු කරන්න',
    yourNote: 'ඔබේ සටහන…',
    yourCounter: 'ප්‍රති-දීමනා මිල (අත්‍යවශ්‍ය නොවේ)',
    saving: 'සුරකිමින්…',
    save: 'යවන්න',
    deleteListing: 'මකන්න',
    deleteConfirm: 'මෙම ලැයිස්තුව මකන්නද? මෙය ආපසු හැරවිය නොහැක.',
    archiveListing: 'සංරක්ෂණය',
    restoreListing: 'නැවත සක්‍රිය කරන්න',
    archivedToast: 'සංරක්ෂණය කළා — ගැනුම්කරුවන්ට නොපෙනේ.',
    restoredToast: 'නැවත වෙළඳසැලේ සක්‍රියයි.',
    accept: 'පිළිගන්න',
    reject: 'ප්‍රතික්ෂේප',
    cancel: 'අවලංගු',
    confirmCancelOrder: 'මෙම ඇණවුම අවලංගු කරන්නද? මෙය ආපසු හැරවිය නොහැක.',
    confirmRejectOrder: 'මෙම ඉල්ලීම ප්‍රතික්ෂේප කරන්නද? මෙය ආපසු හැරවිය නොහැක.',
    switchRole: 'භූමිකාව මාරු කරන්න',
    pendingStatus: 'පොරොත්තුවෙන්',
    confirmedStatus: 'තහවුරු',
    deliveredStatus: 'භාර දුන්',
    completedStatus: 'සම්පූර්ණ',
    rejectedStatus: 'ප්‍රතික්ෂේප',
    cancelledStatus: 'අවලංගු',
    phoneAfterConfirm: 'ඇණවුම තහවුරු වූ පසු දුරකථන අංකය පෙන්වයි',
    payNow: 'දැන් ගෙවන්න',
    paymentPaid: '✓ ගෙවා ඇත',
    awaitingPayment: 'ගෙවීම බලාපොරොත්තුවෙන්',
    downloadReceipt: 'රිසිට්පත බාගන්න',
  },
  ta: {
    badge: '🛒 விவசாய சந்தை',
    title: 'விவசாய பொருட்களை வாங்கவும் விற்கவும்',
    sub: 'விவசாயிகள் மற்றும் வணிகர்களுடன் இணையுங்கள். புதிய விளைபொருட்களைப் பாருங்கள், விலை பேசுங்கள், உங்கள் ஆர்டர்களை ஒரே இடத்தில் நிர்வகியுங்கள்.',
    headerTitle: 'சந்தை',
    headerSub: 'SmartAgri · விவசாய சந்தை',
    landOwner: 'நில உரிமையாளர்',
    trader: 'வணிகர்',
    guest: 'விருந்தினர்',
    actAs: 'இவ்வாறு செயல்படுகிறீர்கள்',
    loggedInRole: 'இந்தப் பாத்திரத்தில் உள்நுழைந்துள்ளீர்கள்.',
    agriProduct: 'விவசாயப் பொருள்',
    loginLink: 'உள்நுழைக',
    registerLink: 'பதிவு செய்க',
    demoWarning:
      '⚠️ நீங்கள் விருந்தினராக உலாவுகிறீர்கள். வாங்க அல்லது பொருட்களைப் பட்டியலிட உள்நுழையுங்கள் அல்லது பதிவு செய்யுங்கள்.',
    addListingTitle: 'பயிர் பட்டியலைச் சேர்க்கவும்',
    addListingSub: 'வணிகர்கள் பார்த்து வாங்க உங்கள் அறுவடையைப் பட்டியலிடுங்கள்.',
    addProductTitle: 'தயாரிப்புப் பட்டியலைச் சேர்க்கவும்',
    addProductSub: 'உரங்கள், பூச்சிக்கொல்லிகள், விதைகள் அல்லது பிற விவசாயப் பொருட்களைப் பட்டியலிடுங்கள்.',
    cropName: 'பயிர் பெயர்',
    productName: 'தயாரிப்பு பெயர்',
    cropType: 'பயிர் வகை',
    productCategory: 'வகை',
    quantity: 'அளவு',
    unit: 'அலகு',
    pricePerUnit: 'விலை / அலகு (ரூ.)',
    location: 'இடம்',
    description: 'விவரம்',
    imageLabel: 'படம் (விருப்பம்)',
    imageHint: 'படம் பதிவேற்று (அதிகபட்சம் 2MB)',
    publishListing: 'பட்டியலை வெளியிடவும்',
    listingInProgress: 'வெளியிடுகிறது…',
    requiredFields: 'பெயர், அளவு மற்றும் விலை அவசியம்.',
    listed: 'சந்தையில் பட்டியலிடப்பட்டது.',
    yourListing: 'உங்கள் பட்டியல்',
    cannotBuyOwn: 'உங்கள் பட்டியலை வாங்க முடியாது',
    noListingsOwner: 'இன்னும் பயிர்ப் பட்டியல்கள் இல்லை. மேலே உங்கள் முதல் பட்டியலைச் சேர்க்கவும்.',
    noListingsTrader: 'இன்னும் பயிர்கள் பட்டியலிடப்படவில்லை. விரைவில் மீண்டும் பாருங்கள்.',
    noProductsTrader: 'இன்னும் தயாரிப்புகள் இல்லை. மேலே உங்கள் முதல் தயாரிப்பைச் சேர்க்கவும்.',
    noProductsOwner: 'இன்னும் விவசாயப் பொருட்கள் பட்டியலிடப்படவில்லை. விரைவில் மீண்டும் பாருங்கள்.',
    loadingCrops: 'பட்டியல்கள் ஏற்றுகிறது…',
    sendRequest: 'வாங்கும் கோரிக்கையை அனுப்பவும்',
    sendBuyRequest: 'வாங்கும் கோரிக்கையை அனுப்பவும்',
    soldOut: 'விற்றுத் தீர்ந்தது',
    sending: 'அனுப்புகிறது…',
    sendRequestBtn: 'கோரிக்கை அனுப்பவும்',
    requestInvalid: 'சரியான அளவு மற்றும் விலையை உள்ளிடவும்.',
    estimatedTotal: 'மதிப்பிடப்பட்ட மொத்தம்',
    available: 'கிடைக்கிறது',
    soldLabel: 'விற்கப்பட்டது',
    reservedLabel: 'ஒதுக்கப்பட்டது',
    ownerTabs: ['என் பட்டியல்கள்', 'உலாவவும்', 'வரும் ஆர்டர்கள்', 'வரலாறு', 'என் கொள்முதல்கள்'],
    buyersOfCrops: 'பயிர்களை வணிகர்கள் வாங்குகிறார்கள்.',
    buyersOfProducts: 'விவசாயப் பொருட்களை நில உரிமையாளர்கள் வாங்குகிறார்கள்.',
    traderTabs: ['உலாவவும்', 'என் தயாரிப்புகள்', 'என் ஆர்டர்கள்', 'வரலாறு', 'வரும் கோரிக்கைகள்'],
    availableCrops: 'பயிர் பட்டியல்கள்',
    availableProducts: 'விவசாய தயாரிப்புகள்',
    loadingOrders: 'ஆர்டர்கள் ஏற்றுகிறது…',
    noOrdersYet: 'ஆர்டர்கள் இல்லை.',
    noHistoryYet: 'முடிந்த ஆர்டர்கள் இல்லை.',
    buyer: 'வாங்குபவர்',
    seller: 'விற்பனையாளர்',
    qty: 'அளவு',
    price: 'விலை',
    total: 'மொத்தம்',
    status: 'நிலை',
    orderDate: 'தேதி',
    markDelivered: 'வழங்கப்பட்டது எனக் குறிக்கவும்',
    rateSeller: 'விற்பனையாளரை மதிப்பிடவும்',
    listedBy: (name) => `${name} பட்டியலிட்டது`,
    optional: '(விருப்பம்)',
    requestSent: () => 'கோரிக்கை அனுப்பப்பட்டது!',
    confirmComplete: 'பெற்றதை உறுதிப்படுத்தவும்',
    histTotal: 'மொத்த ஆர்டர்கள்',
    histCompleted: 'முடிந்தவை',
    histValue: 'மொத்த மதிப்பு',
    negotiate: 'விலை பேசு / குறிப்பு',
    viewNotes: 'குறிப்புகளைக் காணவும்',
    ratedLabel: 'மதிப்பிடப்பட்டது',
    noNotes: 'குறிப்புகள் இல்லை.',
    buyerNote: 'வாங்குபவர் குறிப்பு',
    sellerNote: 'விற்பனையாளர் பதில்',
    counterOffer: 'எதிர் விலை',
    addNote: 'குறிப்பு சேர்க்கவும்',
    yourNote: 'உங்கள் குறிப்பு…',
    yourCounter: 'எதிர் விலை (விருப்பம்)',
    saving: 'சேமிக்கிறது…',
    save: 'அனுப்பவும்',
    deleteListing: 'நீக்கவும்',
    deleteConfirm: 'இந்தப் பட்டியலை நீக்கவா? இதைத் திரும்பப் பெற முடியாது.',
    archiveListing: 'காப்பகப்படுத்தவும்',
    restoreListing: 'மீட்டமைக்கவும்',
    archivedToast: 'காப்பகப்படுத்தப்பட்டது — வாங்குபவர்களுக்குத் தெரியாது.',
    restoredToast: 'மீண்டும் சந்தையில் செயலில் உள்ளது.',
    accept: 'ஏற்கவும்',
    reject: 'நிராகரி',
    cancel: 'ரத்து செய்யவும்',
    confirmCancelOrder: 'இந்த ஆர்டரை ரத்து செய்யவா? இதைத் திரும்பப் பெற முடியாது.',
    confirmRejectOrder: 'இந்தக் கோரிக்கையை நிராகரிக்கவா? இதைத் திரும்பப் பெற முடியாது.',
    switchRole: 'பாத்திரத்தை மாற்றவும்',
    pendingStatus: 'நிலுவை',
    confirmedStatus: 'உறுதிசெய்யப்பட்டது',
    deliveredStatus: 'வழங்கப்பட்டது',
    completedStatus: 'முடிந்தது',
    rejectedStatus: 'நிராகரிக்கப்பட்டது',
    cancelledStatus: 'ரத்தானது',
    phoneAfterConfirm: 'ஆர்டர் உறுதிசெய்யப்பட்டதும் தொடர்பு எண் தெரியும்',
    payNow: 'இப்போது செலுத்தவும்',
    paymentPaid: '✓ செலுத்தப்பட்டது',
    awaitingPayment: 'கட்டணத்திற்காகக் காத்திருக்கிறது',
    downloadReceipt: 'ரசீதைப் பதிவிறக்கவும்',
  },
};

const MARKET_TOUR_T = {
  en: {
    guest: [
      {
        target: 'mp-role-pill',
        title: 'Welcome to the Marketplace',
        body: 'Browse crops and products from real farmers and traders. Log in to buy or sell.',
      },
      {
        target: 'mp-filters',
        title: 'Search & filter',
        body: 'Narrow listings by name, price range, district, or category, and sort by newest or price.',
      },
      {
        target: 'mp-listings-grid',
        title: 'Available listings',
        body: 'These are live listings you can browse right now — filter, search and check prices freely.',
      },
    ],
    owner: [
      {
        target: 'mp-role-pill',
        title: 'You’re browsing as Land Owner',
        body: 'Switch roles here anytime if your account also has Trader access.',
      },
      {
        target: 'mp-owner-tabs',
        title: 'Your marketplace tabs',
        body: 'My Listings to sell your harvest, Browse to shop for farm supplies, Incoming Orders for requests on your crops, My Purchases for what you ordered, and History.',
      },
      {
        target: 'mp-add-listing-form',
        title: 'List your harvest',
        body: 'Publish a new crop listing here — set quantity, price, location, and an optional photo.',
      },
      {
        target: 'mp-my-listings-grid',
        title: 'Manage what you’re selling',
        body: 'Every listing you have published with its status. Archive one to take it off sale, or delete it if it has no orders.',
      },
    ],
    trader: [
      {
        target: 'mp-role-pill',
        title: 'You’re browsing as Trader',
        body: 'Switch roles here anytime if your account also has Land Owner access.',
      },
      {
        target: 'mp-trader-tabs',
        title: 'Your buyer tools',
        body: 'Browse to shop, My Products to sell, Incoming Requests, My Orders and History to track everything.',
      },
      {
        target: 'mp-filters',
        title: 'Search & filter',
        body: 'Narrow listings by name, price range, district, or category, and sort by newest or price.',
      },
      {
        target: 'mp-listings-grid',
        title: 'Browse what’s on offer',
        body: 'Send a purchase request straight from any listing card.',
      },
    ],
    next: 'Next →',
    back: '← Back',
    skip: 'Skip tour',
    done: 'Got it',
    helpAria: 'Replay the guided tour',
    needHelp: 'Need Help',
  },
  si: {
    guest: [
      {
        target: 'mp-role-pill',
        title: 'වෙළඳසැලට සාදරයෙන් පිළිගනිමු',
        body: 'සැබෑ ගොවීන් සහ වෙළෙන්දන්ගේ බෝග සහ නිෂ්පාදන පිරික්සන්න. මිලදී ගැනීමට හෝ විකිණීමට පිවිසෙන්න.',
      },
      {
        target: 'mp-filters',
        title: 'සොයන්න සහ පෙරහන් කරන්න',
        body: 'නම, මිල පරාසය, දිස්ත්‍රික්කය, හෝ කාණ්ඩය අනුව ලැයිස්තු පටු කරන්න, අලුත්ම හෝ මිල අනුව අනුපිළිවෙළට සකසන්න.',
      },
      {
        target: 'mp-listings-grid',
        title: 'ලබා ගත හැකි ලැයිස්තු',
        body: 'මේවා ඔබට දැන් පිරික්සිය හැකි සජීවී ලැයිස්තු — නිදහසේ පෙරහන් කරන්න, සොයන්න සහ මිල පරීක්ෂා කරන්න.',
      },
    ],
    owner: [
      {
        target: 'mp-role-pill',
        title: 'ඔබ ඉඩම් හිමිකරු ලෙස පිරික්සමින් සිටී',
        body: 'ඔබේ ගිණුමට වෙළෙන්දෙකුගේ ප්‍රවේශයද ඇත්නම් ඕනෑම වේලාවක මෙහි භූමිකා මාරු කරන්න.',
      },
      {
        target: 'mp-owner-tabs',
        title: 'ඔබේ වෙළඳසැල් ටැබ්',
        body: 'අස්වැන්න විකිණීමට මගේ ලැයිස්තු, කෘෂි ද්‍රව්‍ය මිලදී ගැනීමට පිරික්සන්න, ඔබේ බෝග සඳහා ලැබෙන ඇණවුම්, ඔබ ඇණවුම් කළ දේ සඳහා මගේ මිලදී ගැනීම්, සහ ඉතිහාසය.',
      },
      {
        target: 'mp-add-listing-form',
        title: 'ඔබේ අස්වැන්න ලැයිස්තුගත කරන්න',
        body: 'මෙහි නව බෝග ලැයිස්තුවක් ප්‍රකාශ කරන්න — ප්‍රමාණය, මිල, ස්ථානය, සහ අවශ්‍ය නම් ඡායාරූපයක් සකසන්න.',
      },
      {
        target: 'mp-my-listings-grid',
        title: 'ඔබ විකුණන දේ කළමනාකරණය කරන්න',
        body: 'ඔබ ප්‍රකාශ කළ සෑම ලැයිස්තුවක්ම එහි තත්ත්වය සමඟ. විකිණීමෙන් ඉවත් කිරීමට සංරක්ෂණය කරන්න, නැතහොත් ඇණවුම් නොමැති නම් මකන්න.',
      },
    ],
    trader: [
      {
        target: 'mp-role-pill',
        title: 'ඔබ වෙළෙන්දෙකු ලෙස පිරික්සමින් සිටී',
        body: 'ඔබේ ගිණුමට ඉඩම් හිමිකරු ප්‍රවේශයක්ද ඇත්නම් ඕනෑම වේලාවක මෙහි භූමිකා මාරු කරන්න.',
      },
      {
        target: 'mp-trader-tabs',
        title: 'ඔබේ මිලදී ගැනීමේ මෙවලම්',
        body: 'මිලදී ගැනීමට පිරික්සන්න, විකිණීමට මගේ නිෂ්පාදන, ලැබෙන ඉල්ලීම්, මගේ ඇණවුම් සහ ඉතිහාසය.',
      },
      {
        target: 'mp-filters',
        title: 'සොයන්න සහ පෙරහන් කරන්න',
        body: 'නම, මිල පරාසය, දිස්ත්‍රික්කය, හෝ කාණ්ඩය අනුව ලැයිස්තු පටු කරන්න, අලුත්ම හෝ මිල අනුව අනුපිළිවෙළට සකසන්න.',
      },
      {
        target: 'mp-listings-grid',
        title: 'විකිණීමට ඇති දේ පිරික්සන්න',
        body: 'ඕනෑම ලැයිස්තු කාඩ්පතකින්ම මිලදී ගැනීමේ ඉල්ලීමක් යවන්න.',
      },
    ],
    next: 'ඊළඟට →',
    back: '← ආපසු',
    skip: 'මඟ හරින්න',
    done: 'තේරුණා',
    helpAria: 'මාර්ගෝපදේශය නැවත ධාවනය කරන්න',
    needHelp: 'උදව් අවශ්‍යද?',
  },
  ta: {
    guest: [
      {
        target: 'mp-role-pill',
        title: 'சந்தைக்கு வரவேற்கிறோம்',
        body: 'உண்மையான விவசாயிகள் மற்றும் வணிகர்களின் பயிர்கள் மற்றும் பொருட்களைப் பாருங்கள். வாங்க அல்லது விற்க உள்நுழையவும்.',
      },
      {
        target: 'mp-filters',
        title: 'தேடவும் & வடிகட்டவும்',
        body: 'பெயர், விலை வரம்பு, மாவட்டம் அல்லது வகை மூலம் பட்டியல்களைக் குறுக்கவும், புதியது அல்லது விலை அடிப்படையில் வரிசைப்படுத்தவும்.',
      },
      {
        target: 'mp-listings-grid',
        title: 'கிடைக்கும் பட்டியல்கள்',
        body: 'இவை இப்போது நீங்கள் பார்க்கக்கூடிய நேரடி பட்டியல்கள் — சுதந்திரமாக வடிகட்டவும், தேடவும், விலைகளைச் சரிபார்க்கவும்.',
      },
    ],
    owner: [
      {
        target: 'mp-role-pill',
        title: 'நீங்கள் நில உரிமையாளராகப் பார்க்கிறீர்கள்',
        body: 'உங்கள் கணக்கிற்கு வணிகர் அணுகலும் இருந்தால் எப்போது வேண்டுமானாலும் இங்கே பாத்திரங்களை மாற்றவும்.',
      },
      {
        target: 'mp-owner-tabs',
        title: 'உங்கள் சந்தை தாவல்கள்',
        body: 'அறுவடையை விற்க என் பட்டியல்கள், விவசாயப் பொருட்களை வாங்க உலாவு, உங்கள் பயிர்களுக்கான வரும் ஆர்டர்கள், நீங்கள் ஆர்டர் செய்தவற்றுக்கு என் கொள்முதல்கள், மற்றும் வரலாறு.',
      },
      {
        target: 'mp-add-listing-form',
        title: 'உங்கள் அறுவடையைப் பட்டியலிடுங்கள்',
        body: 'இங்கே புதிய பயிர் பட்டியலை வெளியிடுங்கள் — அளவு, விலை, இடம் மற்றும் விருப்பமான புகைப்படத்தை அமைக்கவும்.',
      },
      {
        target: 'mp-my-listings-grid',
        title: 'நீங்கள் விற்பதை நிர்வகிக்கவும்',
        body: 'நீங்கள் வெளியிட்ட ஒவ்வொரு பட்டியலும் அதன் நிலையுடன். விற்பனையிலிருந்து நீக்க காப்பகப்படுத்தவும், அல்லது ஆர்டர்கள் இல்லையெனில் நீக்கவும்.',
      },
    ],
    trader: [
      {
        target: 'mp-role-pill',
        title: 'நீங்கள் வணிகராகப் பார்க்கிறீர்கள்',
        body: 'உங்கள் கணக்கிற்கு நில உரிமையாளர் அணுகலும் இருந்தால் எப்போது வேண்டுமானாலும் இங்கே பாத்திரங்களை மாற்றவும்.',
      },
      {
        target: 'mp-trader-tabs',
        title: 'உங்கள் வாங்குதல் கருவிகள்',
        body: 'வாங்க உலாவு, விற்க என் தயாரிப்புகள், வரும் கோரிக்கைகள், அனைத்தையும் கண்காணிக்க எனது ஆர்டர்கள் மற்றும் வரலாறு.',
      },
      {
        target: 'mp-filters',
        title: 'தேடவும் & வடிகட்டவும்',
        body: 'பெயர், விலை வரம்பு, மாவட்டம் அல்லது வகை மூலம் பட்டியல்களைக் குறுக்கவும், புதியது அல்லது விலை அடிப்படையில் வரிசைப்படுத்தவும்.',
      },
      {
        target: 'mp-listings-grid',
        title: 'கிடைப்பவற்றைப் பாருங்கள்',
        body: 'எந்தவொரு பட்டியல் அட்டையிலிருந்தும் நேரடியாக வாங்குதல் கோரிக்கையை அனுப்பவும்.',
      },
    ],
    next: 'அடுத்து →',
    back: '← பின்',
    skip: 'தவிர்',
    done: 'சரி',
    helpAria: 'வழிகாட்டலை மீண்டும் இயக்கு',
    needHelp: 'உதவி வேண்டுமா?',
  },
};

// ── API helpers ────────────────────────────────────────────────────────────────
const authFetcher = (url) => request(url);
const publicFetcher = (url) =>
  fetch(`${import.meta.env.VITE_API_URL || ''}${url}`).then(async (r) => {
    if (!r.ok) throw new Error('Failed to load');
    return r.json();
  });

async function apiPost(path, body, method = 'POST') {
  return request(path, { method, body: JSON.stringify(body) });
}

async function exportReceiptPDF(order) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const price = order.agreed_price ?? order.counter_offer_price ?? order.proposed_price ?? 0;
  const total = order.requested_quantity * price;

  doc.setFontSize(20);
  doc.setTextColor(26, 122, 74);
  doc.text('SmartAgri — Payment Receipt', 14, 18);
  doc.setFontSize(12);
  doc.setTextColor(60, 60, 60);
  doc.text(`Order: ${order.listing_name}`, 14, 28);
  doc.text(`Seller: ${order.seller_name}`, 14, 35);
  doc.text(`Buyer: ${order.buyer_name}`, 14, 42);
  doc.text(`Paid on: ${order.paid_at ? formatDate(order.paid_at) : '—'}`, 14, 49);

  doc.setDrawColor(200);
  doc.line(14, 55, pageW - 14, 55);

  let y = 65;
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text('Item', 14, y);
  doc.text('Qty', 110, y);
  doc.text('Unit Price', 140, y);
  doc.text('Total', 175, y);
  y += 4;
  doc.line(14, y, pageW - 14, y);
  y += 8;

  doc.setTextColor(40);
  doc.setFontSize(11);
  doc.text(order.listing_name || '—', 14, y);
  doc.text(`${order.requested_quantity} ${order.unit ?? ''}`.trim(), 110, y);
  doc.text(`Rs. ${Number(price).toLocaleString()}`, 140, y);
  doc.text(`Rs. ${Number(total).toLocaleString()}`, 175, y);

  y += 14;
  doc.line(14, y, pageW - 14, y);
  y += 8;
  doc.setFontSize(13);
  doc.setTextColor(26, 122, 74);
  doc.text(`Total Paid: Rs. ${Number(total).toLocaleString()}`, 14, y);

  doc.save(
    `receipt-${(order.listing_name || 'order').replace(/\s+/g, '_')}-${order.id?.slice(-6) || ''}.pdf`,
  );
}

function refreshListings() {
  mutate((key) => typeof key === 'string' && key.startsWith('/api/marketplace/listings'));
}
function refreshOrders() {
  mutate('/api/marketplace/orders');
}

// ── Toast (self-contained) ─────────────────────────────────────────────────────
let toastSeq = 0,
  toastState = [];
const toastSubs = new Set();
function emitToasts() {
  toastState = [...toastState];
  toastSubs.forEach((fn) => fn());
}
function pushToast(type, message) {
  const id = ++toastSeq;
  toastState = [...toastState, { id, type, message }];
  emitToasts();
  setTimeout(() => {
    toastState = toastState.filter((t) => t.id !== id);
    emitToasts();
  }, 3200);
}
const toast = { success: (m) => pushToast('success', m), error: (m) => pushToast('error', m) };

function Toaster() {
  const toasts = useSyncExternalStore(
    (cb) => {
      toastSubs.add(cb);
      return () => toastSubs.delete(cb);
    },
    () => toastState,
    () => toastState,
  );
  return (
    <div
      style={{
        position: 'fixed',
        top: 'calc(var(--nav-h, 72px) + 12px)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            borderRadius: 8,
            fontSize: 14,
            fontWeight: 500,
            boxShadow: '0 4px 16px rgba(0,0,0,.15)',
            background: t.type === 'success' ? '#16a34a' : '#dc2626',
            color: '#fff',
          }}
        >
          {t.type === 'success' ? <CheckCircle2 size={16} /> : <X size={16} />}
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ── Inline UI primitives ───────────────────────────────────────────────────────
function Btn({ variant = 'primary', size = 'md', disabled, children, className = '', ...rest }) {
  const base =
    'inline-flex items-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50';
  const v = {
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
    outline: 'border border-input bg-background text-foreground hover:bg-accent',
    danger: 'bg-destructive text-white hover:bg-destructive/90',
    ghost: 'text-muted-foreground hover:text-foreground hover:bg-accent',
  };
  const s = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm', lg: 'px-5 py-2.5 text-sm' };
  return (
    <button
      disabled={disabled}
      className={`${base} ${v[variant]} ${s[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

function Card({ className = '', children, ...rest }) {
  return (
    <div className={`rounded-xl border bg-card shadow-sm ${className}`} {...rest}>
      {children}
    </div>
  );
}

function Badge({ color = 'default', children }) {
  const colors = {
    default: 'bg-secondary text-secondary-foreground',
    green: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
    purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
    muted: 'bg-muted text-muted-foreground',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${colors[color] || colors.default}`}
    >
      {children}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <div className="grid content-start gap-1.5">
      <label className="text-sm font-medium text-foreground">{label}</label>
      {children}
    </div>
  );
}

function Input({ className = '', ...rest }) {
  return (
    <input
      className={`flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

function Textarea({ className = '', ...rest }) {
  return (
    <textarea
      className={`flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`}
      style={{ fontFamily: 'inherit' }}
      {...rest}
    />
  );
}

function Select({ options, className = '', value, onChange, ...rest }) {
  return (
    <CustomSelect className={className} value={value} onChange={onChange} {...rest}>
      {options.map((o) =>
        typeof o === 'string' ? (
          <option key={o} value={o}>
            {o}
          </option>
        ) : (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ),
      )}
    </CustomSelect>
  );
}

function Modal({ open, onClose, title, desc, children }) {
  useDialogDismiss(open, onClose);
  if (!open) return null;
  // Rendered into <body>: a card that is transformed (hover lift, entrance
  // animation) becomes the containing block for position:fixed, which used to
  // squeeze this dialog inside the card that opened it.
  return createPortal(
    <div
      className="marketplace-sprint fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      style={{ animation: 'none' }}
    >
      <div className="mkt-modal__backdrop absolute inset-0" onClick={onClose} />
      <div className="mkt-modal__panel relative z-10 w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl grid gap-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{title}</h3>
            {desc && <p className="text-sm text-muted-foreground mt-0.5">{desc}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Tabs({ tabs, value, onChange }) {
  const wrapRef = useRef(null);
  const [pill, setPill] = useState(null);
  // The highlight is one element that slides to whichever tab is active, so
  // it has to be measured rather than styled per button.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const measure = () => {
      const btn = wrap.querySelector('[data-active="true"]');
      if (btn)
        setPill({
          left: btn.offsetLeft,
          top: btn.offsetTop,
          width: btn.offsetWidth,
          height: btn.offsetHeight,
        });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, tabs.map((t) => t.label).join('|')]);

  return (
    <div ref={wrapRef} className="mkt-tabs inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {pill && <span className="mkt-tabs__pill" style={pill} aria-hidden="true" />}
      {tabs.map((t) => (
        <button
          key={t.value}
          data-active={value === t.value}
          onClick={() => onChange(t.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${value === t.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Banner shown on a listing that has no photo.
const CATEGORY_EMOJI = {
  vegetable: '🥬',
  fruit: '🍎',
  grain: '🌾',
  cereal: '🌾',
  spice: '🌶️',
  pulse: '🫘',
  seed: '🌰',
  fertil: '🧪',
  tool: '🛠️',
  equip: '🚜',
};
function listingEmoji(listing) {
  if (CROP_EMOJI[listing.crop_name]) return CROP_EMOJI[listing.crop_name];
  const type = (listing.crop_type || '').toLowerCase();
  const key = Object.keys(CATEGORY_EMOJI).find((k) => type.includes(k));
  return key ? CATEGORY_EMOJI[key] : listing.listing_type === 'product' ? '🧺' : '🌱';
}

const CARD_TILT = tiltHandlers(5);
const HERO_PRODUCE = ['🍅', '🌽', '🥕', '🌶️', '🍆', '🥬', '🌾', '🍍', '🥥', '🍌'];

// ── Status helpers ─────────────────────────────────────────────────────────────
function statusColor(s) {
  return (
    {
      Pending: 'amber',
      Confirmed: 'blue',
      Delivered: 'purple',
      Completed: 'green',
      Rejected: 'red',
      Cancelled: 'muted',
    }[s] || 'default'
  );
}
function statusLabel(s, m) {
  return (
    {
      Pending: m.pendingStatus,
      Confirmed: m.confirmedStatus,
      Delivered: m.deliveredStatus,
      Completed: m.completedStatus,
      Rejected: m.rejectedStatus,
      Cancelled: m.cancelledStatus,
    }[s] || s
  );
}
function listingStatusColor(s) {
  return { Active: 'green', Reserved: 'amber', Sold: 'muted', Archived: 'muted' }[s] || 'default';
}
// Category chip colour — greens for crops, warmer/cooler tones for supply types
function categoryColor(cropType) {
  const t = (cropType || '').toLowerCase();
  if (t.includes('veget') || t.includes('fruit')) return 'green';
  if (t.includes('grain')) return 'amber';
  if (t.includes('fertil')) return 'blue';
  if (t.includes('seed')) return 'purple';
  if (t.includes('pestic') || t.includes('fungic') || t.includes('herbic')) return 'red';
  return 'default';
}

// ── Image upload helper ────────────────────────────────────────────────────────
function ImageUpload({ value, onChange, m }) {
  function handle(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error(mx().imgTooBig);
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => onChange(ev.target.result);
    reader.readAsDataURL(file);
  }
  return (
    <Field label={m.imageLabel}>
      <div className="flex items-center gap-3">
        {value ? (
          <div className="relative">
            <img
              src={value}
              alt="preview"
              className="h-16 w-16 rounded-lg object-cover border border-input"
            />
            <button
              type="button"
              onClick={() => onChange('')}
              className="absolute -top-1.5 -right-1.5 rounded-full bg-destructive text-white text-xs w-5 h-5 flex items-center justify-center"
            >
              ×
            </button>
          </div>
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-lg border-2 border-dashed border-input text-muted-foreground text-2xl">
            📷
          </div>
        )}
        <label className="cursor-pointer rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent transition-colors">
          {m.imageHint}
          <input type="file" accept="image/*" className="hidden" onChange={handle} />
        </label>
      </div>
    </Field>
  );
}

// ── StatusTracker ──────────────────────────────────────────────────────────────
// Timestamp for each step, in ORDER_STATUS_FLOW order — created_at always
// exists (step 1 = order placed); the rest are only set once that step happens.
function stepDate(order, i) {
  const field = [order.created_at, order.accepted_at, order.delivered_at, order.completed_at][i];
  return field ? formatDayMonth(field, CUR_LANG) : null;
}

function StatusTracker({ order }) {
  const idx = ORDER_STATUS_FLOW.indexOf(order.status);
  return (
    <div className="flex items-start gap-1">
      {ORDER_STATUS_FLOW.map((s, i) => (
        <div key={s} className="flex items-start gap-1">
          <div className="flex flex-col items-center" style={{ width: '36px' }}>
            <span
              className={`flex size-5 items-center justify-center rounded-full text-[10px] font-bold ${i <= idx ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
            >
              {i < idx ? <CheckCircle2 size={10} /> : i + 1}
            </span>
            <span className="text-[10px] text-muted-foreground mt-1 whitespace-nowrap">
              {i <= idx ? stepDate(order, i) || ' ' : ' '}
            </span>
          </div>
          {i < ORDER_STATUS_FLOW.length - 1 && (
            <span className={`h-0.5 w-4 mt-2.5 ${i < idx ? 'bg-primary' : 'bg-muted'}`} />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Create Listing Form (any authenticated user) ───────────────────────────────
function CreateListingForm({ listingType = 'crop', m }) {
  const [name, setName] = useState('');
  const [type, setType] = useState(listingType === 'crop' ? CROP_TYPES[0] : PRODUCT_TYPES[0]);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('kg');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [desc, setDesc] = useState('');
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const types = listingType === 'crop' ? CROP_TYPES : PRODUCT_TYPES;

  async function submit(e) {
    e.preventDefault();
    if (!name || !qty || !price) {
      toast.error(m.requiredFields);
      return;
    }
    setBusy(true);
    try {
      await apiPost('/api/marketplace/listings', {
        crop_name: name,
        crop_type: type,
        quantity: Number(qty),
        unit,
        price_per_unit: Number(price),
        location,
        description: desc,
        image,
        listing_type: listingType,
      });
      toast.success(`"${name}" ${m.listed}`);
      setName('');
      setQty('');
      setPrice('');
      setLocation('');
      setDesc('');
      setImage('');
      refreshListings();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = listingType === 'crop' ? m.addListingTitle : m.addProductTitle;
  const sub = listingType === 'crop' ? m.addListingSub : m.addProductSub;
  const icon =
    listingType === 'crop' ? (
      <Sprout size={18} className="text-primary" />
    ) : (
      <Store size={18} className="text-primary" />
    );

  return (
    <Card>
      <div className="p-6 pb-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {icon}
          {title}
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5">{sub}</p>
      </div>
      <div className="p-6 pt-0">
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={listingType === 'crop' ? m.cropName : m.productName || 'Product name'}>
              <Input
                placeholder={
                  listingType === 'crop'
                    ? { si: 'උදා. නැවුම් තක්කාලි', ta: 'எ.கா. புதிய தக்காளி' }[CUR_LANG] ||
                      'e.g. Fresh Tomatoes'
                    : { si: 'උදා. NPK පොහොර', ta: 'எ.கா. NPK உரம்' }[CUR_LANG] ||
                      'e.g. NPK Fertilizer'
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={listingType === 'crop' ? m.cropType : m.productCategory}>
              <Select
                options={catOptions(types)}
                value={type}
                onChange={(e) => setType(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={m.quantity}>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="500"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </Field>
            <Field label={m.unit}>
              <Select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                options={
                  listingType === 'crop'
                    ? ['kg', 'ton', 'quintal', 'crate', 'bag']
                    : ['kg', 'L', 'bag', 'bottle', 'box', 'packet', 'unit']
                }
              />
            </Field>
            <Field label={m.pricePerUnit}>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="350"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </Field>
          </div>
          <Field label={m.location}>
            <Input
              placeholder={mx().locationPh}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </Field>
          <Field label={m.description}>
            <Textarea
              placeholder={mx().descPh}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              rows={2}
            />
          </Field>
          <ImageUpload value={image} onChange={setImage} m={m} />
          <div>
            <Btn type="submit" disabled={busy}>
              <Plus size={16} />
              {busy ? m.listingInProgress : m.publishListing}
            </Btn>
          </div>
        </form>
      </div>
    </Card>
  );
}

// ── Order dialog (buyer places order) ─────────────────────────────────────────
function OrderDialog({ listing, currentUserId, m }) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState(String(Math.min(listing.quantity, 50)));
  const [proposedPrice, setProposedPrice] = useState(String(listing.price_per_unit));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const total = (Number(qty) || 0) * (Number(proposedPrice) || 0);
  const isActive = listing.status === 'Active';
  const btnLabel = listing.listing_type === 'product' ? m.sendBuyRequest : m.sendRequest;

  async function submit() {
    if (!Number(qty) || !Number(proposedPrice)) {
      toast.error(m.requestInvalid);
      return;
    }
    if (Number(qty) > listing.quantity) {
      toast.error(mx().onlyAvail(listing.quantity, listing.unit));
      return;
    }
    setBusy(true);
    try {
      const newOrder = await apiPost('/api/marketplace/orders', {
        listing_id: listing.id,
        requested_quantity: Number(qty),
        proposed_price: Number(proposedPrice),
        buyer_note: note || undefined,
      });
      toast.success(m.requestSent(btnLabel));
      setOpen(false);
      mutate('/api/marketplace/orders', (prev) => [newOrder, ...(prev || [])], {
        revalidate: false,
      });
      refreshListings();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (listing.owner_id === currentUserId) {
    return <p className="text-xs text-muted-foreground text-center w-full">{m.yourListing}</p>;
  }

  return (
    <>
      <Btn className="w-full market-ask" disabled={!isActive} onClick={() => setOpen(true)}>
        <ShoppingCart size={16} />
        {!isActive ? (listing.status === 'Sold' ? m.soldOut : listing.status) : btnLabel}
      </Btn>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={btnLabel + ' — ' + listing.crop_name}
        desc={`${m.listedBy(personName(listing.owner_name, CUR_LANG))} · Rs. ${Number(listing.price_per_unit).toLocaleString()}/${singularUnit(listing.unit)}`}
      >
        <div className="grid gap-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${m.quantity} (${listing.unit})`}>
              <Input
                type="number"
                min="0.01"
                max={listing.quantity}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {listing.quantity} {listing.unit} {m.available}
              </p>
            </Field>
            <Field
              label={`${m.pricePerUnit.replace(/ ?\/ ?[^(]*\(/, ' (')} / ${singularUnit(listing.unit)}`}
            >
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={proposedPrice}
                onChange={(e) => setProposedPrice(e.target.value)}
              />
            </Field>
          </div>
          <Field label={`${m.buyerNote} ${m.optional}`}>
            <Textarea
              placeholder={m.yourNote}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </Field>
          <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
            <span className="text-muted-foreground">{m.estimatedTotal}</span>
            <span className="font-semibold">Rs. {total.toLocaleString()}</span>
          </div>
        </div>
        <div className="flex justify-end">
          <Btn onClick={submit} disabled={busy}>
            <Send size={16} />
            {busy ? m.sending : m.sendRequestBtn}
          </Btn>
        </div>
      </Modal>
    </>
  );
}

// ── Archive / restore listing ──────────────────────────────────────────────────
// A listing with orders can't be deleted (it would erase the buyers' order
// history), so archiving is how a seller takes it off the marketplace.
function ArchiveButton({ listing, m }) {
  const [busy, setBusy] = useState(false);
  const archived = listing.status === 'Archived';
  if (!archived && listing.status !== 'Active') return null; // Sold/Reserved are managed by orders
  if (listing.archived_by_admin) return null; // the server refuses to restore these
  async function toggle() {
    setBusy(true);
    try {
      await apiPost(
        `/api/marketplace/listings/${listing.id}`,
        { status: archived ? 'Active' : 'Archived' },
        'PUT',
      );
      toast.success(`"${listing.crop_name}" ${archived ? m.restoredToast : m.archivedToast}`);
      refreshListings();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Btn
      variant="outline"
      size="sm"
      onClick={toggle}
      disabled={busy}
      title={archived ? m.restoreListing : m.archiveListing}
    >
      {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
      {busy ? '…' : archived ? m.restoreListing : m.archiveListing}
    </Btn>
  );
}

// ── Delete listing dialog ──────────────────────────────────────────────────────
function DeleteDialog({ listingId, cropName, m }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    try {
      await request(`/api/marketplace/listings/${listingId}`, { method: 'DELETE' });
      toast.success(mx().deletedToast(cropName));
      setOpen(false);
      refreshListings();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Btn
        variant="danger"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={m.deleteListing}
        title={m.deleteListing}
      >
        <Trash2 size={14} aria-hidden="true" />
      </Btn>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={m.deleteListing}
        desc={m.deleteConfirm}
      >
        <div className="flex justify-end gap-2">
          <Btn variant="outline" onClick={() => setOpen(false)}>
            {m.cancel}
          </Btn>
          <Btn variant="danger" onClick={confirm} disabled={busy}>
            {busy ? '…' : m.deleteListing}
          </Btn>
        </div>
      </Modal>
    </>
  );
}

// ── Listing card ───────────────────────────────────────────────────────────────
// ── Seller reviews popover ───────────────────────────────────────────────────
function SellerReviewsButton({ userId, rating, count }) {
  const [open, setOpen] = useState(false);
  const [reviews, setReviews] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open || reviews !== null) return;
    fetch(`${import.meta.env.VITE_API_URL || ''}/api/ratings/users/${userId}/reviews`)
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load reviews');
        return r.json();
      })
      .then(setReviews)
      .catch((e) => setErr(e.message));
  }, [open, userId, reviews]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          color: 'var(--amber, #f59e0b)',
          fontWeight: 600,
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          font: 'inherit',
        }}
      >
        {' '}
        ⭐ {rating} ({count})
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={mx().reviewsTitle}
        desc={mx().reviewsDesc(rating, count)}
      >
        <div className="grid gap-3" style={{ maxHeight: '50vh', overflowY: 'auto' }}>
          {err && <p className="text-sm text-red-600">{err}</p>}
          {reviews === null && !err && (
            <p className="text-sm text-muted-foreground">{mx().loading}</p>
          )}
          {reviews?.length === 0 && (
            <p className="text-sm text-muted-foreground">{mx().noReviews}</p>
          )}
          {reviews?.map((r) => (
            <div
              key={r.id}
              style={{ borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">
                  {personName(r.rater_name, CUR_LANG)}
                </span>
                <span style={{ color: 'var(--amber, #f59e0b)', fontSize: '15px', fontWeight: 600 }}>
                  {'⭐'.repeat(r.score)}
                </span>
              </div>
              {r.comment && <p className="text-sm text-muted-foreground mt-1">{r.comment}</p>}
              <p className="text-xs text-muted-foreground mt-1">{formatDate(r.created_at)}</p>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}

function ListingCard({
  listing,
  currentUserId,
  isAuthenticated,
  m,
  showDelete = false,
  canOrder = true,
}) {
  const isOwn = listing.owner_id === currentUserId;

  return (
    <Card
      className={`mkt-card mkt-card--${listing.listing_type === 'product' ? 'product' : 'crop'} flex flex-col overflow-hidden`}
      {...CARD_TILT}
    >
      {listing.image ? (
        <div className="mkt-card__img h-40 w-full">
          <img src={listing.image} alt={listing.crop_name} className="h-full w-full object-cover" />
        </div>
      ) : (
        <div className="mkt-card__ph" aria-hidden="true">
          <span>{listingEmoji(listing)}</span>
        </div>
      )}
      <div className="p-5 pb-3 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-foreground text-balance break-words">
            {listing.crop_name}
          </h3>
          <Badge color={listingStatusColor(listing.status)}>{stLabel(listing.status)}</Badge>
        </div>
        {listing.crop_type && (
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <Badge color={categoryColor(listing.crop_type)}>{catLabel(listing.crop_type)}</Badge>
            {listing.listing_type === 'product' && (
              <span className="text-xs text-muted-foreground">{m.agriProduct}</span>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground mb-3">
          <span className="flex items-center gap-1">
            <Package size={12} />
            {listing.quantity} {listing.unit}
          </span>
          {listing.location && (
            <span className="flex items-center gap-1">
              <MapPin size={12} />
              {listing.location}
            </span>
          )}
        </div>
        {listing.description && (
          <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{listing.description}</p>
        )}
        <div className="text-2xl font-bold text-primary mb-1">
          Rs. {Number(listing.price_per_unit).toLocaleString()}
          <span className="text-sm font-normal text-muted-foreground">
            /{singularUnit(listing.unit)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mb-1">
          {mx().sellerLbl}: {listing.owner_name}
          {listing.seller_rating != null && (
            <SellerReviewsButton
              userId={listing.owner_id}
              rating={listing.seller_rating}
              count={listing.seller_rating_count}
            />
          )}
        </p>

        <div className="mt-auto flex gap-2">
          {showDelete && isOwn ? (
            <>
              <ArchiveButton listing={listing} m={m} />
              <DeleteDialog listingId={listing.id} cropName={listing.crop_name} m={m} />
            </>
          ) : null}
          {isOwn ? null : !isAuthenticated ? (
            <Link to="/login" className="mkt-card__login">
              {m.loginLink} →
            </Link>
          ) : canOrder ? (
            <OrderDialog listing={listing} currentUserId={currentUserId} m={m} />
          ) : (
            <p className="text-xs text-muted-foreground">
              {listing.listing_type === 'product' ? m.buyersOfProducts : m.buyersOfCrops}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

// ── Listings grid ──────────────────────────────────────────────────────────────
const LISTINGS_PAGE = 24;
const SORT_OPTIONS = [
  { value: 'newest', label: 'newest' },
  { value: 'price_asc', label: 'priceAsc' },
  { value: 'price_desc', label: 'priceDesc' },
  { value: 'rating', label: 'rating' },
];

function ListingsGrid({
  listingType,
  currentUserId,
  isAuthenticated,
  m,
  showDelete = false,
  canOrder = true,
}) {
  const [filters, setFilters] = useState({
    search: '',
    min_price: '',
    max_price: '',
    district: '',
    category: '',
  });
  const [sortBy, setSortBy] = useState('newest');
  // The server sends one page at a time; "Show more" asks for a longer one.
  const [pageSize, setPageSize] = useState(LISTINGS_PAGE);
  const categoryOptions = listingType === 'crop' ? CROP_TYPES : PRODUCT_TYPES;

  const swrKey = useMemo(() => {
    const p = new URLSearchParams();
    if (filters.search) p.set('search', filters.search);
    if (filters.min_price) p.set('min_price', filters.min_price);
    if (filters.max_price) p.set('max_price', filters.max_price);
    if (filters.district) p.set('district', filters.district);
    if (filters.category) p.set('crop_type', filters.category);
    p.set('listing_type', listingType);
    // Price order comes from the server so it holds across pages; seller rating is
    // sorted here, among the listings already loaded.
    if (sortBy === 'price_asc' || sortBy === 'price_desc') p.set('sort', sortBy);
    p.set('limit', String(pageSize));
    return `/api/marketplace/listings?${p.toString()}`;
  }, [filters, listingType, sortBy, pageSize]);

  // Any change to what is asked for starts again from the first page.
  useEffect(() => setPageSize(LISTINGS_PAGE), [filters, sortBy]);

  const { data, isLoading } = useSWR(swrKey, publicFetcher, { keepPreviousData: true });
  const hasMore = (data || []).length >= pageSize;
  const listings = (data || [])
    .filter((l) => (l.listing_type || 'crop') === listingType)
    .sort((a, b) => {
      if (sortBy === 'price_asc') return a.price_per_unit - b.price_per_unit;
      if (sortBy === 'price_desc') return b.price_per_unit - a.price_per_unit;
      if (sortBy === 'rating') return (b.seller_rating || 0) - (a.seller_rating || 0);
      return new Date(b.created_at) - new Date(a.created_at);
    });

  return (
    <>
      {/* Filter bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '16px',
          alignItems: 'center',
        }}
        data-tour={listingType === 'crop' ? 'mp-filters' : undefined}
      >
        <input
          type="text"
          placeholder={mx().searchName}
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          style={{
            flex: '1 1 160px',
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--input-bg)',
            color: 'var(--text)',
            fontSize: '15px',
          }}
        />
        <input
          type="number"
          placeholder={mx().minPrice}
          value={filters.min_price}
          onChange={(e) => setFilters((f) => ({ ...f, min_price: e.target.value }))}
          style={{
            flex: '1 1 120px',
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--input-bg)',
            color: 'var(--text)',
            fontSize: '15px',
          }}
        />
        <input
          type="number"
          placeholder={mx().maxPrice}
          value={filters.max_price}
          onChange={(e) => setFilters((f) => ({ ...f, max_price: e.target.value }))}
          style={{
            flex: '1 1 120px',
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--input-bg)',
            color: 'var(--text)',
            fontSize: '15px',
          }}
        />
        <input
          type="text"
          placeholder={mx().districtPh}
          value={filters.district}
          onChange={(e) => setFilters((f) => ({ ...f, district: e.target.value }))}
          style={{
            flex: '1 1 120px',
            padding: '7px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--input-bg)',
            color: 'var(--text)',
            fontSize: '15px',
          }}
        />
        <Select
          style={{ flex: '1 1 150px' }}
          value={filters.category}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
          options={[{ value: '', label: mx().allCats }, ...catOptions(categoryOptions)]}
        />
        <Select
          style={{ flex: '1 1 170px' }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          options={SORT_OPTIONS.map((o) => ({ value: o.value, label: mx()[o.label] }))}
        />
        {(filters.search ||
          filters.min_price ||
          filters.max_price ||
          filters.district ||
          filters.category) && (
          <button
            type="button"
            onClick={() =>
              setFilters({ search: '', min_price: '', max_price: '', district: '', category: '' })
            }
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--muted)',
              cursor: 'pointer',
              fontSize: '15px',
            }}
          >
            {mx().clear}
          </button>
        )}
      </div>

      {isLoading ? (
        <SkeletonListingGrid count={6} />
      ) : listings.length === 0 ? (
        <Card>
          <div className="py-12 text-center text-sm text-muted-foreground">
            {listingType === 'crop'
              ? showDelete
                ? m.noListingsOwner
                : m.noListingsTrader
              : showDelete
                ? m.noProductsTrader
                : m.noProductsOwner}
          </div>
        </Card>
      ) : (
        <div className="mkt-grid">
          {listings.map((l) => (
            <ListingCard
              key={l.id}
              listing={l}
              currentUserId={currentUserId}
              isAuthenticated={isAuthenticated}
              m={m}
              showDelete={showDelete}
              canOrder={canOrder}
            />
          ))}
        </div>
      )}
      {hasMore && !isLoading && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setPageSize((n) => n + LISTINGS_PAGE)}
            style={{
              padding: '8px 22px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--text)',
              cursor: 'pointer',
              fontSize: '15px',
            }}
          >
            {mx().showMore}
          </button>
        </div>
      )}
    </>
  );
}

// ── My Listings grid (seller's own listings) ───────────────────────────────────
function MyListingsGrid({ listingType, m }) {
  const { data, isLoading } = useSWR('/api/marketplace/listings/me', authFetcher);
  const listings = (data || []).filter((l) => (l.listing_type || 'crop') === listingType);

  if (isLoading) return <SkeletonListingGrid count={3} />;
  if (listings.length === 0) {
    return (
      <Card>
        <div className="py-12 text-center text-sm text-muted-foreground">
          {listingType === 'crop' ? m.noListingsOwner : m.noProductsTrader}
        </div>
      </Card>
    );
  }
  return (
    <div className="mkt-grid">
      {listings.map((l) => (
        <Card key={l.id} className="mkt-card flex flex-col overflow-hidden" {...CARD_TILT}>
          {l.image ? (
            <div className="mkt-card__img h-36 w-full">
              <img src={l.image} alt={l.crop_name} className="h-full w-full object-cover" />
            </div>
          ) : (
            <div className="mkt-card__ph" aria-hidden="true">
              <span>{listingEmoji(l)}</span>
            </div>
          )}
          <div className="p-4 flex flex-col flex-1">
            <div className="flex items-start justify-between gap-2 mb-1">
              <h3 className="font-semibold text-foreground">{l.crop_name}</h3>
              <Badge color={listingStatusColor(l.status)}>{stLabel(l.status)}</Badge>
            </div>
            {l.crop_type && (
              <div className="mb-1">
                <Badge color={categoryColor(l.crop_type)}>{catLabel(l.crop_type)}</Badge>
              </div>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground mb-2">
              <span>
                {l.quantity} {l.unit}
              </span>
              {l.location && (
                <span className="flex items-center gap-1">
                  <MapPin size={10} />
                  {l.location}
                </span>
              )}
            </div>
            <div className="text-xl font-bold text-primary mb-1">
              Rs. {Number(l.price_per_unit).toLocaleString()}
              <span className="text-xs font-normal text-muted-foreground">
                /{singularUnit(l.unit)}
              </span>
            </div>
            <div className="mt-auto pt-2 flex justify-end gap-2">
              <ArchiveButton listing={l} m={m} />
              <DeleteDialog listingId={l.id} cropName={l.crop_name} m={m} />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

// ── Negotiation dialog ─────────────────────────────────────────────────────────
function NegotiationDialog({ order, isSeller, currentUserId, m }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [counter, setCounter] = useState('');
  const [busy, setBusy] = useState(false);
  const [thread, setThread] = useState(null);
  const [threadErr, setThreadErr] = useState('');
  // A closed order keeps its thread to read, but takes no more notes.
  const canWrite = order.status === 'Pending' || order.status === 'Confirmed';

  async function loadThread() {
    try {
      const rows = await request(`/api/marketplace/orders/${order.id}/negotiation`);
      setThread(rows);
    } catch (err) {
      setThreadErr(err.message);
    }
  }

  useEffect(() => {
    if (open) loadThread();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The other side's notes appear while the dialog is open. What is typed stays.
  useLiveEvents(['negotiation.message'], loadThread, open);

  async function send() {
    if (!note) {
      toast.error(mx().typeNote);
      return;
    }
    setBusy(true);
    try {
      await apiPost(`/api/marketplace/orders/${order.id}/negotiation`, {
        message: note,
        proposed_price: counter ? Number(counter) : undefined,
      });
      toast.success(mx().noteSent);
      setNote('');
      setCounter('');
      await loadThread();
      refreshOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Btn variant="outline" size="sm" onClick={() => setOpen(true)}>
        <MessageSquare size={14} />
        {canWrite ? m.negotiate : m.viewNotes}
      </Btn>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={canWrite ? m.negotiate : m.viewNotes}
        desc={`${order.listing_name} · ${order.requested_quantity} ${order.unit ?? 'units'} @ Rs. ${Number(order.agreed_price ?? order.counter_offer_price ?? order.proposed_price ?? 0).toLocaleString()}`}
      >
        <div className="grid gap-3">
          <div className="grid gap-2" style={{ maxHeight: '45vh', overflowY: 'auto' }}>
            {threadErr && <p className="text-sm text-red-600">{threadErr}</p>}
            {thread === null && !threadErr && (
              <p className="text-sm text-muted-foreground">{mx().loading}</p>
            )}
            {thread?.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">{m.noNotes}</p>
            )}
            {thread?.map((msg) => {
              const mine = msg.sender_id === currentUserId;
              return (
                <div
                  key={msg.id}
                  className="rounded-md border bg-muted/50 p-3"
                  style={{ marginLeft: mine ? '20%' : 0, marginRight: mine ? 0 : '20%' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {personName(msg.sender_name, CUR_LANG)}
                    </p>
                    <p className="text-xs text-muted-foreground">{relativeTime(msg.created_at)}</p>
                  </div>
                  <p className="text-sm mt-1">{msg.message}</p>
                  {msg.proposed_price && (
                    <p className="text-xs mt-1 text-primary font-medium">
                      Offer: Rs. {Number(msg.proposed_price).toLocaleString()}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {canWrite ? (
            <div className="grid gap-2 border-t pt-3">
              <p className="text-xs font-semibold text-muted-foreground">{m.addNote}</p>
              <Textarea
                placeholder={m.yourNote}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
              {/* The price is fixed once the order is confirmed */}
              {isSeller && order.status === 'Pending' && (
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder={m.yourCounter}
                  value={counter}
                  onChange={(e) => setCounter(e.target.value)}
                />
              )}
              <Btn onClick={send} disabled={busy} size="sm">
                <Send size={14} />
                {busy ? m.saving : m.save}
              </Btn>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}

// ── Order card ─────────────────────────────────────────────────────────────────
function RatingModal({ order, onClose }) {
  useDialogDismiss(true, () => onClose(false));
  const [score, setScore] = useState(0);
  const [hovered, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!score) {
      toast.error(mx().pickStar);
      return;
    }
    setBusy(true);
    try {
      await request(`/api/ratings/orders/${order.id}`, {
        method: 'POST',
        body: JSON.stringify({ score, comment: comment.trim() || undefined }),
      });
      setDone(true);
      setTimeout(() => onClose(true), 1200);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--card)',
          borderRadius: '16px',
          padding: '28px',
          width: '100%',
          maxWidth: '400px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {done ? (
          <div style={{ textAlign: 'center', fontSize: '32px' }}>{mx().thanksRating}</div>
        ) : (
          <>
            <h3 style={{ margin: '0 0 8px', color: 'var(--text)', fontSize: '18px' }}>
              {mx().rateExp}
            </h3>
            <p style={{ margin: '0 0 16px', color: 'var(--muted)', fontSize: '15px' }}>
              {order.listing_name} · {mx().sellerLbl}: {personName(order.seller_name, CUR_LANG)}
            </p>
            <div
              style={{
                display: 'flex',
                gap: '8px',
                marginBottom: '16px',
                justifyContent: 'center',
              }}
            >
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-label={`${s} / 5`}
                  aria-pressed={score === s}
                  onClick={() => setScore(s)}
                  onMouseEnter={() => setHover(s)}
                  onMouseLeave={() => setHover(0)}
                  style={{
                    fontSize: '28px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    transform: (hovered || score) >= s ? 'scale(1.2)' : 'scale(1)',
                    transition: 'transform 0.1s',
                    filter: (hovered || score) >= s ? 'none' : 'grayscale(1)',
                  }}
                >
                  ⭐
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              placeholder={mx().commentPh}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--input-bg)',
                color: 'var(--text)',
                fontSize: '15px',
                fontFamily: 'inherit',
                resize: 'vertical',
                marginBottom: '12px',
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'none',
                  color: 'var(--muted)',
                  cursor: 'pointer',
                  fontSize: '15px',
                }}
              >
                {CUR_LANG === 'si' ? 'අවලංගු කරන්න' : CUR_LANG === 'ta' ? 'ரத்து செய்யவும்' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={busy || !score}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'var(--green-primary)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '15px',
                  fontWeight: 600,
                  opacity: !score || busy ? 0.6 : 1,
                }}
              >
                {busy ? mx().submitting : mx().submitRating}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function OrderCard({ order, currentUserId, m, showHistory = false }) {
  const isSeller = order.seller_id === currentUserId;
  const isBuyer = order.buyer_id === currentUserId;
  const isPaid = order.payment_status === 'Paid';
  const [busy, setBusy] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [rated, setRated] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  // Briefly ring-flash the status badge when the status actually changes
  const [statusFlash, setStatusFlash] = useState(false);
  const prevStatusRef = useRef(order.status);
  useEffect(() => {
    if (prevStatusRef.current !== order.status) {
      setStatusFlash(true);
      prevStatusRef.current = order.status;
      const id = setTimeout(() => setStatusFlash(false), 1000);
      return () => clearTimeout(id);
    }
  }, [order.status]);

  // A counter-offer waits for the buyer; the seller cannot accept their own price.
  const offerOpen = order.status === 'Pending' && order.counter_offer_price != null;

  async function updateStatus(newStatus, extra) {
    // Both end the order for good, so one stray click should not be enough.
    const question = { Cancelled: m.confirmCancelOrder, Rejected: m.confirmRejectOrder }[newStatus];
    if (
      question &&
      !(await confirm({
        message: question,
        confirmLabel: newStatus === 'Cancelled' ? m.cancel : m.reject,
      }))
    )
      return;
    setBusy(true);
    try {
      await apiPost(
        `/api/marketplace/orders/${order.id}/status`,
        { status: newStatus, ...extra },
        'PUT',
      );
      toast.success(mx().orderMarked(statusLabel(newStatus, m)));
      if (newStatus === 'Completed') celebrate();
      refreshOrders();
    } catch (err) {
      toast.error(err.message);
      refreshOrders();
    } finally {
      setBusy(false);
    }
  }

  const effectivePrice =
    order.agreed_price ?? order.counter_offer_price ?? order.proposed_price ?? 0;
  const totalVal = order.requested_quantity * effectivePrice;

  return (
    <Card>
      {confirmDialog}
      <div className="p-4 grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-foreground break-words">
                {order.listing_name}
              </span>
              <span className={statusFlash ? 'status-flash' : undefined}>
                <Badge color={statusColor(order.status)}>{statusLabel(order.status, m)}</Badge>
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {order.requested_quantity} {order.unit ?? 'units'} · Rs.{' '}
              {Number(effectivePrice).toLocaleString()}/{singularUnit(order.unit)} ={' '}
              <span className="font-medium text-foreground">Rs. {totalVal.toLocaleString()}</span>
            </p>
            {(order.status === 'Confirmed' ||
              order.status === 'Delivered' ||
              order.status === 'Completed') && (
              <p
                className="text-xs mt-0.5"
                style={{ color: isPaid ? 'var(--green-primary)' : 'var(--amber, #b45309)' }}
              >
                {isPaid ? m.paymentPaid : `⏳ ${m.awaitingPayment}`}
              </p>
            )}
            <p className="text-xs text-muted-foreground mt-0.5">
              {isSeller
                ? `${m.buyer}: ${personName(order.buyer_name, CUR_LANG)}`
                : `${m.seller}: ${personName(order.seller_name, CUR_LANG)}`}
              {' · '}
              {formatDate(order.created_at)}
            </p>
            {isSeller &&
              (order.buyer_phone ? (
                <p className="text-xs mt-0.5" style={{ color: 'var(--green-primary)' }}>
                  📞 {order.buyer_phone}
                </p>
              ) : (
                order.status === 'Pending' && (
                  <p className="text-xs mt-0.5 text-muted-foreground">🔒 {m.phoneAfterConfirm}</p>
                )
              ))}
            {isBuyer &&
              (order.seller_phone ? (
                <p className="text-xs mt-0.5" style={{ color: 'var(--green-primary)' }}>
                  📞 {order.seller_phone}
                </p>
              ) : (
                order.status === 'Pending' && (
                  <p className="text-xs mt-0.5 text-muted-foreground">🔒 {m.phoneAfterConfirm}</p>
                )
              ))}
          </div>
        </div>

        {!showHistory && ORDER_STATUS_FLOW.includes(order.status) && (
          <StatusTracker order={order} />
        )}

        {offerOpen && (isSeller || isBuyer) && (
          <p className="text-sm font-medium" role="status">
            {(isSeller ? mx().awaitingBuyer : mx().sellerOffers)(
              Number(order.counter_offer_price).toLocaleString(),
            )}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <NegotiationDialog
            order={order}
            isSeller={isSeller}
            currentUserId={currentUserId}
            m={m}
          />

          {/* Seller actions */}
          {isSeller && order.status === 'Pending' && (
            <>
              {!offerOpen && (
                <Btn size="sm" onClick={() => updateStatus('Confirmed')} disabled={busy}>
                  <Check size={14} />
                  {m.accept}
                </Btn>
              )}
              <Btn
                size="sm"
                variant="danger"
                onClick={() => updateStatus('Rejected')}
                disabled={busy}
              >
                <X size={14} />
                {m.reject}
              </Btn>
            </>
          )}
          {isSeller && order.status === 'Confirmed' && (
            <Btn
              size="sm"
              onClick={() => updateStatus('Delivered')}
              disabled={busy || !isPaid}
              title={!isPaid ? m.awaitingPayment : undefined}
            >
              <ArrowRight size={14} />
              {m.markDelivered}
            </Btn>
          )}

          {/* Buyer pays after the seller confirms — required before the seller can mark it Delivered */}
          {/* A seller is not left holding stock for a buyer who never pays */}
          {isSeller && order.status === 'Confirmed' && !isPaid && (
            <Btn
              size="sm"
              variant="danger"
              onClick={() => updateStatus('Cancelled')}
              disabled={busy}
            >
              <X size={14} />
              {m.cancel}
            </Btn>
          )}

          {isBuyer && order.status === 'Confirmed' && !isPaid && (
            <Btn size="sm" onClick={() => setPayOpen(true)} disabled={busy}>
              💳 {m.payNow}
            </Btn>
          )}

          {isBuyer && offerOpen && (
            <Btn
              size="sm"
              onClick={() =>
                updateStatus('Confirmed', { accepted_price: order.counter_offer_price })
              }
              disabled={busy}
            >
              <Check size={14} />
              {mx().acceptOffer}
            </Btn>
          )}

          {/* Buyer confirms receipt */}
          {isBuyer && order.status === 'Delivered' && (
            <Btn size="sm" onClick={() => updateStatus('Completed')} disabled={busy}>
              <CheckCircle2 size={14} />
              {m.confirmComplete}
            </Btn>
          )}

          {/* Buyer can cancel before delivery (stock is restored automatically) */}
          {/* A paid order can no longer be cancelled, so the button goes with the payment */}
          {isBuyer && (order.status === 'Pending' || order.status === 'Confirmed') && !isPaid && (
            <Btn
              size="sm"
              variant="danger"
              onClick={() => updateStatus('Cancelled')}
              disabled={busy}
            >
              <X size={14} />
              {m.cancel}
            </Btn>
          )}

          {/* Buyer rates completed order */}
          {isBuyer &&
            order.status === 'Completed' &&
            (rated || order.rated ? (
              <span className="text-xs text-muted-foreground self-center">⭐ {m.ratedLabel}</span>
            ) : (
              <Btn size="sm" variant="outline" onClick={() => setRatingOpen(true)}>
                ⭐ {m.rateSeller}
              </Btn>
            ))}

          {/* Either party can download a receipt once paid */}
          {isPaid && (
            <Btn size="sm" variant="outline" onClick={() => exportReceiptPDF(order)}>
              🧾 {m.downloadReceipt}
            </Btn>
          )}
        </div>
      </div>
      {ratingOpen && (
        <RatingModal
          order={order}
          onClose={(wasSuccess) => {
            setRatingOpen(false);
            if (wasSuccess) setRated(true);
          }}
        />
      )}
      {payOpen && (
        <PayDialog
          order={order}
          onClose={() => setPayOpen(false)}
          onSuccess={() => {
            setPayOpen(false);
            toast.success(m.paymentPaid.replace(/^✓\s*/, ''));
            refreshOrders();
          }}
        />
      )}
    </Card>
  );
}

// ── Orders panel ───────────────────────────────────────────────────────────────
function OrdersPanel({ currentUserId, m, historyMode = false, filterRole }) {
  const { data, isLoading } = useSWR('/api/marketplace/orders', authFetcher);
  let allOrders = data || [];

  // 'seller' → incoming requests on my listings; 'buyer' → my purchases
  if (filterRole === 'seller') allOrders = allOrders.filter((o) => o.seller_id === currentUserId);
  if (filterRole === 'buyer') allOrders = allOrders.filter((o) => o.buyer_id === currentUserId);

  const active = allOrders.filter((o) => ['Pending', 'Confirmed', 'Delivered'].includes(o.status));
  const history = allOrders.filter((o) =>
    ['Completed', 'Rejected', 'Cancelled'].includes(o.status),
  );
  const orders = historyMode ? history : active;

  if (isLoading) return <SkeletonRows count={3} />;
  if (orders.length === 0) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
          {historyMode ? <History size={24} /> : <Package2 size={24} />}
          {historyMode ? m.noHistoryYet : m.noOrdersYet}
        </div>
      </Card>
    );
  }

  // History: summary stats
  if (historyMode) {
    const completed = orders.filter((o) => o.status === 'Completed');
    const totalVal = completed.reduce(
      (s, o) => s + o.requested_quantity * (o.agreed_price ?? o.proposed_price ?? 0),
      0,
    );
    return (
      <div className="grid gap-4">
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: m.histTotal, val: orders.length },
            { label: m.histCompleted, val: completed.length },
            { label: m.histValue, val: `Rs. ${totalVal.toLocaleString()}` },
          ].map((c) => (
            <Card key={c.label}>
              <div className="py-4 text-center">
                <p className="text-2xl font-bold text-foreground">{c.val}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{c.label}</p>
              </div>
            </Card>
          ))}
        </div>
        <div className="mkt-orders">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} currentUserId={currentUserId} m={m} showHistory />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mkt-orders">
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} currentUserId={currentUserId} m={m} />
      ))}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function MarketplacePage() {
  const outlet = useOutletContext() || {};
  const lang = outlet?.lang || 'en';
  const m = M[lang] || M.en;
  CUR_LANG = lang;

  const { user } = getAuthSession();
  const isAuthenticated = !!user;
  // Guests have no socket; they see changes when they load the page.
  useLiveEvents(ORDER_EVENTS, refreshOrders, isAuthenticated);
  useLiveEvents(['listing.updated'], refreshListings, isAuthenticated);
  const sessionRole = getActiveRole();
  const role =
    sessionRole === 'Land Owner' ? 'owner' : sessionRole === 'Trader' ? 'trader' : 'guest';
  const userRoles = getUserRoles();
  const isDual = userRoles.includes('Land Owner') && userRoles.includes('Trader');

  const [, setRoleVersion] = useState(0);
  function switchToRole(r) {
    setActiveRole(r);
    setRoleVersion((v) => v + 1);
  }

  // Links can open a tab directly: ?tab=incoming (orders on my listings),
  // ?tab=purchases (orders I placed) or ?tab=history.
  const [searchParams] = useSearchParams();
  const linkedTab = searchParams.get('tab');
  const [ownerTab, setOwnerTab] = useState(
    () =>
      ({ incoming: 'orders', purchases: 'purchases', history: 'history' })[linkedTab] ||
      'my-listings',
  );
  const [traderTab, setTraderTab] = useState(
    () =>
      ({ incoming: 'incoming', purchases: 'orders', history: 'history' })[linkedTab] || 'browse',
  );
  useEffect(() => {
    if (linkedTab === 'incoming') {
      setOwnerTab('orders');
      setTraderTab('incoming');
    }
    if (linkedTab === 'purchases') {
      setOwnerTab('purchases');
      setTraderTab('orders');
    }
    if (linkedTab === 'history') {
      setOwnerTab('history');
      setTraderTab('history');
    }
  }, [linkedTab]);

  const currentUserId = user?.id ?? null;

  const marketTourT = MARKET_TOUR_T[lang] || MARKET_TOUR_T.en;
  const marketTourSteps = marketTourT[role] || marketTourT.guest;
  useHelpTour(marketTourT, marketTourSteps);

  return (
    <div className="marketplace-sprint min-h-screen bg-background">
      <Toaster />

      {/* Hero */}
      <div className="marketplace-hero">
        <div className="mkt-hero-produce" aria-hidden="true">
          {HERO_PRODUCE.map((item, i) => (
            <span key={i} style={{ '--i': i, '--s': (i * 3) % 4 }}>
              {item}
            </span>
          ))}
        </div>
        <div className="marketplace-hero-inner">
          <div className="marketplace-hero-badge">{m.badge}</div>
          <h1 className="marketplace-hero-title">{m.title}</h1>
          <p className="marketplace-hero-sub">{m.sub}</p>
        </div>
      </div>
      <div className="marketplace-hero-wave" />

      {/* Header bar */}
      <header className="border-b bg-card">
        <div className="page-wrap flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Leaf size={22} />
            </div>
            <div>
              <h2 className="text-xl font-bold leading-tight text-foreground">{m.headerTitle}</h2>
              <p className="text-xs text-muted-foreground">
                {m.headerSub}
                {isAuthenticated &&
                  ` · ${role === 'owner' ? m.landOwner : role === 'trader' ? m.trader : (sessionRole ?? user?.role)}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {isAuthenticated ? (
              <div className="flex rounded-lg border bg-muted p-1" data-tour="mp-role-pill">
                {userRoles.includes('Land Owner') && (
                  <button
                    onClick={() =>
                      isDual && role !== 'owner' ? switchToRole('Land Owner') : undefined
                    }
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${role === 'owner' ? 'bg-primary text-primary-foreground' : isDual ? 'text-muted-foreground hover:text-foreground cursor-pointer' : 'text-muted-foreground cursor-default'}`}
                  >
                    <Tractor size={15} />
                    {m.landOwner}
                  </button>
                )}
                {userRoles.includes('Trader') && (
                  <button
                    onClick={() =>
                      isDual && role !== 'trader' ? switchToRole('Trader') : undefined
                    }
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${role === 'trader' ? 'bg-primary text-primary-foreground' : isDual ? 'text-muted-foreground hover:text-foreground cursor-pointer' : 'text-muted-foreground cursor-default'}`}
                  >
                    <Store size={15} />
                    {m.trader}
                  </button>
                )}
              </div>
            ) : (
              <div
                className="flex items-center gap-1.5 rounded-lg border bg-muted px-3 py-1.5 text-sm text-muted-foreground"
                data-tour="mp-role-pill"
              >
                <User size={15} />
                {m.guest}
              </div>
            )}

            {isAuthenticated && (
              <div className="flex items-center gap-2 text-sm">
                {user?.profile_image ? (
                  <img
                    src={user.profile_image}
                    alt={user.full_name}
                    className="size-8 rounded-full object-cover ring-2 ring-primary/30"
                  />
                ) : (
                  <div className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold ring-2 ring-primary/30">
                    {(user?.full_name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="font-medium text-foreground">{user?.full_name}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="page-wrap py-6">
        {/* Role context banner */}
        {!isAuthenticated ? (
          <div className="mb-5 rounded-lg border border-amber-400 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-500/60 dark:bg-amber-950/40 dark:text-amber-300">
            {m.demoWarning}{' '}
            <Link to="/login" className="underline font-semibold ml-1">
              {m.loginLink}
            </Link>{' '}
            <span className="mx-1">·</span>
            <Link to="/register" className="underline font-semibold">
              {m.registerLink}
            </Link>
          </div>
        ) : (
          <div className="mb-5 rounded-lg border bg-accent/40 px-4 py-3 text-sm text-accent-foreground">
            {m.actAs} <strong>{user?.full_name}</strong> (
            {role === 'owner' ? m.landOwner : m.trader}). {m.loggedInRole}
          </div>
        )}

        {/* Guest view — browse only */}
        {!isAuthenticated && (
          <div className="grid gap-8">
            <div className="grid gap-3" data-tour="mp-listings-grid">
              <h2 className="mkt-section-title mkt-section-title--crop">{m.availableCrops}</h2>
              <ListingsGrid listingType="crop" currentUserId={null} isAuthenticated={false} m={m} />
            </div>
            <div className="grid gap-3">
              <h2 className="mkt-section-title mkt-section-title--product">
                {m.availableProducts}
              </h2>
              <ListingsGrid
                listingType="product"
                currentUserId={null}
                isAuthenticated={false}
                m={m}
              />
            </div>
          </div>
        )}

        {/* Land Owner view */}
        {isAuthenticated && role === 'owner' && (
          <div className="grid gap-5">
            <div data-tour="mp-owner-tabs">
              <Tabs
                value={ownerTab}
                onChange={setOwnerTab}
                tabs={[
                  { value: 'my-listings', label: m.ownerTabs[0] },
                  { value: 'browse', label: m.ownerTabs[1] },
                  { value: 'orders', label: m.ownerTabs[2] },
                  { value: 'purchases', label: m.ownerTabs[4] },
                  { value: 'history', label: m.ownerTabs[3] },
                ]}
              />
            </div>

            {ownerTab === 'my-listings' && (
              <div className="grid gap-6">
                <div data-tour="mp-add-listing-form">
                  <CreateListingForm listingType="crop" m={m} />
                </div>
                <div className="grid gap-3" data-tour="mp-my-listings-grid">
                  <h2 className="mkt-section-title mkt-section-title--crop">{m.availableCrops}</h2>
                  <MyListingsGrid listingType="crop" currentUserId={currentUserId} m={m} />
                </div>
              </div>
            )}
            {ownerTab === 'browse' && (
              <div className="grid gap-8">
                <div className="grid gap-3" data-tour="mp-listings-grid">
                  <h2 className="mkt-section-title mkt-section-title--crop">{m.availableCrops}</h2>
                  <ListingsGrid
                    listingType="crop"
                    currentUserId={currentUserId}
                    isAuthenticated
                    m={m}
                    canOrder={false}
                  />
                </div>
                <div className="grid gap-3">
                  <h2 className="mkt-section-title mkt-section-title--product">
                    {m.availableProducts}
                  </h2>
                  <ListingsGrid
                    listingType="product"
                    currentUserId={currentUserId}
                    isAuthenticated
                    m={m}
                  />
                </div>
              </div>
            )}
            {ownerTab === 'orders' && (
              <OrdersPanel currentUserId={currentUserId} m={m} filterRole="seller" />
            )}
            {ownerTab === 'purchases' && (
              <OrdersPanel currentUserId={currentUserId} m={m} filterRole="buyer" />
            )}
            {ownerTab === 'history' && (
              <OrdersPanel currentUserId={currentUserId} m={m} historyMode />
            )}
          </div>
        )}

        {/* Trader view */}
        {isAuthenticated && role === 'trader' && (
          <div className="grid gap-5">
            <div data-tour="mp-trader-tabs">
              <Tabs
                value={traderTab}
                onChange={setTraderTab}
                tabs={[
                  { value: 'browse', label: m.traderTabs[0] },
                  { value: 'my-products', label: m.traderTabs[1] },
                  { value: 'incoming', label: m.traderTabs[4] || 'Incoming Requests' },
                  { value: 'orders', label: m.traderTabs[2] },
                  { value: 'history', label: m.traderTabs[3] },
                ]}
              />
            </div>

            {traderTab === 'browse' && (
              <div className="grid gap-8">
                <div className="grid gap-3" data-tour="mp-listings-grid">
                  <h2 className="mkt-section-title mkt-section-title--crop">{m.availableCrops}</h2>
                  <ListingsGrid
                    listingType="crop"
                    currentUserId={currentUserId}
                    isAuthenticated
                    m={m}
                  />
                </div>
                <div className="grid gap-3">
                  <h2 className="mkt-section-title mkt-section-title--product">
                    {m.availableProducts}
                  </h2>
                  <ListingsGrid
                    listingType="product"
                    currentUserId={currentUserId}
                    isAuthenticated
                    m={m}
                    canOrder={false}
                  />
                </div>
              </div>
            )}
            {traderTab === 'my-products' && (
              <div className="grid gap-6">
                <CreateListingForm listingType="product" m={m} />
                <div className="grid gap-3">
                  <h2 className="mkt-section-title mkt-section-title--product">
                    {m.availableProducts}
                  </h2>
                  <MyListingsGrid listingType="product" currentUserId={currentUserId} m={m} />
                </div>
              </div>
            )}
            {traderTab === 'incoming' && (
              <OrdersPanel currentUserId={currentUserId} m={m} filterRole="seller" />
            )}
            {traderTab === 'orders' && (
              <OrdersPanel currentUserId={currentUserId} m={m} filterRole="buyer" />
            )}
            {traderTab === 'history' && (
              <OrdersPanel currentUserId={currentUserId} m={m} historyMode />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
