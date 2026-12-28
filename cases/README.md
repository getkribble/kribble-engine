# Cases

Test cases for pages. Every implementation has to produce the same results. Each case in `pages/` consists of three files:

| File | Content |
| --- | --- |
| `<name>.md` | The page |
| `<name>.html` | Its HTML, with unchanged links |
| `<name>.json` | The information described below |

The JSON has these parts:

| Name | Content |
| --- | --- |
| `info` | Title, headings, links and plain text |
| `problems` | Errors, by line |
| `syntaxRanges` | The structure of the text, for editors |
| `codeColours` | The classes of the code |

- No blocks are added here, so every `:::name` is unknown and shows its content.
- Positions count UTF-16 units, as in JavaScript, C# and the Language Server Protocol.
- `codeColours` and the `code-…` classes come from Shiki's grammars. Another implementation may differ there.

## Update the cases

Run `pnpm vitest run -u` in `typescript/`. This overwrites the HTML and JSON files. Review the changes before you commit them.
