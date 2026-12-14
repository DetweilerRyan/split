Feature: Split a receipt live
  When we're all at the table with the receipt open on our own phones,
  I want to see what the others claim as they claim it,
  so I can see what I owe without waiting for anyone.

  When I join a receipt with the name of someone who was removed from it,
  I want to start with nothing claimed,
  so I don't pay for what they had.

  Background:
    Given Claude has read a receipt from "Luigi's" for "Alice" and "Bob", totalling "16.00":
      | item   | price |
      | Burger | 12.00 |
      | Fries  |  4.00 |
    And Alice and Bob joined the receipt room Claude created

  Rule: Each change shows up for everyone in the room straight away

    Scenario: A claim shows up for everyone in the room
      When Alice claims "Burger"
      Then Bob sees "Burger" claimed by one person
      And Bob sees that Alice owes "$12.00"

    Scenario: Two people share an item
      Given Alice claimed "Fries"
      When Bob claims "Fries"
      Then Alice sees "Fries" split at "$2.00 each"

    Scenario: Everyone is told when the items no longer add up to the receipt's total
      When Alice removes "Fries" from the receipt
      Then Bob sees the items add up to "$12.00", not the receipt total of "$16.00"

  Rule: Someone removed from the receipt never passes their claims on

    Scenario: Joining with the name of someone removed doesn't bring back their claims
      Given Bob claimed "Burger" without a connection while Alice removed "Bob", then got the connection back
      When Rob joins the receipt room Claude created with a new name, "Bob"
      Then Rob sees "$16.00" unclaimed
