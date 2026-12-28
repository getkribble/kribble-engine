// Callouts are quotes whose first line is a marker such as [!NOTE].

export const CALLOUT_KINDS = ['note', 'tip', 'important', 'warning', 'caution']

export interface CalloutMarker {
  /** In lowercase. It can be an unknown kind. */
  kind: string
  textAfter: string
}

/** Returns undefined for a link such as [!note](a.md). */
export function readCalloutMarker(line: string): CalloutMarker | undefined {
  const marker = /^\[!([^\]]+)\](?!\()(.*)$/.exec(line.trim())
  return marker ? { kind: marker[1]!.toLowerCase(), textAfter: marker[2]!.trim() } : undefined
}

export function isCalloutKind(kind: string) {
  return CALLOUT_KINDS.includes(kind)
}

export function getCalloutTitle(kind: string) {
  return kind[0]!.toUpperCase() + kind.slice(1)
}
