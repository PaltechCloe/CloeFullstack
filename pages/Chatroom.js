import "./Chatroom.css";

const profileAvatarColors = ["#3976a8", "#2f7b68", "#a4465d", "#76589b", "#9a612c", "#327f86", "#587a3b", "#ab4e2f"];

function getAvatarLetter(name) {
  return String(name || "").match(/\p{L}/u)?.[0].toUpperCase() || "";
}

function getAvatarContent(name) {
  const letter = getAvatarLetter(name);
  return letter ? `<span class="avatar-initial">${letter}</span>` : '<svg class="avatar-profile-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z"/></svg>';
}

function getAvatarColor(name) {
  const value = String(name || "").toLowerCase();
  let hash = 0;
  for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return profileAvatarColors[hash % profileAvatarColors.length];
}

let suppressMessageClickId = null;
let suppressMessageClickUntil = 0;

export function renderChatroom({ container, thread, escapeHtml, initials, formatMessageTime, selectedMessageIds, selectingMessages, onBack, onToggleRead, onToggleMessageSelection, onToggleMessage, onSelectAllMessages, onCopyMessages, onDeleteMessages, onCancelMessageSelection, onSendMessage, onAddContact, onOpenContact }) {
  if (!thread) {
    container.innerHTML = `<section class="conversation-empty"><div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M8 11.5A5.5 5.5 0 0 1 13.5 6h21a5.5 5.5 0 0 1 5.5 5.5v16a5.5 5.5 0 0 1-5.5 5.5H22l-9 8v-8.5a5.5 5.5 0 0 1-5-5.5v-15.5Z"/><path d="M16 17h16M16 24h11"/></svg></div><h2>Your messages</h2><p>Choose a conversation or start a new one.</p></section>`;
    return;
  }

  const previousStream = container.querySelector("#messageStream");
  const previousThreadId = container.dataset.threadId;
  const previousScrollTop = previousStream?.scrollTop;
  const wasAtBottom = previousStream
    ? previousStream.scrollHeight - previousStream.clientHeight - previousScrollTop <= 48
    : false;
  const previousInput = container.querySelector("#messageInput");
  const previousInputValue = previousInput?.value;
  const previousInputFocused = previousInput === document.activeElement;
  const previousSelectionStart = previousInput?.selectionStart;
  const previousSelectionEnd = previousInput?.selectionEnd;
  const previousInputHeight = previousInput?.style.height;
  const canReply = thread.canReply !== false;
  const canAddContact = canReply && !thread.isContact && Boolean(window.AndroidMessages?.addContact);
  const phoneLink = `sms:${encodeURIComponent(thread.phone)}`;
  const avatar = thread.canReply === false
      ? `<span class="avatar header-avatar no-reply-avatar" aria-label="Non-reply sender"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22,7H13V2a1,1,0,0,0-1-1H2A1,1,0,0,0,1,2V22a1,1,0,0,0,1,1H22a1,1,0,0,0,1-1V8A1,1,0,0,0,22,7ZM11,13H3V11h8Zm0-5V9H3V7h8ZM3,15h8v2H3ZM11,3V5H3V3ZM3,19h8v2H3Zm18,2H13V9h8Zm-5-5H14V14h2Zm0,4H14V18h2Zm4-4H18V14h2Zm-4-4H14V10h2Zm4,0H18V10h2Zm0,8H18V18h2Z"/></svg></span>`
    : `<button class="avatar header-avatar contact-avatar-button" id="contactAvatarButton" type="button" style="background:${escapeHtml(thread.color || getAvatarColor(thread.name))}" aria-label="Open contact details">${getAvatarContent(thread.name)}</button>`;
  const messages = thread.messages.map((message, index) => {
    const previous = thread.messages[index - 1];
    const showDate = !previous || new Date(previous.time).toDateString() !== new Date(message.time).toDateString();
    const status = ["pending", "sent", "delivered"].includes(message.status) ? message.status : "";
    const statusLabel = { pending: "Pending", sent: "Sent", delivered: "Delivered" }[status];
    const statusIcon = status === "pending"
      ? `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></svg>`
      : status === "delivered"
        ? `<svg viewBox="0 0 20 14" aria-hidden="true"><path d="m1 7 3.5 3.5L12 2.5M7 7l3.5 3.5L18 2.5"/></svg>`
        : status === "sent"
          ? `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="m1.5 7 3.5 3.5L12 2.5"/></svg>`
          : "";
    return `${showDate ? `<div class="date-divider"><span>${new Date(message.time).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span></div>` : ""}
      <div class="message-line${message.incoming ? " incoming" : " outgoing"}${selectedMessageIds.has(String(message.id)) ? " is-selected" : ""}" data-message-id="${escapeHtml(message.id)}">${selectingMessages ? `<button class="message-select" type="button" aria-label="${selectedMessageIds.has(String(message.id)) ? "Deselect" : "Select"} message" aria-pressed="${selectedMessageIds.has(String(message.id))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></button>` : ""}<div class="bubble${String(message.text || "").trim().length <= 12 ? " is-short" : ""}"><span class="bubble-text">${escapeHtml(message.text).replace(/\n/g, "<br>")}</span><time>${formatMessageTime(message.time)}</time>${status ? `<span class="message-status status-${status}" role="img" aria-label="${statusLabel}" title="${statusLabel}">${statusIcon}</span>` : ""}</div></div>`;
  }).join("");
  container.innerHTML = `<header class="conversation-header${selectingMessages ? " is-selecting-messages" : ""}">
    <button class="icon-button back-button" id="backButton" type="button" aria-label="Back to messages"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button>
    ${avatar}
    <div class="header-identity"><h2>${escapeHtml(thread.name)}</h2>${canReply ? `<a href="tel:${escapeHtml(thread.phone.replace(/[^\d+]/g, ""))}">${escapeHtml(thread.phone)}</a>` : `<span>${escapeHtml(thread.phone)}</span>`}</div>
    ${selectingMessages
      ? `<button class="select-all-button" id="selectAllMessagesButton" type="button" ${selectedMessageIds.size === thread.messages.length ? "disabled" : ""}>All</button>
         <span class="selection-count" aria-live="polite">${selectedMessageIds.size} selected</span>
         <button class="copy-selected-button" id="copySelectedButton" type="button" aria-label="Copy first selected message" title="Copy first selected message" ${selectedMessageIds.size === 1 ? "" : "hidden"}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button>
         <button class="delete-selected-button" id="deleteSelectedButton" type="button" aria-label="Delete selected messages" title="Delete selected messages" ${selectedMessageIds.size ? "" : "disabled"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6.5 6l.9 13.5A1.7 1.7 0 0 0 9.1 21h5.8a1.7 1.7 0 0 0 1.7-1.5L17.5 6M9.5 10v6M14.5 10v6"/></svg></button>
         <button class="close-selection-button" id="cancelSelectionButton" type="button" aria-label="Close selection" title="Close selection"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>`
      : `<button class="icon-button read-status-button" id="readStatusButton" type="button" aria-label="Mark as ${thread.unread ? "read" : "unread"}" title="Mark as ${thread.unread ? "read" : "unread"}"><svg viewBox="0 0 24 24"><path d="M3 6h18v12H3z"/><path d="m3 7 9 6 9-6"/></svg></button>${canReply ? `<a class="icon-button sms-action" href="${escapeHtml(phoneLink)}" aria-label="Open SMS app" title="Open SMS app"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></a>${canAddContact ? `<button class="icon-button add-contact-button" id="addContactButton" type="button" aria-label="Add to contacts" title="Add to contacts"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M19 8v6m3-3h-6"/></svg></button>` : ""}` : ""}`}
  </header>
  <div class="message-stream" id="messageStream" aria-live="polite">${messages}</div>
  ${canReply ? `<form class="composer" id="messageForm"><label class="visually-hidden" for="messageInput">Text message</label><textarea id="messageInput" rows="1" placeholder="Text message" maxlength="1000" enterkeyhint="send">${escapeHtml(thread.initialMessage || "")}</textarea><button class="send-button" type="submit" aria-label="Send message" title="Send"><svg viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></svg></button></form>` : `<p class="composer-note">This sender does not accept replies.</p>`}`;

  container.querySelector("#backButton").addEventListener("click", onBack);
  container.querySelector("#contactAvatarButton")?.addEventListener("click", () => onOpenContact(thread.phone));
  container.querySelector("#readStatusButton")?.addEventListener("click", onToggleRead);
  container.querySelector("#addContactButton")?.addEventListener("click", () => onAddContact(thread.phone));
  container.querySelector("#cancelSelectionButton")?.addEventListener("click", onCancelMessageSelection);
  container.querySelector("#selectAllMessagesButton")?.addEventListener("click", onSelectAllMessages);
  container.querySelector("#deleteSelectedButton")?.addEventListener("click", () => onDeleteMessages([...selectedMessageIds]));
  container.querySelector("#copySelectedButton")?.addEventListener("click", () => onCopyMessages([...selectedMessageIds]));
  container.addEventListener("click", (event) => {
    if (selectingMessages && !event.target.closest(".message-line, .composer, #messageInput, #messageForm, #backButton, #copySelectedButton, #deleteSelectedButton, #cancelSelectionButton, #selectAllMessagesButton")) {
      onCancelMessageSelection();
    }
  });
  if (canReply) {
    const messageForm = container.querySelector("#messageForm");
    const messageInput = container.querySelector("#messageInput");
    messageForm.addEventListener("submit", (event) => {
      event.preventDefault();
      onSendMessage(messageInput.value);
    });
    messageInput.addEventListener("input", () => {
      messageInput.style.height = "auto";
      messageInput.style.height = `${Math.min(messageInput.scrollHeight, 120)}px`;
    });
    messageInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        messageForm.requestSubmit();
      }
    });
  }
  const stream = container.querySelector("#messageStream");
  let longPressTimer;
  let longPressOrigin;
  stream.querySelectorAll(".message-line").forEach((row) => {
    const messageId = row.dataset.messageId;
    row.addEventListener("pointerdown", (event) => {
      if (selectingMessages || (event.pointerType === "mouse" && event.button !== 0)) return;
      longPressOrigin = { x: event.clientX, y: event.clientY };
      longPressTimer = setTimeout(() => {
        suppressMessageClickId = messageId;
        suppressMessageClickUntil = Date.now() + 800;
        onToggleMessageSelection(messageId);
      }, 450);
    });
    row.addEventListener("pointermove", (event) => {
      if (!longPressOrigin) return;
      if (Math.abs(event.clientX - longPressOrigin.x) > 10 || Math.abs(event.clientY - longPressOrigin.y) > 10) {
        clearTimeout(longPressTimer);
        longPressOrigin = null;
      }
    });
    const cancelLongPress = () => {
      clearTimeout(longPressTimer);
      longPressOrigin = null;
    };
    row.addEventListener("pointerup", cancelLongPress);
    row.addEventListener("pointercancel", cancelLongPress);
    row.addEventListener("click", (event) => {
      if (suppressMessageClickId === messageId && Date.now() < suppressMessageClickUntil) {
        event.preventDefault();
        suppressMessageClickId = null;
        return;
      }
      if (selectingMessages) onToggleMessage(messageId);
    });
  });
  container.dataset.threadId = String(thread.id);
  const isSameThread = previousThreadId === String(thread.id);
  const messageInput = container.querySelector("#messageInput");
  if (isSameThread && previousInput && messageInput) {
    messageInput.value = previousInputValue;
    messageInput.style.height = previousInputHeight;
    if (previousInputFocused) {
      messageInput.focus({ preventScroll: true });
      messageInput.setSelectionRange(previousSelectionStart, previousSelectionEnd);
    }
  }
  const scrollToLatest = () => {
    stream.scrollTop = isSameThread && previousScrollTop !== undefined && !wasAtBottom
      ? previousScrollTop
      : stream.scrollHeight;
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(scrollToLatest);
  } else {
    scrollToLatest();
  }
}