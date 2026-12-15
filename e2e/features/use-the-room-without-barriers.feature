Feature: Use the room without barriers
  When I use a screen reader, a keyboard or my voice to split a receipt,
  I want every window and page in the room to work for me,
  so I can split the bill like anyone else at the table.

  An automated check finds the barriers it can; people still check the rest by hand.

  Rule: Nothing stands in the way of joining

    Scenario: Nothing on the joining screen stands in the way
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      When Alice opens the room link Claude was given
      Then Alice finds no accessibility barriers on the screen

    Scenario: Nothing in the "is that you?" window stands in the way
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      When Bob joins the receipt room Claude created with a new name, "Bob"
      Then Bob is asked whether they're the "Bob" on the receipt
      And Bob finds no accessibility barriers on the screen

  Rule: No window in the room stands in the way

    Scenario Outline: Nothing in the <window> window stands in the way
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      And Alice joined the receipt room Claude created
      When Alice opens the <window> window
      Then Alice finds no accessibility barriers on the screen

      Examples:
        | window             |
        | share              |
        | restaurant details |
        | who you are        |

  Rule: No page in the room stands in the way

    Scenario Outline: Nothing on <page> stands in the way
      Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "12.00":
        | item   | price |
        | Burger | 12.00 |
      And Claude created a receipt room
      And Alice joined the receipt room Claude created
      When Alice opens <page>
      Then Alice finds no accessibility barriers on the screen

      Examples:
        | page                       |
        | the People page            |
        | Bob's page                 |
        | the page that adds someone |
