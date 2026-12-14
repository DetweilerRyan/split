Feature: See the people on a receipt in the same order
  When friends join the receipt while I'm reading who's on it,
  I want everyone already listed to stay where they are,
  so I don't lose my place or choose the wrong name.

  When we're talking about who owes what at the table,
  I want everyone's phone to list us in the same order,
  so we can point to the same row on each other's phones.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Someone joining is listed after everyone already on their receipt

    Scenario: Someone added later is listed after everyone already on the receipt
      Given Alice joined the receipt room Claude created
      When Carol joins the receipt room Claude created with a new name, "Carol"
      Then Alice sees the people on the receipt in this order:
        | name  |
        | Alice |
        | Bob   |
        | Carol |

    Scenario: Someone added after a removal is still listed after the rest
      Given Alice joined the receipt room Claude created
      And Carol joined the receipt room Claude created with a new name, "Carol"
      And Alice removed "Bob" from the people on the receipt
      When Dana joins the receipt room Claude created with a new name, "Dana"
      Then Alice sees the people on the receipt in this order:
        | name  |
        | Alice |
        | Carol |
        | Dana  |

  Rule: Everyone ends up seeing the people on the receipt in the same order

    Scenario: Someone opening the receipt sees the order everyone else sees
      Given Carol joined the receipt room Claude created with a new name, "Carol"
      When Dana opens the room link Claude was given
      Then Dana sees the people on the receipt in this order:
        | name  |
        | Alice |
        | Bob   |
        | Carol |

    Scenario: Two people joining at the same moment end up in the same order on both phones
      Given Dana opened the room link Claude was given, then lost the connection
      And Zoe joined the receipt room Claude created with a new name, "Zoe"
      And Dana joined the receipt room Claude created with a new name, "Dana", without a connection
      When Dana's phone gets its connection back
      Then Dana sees "Dana" and "Zoe" among the people on the receipt
      And Zoe sees the people on the receipt in the same order as Dana

  Rule: Removing someone leaves everyone else in their place

    Scenario: Someone removed leaves every phone, and the others keep their order
      Given Alice joined the receipt room Claude created
      And Carol joined the receipt room Claude created with a new name, "Carol"
      When Carol removes "Bob" from the people on the receipt
      Then Alice sees the people on the receipt in this order:
        | name  |
        | Alice |
        | Carol |
