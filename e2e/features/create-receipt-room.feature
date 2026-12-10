Feature: Create a receipt room through the MCP server
  When I've read a receipt for the people at a table,
  I want a room that holds it, behind a link I can give them,
  so they can open it on their phones and split it.

  When I've read something on the receipt wrong,
  I want to be told what's wrong and how to fix it,
  so I can send the receipt again without the table checking it for me.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |

  Rule: The room link opens a room holding the receipt Claude read

    Scenario: The link opens a room holding the receipt
      When Claude creates a receipt room
      Then Alice reads "Luigi's" as the room's title on opening the room link Claude was given
      And Alice sees the items, unclaimed, at these prices:
        | item   | price  |
        | Burger | $12.00 |
        | Fries  | $4.00  |

    Scenario: The room shows when the receipt was paid
      Given Claude read the time on the receipt as "Tue, Nov 24, 7:45 PM"
      When Claude creates a receipt room
      Then Alice reads "Luigi's" as the room's title on opening the room link Claude was given
      And Alice reads that the receipt was paid on "Tuesday, November 24 · 7:45 PM"

    Scenario: The receipt's details name the room that's open
      Given Claude created a receipt room
      And Alice opened the room link Claude was given
      When Alice opens the restaurant details window
      Then Alice reads the open room's id in the details of "Luigi's"

    Scenario: Claude fixes a refused receipt and tries again
      Given Claude gave the items these ids:
        | item   | id     |
        | Burger | item-1 |
        | Fries  |        |
      And Claude was refused a receipt room
      And Claude gave the items these ids:
        | item  | id     |
        | Fries | item-2 |
      When Claude creates a receipt room
      Then Alice reads "Luigi's" as the room's title on opening the room link Claude was given
      And Alice sees the items, unclaimed, at these prices:
        | item   | price  |
        | Burger | $12.00 |
        | Fries  | $4.00  |

  Rule: A receipt that can't be split is refused, saying why

    @no-browser
    Scenario: A receipt with a duplicated item id is refused
      Given Claude gave the items these ids:
        | item   | id     |
        | Burger | item-0 |
        | Fries  | item-0 |
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "\"item-0\" is duplicated"

    @no-browser
    Scenario: An empty item id that reads as another item's id is refused, saying how to fix it
      Given Claude gave the items these ids:
        | item   | id     |
        | Burger | item-1 |
        | Fries  |        |
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "read as \"item-1\", which items[0] already uses"
      And Claude is told the receipt is invalid because "give each item its own id"

    @no-browser
    Scenario: A receipt whose items don't add up to its total is refused, saying by how much
      Given Claude read the total on the receipt as "17.00"
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "the items add up to 16.00 USD, 1.00 USD less"

    @no-browser
    Scenario: A receipt whose items, tax and service charge don't add up to its total is refused
      Given Claude read the tax on the receipt as "1.60"
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "the items, tax and service charge add up to 17.60 USD"

    @no-browser
    Scenario: A receipt with no items is refused
      Given Claude found no items on the receipt
      And Claude read the total on the receipt as "0.00"
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "items: must have at least one entry"

    @no-browser
    Scenario: A receipt whose website is an email address is refused, saying what a website is
      Given Claude read the website on the receipt as "info@luigis.com"
      When Claude creates a receipt room
      Then Claude is told the receipt is invalid because "website: must be a website, such as"
