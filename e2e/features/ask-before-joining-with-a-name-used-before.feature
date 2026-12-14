Feature: Ask before joining with a name used before
  When I've used a nickname at another table, maybe a silly or embarrassing one,
  I want this phone to remember it only if I asked it to, and never use it everywhere,
  so I can choose whether these people see it.

  When I'm joining a receipt I haven't joined before and this phone remembers a name of mine,
  I want to join with that name straight away,
  so I don't have to type it again.

  When I come back to a receipt I've already joined on this phone,
  I want to go straight in as the name I used there,
  so I'm not asked again.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: A name is remembered only when the person asks for it

    Scenario: A name joined without being remembered isn't offered later
      Given Mia joined another receipt room as "Big Mac Mia", without remembering it
      When Mia opens the room link Claude was given
      Then Mia is asked who they are, joining "Trattoria Luigi"

    Scenario: Joining without remembering forgets the name remembered before
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      And Mia then joined a third receipt room as "Mia", without remembering it
      When Mia opens the room link Claude was given
      Then Mia is asked who they are, joining "Trattoria Luigi"

  Rule: Only the name remembered most recently is offered

    Scenario: The newest name remembered replaces the one before
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      And Mia then joined a third receipt room as "Mia M.", remembering it
      When Mia opens the room link Claude was given
      Then Mia is asked whether to join as "Mia M."

  Rule: A name remembered is offered, never used without asking

    Scenario: A newcomer is asked whether to join with the name remembered
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      When Mia opens the room link Claude was given
      Then Mia is asked whether to join as "Big Mac Mia"

    Scenario: Saying yes joins with the name remembered
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      When Mia agrees to join as "Big Mac Mia"
      Then Mia is in the room as Big Mac Mia

  Rule: A name remembered that's on the receipt is asked about up front

    Scenario: Opening the link with a name remembered that's on the receipt asks whether it's you
      Given Bob joined another receipt room as "Bob", remembering it
      When Bob opens the room link Claude was given
      Then Bob is asked whether they're the "Bob" on the receipt

    Scenario: Saying it's you joins as the person on the receipt
      Given Bob joined another receipt room as "Bob", remembering it
      When Bob says they're the "Bob" on the receipt
      Then Bob is in the room as Bob

  Rule: Nobody else sees a name remembered unless it's chosen

    Scenario: Choosing another name keeps the name remembered to this phone
      Given Mia joined another receipt room as "Big Mac Mia", remembering it
      And Bob joined as "Bob"
      When Mia joins with a new name, "Mia", instead of "Big Mac Mia"
      Then Bob doesn't see "Big Mac Mia" among the people on the receipt

  Rule: A phone that has joined goes straight in, as the name used there

    Scenario: Someone who joined under another name isn't offered the name remembered since
      Given Mia joined as "Mia"
      And Mia then joined another receipt room as "Big Mac Mia", remembering it
      When Mia opens the room link Claude was given again
      Then Mia is in the room as Mia
