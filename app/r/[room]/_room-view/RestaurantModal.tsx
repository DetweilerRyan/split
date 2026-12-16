import { CalendarDays, Globe, MapPin, Phone, Utensils } from 'lucide-react';

import { Sheet } from '@/components/ui/Sheet';
import type { Locale } from '@/domain/locale/locale';
import { purchaseTimeText } from '@/domain/receipt/mealInfo';
import { mapsLink, phoneLink } from '@/domain/receipt/restaurantLinks';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { RoomId } from '@/domain/room/roomId';
import type { ReadonlyURL } from '@/utils/types/readonlyURL';

import { Toast } from './Toast';
import { UnreadableNote } from './UnreadableNote';
import { useViewerLocale } from './viewerLocale';

/** What the receipt says about the restaurant. */
type RestaurantDetails = Pick<
  RoomSnapshot,
  'title' | 'purchasedAt' | 'mealType' | 'address' | 'phone' | 'website'
>;

type RestaurantModalProps = RestaurantDetails & {
  readonly roomId: RoomId;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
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

/** What the receipt says about the restaurant, in a sheet named after it. */
export function RestaurantModal({
  roomId,
  open,
  onClose,
  onGone,
  ...details
}: RestaurantModalProps) {
  const { locale } = useViewerLocale();
  const rows = detailRows(details, locale);

  return (
    <Sheet
      title={details.title}
      applies="nothing"
      open={open}
      onClose={onClose}
      onGone={onGone}
      inFront={<Toast over="aSheet" />}
    >
      {rows.length > 0 ? (
        <dl className="mt-2 space-y-3">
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
                    className="inline-flex min-h-11 items-center text-indigo-600 underline"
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
        <p className="mt-2 text-sm text-slate-500">
          No restaurant details were found on this receipt.
        </p>
      )}
      <p className="mt-4 truncate font-mono text-xs font-medium text-slate-500">room: {roomId}</p>
    </Sheet>
  );
}
