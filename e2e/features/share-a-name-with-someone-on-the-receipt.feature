Feature: Share a name with someone on the receipt
  When someone on the receipt has the same name as me,
  I want to join with my name anyway, shown so the others can tell us apart,
  so I'm called what I'm called at the table.

  When the name I share stops being shared,
  I want to be shown by my name alone again,
  so I don't keep a number nobody needs.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Everyone after the first to have a name is shown with a number

    Scenario: Someone joining with a name on the receipt is told the name they'd be shown as
      When Rob joins the receipt room Claude created with a new name, "Bob"
      Then Rob is told that joining as another "Bob" shows them as "Bob 2"

    Scenario: Someone else with the same name joins, shown with a number
      Given Alice joined the receipt room Claude created
      When Rob joins the receipt room Claude created as another "Bob"
      Then Alice sees "Bob" and "Bob 2" among the people on the receipt

    Scenario: Two people joining with the same name at the same moment are shown alike on every phone
      Given Caroline opened the room link Claude was given, then lost the connection
      And Carol joined the receipt room Claude created with a new name, "Carol"
      And Caroline joined the receipt room Claude created with a new name, "Carol", without a connection
      When Caroline's phone gets its connection back
      Then Carol sees "Carol" and "Carol 2" among the people on the receipt
      And Caroline sees the people on the receipt in the same order as Carol

    Scenario: Someone in the room who adds a name on the receipt sees it shown with a number
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob adds another "Bob" to the people on the receipt
      Then Rob sees "Bob" and "Bob 2" among the people on the receipt

  Rule: A name no longer shared is shown without its number

    Scenario: Removing the first to have a name shows the next by the name alone
      Given Rob joined the receipt room Claude created as another "Bob"
      When Rob removes "Bob" from the people on the receipt
      Then Rob is in the room as Bob
