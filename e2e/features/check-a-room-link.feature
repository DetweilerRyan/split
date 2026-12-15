Feature: Check a room link before passing it on
  When I've been given a room link to pass on,
  I want to check it opens a room,
  so I never pass on a broken one.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
      | item   | price |
      | Burger | 12.00 |
    And Claude created a receipt room

  Rule: Only a room link that names a room is found

    @no-browser
    Scenario: The room link as it was given is found
      When Claude checks the room link it was given
      Then Claude finds a page at the link

    @no-browser
    Scenario Outline: A room link <changed> is not found
      When Claude checks the room link it was given, <changed>
      Then Claude is told there's no page at the link

      Examples:
        | changed                    |
        | with one character changed |
        | cut short                  |
