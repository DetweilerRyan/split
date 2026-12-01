Feature: Start a room without a link
  Someone who opens SplitSmart without a link from an assistant
  gets a room of their own, with nothing on its receipt yet.

  Scenario: Opening SplitSmart without a link starts an empty room
    When Alice opens SplitSmart without a link
    Then Alice sees an empty receipt in a new room

  Scenario: Opening a room link that names no room starts an empty room
    When Alice opens a room link that names no room
    Then Alice sees an empty receipt in a new room
