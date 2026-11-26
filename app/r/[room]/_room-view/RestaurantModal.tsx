import { CalendarDays, Globe, MapPin, Phone, Utensils, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import { formatPurchaseTime, parsePurchasedAt } from '@/domain/receipt/mealInfo';
import { mapsLink, parseWebsiteLink, phoneLink } from '@/domain/receipt/restaurantLinks';
import type { RoomId } from '@/domain/room/roomId';
import type { ReadonlyURL } from '@/utils/types/readonlyURL';

/** What the receipt says about the restaurant. */
type RestaurantDetails = {
  readonly title: string;
  readonly purchasedAt: string;
  readonly mealType: string;
  readonly address: string;
  readonly phone: string;
  readonly website: string;
};

type RestaurantModalProps = RestaurantDetails & {
  readonly roomId: RoomId;
  readonly onClose: () => void;
};

type DetailRow = {
  readonly icon: typeof MapPin;
  readonly label: string;
  readonly value: string;
  readonly link: ReadonlyURL | null;
};

/** The restaurant details the receipt has, in the order the dialog lists them. */
function detailRows(details: RestaurantDetails) {
  const rows: DetailRow[] = [];
  const purchase = parsePurchasedAt(details.purchasedAt);
  if (purchase !== null) {
    const { day, time } = formatPurchaseTime(purchase);
    rows.push({
      icon: CalendarDays,
      label: 'When',
      value: time !== '' ? `${day} · ${time}` : day,
      link: null,
    });
  }
  if (details.mealType !== '') {
    rows.push({ icon: Utensils, label: 'Meal', value: details.mealType, link: null });
  }
  if (details.address !== '') {
    const link = mapsLink(details.title, details.address);
    rows.push({ icon: MapPin, label: 'Address', value: details.address, link });
  }
  if (details.phone !== '') {
    rows.push({
      icon: Phone,
      label: 'Phone',
      value: details.phone,
      link: phoneLink(details.phone),
    });
  }
  const website = details.website.trim();
  if (website !== '')
    rows.push({ icon: Globe, label: 'Website', value: website, link: parseWebsiteLink(website) });
  return rows;
}

export function RestaurantModal({ roomId, onClose, ...details }: RestaurantModalProps) {
  const rows = detailRows(details);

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
          {rows.map(({ icon: Icon, label, value, link }) => (
            <div key={label} className="flex items-start gap-3">
              <Icon size={16} className="mt-0.5 shrink-0 text-indigo-600" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {label}
                </dt>
                <dd className="break-words text-sm text-slate-900">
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
              </div>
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
