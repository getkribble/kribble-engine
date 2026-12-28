# Language server

The language server adds support for Kribble pages to editors: error checking, completion, links, drawings and a live preview. It implements the [Language Server Protocol](https://microsoft.github.io/language-server-protocol) (LSP) over standard input and output and works with any editor that supports LSP.

## Start the server

| Environment | Command or function |
| --- | --- |
| Command line | `kribble lsp`, from [kribble-web](https://github.com/getkribble/kribble-web) |
| Node.js | `serveEditor(process.stdin, process.stdout)` from `@kribble/engine/language-server` |

To integrate it into an editor:

1. Start the server and connect it to the LSP client of the editor. This enables error checking, completion and links.
2. Use [`page/read`](#pageread) to style the text.
3. Display the [live page](#live-page) in a panel.

## Supported LSP methods

| Feature | Method |
| --- | --- |
| Errors and broken links | `textDocument/publishDiagnostics` |
| Completion of blocks after `:::` and of paths in links | `textDocument/completion` |
| Clickable links | `textDocument/documentLink` |

Incremental changes aren't supported. Send the complete text of a page when it changes. As usual in LSP, lines and characters are counted from 0.

## Additional methods

| Method | Type | Description |
| --- | --- | --- |
| [`page/read`](#pageread) | Request | Returns the structure of the text, for styling |
| [`page/draw`](#pagedraw) | Request | Returns a diagram or chart as SVG |
| [`page/startLivePage`](#live-page) | Request | Starts the live page and returns its address |
| [`page/showInLivePage`](#live-page) | Notification | Changes the page and position shown in the live page |

### page/read

Returns the elements of a page and their positions in the text.

```json
{ "textDocument": { "uri": "file:///docs/a.md" } }
```

| Field in the response | Description |
| --- | --- |
| `stretches` | Ranges of text with a `kind` and the offsets `from` and `to`. Headings also have a `level` |
| `tables` | Offsets of the cells of each table |
| `info` | Title, headings and links of the page |

### page/draw

Converts a code block to an image. The supported languages are listed in the server capability `experimental.drawings`.

```json
{ "language": "diagram", "name": "class", "text": "Circle extends Shape", "theme": "dark" }
```

`name` is the rest of the line after the language. The response contains `svg`, `width` and `height`.

## Live page

The live page displays the rendered page and is updated on every change. The language server provides it on localhost, and the editor displays it in a panel.

```diagram
Editor -> Engine: text and cursor
Engine -> Live page: rendered page
Live page -> Engine: clicks
Engine -> Editor: file and line to open
```

1. Send `page/startLivePage` to get the address. The response is `{ "address": "http://127.0.0.1:…/…/" }`.
2. Open the address in a panel. Add `?theme=dark` to use the dark theme.
3. Send `page/showInLivePage` when a page is opened, or when the cursor or scroll position changes:

   ```json
   { "textDocument": { "uri": "file:///docs/a.md" }, "topLine": 12, "cursorLine": 20 }
   ```

4. Handle the LSP request `window/showDocument`. It is sent when the user double-clicks an element or clicks a link. If `external` is set, open the address in the browser.

### Implementation notes

- Each server has a single live page. It displays the page from the last `page/showInLivePage` notification.
- The address contains a secret that prevents websites from reading the page. Don't log or share it.
- From the folder of a page, only images and videos are served.
- If the live page is displayed in a frame, it forwards keyboard events with `postMessage`, so that the shortcuts of the editor keep working: `{ "keydown": { "key": "p", "ctrlKey": true, … } }`
