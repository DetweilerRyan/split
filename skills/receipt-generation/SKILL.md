---
name: receipt-generation
description: Extract a user-provided restaurant receipt or bill photo into SplitSmart seed data and generate a shareable receipt-room link. Use whenever the user uploads a receipt image, asks to parse or itemize a bill, or asks to generate a SplitSmart link.
---

# Receipt Generation

Use this skill when a user provides a receipt and wants to split it with SplitSmart.

## 1. Extract the receipt

Read the receipt and produce a seed object with this shape:

```json
{
  "title": "Restaurant or receipt title",
  "address": "Street, City (optional)",
  "phone": "+1 212 555 0142",
  "website": "daenzoal29.com",
  "purchasedAt": "2026-01-02T20:15",
  "mealType": "Dinner",
  "currency": "USD",
  "displayCurrency": "EUR",
  "rate": 0.92,
  "rateDate": "2026-01-02",
  "total": 13.07,
  "tax": 1.07,
  "cardTipEur": 0,
  "cashTipEur": 0,
  "bankUsd": 0,
  "roster": [],
  "items": [
    {
      "id": "item-0",
      "name": "Text as printed on receipt (1/2)",
      "en": "English description",
      "eur": 12.0
    }
  ]
}
```

The example's `address`, `phone`, `website`, `purchasedAt`, `mealType` and `tax` are optional, as is `serviceCharge`, which the example's receipt doesn't print: omit each one the receipt doesn't give. The example is a US receipt, whose sales tax is added on top of the prices.

