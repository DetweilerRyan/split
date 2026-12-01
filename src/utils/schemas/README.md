# Utility schemas

Generic zod schemas: each reads or refines a value without knowing what it's for, one per file, as [code layout](../../../docs/engineering/code-layout.md) says. Each file's doc comment says what it accepts, and what it does with anything else.

| Schema                                           | Use it for                                                                                                                |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| [`blankOrGeneric.ts`](blankOrGeneric.ts)         | Text that may be blank: blank text reads as `''`, and other text must decode through its codec, failing with its messages |
| [`numberOrZero.ts`](numberOrZero.ts)             | A number from text or an untrusted value, reading anything else as 0                                                      |
| [`parsedFieldGeneric.ts`](parsedFieldGeneric.ts) | A free-text field read through its codec, keeping the raw text of a value that doesn't decode                             |
| [`storedText.ts`](storedText.ts)                 | Non-empty text from an untrusted store, reading anything else as a fallback                                               |

Add a row when you add a schema.
