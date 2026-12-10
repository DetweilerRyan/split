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

  Scenario Outline: The room is titled by the meal and the restaurant on a <phone>
    Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And the receipt says it was a "Late dinner" on "Fri, Mar 6, 9:45 PM"
    And Claude has created a receipt room
    And Alice uses a <phone>
    When Alice opens the room link Claude was given
    Then Alice reads "Late dinner at Trattoria Luigi del Porto Vecchio" in full as the room's title
    And Alice reads that it was on "Friday, March 6" at "9:45 PM"
    And Alice sees the whole width of the room without moving it sideways

    Examples:
      | phone         |
      | small phone   |
      | typical phone |

  Scenario: A receipt with no meal is titled by the restaurant alone
    Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And Claude has created a receipt room
    When Alice opens the room link Claude was given
    Then Alice reads "Trattoria Luigi del Porto Vecchio" as the room's title

  Scenario: The restaurant's details bring back where the meal was
    Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And the receipt gives the restaurant's address as "12 Harbour Street, Porto Vecchio"
    And Claude has created a receipt room
    And Alice uses a small phone
    And Alice has opened the room link Claude was given
    When Alice opens the restaurant's details from the top of the room
    Then Alice reads that the restaurant is at "12 Harbour Street, Porto Vecchio"

  Scenario: Who you are, editing and sharing stay in reach at the end of a long receipt
    Given Claude has read a receipt with 40 items for "Alice" and "Bob"
    And Claude has created a receipt room
    And Alice uses a small phone
    And Alice has opened the room link Claude was given
    When Alice moves down to the last item
    Then Alice can still change who she is, edit the receipt and share the room
    And Alice can still see whether the room is connected and how many people are here

  Scenario: Alone in the room, Alice can show the table a code to scan
    Given Claude has read a receipt from "Trattoria Luigi del Porto Vecchio" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And Claude has created a receipt room
    And Alice uses a small phone
    When Alice opens the room link Claude was given
    Then Alice sees a code near the top of the room that the others at the table can scan to join
