// Texte traduit qui contient un élément (lien, mise en gras) : les {nom} du
// texte sont remplacés par les éléments donnés, sans couper la phrase en
// morceaux à traduire séparément.

import { Fragment, type ReactNode } from "react";
import { t, type MessageKey, type Params } from "./index";

export function richText(text: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return text.split(/\{(\w+)\}/).map((part, i) =>
    i % 2 === 1 ? (
      <Fragment key={i}>{Object.prototype.hasOwnProperty.call(nodes, part) ? nodes[part] : `{${part}}`}</Fragment>
    ) : (
      part
    )
  );
}

/** t() avec des éléments à la place de certains {nom}. */
export function tx(key: MessageKey, nodes: Record<string, ReactNode>, params?: Params): ReactNode[] {
  return richText(t(key, params), nodes);
}
