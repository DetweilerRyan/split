Feature: Split tax and service charge by what each person claimed
  When the receipt adds tax and a service charge on top of what we ordered,
  I want each of us to pay them in proportion to what we had,
  so I can pay my fair part without working it out at the table.

  When nobody has said what they had yet,
  I want the tax and service charge counted as still to claim,
  so I can see the whole bill is waiting on us.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "19.60":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude read the tax on the receipt as "1.60"
    And Claude read the service charge on the receipt as "2.00"
    And Claude created a receipt room

  Rule: Tax and service charge are split in proportion to what was claimed

    Scenario: Tax and service charge follow what each person claimed
      Given Alice opened the room link Claude was given
      And Bob joined Alice's room
      And Bob claimed "Fries"
      When Alice claims "Burger"
      Then Bob sees that Alice owes "$14.70"
      And Alice sees that Bob owes "$4.90"

  Rule: Tax and service charge are unclaimed until an item is claimed

    Scenario: Tax and service charge are unclaimed until someone claims an item
      When Alice opens the room link Claude was given
      Then Alice sees "$16.00 + $1.60 tax + $2.00 service charge" unclaimed

    Scenario: A claim takes tax and service charge out of what is unclaimed
      Given Alice opened the room link Claude was given
      When Alice claims "Burger"
      Then Alice sees "$4.00" unclaimed
