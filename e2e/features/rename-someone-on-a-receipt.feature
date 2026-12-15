Feature: Rename someone on a receipt
  When a name was typed or read wrong, or the table calls someone something else,
  I want to change that name, mine or a friend's, without losing what was claimed,
  so everyone sees who owes what by the names we call each other.

  When I'm shown as "Bob 2" and the table can't tell me from the other Bob,
  I want to be called something only I'm called,
  so nobody mixes up what each of us owes.

  When someone at the table changes a name,
  I want to see the new name where the old one was, straight away,
  so I still know who owes what.

  When two of us change the same name at the same moment,
  I want every phone to end up with the same one name,
  so we're still splitting the same bill.

  Background:
    Given Claude has read a receipt from "Trattoria Luigi" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Claude created a receipt room

  Rule: Anyone in the room can rename anyone, who stays the same person

    Scenario: Someone renamed by someone else is in the room by the new name
      Given Alice and Bob joined the receipt room Claude created
      When Alice renames "Bob" to "Robert"
      Then Bob is in the room as Robert

    Scenario: Someone renamed keeps what they claimed
      Given Bob claimed "Burger" in the room Claude created
      When Bob renames "Bob" to "Robert"
      Then Bob sees that Robert owes "$12.00"

    Scenario: Someone coming back after renaming goes straight in by the new name
      Given Mia joined as "Mia"
      And Mia renamed "Mia" to "Mia M."
      When Mia opens the room link Claude was given again
      Then Mia is in the room as Mia M.

  Rule: Everyone sees a new name straight away, the same on every phone

    Scenario: The others see the new name where the old one was
      Given Alice and Bob joined the receipt room Claude created
      When Bob renames "Bob" to "Robert"
      Then Alice sees the people on the receipt in this order:
        | name   |
        | Alice  |
        | Robert |

    Scenario: Two people renaming someone at the same moment end with the same name on both phones
      Given Alice renamed "Bob" to "Robert" in the room Claude created, without a connection
      And Bob renamed "Bob" to "Bobby" in the room Claude created
      When Alice's phone gets its connection back
      Then Bob sees the people on the receipt in the same order as Alice

  Rule: A name someone else has gets advice before saving, then a number

    Scenario: Someone typing a name on the receipt as a new name sees the name it would show as
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob starts renaming "Rob" to "Bob"
      Then Rob sees that "Rob" would show as "Bob 2"

    Scenario: Someone renamed to a name on the receipt is shown with a number
      Given Rob joined the receipt room Claude created with a new name, "Rob"
      When Rob renames "Rob" to "Bob"
      Then Rob is in the room as Bob 2

    Scenario: Renaming to the name of someone listed later shows that person with the number
      Given Alice and Bob joined the receipt room Claude created
      When Alice renames "Alice" to "Bob"
      Then Bob is in the room as Bob 2

  Rule: A name no longer shared is shown without its number

    Scenario: The first to have a name renamed shows the next by the name alone
      Given Bob joined the receipt room Claude created
      And Rob joined the receipt room Claude created as another "Bob"
      When Bob renames "Bob" to "Robert"
      Then Rob is in the room as Bob
