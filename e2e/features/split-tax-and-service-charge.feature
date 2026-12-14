Feature: Split tax and service charge by what each person claimed
  When the receipt adds tax and a service charge on top of what we ordered,
  I want each of us to pay them in proportion to what we had,
  so I can pay my fair part without working it out at the table.

  When nobody has said what they had yet,
  I want the tax and service charge counted as still to claim,
  so I can see the whole bill is waiting on us.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", adding "1.60" tax and "2.00" service charge:
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Tax and service charge are split in proportion to what was claimed

    Scenario: Tax and service charge follow what each person claimed
      Given Bob claimed "Fries" in the room Claude created
      When Alice claims "Burger" in the room Claude created
      Then Alice sees what each person owes:
        | person | owes   |
        | Alice  | $14.70 |
        | Bob    | $4.90  |

  Rule: Tax and service charge are unclaimed until an item is claimed

    Scenario: Tax and service charge are unclaimed until someone claims an item
      When Alice joins the receipt room Claude created
      Then Alice sees "$16.00 + $1.60 tax + $2.00 service charge" unclaimed

    Scenario: A claim takes tax and service charge out of what is unclaimed
      When Alice claims "Burger" in the room Claude created
      Then Alice sees "$4.00" unclaimed
