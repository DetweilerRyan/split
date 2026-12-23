# Utilities

Generic helpers with no business rules: each knows nothing about receipts, money or rooms, as [code layout](../../docs/engineering/code-layout.md) says. Each file's doc comment says what it does.

| Utility                                                         | Use it for                                                           |
| :-------------------------------------------------------------- | :------------------------------------------------------------------- |
| [`qr.ts`](qr.ts)                                                | Drawing a QR code as an SVG path, such as for a room's link          |
| [`mergeClasses.ts`](mergeClasses.ts)                            | Joining a component's own classes with the layout classes it's given |
| [`isoDate.ts`](isoDate.ts)                                      | Checking that a `Temporal` date writes as plain ISO 8601 text        |
| [`normalizeIp.ts`](normalizeIp.ts)                              | Keying a client's IP address so one host's addresses share a key     |
| [`requestErrorLine.ts`](requestErrorLine.ts)                    | Logging an error a request threw on the server, as one line          |
| [`scheduler.ts`](scheduler.ts)                                  | Timers and a monotonic clock a test can replace with a fake          |
| [`retainedCache.ts`](retainedCache.ts)                          | Keeping a loaded value while something retains it, and a while after |
| [`shortId.ts`](shortId.ts)                                      | A short random id, unique within one document                        |
| [`signJwt.ts`](signJwt.ts)                                      | Signing a JSON Web Token with an ES256 key                           |
| [`parseJson.ts`](parseJson.ts)                                  | Reading JSON text that may be broken, for a schema to check          |
| [`sharedDocument.ts`](shared-document/sharedDocument.readme.md) | Data many phones change offline, described by composing parts        |
| [`types/`](types/README.md)                                     | Generic type helpers, indexed in their own README                    |
| [`schemas/`](schemas/README.md)                                 | Generic zod schemas, indexed in their own README                     |

Add a row when you add a utility.
