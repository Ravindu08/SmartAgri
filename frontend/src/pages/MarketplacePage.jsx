/* ==================================================================================
 * SmartAgri — Marketplace  (Real DB-backed via /api/marketplace/*)
 * ================================================================================== */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import useSWR, { mutate } from 'swr';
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
import { messageText, personName, singularUnit, unitLabel } from '../utils/labels';
import { useLiveEvents } from '../hooks/useLive';
import { useConfirm } from '../components/ConfirmDialog';
import { ORDER_EVENTS } from '../services/live';
import { M, MARKET_TOUR_T, MX } from './marketplace/messages';
import {
  Badge,
  Btn,
  Card,
  Field,
  Input,
  Modal,
  Select,
  Tabs,
  Textarea,
  Toaster,
  toast,
} from './marketplace/ui';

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
const mx = () => MX[CUR_LANG] || MX.en;
const catLabel = (c) => mx().cat[c] || c;
const stLabel = (s) => mx().st[s] || s;
const catOptions = (list) => list.map((c) => ({ value: c, label: catLabel(c) }));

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
                options={(listingType === 'crop'
                  ? ['kg', 'ton', 'quintal', 'crate', 'bag']
                  : ['kg', 'L', 'bag', 'bottle', 'box', 'packet', 'unit']
                ).map((u) => ({ value: u, label: unitLabel(u, CUR_LANG) }))}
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
      toast.error(mx().onlyAvail(listing.quantity, unitLabel(listing.unit, CUR_LANG)));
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
        desc={`${m.listedBy(personName(listing.owner_name, CUR_LANG))} · Rs. ${Number(listing.price_per_unit).toLocaleString()}/${unitLabel(singularUnit(listing.unit), CUR_LANG)}`}
      >
        <div className="grid gap-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${m.quantity} (${unitLabel(listing.unit, CUR_LANG)})`}>
              <Input
                type="number"
                min="0.01"
                max={listing.quantity}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {listing.quantity} {unitLabel(listing.unit, CUR_LANG)} {m.available}
              </p>
            </Field>
            <Field
              label={`${m.pricePerUnit.replace(/ ?\/ ?[^(]*\(/, ' (')} / ${unitLabel(singularUnit(listing.unit), CUR_LANG)}`}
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
            {listing.quantity} {unitLabel(listing.unit, CUR_LANG)}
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
            /{unitLabel(singularUnit(listing.unit), CUR_LANG)}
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
                {l.quantity} {unitLabel(l.unit, CUR_LANG)}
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
                /{unitLabel(singularUnit(l.unit), CUR_LANG)}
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
        desc={`${order.listing_name} · ${order.requested_quantity} ${unitLabel(order.unit ?? 'units', CUR_LANG)} @ Rs. ${Number(order.agreed_price ?? order.counter_offer_price ?? order.proposed_price ?? 0).toLocaleString()}`}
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
                  <p className="text-sm mt-1">{messageText(msg.message, CUR_LANG)}</p>
                  {msg.proposed_price && (
                    <p className="text-xs mt-1 text-primary font-medium">
                      {mx().offerLine(Number(msg.proposed_price).toLocaleString())}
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
              {order.requested_quantity} {unitLabel(order.unit ?? 'units', CUR_LANG)} · Rs.{' '}
              {Number(effectivePrice).toLocaleString()}/
              {unitLabel(singularUnit(order.unit), CUR_LANG)} ={' '}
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
  // ?tab=purchases (orders I placed), ?tab=listings (what I sell) or ?tab=history.
  const [searchParams] = useSearchParams();
  const linkedTab = searchParams.get('tab');
  const [ownerTab, setOwnerTab] = useState(
    () =>
      ({ incoming: 'orders', purchases: 'purchases', history: 'history' })[linkedTab] ||
      'my-listings',
  );
  const [traderTab, setTraderTab] = useState(
    () =>
      ({
        incoming: 'incoming',
        purchases: 'orders',
        history: 'history',
        listings: 'my-products',
      })[linkedTab] || 'browse',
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
    if (linkedTab === 'listings') {
      setOwnerTab('my-listings');
      setTraderTab('my-products');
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
