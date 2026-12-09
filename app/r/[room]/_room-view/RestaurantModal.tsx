import { CalendarDays, Globe, MapPin, Phone, Utensils, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { UnreadableNote } from './UnreadableNote';
import { purchaseTimeText } from '@/domain/receipt/mealInfo';
import { mapsLink, phoneLink } from '@/domain/receipt/restaurantLinks';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import type { ReadonlyURL } from '@/utils/types/readonlyURL';
import { useViewerLocale } from './viewerLocale';
import type { Locale } from '@/domain/locale/locale';

/** What the receipt says about the restaurant. */
type RestaurantDetails = Pick<
  RoomSnapshot,
  'title' | 'purchasedAt' | 'mealType' | 'address' | 'phone' | 'website'
>;

type RestaurantModalProps = RestaurantDetails & {
  readonly roomId: RoomId;
  readonly onClose: () => void;
};

type DetailRow = {
  readonly icon: typeof MapPin;
  readonly label: string;
  readonly value: string;
  readonly link: ReadonlyURL | null;
  /** What the value should have been, such as "website", when it's text that didn't decode. */
  readonly unreadable: string | null;
};

/** The restaurant details the receipt has, in the order the dialog lists them. */
function detailRows(details: RestaurantDetails, locale: Locale) {
  const rows: DetailRow[] = [];
  const when = purchaseTimeText(details.purchasedAt, locale);
  if (when !== null) {
    const unreadable = details.purchasedAt.kind === 'invalid' ? 'date' : null;
    rows.push({ icon: CalendarDays, label: 'When', value: when, link: null, unreadable });
  }
  if (details.mealType !== '') {
    const value = details.mealType;
    rows.push({ icon: Utensils, label: 'Meal', value, link: null, unreadable: null });
  }
  if (details.address !== '') {
    const link = mapsLink(details.title, details.address);
    rows.push({ icon: MapPin, label: 'Address', value: details.address, link, unreadable: null });
  }
  const { phone, website } = details;
  if (phone.kind === 'valid') {
    rows.push({
      icon: Phone,
      label: 'Phone',
      value: phone.value,
      link: phoneLink(phone.value),
      unreadable: null,
    });
  } else if (phone.kind === 'invalid') {
    rows.push({
      icon: Phone,
      label: 'Phone',
      value: phone.raw,
      link: null,
      unreadable: 'phone number',
    });
  }
  if (website.kind === 'valid') {
    const { text, url } = website.value;
    rows.push({ icon: Globe, label: 'Website', value: text, link: url, unreadable: null });
  } else if (website.kind === 'invalid') {
    rows.push({
      icon: Globe,
      label: 'Website',
      value: website.raw,
      link: null,
      unreadable: 'website',
    });
  }
  return rows;
}

export function RestaurantModal({ roomId, onClose, ...details }: RestaurantModalProps) {
  const { locale } = useViewerLocale();
  const rows = detailRows(details, locale);

  return (
    <ModalDialog labelledBy="restaurant-title" onClose={onClose}>
      <div className="flex items-start justify-between gap-2">
        <h2 id="restaurant-title" className="text-lg font-extrabold">
          {details.title}
        </h2>
        <button
          aria-label="Close restaurant details"
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {rows.length > 0 ? (
        <dl className="mt-3 space-y-3">
          {rows.map(({ icon: Icon, label, value, link, unreadable }) => (
            // A <dl>'s row may hold only its <dt> and <dd>s, so the icon sits inside the <dt>,
            // placed in the row's left padding.
            <div key={label} className="relative min-w-0 pl-7">
              <dt className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                <Icon
                  size={16}
                  className="absolute top-0.5 left-0 text-indigo-600"
                  aria-hidden="true"
                />
                {label}
              </dt>
              <dd className="text-sm wrap-break-word text-slate-900">
                {link !== null ? (
                  <a
                    className="text-indigo-600 underline"
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {value}
                  </a>
                ) : (
                  value
                )}
              </dd>
              {unreadable !== null && (
                <dd>
                  <UnreadableNote what={unreadable} />
                </dd>
              )}
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          No restaurant details were found on this receipt.
        </p>
      )}
      <p className="mt-4 truncate font-mono text-xs text-slate-500">room: {roomId}</p>
    </ModalDialog>
  );
}
