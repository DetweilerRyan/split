Feature: Share a name with someone on the receipt
  When someone on the receipt has the same name as me,
  I want to be told the others may mix us up, and still join with my name if I choose,
  so I'm called what I'm called at the table.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Two people may share a name, though a newcomer is advised against it

    Scenario: Someone who isn't the person on the receipt is advised against the same name
      When Rob says they're a different "Bob", joining the receipt room Claude created
      Then Rob is advised against choosing the same name as the other "Bob"

    Scenario: Someone else with the same name can still join with it
      Given Alice joined the receipt room Claude created
      When Rob joins the receipt room Claude created as a different "Bob", keeping the name
      Then Alice sees "Bob" twice among the people on the receipt

    Scenario: Two people joining with the same name at the same moment stay two people
      Given Caroline opened the room link Claude was given, then lost the connection
      And Carol joined the receipt room Claude created with a new name, "Carol"
      And Caroline joined the receipt room Claude created with a new name, "Carol", without a connection
      When Caroline's phone gets its connection back
      Then Carol sees "Carol" twice among the people on the receipt

  Rule: Someone in the room may share a name too, as when joining

    Scenario: Someone in the room can still change to a name already on the receipt, as another person
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob changes who they are on the receipt to another "Bob"
      Then Rob sees "Bob" twice among the people on the receipt
