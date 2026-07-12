/**
 * Custom JSX Factory for Vanilla TSX
 * Converts TSX syntax directly into native DOM elements.
 */

export type JSXChild =
  | string
  | number
  | boolean
  | null
  | undefined
  | Node
  | JSXChild[];

export function Fragment({ children }: { children?: JSXChild }): DocumentFragment {
  const fragment = document.createDocumentFragment();
  appendChildren(fragment, Array.isArray(children) ? children : [children]);
  return fragment;
}

function appendChildren(parent: Node, children: JSXChild[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) {
      continue;
    }

    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

const EVENT_MAP: Record<string, string> = {
  doubleclick: "dblclick",
  transitionend: "transitionend",
  animationend: "animationend",
};

export function createElement(
  tag: string | Function,
  props: Record<string, unknown> | null,
  ...children: JSXChild[]
): HTMLElement | DocumentFragment {
  if (typeof tag === "function") {
    // For Fragments, children is already passed in props by the JSX transformer
    // but we also get it in ...children.
    // In React-style factory, children are passed as rest arguments.
    return tag({ ...props, children });
  }

  const element = document.createElement(tag);

  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (key === "className" || key === "class") {
        element.className = String(value);
      } else if (key === "style" && typeof value === "object" && value !== null) {
        const styleObj = value as Record<string, unknown>;
        for (const [styleKey, styleValue] of Object.entries(styleObj)) {
          if (styleKey.startsWith("--")) {
            element.style.setProperty(styleKey, String(styleValue));
          } else {
            (element.style as unknown as Record<string, unknown>)[styleKey] = styleValue;
          }
        }
      } else if (key.startsWith("on") && typeof value === "function") {
        let eventName = key.toLowerCase().substring(2);
        if (eventName in EVENT_MAP) {
          eventName = EVENT_MAP[eventName];
        }
        element.addEventListener(eventName, value as EventListener);
      } else if (key === "children") {
        // Handled by ...children rest parameter
      } else if (key === "ref" && typeof value === "function") {
        (value as (el: HTMLElement) => void)(element);
      } else if (
        key === "disabled" ||
        key === "checked" ||
        key === "selected" ||
        key === "value"
      ) {
        if (key === "disabled" && "disabled" in element) {
          (element as unknown as Record<string, unknown>).disabled = !!value;
        } else if (key === "checked" && "checked" in element) {
          (element as unknown as Record<string, unknown>).checked = !!value;
        } else if (key === "selected" && "selected" in element) {
          (element as unknown as Record<string, unknown>).selected = !!value;
        } else if (key === "value" && "value" in element) {
          (element as unknown as Record<string, unknown>).value = String(value);
        }
      } else {
        element.setAttribute(key, String(value));
      }
    }
  }

  appendChildren(element, children);

  return element;
}