- **Restaurant details:** Copy `address`, `phone` and `website` as printed, without a label such as `Tel:` or `Web:`. Omit any that are absent, and never invent them. The room header shows them.
- **Website and phone:** Leave out a `website` that isn't a website, such as an email, a social handle, a phone number or an IP address. Leave out a `phone` with no digit.
- **Purchase time:** Write the printed local time as `purchasedAt`, in the form `YYYY-MM-DDTHH:mm`, or `YYYY-MM-DD` without a time. Convert a printed `24/11/2026 19:45` to `2026-11-24T19:45`.
- **Ambiguous dates:** Read a date such as `03/04/2026` in the restaurant country's order. Omit `purchasedAt` when the order is still unclear.
- **Refused seeds:** The app refuses a whole seed holding a field not in its form. The MCP tool then returns an error naming the field: correct it and call again.
- **Where these rules come from:** The field rules here copy the `create_receipt_room` tool's field descriptions in `src/domain/receipt/receiptSeed.ts`, which own them.
- **Meal type:** Set `mealType` to a short label (for example `Breakfast`, `Lunch`, `Dinner`, `Coffee & snack`, `Birthday dinner`, `Thanksgiving lunch`) to jog participants' memories. Judge it yourself from the time of day, the number of items and what was ordered (drinks vs. entrees, kids' menu, cake or celebratory items, shared platters, large-group sizes), and use the date plus the restaurant's local holidays and customs (for example Christmas Eve, Thanksgiving, Easter, local feast days, or a late lunch being the main meal in some countries) when they fit. Without a printed time, rely on the items and date. Omit `mealType` if there is no reasonable basis; never present a guess as printed on the receipt.
- **Order and IDs:** Keep the receipt's printed item order. Assign sequential IDs (`item-0`, `item-1`, and so on).
- **Unroll multi-quantity items:** If a printed line has a quantity greater than 1 (for example, `2.00 x 6.00 = 12.00`), unroll it into `N` separate `1x` entries named `"ITEM NAME (1/2)"`, `"ITEM NAME (2/2)"`, each with the single-unit price (`6.0`), so participants can claim individual units. When the unit price doesn't divide the line's amount evenly, put the leftover on the last entry, so each printed line's entries add up to its printed amount: `3 x … 10.00` becomes `3.33`, `3.33` and `3.34`.
- **Bilingual text:** Preserve the printed item name in `name`. Put an English translation or concise explanation in `en`; for an English receipt, repeat the item name.
- **Currency:** Set `currency` to the ISO 4217 code printed on the receipt (`EUR`, `JPY`, `KWD`, ...). Omitting it means `USD`. The `eur` and `*TipEur` field names are historical: they hold amounts in the receipt `currency`. Use the currency's own precision (`JPY` 0 decimals, `USD`/`EUR` 2, `KWD` 3).
- **Optional conversion:** `displayCurrency` (ISO 4217), `rate` (1 receipt-currency unit in display currency) and `rateDate` (`YYYY-MM-DD`) make every participant see the same converted shares. `bankUsd` is the bank/card charge in the display currency (USD when `displayCurrency` is omitted or equals `currency`); when set it overrides `rate`. A `displayCurrency` equal to `currency` is read as omitted. Do not invent a rate: leave these out unless the user supplies one.
- **Numeric amounts:** Use numeric amounts, not formatted strings. Record item prices, `total`, `tax`, `serviceCharge` and both tip amounts in the receipt currency.
- **Tips:** Give `cardTipEur` and `cashTipEur` as 0 or more. Anyone can add a tip in the room when you gave it as 0; nobody can change one you gave above 0. Enter a discount as an item, as **Discounts, deposits and rounding** says.
- **Total:** Set `total` to the grand total printed on the receipt (`UKUPNO` / `TOTAL`), before any tip. It's the amount the receipt's own lines add up to, any cash rounding included.
- **Tax and service charges:** Put tax the receipt adds on top of the item prices in `tax`, and a printed service charge or gratuity line in `serviceCharge`, adding up the lines of each, as 0 or more. Never enter them as items: the room splits them in proportion to what each person claims. A tip the diners add goes in `cardTipEur` or `cashTipEur`, not `serviceCharge`. Enter a refund or reversal of tax or a service charge as an item with a negative `eur`.
- **Discounts, deposits and rounding:** Enter each other line the receipt adds to or takes off the items as an item, so the items, `tax` and `serviceCharge` add up to `total`. Give a line that takes money off a negative `eur`. For example, `SEK` items of `123.45` and a cash-rounding line of `-0.45` add up to a `total` of `123.00`.
- **VAT and subtotals:** European receipts include VAT and consumption taxes (PDV, IVA, TVA, MwSt) in the item prices. Leave out `tax` for VAT already in the prices, and never add it, a tax breakdown or a subtotal as an item.
- **Items that don't add up:** The app refuses a receipt whose items, `tax` and `serviceCharge` differ from `total` by more than one minor unit, such as 0.01 EUR or 1 JPY. Its error gives their sum, the total and the difference. When they add up to less, find the missed tax, service charge or line. When they add up to more, remove a subtotal, VAT already in the prices or a line counted twice, or set `tax` to 0 if it is VAT already in the prices. Or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line. Then call again.
- **Missing metadata vs. uncertain receipt text:**
  - Pause and ask if item text, quantities, prices or the total are illegible, if the sum of `items[].eur`, `tax` and `serviceCharge` still doesn't match the printed total after you've entered every tax, service charge, discount, deposit and rounding line, or if the currency cannot be determined (ask which currency it is; never silently assume one or invent a conversion).
  - Do not pause for missing optional metadata (`cardTipEur`, `cashTipEur`, `bankUsd`, `displayCurrency`, `roster`, `title`). Immediately apply defaults (`0` for tips and `bankUsd`, `[]` for `roster`, the merchant name or `"Receipt"` for `title`), generate the link on the first turn, and list the applied defaults in the response.

## 2. Create the room

Create the room with the SplitSmart MCP server's `create_receipt_room` tool. It's the only way to make a room: SplitSmart opens no link you build yourself.

- **Check the receipt before you call the tool.** Nobody can change the items, prices, title, currency, total, tax or service charge once the room is created. To correct one, create another room and share its link instead.
- **Call the tool with the seed object.** It creates the room on the server, holding the receipt, and returns its `/r/` link, also as `structuredContent.roomUrl`. Share that link exactly as returned, copied character for character. Never retype, shorten or rebuild it: a link with one character changed doesn't open the room.
- **If the tool says the receipt is invalid,** fix what it names and call it again. The tool refuses a receipt with no items.
- **If it returns any other error,** it made no room and no link. Follow what the error says.
- **If the tool isn't available,** don't make a link. Tell the user to connect the SplitSmart MCP server, `https://split.detweiler.me/api/mcp`, to their assistant. Then they can ask again.
  - **Say where to add it:** a custom connector or a remote MCP server, in their assistant's settings.
  - **Keep the receipt you extracted,** so the user doesn't have to send it again.

Tell the user the link can be opened by anyone who has it; it is not private or encrypted. Share the link, a concise summary of the extracted receipt, and any default values applied.
