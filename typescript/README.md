# @kribble/engine

Converts markdown with blocks to HTML, Word documents and websites. For browsers and Node.

```sh
npm install @kribble/engine
```

```ts
import { getPageInfo, getProblems, parsePage, renderHtml } from '@kribble/engine'

const page = parsePage('# Setup\n\n> [!TIP]\n> Read this first.')

renderHtml(page) // HTML
getPageInfo(page, 'guides/setup.md') // title, headings, links and plain text
getProblems(page) // errors with line numbers
```

`parsePage` accepts any text and doesn't throw. To style a page, put the HTML into an element with the class `page` and add `@kribble/engine/page-ui/page.css`.

## Blocks

Register the blocks once when the application starts:

```ts
import { addBlocks } from '@kribble/engine'
import { BLOCKS } from '@kribble/blocks'

addBlocks(BLOCKS)
```

Unknown blocks are displayed without formatting and reported by `getProblems`. To create your own, see [Writing a block](https://github.com/getkribble/kribble-blocks/blob/main/docs/writing-a-block.md).

## Exports

| Import | Environment | Purpose |
| --- | --- | --- |
| `@kribble/engine` | Browsers, Node | Parsing, HTML, links, syntax highlighting, comparing and merging texts |
| `…/blocks` | Browsers, Node | Types and helpers for writing a block |
| `…/added-blocks` | Node | Adding blocks from a folder |
| `…/page-ui` | Browsers | Copy buttons, full screen and the behaviour of blocks |
| `…/page-ui/page.css` | Browsers | Styles for pages |
| `…/page-ui/landing.css` | Browsers | Styles for landing pages |
| `…/page-ui/live-page` | Browsers | Script of the live page in editors |
| `…/docx` | Node | Word documents |
| `…/page-folder` | Node | Checking and importing folders of pages |
| `…/site` | Node | [Content of a website](https://github.com/getkribble/kribble-engine/blob/main/docs/site-content.md) |
| `…/language-server` | Node | [Language server](https://github.com/getkribble/kribble-engine/blob/main/docs/language-server.md) for editors |

## Development

| Command | Description |
| --- | --- |
| `pnpm install` | Installs the dependencies |
| `pnpm test` | Checks the types and runs the tests |
| `pnpm build` | Builds into `dist/` |
| `pnpm dev` | Builds again after each change |

Pages are parsed in `src/page/page.ts`. The types of blocks are defined in `src/blocks/block.ts`.
