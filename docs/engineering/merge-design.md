# Merge design

How to design data that phones change offline and merge later, such as a room's own CRDT or an operational transform type. [Sync](sync.md) covers the room's current Yjs document. [Merge testing conventions](testing/merge-testing-conventions.md) say how to test what this procedure asks for.

## Model the change, not the edit

- **Make each change say what the person meant,** such as "Ana claims the fries", not "set key 7 to true". A change that names its intent means the same against any copy, however late it arrives.
- **Give every row an id made where it's created,** random enough never to repeat. Never key a row by its position or its name.
- **Keep the earliest add when an id is added twice,** as when two phones import one receipt. Keeping the latest can leave each of two rows listed after the other, which hides both.

## Pick a merge rule for each field

- **Build from proven pieces,** not a new algorithm: rows with unique ids, stamped values, flags that never clear, and a published list order. Keep what's bespoke to which piece each field uses.
- **Decide each field's rule from the business, and write it beside the field.** Common rules:
  - the latest stamped write wins, for a name, a claim or a currency;
  - a flag that never clears, for a removal or a deletion;
  - a set that only grows, for who joined;
  - a list ordered by what each phone saw, for people and items.
- **Make the whole merge a join:** it gives the same result in any order, in any grouping, and when repeated. Each field's rule must hold this on its own.
- **Decide what a person sees when two changes tie, and say so where people will see it.** For example, two people who join at once may share a colour.
- **Keep business checks that need the whole room out of the merge.** Show the result instead, such as a warning that claims add up to more than the total.

## Use what you know of the business

A general-purpose CRDT, such as Yjs, merges every shape the same way, so it can't know what a change meant. Use that knowledge where general-purpose CRDTs fall short:

- **Give each value the smallest row that keeps its meaning,** so changes that needn't conflict don't. Claims kept per item and person let two people claim at once.
- **Record what the person saw when it matters to the result.** For example, a join stores the colour its phone picked, and the person it was listed after.
- **Make the business rule the merge, not a repair after it.** For example, a removal hides that person's claims, rather than code that reads the room deleting them.
- **Drop what a removal or deletion hides, as part of every merge,** and keep its flag. A claim made offline after the removal is then dropped when it arrives, and nothing comes back.
- **Keep one stamped value for a field whose rule is the latest write,** never a history of its writes. The state then grows with rows, and only the log needs compacting.
- **Check each change against what its kind allows,** such as a name that isn't blank, as [Check each change on its own](#meet-each-production-contract) says.

## Meet each production contract

Each contract below needs its own test. A merge that converges can still fail every other one.

- **Converge:** copies that hold the same changes read the same.
- **Merge as a join:** merging whole copies gives the same result in any order and grouping, and merging twice changes nothing.
- **Survive the network:** apply changes delivered twice, out of order, cut short, or passed on by another phone.
  - Apply each phone's changes in the order it made them. Hold back a change whose earlier changes haven't arrived.
  - Never throw on what arrives. Leave out what isn't a change, and take the rest of the message.
- **Keep every rule:** each field's rule holds against the changes that were made, not only against the other copies.
- **Keep the view still:** never reorder two rows a copy already lists, or change what a row was given when made, such as a colour.
- **Sync by difference:** send another copy exactly the changes it lacks, found from each copy's version.
- **Compact safely:** let a copy drop its log, then send its whole state. A whole-state merge must give what sending changes gives.
- **Grow with the rows, not the edits:** rewriting a value replaces it. Keep removal flags, never the values they removed.
- **Stay fast as it grows:** list a room in time near its number of rows, without recursion as deep as the list.
- **Check each change on its own:** decide whether it's readable from its own fields only, so every copy on one app version agrees. Check a whole room the same way.
- **Hold what it can't read:** count a change of an unknown kind, field or value as received. Keep it as it came, pass it on, and apply it once the app can read it.
- **Never reuse a writer id:** make a random one in memory each time a copy loads, and never store it. Two changes with one id and number leave copies different while their versions match.
- **Say when a change is refused:** tell the caller when a person's own change isn't one every copy would read, and record nothing.
- **Store exactly:** a copy saved and loaded reads the same, on the server and on the phone.
- **Stamp with logical clocks only:** never read the clock or a random number inside the merge.

## Know the limits

- **Expect concurrent changes to land between rows someone already saw.** Places can't be kept when two phones add at once offline.
- **Treat any phone as able to send a stamp far in the future.** Never refuse one by the receiving phone's clock, since phones would then refuse different changes. Check that every phone can still change its own rows after the highest stamp.
- **Expect one phone to be able to write as another** until changes are signed, or a server checks who sends them.
- **Keep a rule that limits a total, such as a seat count, on a server.** Phones that can't hear each other can't keep it together.
- **Keep text that people type together out of these rules.** Use a text CRDT for that one field.

## Change the shape later

Phones keep old rooms for as long as they like, and an old app runs until its tab reloads. Plan for both:

- **Keep reading every kind of change, and every stored format, ever released.** Never change what one means, nor tighten what it allows. Add a new kind instead.
- **Add a new kind, or a field to one, freely.** An older app holds that change unread until it updates. It doesn't show it until then, so ask the person to update.
- **Number the format of a whole room,** and raise it when a room can hold something new.
  - **Leave a whole room of a newer format alone,** whether sent or stored, and ask the person to update. Their own changes still send.
  - **Upgrade a room of an older format as it's read,** one format at a time, with a pure function.
- **Make each upgrade agree with the merge:** upgrading two rooms then merging them gives what merging then upgrading gives. Copies that upgrade at different times otherwise differ for good while their versions match.
  - **Upgrade row by row, keeping each row's stamp.** For example, turn a claim into a share of 1, and an unclaim into a share of 0.
  - **Don't split a value that merged as one.** For example, a room that kept only the latest of two exchange rates can't give back the other. Add a new field beside the old one, and read the old where the new is empty.
- **Never record an upgrade as a change.** It would get a new stamp on each phone, and could win over a change a person made.
- **Give a new field a fixed default,** never one made from the clock, a random number or the phone.
- **Release the app that reads a new format before the one that writes it,** where a deploy may be rolled back.
- **Move rooms from another system once, on the server,** not on each phone. Two phones importing different copies would write different rooms under the same ids.

## Changing this document

The reasons for these rules, their sources and the measurements behind them are in [merge-design.meta.md](merge-design.meta.md). Read it only when changing or questioning a rule here.
