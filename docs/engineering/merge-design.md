# Merge design

How to design data that phones change offline and merge later, such as a room's own CRDT or an operational transform type. [Sync](sync.md) covers the room's current Yjs document. [Merge testing conventions](testing/merge-testing-conventions.md) say how to test what this procedure asks for.

## Model the change, not the edit

- **Make each change say what the person meant,** such as "Ana claims the fries", not "set key 7 to true". A change that names its intent means the same against any copy, however late it arrives.
- **Record what the person saw when it matters to the result.** For example, a join stores the colour its phone picked, and the person it was listed after.
- **Give each value the smallest row that keeps its meaning.** Two changes to different rows never conflict: claims kept per item and person let two people claim at once.
- **Give every row an id made where it's created,** random enough never to repeat. Never key a row by its position or its name.

## Pick a merge rule for each field

- **Decide each field's rule from the business, and write it beside the field.** Common rules:
  - the latest stamped write wins, for a name, a claim or a currency;
  - a flag that never clears, for a removal or a deletion;
  - a set that only grows, for who joined;
  - a list ordered by what each phone saw, for people and items.
- **Hide what a removal or deletion affects; don't delete it.** A claim made offline after a removal then stays hidden, and nothing comes back.
- **Make the whole merge a join:** it gives the same result in any order, in any grouping, and when repeated. Each field's rule must hold this on its own.
- **Decide what a person sees when two changes tie, and say so where people will see it.** For example, two people who join at once may share a colour.
- **Keep business checks that need the whole room out of the merge.** Show the result instead, such as a warning that claims add up to more than the total.

## Meet each production contract

Each contract below needs its own test. A merge that converges can still fail every other one.

- **Converge:** copies that hold the same changes read the same.
- **Merge as a join:** merging whole copies gives the same result in any order and grouping, and merging twice changes nothing.
- **Survive the network:** apply changes delivered twice, out of order, cut short, or passed on by another phone.
  - Apply each phone's changes in the order it made them. Hold back a change whose earlier changes haven't arrived.
- **Keep every rule:** each field's rule holds against the changes that were made, not only against the other copies.
- **Keep the view still:** never reorder two rows a copy already lists, or change what a row was given when made, such as a colour.
- **Sync by difference:** send another copy exactly the changes it lacks, found from each copy's version.
- **Compact safely:** let a copy drop its log, then send its whole state. A whole-state merge must give what sending changes gives.
- **Grow with the rows, not the edits:** rewriting a value replaces it. Keep removal flags, never the values they removed.
- **Stay fast as it grows:** list a room in time near its number of rows, without recursion as deep as the list.
- **Check each change on its own:** refuse a change that's ill formed using its own fields only, so every copy refuses it. Count it as applied.
- **Skip what it doesn't know:** count a change of an unknown kind as applied, and change nothing, so an older app keeps syncing.
- **Never reuse a writer id:** give each tab its own. Where one is reused anyway, still pick one write on every copy.
- **Store exactly:** a copy saved and loaded reads the same, on the server and on the phone.
- **Stamp with logical clocks only:** never read the clock or a random number inside the merge.

## Know the limits

- **Expect concurrent changes to land between rows someone already saw.** Places can't be kept when two phones add at once offline.
- **Treat any phone as able to send a stamp far in the future.** Without a server in charge, no copy can refuse it. Bound its effect where it matters.
- **Keep text that people type together out of these rules.** Use a text CRDT for that one field.
- **Plan each change to a stored shape before shipping it.** A change of kind stays readable forever, because an offline phone may send it.

## Changing this document

The reasons for these rules, their sources and the measurements behind them are in [merge-design.meta.md](merge-design.meta.md). Read it only when changing or questioning a rule here.
