Feature: Know when the room is full
  When a room already has as many phones in it as it can hold,
  I want my phone to tell me the room is full,
  so I know why I can't see the receipt, and that I can try again when someone leaves.

  Rule: A phone that can't get into a full room says so, and when to try again

    Scenario: A phone that can't get into a full room is told so
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      And Alice opened the room link Claude was given
      When Bob tries to join Alice's room while it's full
      Then Bob is told the room is full, and to try again when someone leaves
