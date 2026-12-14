Feature: Ask before joining with a name used before
  When I've used a nickname at another table, maybe a silly or embarrassing one,
  I want this phone to remember it without using it everywhere,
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

  Rule: A name used before on this phone is offered, never used without asking

    Scenario: A newcomer is asked whether to join with a name used before
      Given Mia joined another receipt room as "Big Mac Mia"
      When Mia opens the room link Claude was given
      Then Mia is asked whether to join as "Big Mac Mia"

    Scenario: Saying yes joins with the name used before
      Given Mia joined another receipt room as "Big Mac Mia"
      When Mia agrees to join as "Big Mac Mia"
      Then Mia is in the room as Big Mac Mia

  Rule: Nobody else sees a name used before unless it's chosen

    Scenario: Choosing another name keeps the name used before to this phone
      Given Mia joined another receipt room as "Big Mac Mia"
      And Bob joined as "Bob"
      When Mia joins with a new name, "Mia", instead of "Big Mac Mia"
      Then Bob doesn't see "Big Mac Mia" among the people on the receipt

  Rule: A phone that has joined goes straight in, as the name used there

    Scenario: Someone who joined under another name isn't offered the name used since
      Given Mia joined as "Mia"
      And Mia then joined another receipt room as "Big Mac Mia"
      When Mia opens the room link Claude was given again
      Then Mia is in the room as Mia
