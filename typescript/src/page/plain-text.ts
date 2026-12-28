import { type AnyNode, getChildren } from './markdown.ts'

export function getPlainText(node: AnyNode) {
  return writePlainText(node).trim()
}

function writePlainText(node: AnyNode): string {
  switch (node.type) {
    case 'text':
    case 'character':
    case 'code':
      return node.text
    case 'line-break':
      return ' '
    case 'code-block':
      return node.text + '\n'
  }
  const text = getChildren(node).map(writePlainText).join('')
  const isLineOfItsOwn = node.type === 'paragraph' || node.type === 'heading' || node.type === 'table-cell'
  return isLineOfItsOwn ? text.trimStart() + '\n' : text
}

export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
