Feature: Rename yourself on a receipt
  When I've typed my name wrong, or the table knows me by another name,
  I want to change my name on this receipt without losing what I've claimed,
  so everyone sees who owes what by the name they call me.

  When I'm shown as "Bob 2" and the table can't tell me from the other Bob,
  I want to be called something only I'm called,
  so nobody mixes up what each of us owes.

  When someone at the table changes their name,
  I want to see the new name where the old one was, straight away,
  so I still know who owes what.

  When I change my name on one receipt,
  I want the name this phone remembers for other receipts to stay as I chose it,
  so a name meant for one table doesn't follow me to the next.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Someone in the room can rename themselves, and stays the same person

    Scenario: Someone who renames themselves is in the room by the new name
      Given Bob joined the receipt room Claude created
      When Bob renames themselves "Bob M."
      Then Bob is in the room as Bob M.

    Scenario: Someone who renames themselves keeps what they claimed
      Given Bob claimed "Burger" in the room Claude created
      When Bob renames themselves "Robert"
      Then Bob sees that Robert owes "$12.00"

  Rule: Everyone in the room sees a new name straight away, in the same place

    Scenario: The others see the new name where the old one was
      Given Alice and Bob joined the receipt room Claude created
      When Bob renames themselves "Robert"
      Then Alice sees the people on the receipt in this order:
        | name   |
        | Alice  |
        | Robert |

  Rule: Taking a name someone else has gets advice, then a number

    Scenario: Someone renaming to a name on the receipt is told the name they'd be shown as
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob renames themselves "Bob"
      Then Rob is told that renaming to another "Bob" shows them as "Bob 2"

    Scenario: Someone who renames to a name on the receipt anyway is shown with a number
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob renames themselves as another "Bob"
      Then Rob is in the room as Bob 2

    Scenario: Renaming to the name of someone listed later shows that person with the number
      Given Alice and Bob joined the receipt room Claude created
      When Alice renames themselves as another "Bob"
      Then Bob is in the room as Bob 2

  Rule: A name no longer shared is shown without its number

    Scenario: The first to have a name renaming shows the next by the name alone
      Given Bob joined the receipt room Claude created
      And Rob joined the receipt room Claude created as another "Bob"
      When Bob renames themselves "Robert"
      Then Rob is in the room as Bob

  Rule: Only the person themselves can rename them

    Scenario: Someone in the room finds no way to rename anyone else
      Given Alice and Bob joined the receipt room Claude created
      When Alice opens the who's at the table window
      Then Alice finds no way to rename Bob

  Rule: A rename is for this receipt, not the name this phone remembers

    Scenario: Someone coming back after renaming goes straight in by the new name
      Given Mia joined as "Mia"
      And Mia renamed themselves "Mia M."
      When Mia opens the room link Claude was given again
      Then Mia is in the room as Mia M.

    Scenario: Renaming leaves the name this phone remembers as it was
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      And Mia then renamed themselves "Mia" in that room
      When Mia opens the room link Claude was given
      Then Mia is asked whether to join as "Big Mac Mia"
