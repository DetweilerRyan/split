Feature: Know which receipt you're splitting, on any phone
  When I'm at the table with the receipt open on my phone,
  I want to see at a glance that this is our meal, and which restaurant, day and meal it was,
  so I can be sure I'm splitting the right bill before I claim anything.

  When I'm splitting the receipt days after the meal,
  I want to be put back in the restaurant: where it was, when, and what it was like,
  so I can be sure it's the right receipt and remember what I had.

  When I'm far down a long receipt claiming my items,
  I want who I am, editing and sharing to stay in reach,
  so I can fix a mistake or invite someone without losing my place.

  Rule: The top of the room says which meal it was, and where and when

    Background:
      Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |

    Scenario Outline: The room is titled by the meal and the restaurant on a <phone>
      Given Claude read the meal on the receipt as "Late dinner"
      And Claude read the time on the receipt as "Fri, Mar 6, 9:45 PM"
      And Claude created a receipt room
      When Alice opens the room link Claude was given on a <phone>
      Then Alice reads "Late dinner at Trattoria Luigi del Porto Vecchio" as the room's title
      And Alice reads that the receipt was paid on "Friday, March 6 · 9:45 PM"
      And Alice sees the whole room, title included, without moving it sideways

      Examples:
        | phone         |
        | small phone   |
        | typical phone |

    Scenario: A receipt with no meal is titled by the restaurant alone
      Given Claude created a receipt room
      When Alice opens the room link Claude was given
      Then Alice reads "Trattoria Luigi del Porto Vecchio" as the room's title

    Scenario: The restaurant's details bring back where the meal was
      Given Claude read the address on the receipt as "12 Harbour Street, Porto Vecchio"
      And Claude created a receipt room
      And Alice opened the room link Claude was given on a small phone
      When Alice opens the restaurant details from the top of the room
      Then Alice reads that "Trattoria Luigi del Porto Vecchio" is at "12 Harbour Street, Porto Vecchio"

  Rule: Who you are, editing and sharing stay in reach on a long receipt

    Background:
      Given Claude has read a receipt with 40 items for "Alice" and "Bob"
      And Claude created a receipt room
      And Alice opened the room link Claude was given on a small phone

    Scenario: Who you are and sharing stay in reach at the end of a long receipt
      When Alice moves down to the last item
      Then Alice can still reach who's at the table, the room's menu and Share
      And Alice can still see whether the room is connected and how many people are here

    Scenario: Editing stays in the room's menu at the end of a long receipt
      Given Alice moved down to the last item
      When Alice opens the room's menu
      Then Alice can reach "Edit receipt" in the room's menu

  Rule: Alone in the room, the others at the table can be invited with a code

    Scenario: Alone in the room, Alice can show the table a code to scan
      Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      When Alice opens the room link Claude was given on a small phone
      Then Alice sees a code near the top of the room that the others at the table can scan to join
      And Alice sees the code drawn
      And Alice reads "Splitting with the table?" near the top of the room, offering a bigger code to scan
      And Alice sees Share invite the table, as no one else is here
