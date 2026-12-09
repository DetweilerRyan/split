Feature: Open SplitSmart without a room link
  Rooms start from a receipt an assistant has read. Someone who opens SplitSmart
  without a room link learns how to get one, and an old link asks for a new one.

  Scenario: Opening SplitSmart without a link says how to start a room
    When Alice opens SplitSmart without a link
    Then Alice is told to have an assistant start a room from the receipt

  Scenario: Opening a room link that names no room says how to start a room
    When Alice opens a room link that names no room
    Then Alice is told to have an assistant start a room from the receipt

  Scenario Outline: An old <link> opens the home page, which asks for a new room link
    When Alice opens an old <link>
    Then Alice is told to have an assistant start a room from the receipt
    And Alice is told older links no longer work, and to ask for a new room link

    Examples:
      | link                           |
      | receipt link to the home page  |
      | room link carrying its receipt |

  Scenario: An old receipt link asks for a new room link
    When Alice opens an old receipt link
    Then Alice is told the link no longer works, and to ask for a new room link
