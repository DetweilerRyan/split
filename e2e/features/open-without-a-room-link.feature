Feature: Open SplitSmart without a room link
  When I open SplitSmart without a room link,
  I want to learn how to get one,
  so I can start splitting a receipt.

  When I open a link someone sent before SplitSmart made rooms,
  I want to be told it no longer works,
  so I know to ask them for a new room link.

  Rule: Without a room link, SplitSmart says how to start a room

    Scenario: Opening SplitSmart without a link says how to start a room
      When Alice opens SplitSmart without a link
      Then Alice is told to have an assistant start a room from the receipt

    Scenario: Opening a room link that names no room says how to start a room
      When Alice opens a room link that names no room
      Then Alice is told to have an assistant start a room from the receipt

  Rule: An old link asks for a new room link

    Scenario Outline: An old <link> opens the home page, which asks for a new room link
      When Alice opens an old <link>
      Then Alice is told to have an assistant start a room from the receipt
      And Alice is told older links no longer work, and to ask for a new room link

      Examples:
        | link                           |
        | receipt link to the home page  |
        | room link carrying the receipt |

    Scenario: An old receipt link asks for a new room link
      When Alice opens an old receipt link
      Then Alice is told the link no longer works, and to ask for a new room link
