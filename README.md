# Kribble engine

Markdown with blocks: tabs, steps, diagrams, or any block you write yourself. The engine turns a page into HTML, a Word document or part of a website, and reports errors.

```markdown
# Setup

> [!TIP]
> Have your access token ready.

:::steps
### Install
Run the installer.

### Sign in
Use your access token.
:::
```

- Errors are reported with their line number, and the page is still rendered.
- Runs in browsers and in Node.
- Fast enough to render on every keystroke.

## Usage

```ts
import { parsePage, renderHtml } from '@kribble/engine'

renderHtml(parsePage('# Hello'))
```

The [package's README](typescript/README.md) describes the API. The engine doesn't include any blocks. Use [`@kribble/blocks`](https://github.com/getkribble/kribble-blocks) or [write your own](https://github.com/getkribble/kribble-blocks/blob/main/docs/writing-a-block.md).

## Documentation

| Page | Description |
| --- | --- |
| [Markdown syntax](docs/language.md) | Syntax of pages |
| [Site content format](docs/site-content.md) | Input of site generators |
| [Language server](docs/language-server.md) | Integration into editors |

## Contributing

| Folder | Content |
| --- | --- |
| `docs/` | The definition of the language |
| [`cases/`](cases/README.md) | Test cases for all implementations |
| [`typescript/`](typescript/README.md) | The implementation, published as `@kribble/engine` |

To change the language: change `docs/`, add or change a case, then change the implementation. Existing pages have to keep their meaning. Anything else is a new major version.

An implementation in another language gets a folder next to `typescript/`. It has to pass the cases. Word documents and sites are optional.

## Licence

[MIT](LICENSE)
