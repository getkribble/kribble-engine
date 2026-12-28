export interface BlockBehaviour {
  /** Runs each time a page or an editor with blocks is shown. */
  show?(root: ParentNode): void
  /** Returns true when the click was on a part of the block. */
  handleClick?(event: Event, root: ParentNode): boolean
  /** Opens an element of the block to show its content. Called for every element around it. */
  reveal?(element: Element, root: ParentNode): void
}

const behaviours = new Set<BlockBehaviour>()

export function addBlockBehaviour(...added: BlockBehaviour[]) {
  for (const behaviour of added) behaviours.add(behaviour)
}

export function showBlocks(root: ParentNode) {
  for (const behaviour of behaviours) behaviour.show?.(root)
}

/** True when the click was on a part of a block. */
export function handleBlockClick(event: Event, root: ParentNode) {
  return [...behaviours].some((behaviour) => behaviour.handleClick?.(event, root))
}

/** Opens the blocks around an element. */
export function revealElement(root: Element, target: Element) {
  let element: Element | null = target
  while (element && element !== root) {
    for (const behaviour of behaviours) behaviour.reveal?.(element, root)
    element = element.parentElement
  }
}
