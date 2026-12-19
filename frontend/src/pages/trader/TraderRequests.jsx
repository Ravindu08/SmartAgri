import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import useSWR, { mutate } from 'swr';
import { useApp } from '../../context/AppContext';
import { getAuthSession, request } from '../../services/api';
import { SkeletonRows } from '../../components/Skeleton';
import { useHelpTour } from '../../components/tour/HelpProvider';
import { useConfirm } from '../../components/ConfirmDialog';
import { formatDate } from '../../utils/formatDate';
import { personName, singularUnit } from '../../utils/labels';
import { useLivePoll } from '../../hooks/useLive';

const TRQ_TOUR_T = {
  en: {
    steps: [
      {
        target: 'tr-req-place-order-btn',
        title: 'Place a new order',
        body: 'Jump to the marketplace to browse listings and send a purchase request.',
      },
      {
        target: 'tr-req-card',
        title: 'Your pending requests',
        body: 'These are orders awaiting the seller’s confirmation — you’ll be notified once they respond. If the seller offers a new price, accept it here or cancel the request.',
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
    steps: [
      {
        target: 'tr-req-place-order-btn',
        title: 'නව ඇණවුමක් තබන්න',
        body: 'ලැයිස්තු පිරික්සීමට සහ මිලදී ගැනීමේ ඉල්ලීමක් යැවීමට වෙළඳසැලට යන්න.',
      },
      {
        target: 'tr-req-card',
        title: 'ඔබේ පොරොත්තුවෙන් ඇති ඉල්ලීම්',
        body: 'මේවා විකුණුම්කරුගේ තහවුරු කිරීමට රැඳෙන ඇණවුම් — ඔවුන් ප්‍රතිචාර දැක්වූ පසු ඔබට දැනුම් දෙනු ලැබේ. විකුණුම්කරු නව මිලක් ඉදිරිපත් කළහොත්, මෙහිදී පිළිගන්න හෝ ඉල්ලීම අවලංගු කරන්න.',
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
    steps: [
      {
        target: 'tr-req-place-order-btn',
        title: 'புதிய ஆர்டரை வையுங்கள்',
        body: 'பட்டியல்களை உலாவ மற்றும் வாங்குதல் கோரிக்கையை அனுப்ப சந்தைக்குச் செல்லுங்கள்.',
      },
      {
        target: 'tr-req-card',
        title: 'உங்கள் நிலுவை கோரிக்கைகள்',
        body: 'இவை விற்பனையாளரின் உறுதிப்படுத்தலுக்காகக் காத்திருக்கும் ஆர்டர்கள் — அவர்கள் பதிலளித்தவுடன் உங்களுக்கு அறிவிக்கப்படும். விற்பனையாளர் புதிய விலையை வழங்கினால், இங்கே ஏற்கவும் அல்லது கோரிக்கையை ரத்து செய்யவும்.',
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

const T = {
  en: {
    title: 'Pending Orders',
    subtitle: 'Orders you placed that are awaiting seller confirmation',
    goToMarket: 'Place New Order',
    noRequests: 'No pending orders.',
    noRequestsSub: 'Browse the marketplace and place orders on available listings.',
    crop: 'Listing',
    qty: 'Quantity',
    offeredPrice: 'Offered Price',
    seller: 'Seller',
    placedOn: 'Placed on',
    yourNote: 'Your note',
    cancelRequest: 'Cancel request',
    confirmCancel: 'Cancel this request? This cannot be undone.',
    Pending: 'Awaiting Confirmation',
    sellerOffer: 'Seller’s offer',
    answerNeeded: 'Your answer needed',
    acceptOffer: 'Accept offer',
  },
  si: {
    title: 'පොරොත්තුවෙන් ඇති ඇණවුම්',
    subtitle: 'විකුණුම්කරු තහවුරු කිරීමට රැඳෙන ඔබේ ඇණවුම්',
    goToMarket: 'නව ඇණවුමක් තබන්න',
    noRequests: 'පොරොත්තුවෙන් ඇති ඇණවුම් නොමැත.',
    noRequestsSub: 'වෙළඳසැල පිරික්සා ලබා ගත හැකි ලැයිස්තු සඳහා ඇණවුම් කරන්න.',
    crop: 'ලැයිස්තුව',
    qty: 'ප්‍රමාණය',
    offeredPrice: 'ඉදිරිපත් කළ මිල',
    seller: 'විකුණුම්කරු',
    placedOn: 'ඇණවුම් කළ දිනය',
    yourNote: 'ඔබේ සටහන',
    cancelRequest: 'ඉල්ලීම අවලංගු කරන්න',
    confirmCancel: 'මෙම ඉල්ලීම අවලංගු කරන්නද? මෙය ආපසු හැරවිය නොහැක.',
    Pending: 'තහවුරු කිරීම බලාපොරොත්තුවෙන්',
    sellerOffer: 'විකුණුම්කරුගේ දීමනාව',
    answerNeeded: 'ඔබේ පිළිතුර අවශ්‍යයි',
    acceptOffer: 'දීමනාව පිළිගන්න',
  },
  ta: {
    title: 'நிலுவை ஆர்டர்கள்',
    subtitle: 'விற்பனையாளர் உறுதிப்படுத்தலுக்காகக் காத்திருக்கும் ஆர்டர்கள்',
    goToMarket: 'புதிய ஆர்டர் செய்யுங்கள்',
    noRequests: 'நிலுவை ஆர்டர்கள் இல்லை.',
    noRequestsSub: 'சந்தையில் பட்டியல்களைப் பார்த்து ஆர்டர் செய்யுங்கள்.',
    crop: 'பட்டியல்',
    qty: 'அளவு',
    offeredPrice: 'வழங்கிய விலை',
    seller: 'விற்பனையாளர்',
    placedOn: 'ஆர்டர் தேதி',
    yourNote: 'உங்கள் குறிப்பு',
    cancelRequest: 'கோரிக்கையை ரத்து செய்யவும்',
    confirmCancel: 'இந்தக் கோரிக்கையை ரத்து செய்யவா? இதைத் திரும்பப் பெற முடியாது.',
    Pending: 'உறுதிப்படுத்தலுக்காகக் காத்திருக்கிறது',
    sellerOffer: 'விற்பனையாளரின் விலை',
    answerNeeded: 'உங்கள் பதில் தேவை',
    acceptOffer: 'விலையை ஏற்கவும்',
  },
};

const authFetcher = (url) => request(url);

export default function TraderRequests() {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const { user } = getAuthSession();

  const ordersPollMs = useLivePoll(8000);
  const { data: rawOrders, isLoading } = useSWR('/api/marketplace/orders', authFetcher, {
    refreshInterval: ordersPollMs,
  });
  const allOrders = Array.isArray(rawOrders) ? rawOrders : [];
  const trqTourT = TRQ_TOUR_T[lang] || TRQ_TOUR_T.en;
  useHelpTour(trqTourT);
  const [cancelling, setCancelling] = useState(null);
  const [cancelError, setCancelError] = useState('');
  const [confirm, confirmDialog] = useConfirm();

  // A request the seller has not answered yet can be withdrawn; the stock goes back to the listing.
  async function cancelRequest(order) {
    const cancelWord = t.cancelRequest || T.en.cancelRequest;
    if (
      !(await confirm({ message: t.confirmCancel || T.en.confirmCancel, confirmLabel: cancelWord }))
    )
      return;
    setCancelling(order.id);
    setCancelError('');
    try {
      await request(`/api/marketplace/orders/${order.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Cancelled' }),
      });
      mutate('/api/marketplace/orders');
    } catch (err) {
      setCancelError(err.message);
    } finally {
      setCancelling(null);
    }
  }

  // Accepting sends the price that was on screen, so a changed offer is refused.
  async function acceptOffer(order) {
    setCancelling(order.id);
    setCancelError('');
    try {
      await request(`/api/marketplace/orders/${order.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Confirmed', accepted_price: order.counter_offer_price }),
      });
    } catch (err) {
      setCancelError(err.message);
    } finally {
      mutate('/api/marketplace/orders');
      setCancelling(null);
    }
  }

  const pendingOrders = useMemo(
    () =>
      allOrders
        .filter((o) => o.buyer_id === user?.id && o.status === 'Pending')
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)),
    [allOrders, user?.id],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {confirmDialog}
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '21px', fontWeight: 700, color: 'var(--text)' }}>
            {t.title}
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '16px' }}>
            {t.subtitle} ({pendingOrders.length})
          </p>
        </div>
        <Link
          to="/marketplace"
          style={{
            padding: '10px 18px',
            borderRadius: '8px',
            background: 'var(--accent)',
            color: 'var(--accent-text)',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: '16px',
            whiteSpace: 'nowrap',
          }}
          data-tour="tr-req-place-order-btn"
        >
          🏪 {t.goToMarket}
        </Link>
      </div>

      {/* List */}
      {isLoading ? (
        <SkeletonRows count={3} />
      ) : pendingOrders.length === 0 ? (
        <div
          className="fx-card"
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '48px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '40px', marginBottom: '12px' }}>📋</div>
          <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: '6px' }}>
            {t.noRequests}
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '16px', marginBottom: '20px' }}>
            {t.noRequestsSub}
          </div>
          <Link
            to="/marketplace"
            style={{
              padding: '10px 20px',
              borderRadius: '8px',
              background: 'var(--accent)',
              color: 'var(--accent-text)',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: '16px',
            }}
          >
            🏪 {t.goToMarket}
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {cancelError && (
            <div className="auth-error" role="alert">
              ⚠️ {cancelError}
            </div>
          )}
          {pendingOrders.map((order, i) => (
            <div
              key={order.id}
              className="fx-card"
              style={{
                background: 'var(--card)',
                border: '2px solid color-mix(in srgb, var(--amber) 35%, var(--border))',
                borderRadius: '12px',
                padding: '20px',
              }}
              data-tour={i === 0 ? 'tr-req-card' : undefined}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0, maxWidth: '100%' }}>
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--muted)',
                        marginBottom: '2px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      {t.crop}
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '18px',
                        color: 'var(--text)',
                        overflowWrap: 'break-word',
                      }}
                    >
                      {order.listing_name || '—'}
                    </div>
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--muted)',
                        marginBottom: '2px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      {t.qty}
                    </div>
                    <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                      {order.requested_quantity} {order.unit ?? 'kg'}
                    </div>
                  </div>
                  {order.proposed_price && (
                    <div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--muted)',
                          marginBottom: '2px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {t.offeredPrice}
                      </div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                        Rs. {order.proposed_price}/{singularUnit(order.unit ?? 'kg')}
                      </div>
                    </div>
                  )}
                  {order.counter_offer_price != null && (
                    <div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--muted)',
                          marginBottom: '2px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {t.sellerOffer}
                      </div>
                      <div style={{ fontWeight: 700, color: 'var(--text)' }}>
                        Rs. {order.counter_offer_price}/{singularUnit(order.unit ?? 'kg')}
                      </div>
                    </div>
                  )}
                  <div style={{ minWidth: 0, maxWidth: '100%' }}>
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--muted)',
                        marginBottom: '2px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                      }}
                    >
                      {t.seller}
                    </div>
                    <div
                      style={{ fontWeight: 600, color: 'var(--text)', overflowWrap: 'break-word' }}
                    >
                      {personName(order.seller_name, lang)}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: '20px',
                    fontSize: '15px',
                    fontWeight: 600,
                    background: 'color-mix(in srgb, var(--amber) 15%, transparent)',
                    color: 'var(--amber)',
                    alignSelf: 'flex-start',
                    maxWidth: '100%',
                  }}
                >
                  ⏳ {order.counter_offer_price != null ? t.answerNeeded : t.Pending}
                </span>
              </div>

              {order.buyer_note && (
                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    background: 'var(--surface-1)',
                    fontSize: '16px',
                    color: 'var(--text)',
                    fontStyle: 'italic',
                  }}
                >
                  {t.yourNote}: "{order.buyer_note}"
                </div>
              )}

              <div
                style={{
                  marginTop: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: '14px', color: 'var(--muted)' }}>
                  {t.placedOn}: {order.created_at ? formatDate(order.created_at) : '—'}
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {order.counter_offer_price != null && (
                    <button
                      type="button"
                      onClick={() => acceptOffer(order)}
                      disabled={cancelling === order.id}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'var(--accent)',
                        color: 'var(--accent-text)',
                        fontWeight: 600,
                        fontSize: '14px',
                        cursor: cancelling === order.id ? 'wait' : 'pointer',
                      }}
                    >
                      ✓ {t.acceptOffer}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => cancelRequest(order)}
                    disabled={cancelling === order.id}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '8px',
                      border: '1px solid color-mix(in srgb, var(--red) 45%, var(--border))',
                      background: 'color-mix(in srgb, var(--red) 12%, transparent)',
                      color: 'var(--red)',
                      fontWeight: 600,
                      fontSize: '14px',
                      cursor: cancelling === order.id ? 'wait' : 'pointer',
                    }}
                  >
                    {cancelling === order.id ? '…' : t.cancelRequest || T.en.cancelRequest}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
