# Site content format

This page describes the input of a site generator. The engine converts a folder of pages to HTML and collects the navigation and all files. The generator uses this content to create the website, including its layout, search and design.

```diagram
Pages [folder] -> Engine: markdown, site.json
Engine -> Content [folder]: HTML, menus, files
Content -> Generator
Generator -> Website: files for a web server
```

## Create the content

| Environment | Function or command |
| --- | --- |
| Node.js | `prepareSite` from `@kribble/engine/site` |
| Command line | `kribble site prepare <folder> <out>` |

## Folder structure

| Name | Content |
| --- | --- |
| `content.json` | Settings of the site, navigation and list of pages |
| `pages/` | HTML of each page |
| `public/` | Files that have to be copied unchanged: uploads, link previews, `sitemap.xml`, `llms.txt`, pages as markdown |
| `custom/` | Custom theme for a specific generator. It contains code and is only included if the option is set in `prepareSite` |

## Create a generator

1. Read `content.json`. All fields are documented in the type `SiteContent`, which is exported from `@kribble/engine/site`.
2. Write each page to the path in its `file` field, such as `guides/first-steps.html`. Insert the HTML from `pages/` into an element with the class `page`. Don't change the file names, because links, the sitemap and `llms.txt` refer to them.
3. Add the navigation. The top navigation and the sidebar are in `languages`.
4. Include the [styles and scripts](#styles-and-scripts) from `@kribble/engine/page-ui`.
5. Copy the files from `public/`.

### Implementation notes

| Topic | Description |
| --- | --- |
| Escaping | Titles and other texts in `content.json` are plain text entered by users and have to be escaped. The HTML of pages is safe |
| Addresses | Addresses in `content.json` that start with `/` don't include the `base` of the site. Addresses in the HTML do |
| File extensions | Addresses don't include `.html`. `/guides/first-steps` refers to `guides/first-steps.html` |
| `redirectsTo` | The page has no HTML and redirects to a different address |
| `isLanding` | The page is the landing page. Display it without a sidebar and add the class `landing` in addition to `page` |
| `addedBlocks` | Styles and scripts of custom blocks. Include the styles on every page. Each script is a module, whose default export has to be passed to `addBlockBehaviour` |

## Styles and scripts

| Import | Content |
| --- | --- |
| `@kribble/engine/page-ui` | Copy buttons, full screen, links to headings, blocks |
| `@kribble/engine/page-ui/page.css` | Styles for pages |
| `@kribble/engine/page-ui/landing.css` | Styles for the landing page |
| `@kribble/blocks/page-ui` | Styles and scripts of Kribble's blocks |

To customise colours and fonts, set the CSS variables that start with `--page-`. The dark theme is used inside elements with the class `dark`. Don't use the class `page` for any other elements.

## Versioning

New fields can be added in any release. Fields are only removed or changed in a new major version.
