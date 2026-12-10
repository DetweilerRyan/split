Feature: Know when the room is full
  When a room already has as many phones in it as it can hold,
  I want my phone to tell me the room is full,
  so I know why I can't see the receipt, and that I can try again when someone leaves.

  Scenario: A phone that can't get into a full room is told so
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And Claude has created a receipt room
    And Alice has opened the room link Claude was given
    When Bob opens Alice's room while it's full
    Then Bob is told the room is full, and to try again when someone leaves
    And Bob finds no accessibility barriers on the screen
