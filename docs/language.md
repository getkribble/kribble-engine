# Markdown syntax

Pages are written in [GitHub Flavored Markdown](https://github.github.com/gfm/), extended with blocks such as tabs, steps and diagrams. Applications that don't support these blocks, such as GitHub, display their content as regular headings, lists and links.

## Text formatting

| Syntax | Result |
| --- | --- |
| `**bold**` | **bold** |
| `*italic*` | *italic* |
| `~~strikethrough~~` | ~~strikethrough~~ |
| `` `code` `` | `code` |
| `## Heading` | Heading of level 2 |
| `- item` | Bulleted list |
| `1. item` | Numbered list |
| `- [ ] task` | Task list |
| `> text` | Quote |
| `---` | Divider |

Tables, images and links also use the standard markdown syntax. HTML tags are displayed as text, and HTML comments are hidden.

## Title and description

The first heading of level 1 is the title of the page. The first paragraph below it is used as the description in lists and search engines.

```markdown
# Publishing sites

Publish a folder as a website.
```

### Page settings

A page can start with a block of settings, also known as front matter:

```markdown
---
order: 7
description: Folders as websites
---
```

| Setting | Description |
| --- | --- |
| `order` | Position of the page in its folder. Lower numbers come first |
| `description` | Description for lists and search engines. It replaces the first paragraph there and isn't displayed on the page |

You can add other settings for your own use, for example as fields in a Word document.

## Links and files

Links to pages, images and other files are relative to the current page:

```markdown
See [Quests](quests.md#rewards) or [Getting started](<../Getting started.md>).

![The quest board](_assets/board.png)
```

If a path contains spaces, enclose it in `<` and `>`. Files are usually stored in a folder named `_assets` next to the page.

### Videos and attachments

Some links are displayed as embedded content if they are the only content of a paragraph:

| Link | Result |
| --- | --- |
| `[Trailer](_assets/trailer.mp4)` | Video player |
| `https://www.youtube.com/watch?v=…` or a Vimeo address | Embedded video |
| `[Price list](_assets/prices.xlsx)` | File to download |

## Callouts

Callouts highlight important information:

```markdown
> [!WARNING]
> Create a backup before you continue.
```

> [!WARNING]
> Create a backup before you continue.

The available types are `NOTE`, `TIP`, `IMPORTANT`, `WARNING` and `CAUTION`. The text has to start on a new line.

## Code

Add the language after the opening fence to enable syntax highlighting. The text after the language is displayed as the file name.

````markdown
```toml config.toml
port = 8080
```
````

Some languages, such as `diagram` and `chart`, are displayed as drawings instead of code. `:::` has no special meaning inside a code block.

## Blocks

A block starts with `:::` and its name, and ends with `:::`. Both have to be on a separate line, without indentation.

```markdown
:::steps
### Install
Run the installer.

### Configure
Edit the config.
:::
```

The available blocks depend on the application. For the blocks in Kribble, see [Blocks](https://github.com/getkribble/kribble-blocks/blob/main/docs/blocks.md).

**Sections.** Some blocks, such as steps, are divided into sections by headings. The first heading determines the level, and headings of a lower level are part of the content. Text before the first heading is displayed above the block.

**Titles.** Some blocks have a title, which follows the name: `:::details What is a space?`

**Nesting.** Blocks can contain other blocks. `:::` always closes the innermost open block:

```markdown
:::steps
### Install

:::tabs
### macOS
Use brew.

### Windows
Use the installer.
:::

### Configure
Edit the config.
:::
```

Blocks can contain lists, quotes and tables, but can't be placed inside them.

Headings inside a block aren't included in the table of contents. You can still link to them. The link opens the section that contains the heading.

## Errors

A page is always displayed, even if it contains errors. Each error is reported with its line number.

| Error | Result |
| --- | --- |
| The page doesn't start with a title | The first heading of level 1 further down is used as the title, or the file name if there is none |
| A block isn't closed | The block extends to the end of the page |
| `:::` without an open block | `:::` is displayed as text |
| Unknown block, or error in a block | The content of the block is displayed without formatting |
| Text before the first section of a block | The text is displayed above the block |
| Title on a block that doesn't support one | The title is ignored |
| Unknown callout type, or text on the same line as `[!NOTE]` | The callout is displayed as a quote |

## Unsupported features

| Feature | Alternative |
| --- | --- |
| HTML | Use a block |
| Columns and text alignment | Use tabs or a table. The alignment of table columns is supported |
| Underlined text | Use bold or italic text |
| Mermaid | Use a `diagram` block, if the application supports it |
| Includes (`<!--@include: file.md-->`) | Resolve them with a site generator before the page is processed |
