Feature: Say who you are before joining a receipt
  When a friend sends me the receipt's link at the table,
  I want to be sure it's our meal and say which of us I am before I touch anything,
  so I can claim my items as me, not as someone else.

  When I'm about to join a receipt,
  I want to know everyone on it, and who of them is here now,
  so I know who I'm splitting with and that I've got the right table.

  When my name isn't on the receipt yet,
  I want to add it as I join,
  so I can claim my items too.

  When I open the receipt on another phone of mine, or my friend is already using my name,
  I want to see who is here now,
  so I can tell whether that name is me before I pick it.

  When I come back to a receipt I've already joined on this phone,
  I want to go straight in,
  so I can carry on where I left off.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Nobody is in the room until they've said who they are

    Scenario: A newcomer is asked who they are before seeing the receipt
      When Alice opens the room link Claude was given
      Then Alice is asked who they are, joining "Trattoria Luigi"
      And Alice sees no items until joining

    Scenario: The others don't see a newcomer who hasn't joined yet
      Given Alice joined the receipt room Claude created
      When Bob opens the room link Claude was given
      Then Alice hears that no one else is here

  Rule: A newcomer joins as a name on the receipt, or adds their own

    Scenario: A newcomer joins as a name on the receipt
      When Bob joins the receipt room Claude created
      Then Bob is in the room as Bob

    Scenario: A newcomer adds a name the receipt doesn't have
      Given Alice joined the receipt room Claude created
      When Carol joins the receipt room Claude created with a new name, "Carol"
      Then Alice sees "Carol" among the people on the receipt

  Rule: A newcomer sees everyone on the receipt and who is here now

    Scenario: A newcomer sees everyone on the receipt
      When Bob opens the room link Claude was given
      Then Bob sees the people on the receipt:
        | person |
        | Alice  |
        | Bob    |

    Scenario: A newcomer sees who is already in the room
      Given Alice joined the receipt room Claude created
      When Bob opens the room link Claude was given
      Then Bob sees "Alice" marked as here now

  Rule: A name someone is using now can still be chosen

    Scenario: Someone joins as their own name from another phone
      Given Alice joined the receipt room Claude created
      When Alice joins the receipt room Claude created on another phone
      Then Alice is in the room as Alice on that phone

  Rule: A newcomer joining with a name on the receipt is asked if it's them

    Scenario: Joining with a name already on the receipt asks whether it's you
      When Bob joins the receipt room Claude created with a new name, "Bob"
      Then Bob is asked whether they're the "Bob" on the receipt

    Scenario: Someone else with the same name joins, told apart
      Given Alice joined the receipt room Claude created
      When Rob joins the receipt room Claude created as a different "Bob", told apart as "Bob M."
      Then Alice sees "Bob M." among the people on the receipt

  Rule: A phone that has joined goes straight in

    Scenario: Someone coming back isn't asked again
      Given Bob joined the receipt room Claude created
      When Bob opens the room link Claude was given again
      Then Bob is in the room as Bob
