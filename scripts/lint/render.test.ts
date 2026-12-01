import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';
import plugin, { noParse } from './render.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

/** The rule's message for `name` called directly in `owner`'s body. */
function message(name: string, owner: string) {
  return `\`${name}\` parses while ${owner} renders, so it runs again on every render. Parse the value where it enters, such as in the store or a form's handler, and pass the parsed value in (docs/engineering/components.md#code-design-principles). A handler or an effect may parse.`;
}

describe('the render plugin', () => {
  it('is named render, so its rule is render/no-parse', () => {
    expect(plugin.meta.name).toBe('render');
    expect(plugin.rules).toEqual({ 'no-parse': noParse });
  });
});

tester.run('no-parse', noParse, {
  valid: [
    // Parsing in a handler, an effect or another nested function runs when it's called.
    'function Form() { function submit(text) { return schema.parse(text); } return <form onSubmit={submit} />; }',
    'const Field = () => <input onChange={(event) => setValue(amountSchema.decode(event.target.value))} />;',
    'function useRate() { useEffect(() => { schema.safeParse(stored); }, []); }',
    // Parsing outside a component or hook, such as in a store or at module level.
    'const fallback = currencyCodeSchema.decode("USD");',
    'function readMeta(stored) { return roomMetaSchema.parse(stored); }',
    // A component that only formats a value it was given.
    'function When({ purchasedAt }) { return <p>{formatPurchaseTime(purchasedAt)}</p>; }',
    // A variable that merely shares a name with a method that parses.
    'function Row() { return <p>{parsed}</p>; }',
    'function Row() { const value = decoder; return <p>{value}</p>; }',
    // A function named for parsing isn't one of the calls the owner's decision names.
    'function AppBar({ purchasedAt }) { return <p>{parsePurchasedAt(purchasedAt)}</p>; }',
    'export default function Room({ segment }) { return <p>{decodeRoomSegment(segment)}</p>; }',
    // A route handler, named in capitals, is where a request's body is parsed.
    'export async function POST(request) { return seedSchema.parse(await request.json()); }',
    // A callback passed to anything but memo or forwardRef isn't a component, however it's named.
    'function List({ rows }) { const Parsed = rows.map((row) => JSON.parse(row)); return <p>{Parsed}</p>; }',
    'export const Payload = z.string().transform((text) => JSON.parse(text));',
    // Only the calls the owner's decision names: not their async forms.
    'function Total({ stored }) { return <p>{schema.parseAsync(stored)}</p>; }',
    // `new` of anything but URL.
    'function Clock() { return <p>{new Intl.DateTimeFormat().format(now)}</p>; }',
  ],
  invalid: [
    {
      code: 'function Link({ text }) { const url = new URL(text); return <a href={url.href} />; }',
      errors: [{ message: message('new URL', 'Link'), line: 1 }],
    },
    {
      code: 'function When({ stored }) { return <p>{Date.parse(stored)}</p>; }',
      errors: [{ message: message('parse', 'When'), line: 1 }],
    },
    {
      code: 'const Card = memo(({ text }) => <p>{schema.parse(text)}</p>);',
      errors: [{ message: message('parse', 'Card'), line: 1 }],
    },
    {
      code: 'const Field = forwardRef(function (props, ref) { return <input ref={ref} value={schema.safeParse(props.value)} />; });',
      errors: [{ message: message('safeParse', 'Field'), line: 1 }],
    },
    {
      code: 'export default function ({ stored }) { return <p>{JSON.parse(stored)}</p>; }',
      errors: [{ message: message('parse', 'Default'), line: 1 }],
    },
    {
      code: 'const Website = ({ text }) => { const url = websiteSchema.safeDecode(text); return <a href={url} />; };',
      errors: [{ message: message('safeDecode', 'Website'), line: 1 }],
    },
    {
      code: 'function useRoom(stored) { return roomMetaSchema.parse(stored); }',
      errors: [{ message: message('parse', 'useRoom'), line: 1 }],
    },
    {
      code: 'const useRate = function () { return JSON.parse(stored); };',
      errors: [{ message: message('parse', 'useRate'), line: 1 }],
    },
    {
      code: 'function Total({ amounts }) {\n  const parsed = amounts.map((amount) => amount);\n  return <p>{schema.parse(parsed)}</p>;\n}',
      errors: [{ message: message('parse', 'Total'), line: 3 }],
    },
  ],
});
