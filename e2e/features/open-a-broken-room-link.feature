Feature: Open a broken room link
  When someone sends me a room link that was mistyped or cut short on its way to me,
  I want to be told the link is broken,
  so I can ask them to copy it again.

  Rule: A room link that names no room says it looks incomplete or mistyped

    Scenario Outline: A room link <changed> says it looks incomplete or mistyped
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      When Alice opens the room link Claude was given, <changed>
      Then Alice is told the link looks incomplete or mistyped, and to ask whoever sent it to copy it again
      And Alice's tab is titled "This room link doesn't work — SplitSmart"

      Examples:
        | changed                    |
        | with one character changed |
        | cut short                  |
