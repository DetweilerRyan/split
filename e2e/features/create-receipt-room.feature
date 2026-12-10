Feature: Create a receipt room through the MCP server
  An assistant that has read a receipt asks the MCP server for a room,
  and the people at the table open the link it returns.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |

  Scenario: The link opens a room holding the receipt
    When Claude creates a receipt room
    And Alice opens the room link Claude was given
    Then Alice sees the receipt titled "Luigi's"
    And Alice sees "Burger" priced at "$12.00" and unclaimed
    And Alice sees "Fries" priced at "$4.00" and unclaimed

  Scenario: The room shows when the receipt was paid
    Given Claude read that the receipt was paid at "2026-11-24T19:45"
    When Claude creates a receipt room
    And Alice opens the room link Claude was given
    Then Alice sees the receipt was paid on "Tuesday, November 24 · 7:45 PM"

  Scenario: The receipt's details name the room that's open
    When Claude creates a receipt room
    And Alice opens the room link Claude was given
    And Alice opens the receipt's details
    Then Alice sees the open room's id in the details of "Luigi's"

  @no-browser
  Scenario: A receipt with a duplicated item id is refused
    Given Claude gave "Fries" the same id as "Burger"
    When Claude creates a receipt room
    Then Claude is told the receipt is invalid because "\"item-0\" is duplicated"

  @no-browser
  Scenario: An empty item id that reads as another item's id is refused, saying how to fix it
    Given Claude gave "Burger" the id "item-1"
    And Claude gave "Fries" the id ""
    When Claude creates a receipt room
    Then Claude is told the receipt is invalid because "read as \"item-1\", which items[0] already uses"
    And Claude is told the receipt is invalid because "give each item its own id"

  @no-browser
  Scenario: A receipt whose items don't add up to its total is refused, saying by how much
    Given Claude read the receipt's total as "17.00"
    When Claude creates a receipt room
    Then Claude is told the receipt is invalid because "the items add up to 16.00 USD, 1.00 USD less"

  @no-browser
  Scenario: A receipt with no items is refused
    Given Claude found no items on the receipt
    And Claude read the receipt's total as "0.00"
    When Claude creates a receipt room
    Then Claude is told the receipt is invalid because "items: must have at least one entry"

  @no-browser
  Scenario: A receipt whose website is an email address is refused, saying what a website is
    Given Claude read the website as "info@luigis.com"
    When Claude creates a receipt room
    Then Claude is told the receipt is invalid because "website: must be a website, such as"

  Scenario: Claude fixes a refused receipt and tries again
    Given Claude gave "Burger" the id "item-1"
    And Claude gave "Fries" the id ""
    And Claude has created a receipt room
    And Claude gave "Fries" the id "item-2"
    When Claude creates a receipt room
    And Alice opens the room link Claude was given
    Then Alice sees "Burger" priced at "$12.00" and unclaimed
    And Alice sees "Fries" priced at "$4.00" and unclaimed
