Feature: Add a tip the receipt doesn't show
  When we left a tip that isn't on the receipt,
  I want to add it to the room once for all of us,
  so each of us pays a fair part of it.

  When the tip is already on the receipt,
  I want it to stay as it was read,
  so nobody changes what we owe by mistake.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |

  Rule: Anyone can add a tip that isn't on the receipt

    Scenario: A tip added in the room is split by what each person claimed
      Given Claude created a receipt room
      And Bob claimed "Fries" in the room Claude created
      And Alice claimed "Burger" in the room Claude created
      When Alice adds a card tip of "4.00"
      Then Bob sees what each person owes:
        | person | owes   |
        | Alice  | $15.00 |
        | Bob    | $5.00  |

  Rule: Nobody can change a tip that is on the receipt

    Scenario: A tip on the receipt is shown, with no way to change it
      Given Claude read the card tip on the receipt as "4.00"
      And Claude created a receipt room
      When Alice joins the receipt room Claude created
      Then Alice sees on opening the tip and exchange rate that the card tip is fixed at "$4.00"
