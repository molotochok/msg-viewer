import type { DirectoryEntry } from "../../scripts/msg/compound-file/directory/types/directory-entry";
import type { Message, MessageContent } from "../../scripts/msg/types/message";
import { createFragmentFromTemplate } from "../../scripts/utils/html-template-util";
import { attachmentsFragment } from "../attachment";
import { embeddedMsgsFragment } from "../embedded-msg";
import { recipientsFragments } from "../recipient";
import template from "./index.html" with { type: "text" };

export function messageFragment(message: Message, renderDir: (dir: DirectoryEntry) => void): DocumentFragment {
  const [toRecip, ccRecip] = recipientsFragments(message);

  const model: MessageViewModel = {
    title: message.content.subject,
    name: getName(message.content),
    date: getDate(message.content),
    rawContent: "",
  };

  const container = createFragmentFromTemplate(template, model);
  renderBody(container.querySelector(".msg-content")!, message.content);
  addFragmentToContainer(container, ".msg-attachs", attachmentsFragment(message), false);
  addFragmentToContainer(container, ".msg-embedded-msgs", embeddedMsgsFragment(message, renderDir), true);
  addFragmentToContainer(container, ".msg-recip-to", toRecip, false);
  addFragmentToContainer(container, ".msg-recip-cc", ccRecip, false);

  container.querySelector(".msg-close-btn")?.addEventListener("click", (e) => {
    const $btn = e.currentTarget as HTMLElement;
    const $msg = $btn.closest(".msg")!;
    const $container = $msg.parentElement!;
    $msg.remove();

    const lastChild = $container.lastChild as HTMLElement;
    if (lastChild) {
      lastChild.classList.remove("hidden");
    }
  });

  return container;
}

function addFragmentToContainer(container: DocumentFragment, className: string, fragment: DocumentFragment, removeIfEmpty: boolean) {
  const element = container.querySelector(className);
  if (!element) return;

  if (fragment.children.length === 0 && removeIfEmpty) {
    element.parentElement?.remove();
    return;
  }

  element.replaceChildren(fragment);
}

function getName(content: MessageContent): string {
  let name = content.senderName ?? "";
  if (content.senderEmail) {
    name += ` &lt;${content.senderEmail}&gt;`;
  }
  return name;
}

function getDate(content: MessageContent): string {
  return content.date?.toLocaleString('en-US', {
    weekday: "short",
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: "UTC",
    timeZoneName: "short"
  }) ?? "";
}

interface MessageViewModel {
  title: string,
  name: string,
  date: string,
  rawContent: string,
}

function renderBody(container: Element, content: MessageContent): void {
  if (content.bodyHTML?.trim()) {
    const frame = document.createElement("iframe");
    frame.className = "msg-content msg-content-html";
    frame.title = "Email body";
    frame.setAttribute("sandbox", "");
    frame.referrerPolicy = "no-referrer";

    // Parse in an inert template so email resources are never fetched by the app.
    const template = document.createElement("template");
    template.innerHTML = content.bodyHTML;
    template.content.querySelectorAll("script, iframe, object, embed, meta, base, link").forEach(node => node.remove());
    template.content.querySelectorAll("*").forEach(node => {
      for (const attribute of Array.from(node.attributes)) {
        if (/^on/i.test(attribute.name) || ["href", "action", "formaction", "target"].includes(attribute.name)) {
          node.removeAttribute(attribute.name);
        }
      }
    });

    // Keep the email CSS isolated and block active content and remote requests.
    frame.srcdoc = `<!doctype html><html><head>
      <meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
      <style>body { margin: 16px; overflow-wrap: break-word; }</style>
      </head><body>${template.innerHTML}</body></html>`;
    container.replaceWith(frame);
    return;
  }
  container.textContent = content.body || (content.bodyRTF
    ? "This email contains an RTF body, which is not supported yet."
    : "No readable email body was found.");
}
