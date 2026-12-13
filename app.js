import "./styles.css";
import { initAppLockPage } from "./src/AppLockPage.js";
import { initHomePage, openComposeWithMessage, renderHomePage, setHomeEmptyState } from "./pages/Home.js";
import { renderChatroom } from "./pages/Chatroom.js";
import { renderSettingsPage } from "./pages/Settings.js";

let isDark = matchMedia("(prefers-color-scheme: dark)").matches;
try {
  if (window.AndroidMessages) isDark = window.AndroidMessages.isSystemDarkMode();
} catch {}
document.documentElement.dataset.theme = isDark ? "dark" : "light";

const READ_STATE_KEY = "cloe-message-read-state-v1";
const AVATAR_COLORS = ["#3976a8", "#b26354", "#71894f", "#8a6ab0", "#c17b38", "#4e8d83", "#bd6682", "#687db2"];

function loadReadStates() {
  try {
    return JSON.parse(localStorage.getItem(READ_STATE_KEY)) || {};
  } catch {
    return {};
  }
}

const readStates = loadReadStates()

const appShell = document.querySelector("#appShell");
const conversationPane = document.querySelector("#conversationPane");
const settingsPane = document.querySelector("#settingsPane");
const toast = document.querySelector("#toast");
let threads = [];
let selectedId = null;
let lastDeviceThreadsSnapshot = null;
let draftThread = null;
let highlightedThreadId = null;
let selectingMessages = false;
let pendingDeleteIds = null;
let pendingDeleteFromInbox = false;
const selectedMessageIds = new Set();
const selectedThreadIds = new Set();
let selectingThreads = false;
let toastTimer;
let highlightTimer;

function refreshDeviceMessages() {
  if (!window.AndroidMessages) {
    threads = [];
    lastDeviceThreadsSnapshot = null;
    setHomeEmptyState({ title: "No conversations found" });
    renderList();
    renderConversation();
    return;
  }
  if (!window.AndroidMessages.hasSmsPermission()) {
    threads = [];
    lastDeviceThreadsSnapshot = null;
    setHomeEmptyState({
      title: "Allow message access",
      description: "Grant SMS permission to see conversations from this device.",
      action: "Allow access",
    });
    renderList();
    renderConversation();
    return;
  }
  try {
    const deviceThreads = JSON.parse(window.AndroidMessages.getSmsConversations());
    const snapshot = JSON.stringify(deviceThreads);
    if (snapshot === lastDeviceThreadsSnapshot) return;
    lastDeviceThreadsSnapshot = snapshot;
    threads = deviceThreads.map((thread, index) => {
      const messages = Array.isArray(thread.messages) ? thread.messages : [];
      const normalized = {
        ...thread,
        color: AVATAR_COLORS[index % AVATAR_COLORS.length],
        unread: Number(thread.unread) || 0,
        messages,
      };
      const override = readStates[thread.id];
      const latestTime = Number(messages.at(-1)?.time) || 0;
      if (override && override.latestTime === latestTime) {
        normalized.unread = override.unread ? Math.max(normalized.unread, 1) : 0;
      } else if (override) {
        delete readStates[thread.id];
      }
      return normalized;
    });
    saveReadStates();
    if (!threads.some((thread) => thread.id === selectedId)) selectedId = threads[0]?.id ?? null;
  } catch {
    threads = [];
    lastDeviceThreadsSnapshot = null;
    showToast("Could not load messages from this device");
  }
  setHomeEmptyState({ title: "No conversations found" });
  renderList();
  renderConversation();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function formatListTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const age = now.getTime() - date.getTime();
  if (age >= 0 && age < 60_000) return "Now";
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
  if (date.toDateString() === now.toDateString()) return time;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
  }
  return `${date.toLocaleDateString([], { year: "2-digit", month: "short", day: "numeric" })} ${time}`;
}

function formatMessageTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const age = now.getTime() - date.getTime();
  if (age >= 0 && age < 60_000) return "Now";

  // Helper for AM/PM time
  const timeStr = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();

  // Today
  if (date.toDateString() === now.toDateString()) {
    return timeStr;
  }

  // Yesterday
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday ${timeStr}`;
  }

  // This year
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.toLocaleDateString([], { month: "short", day: "numeric" })} ${timeStr}`;
  }

  // Previous years
  return `${date.toLocaleDateString([], { year: "2-digit", month: "short", day: "numeric" })} ${timeStr}`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2200);
}

function saveReadStates() {
  try {
    localStorage.setItem(READ_STATE_KEY, JSON.stringify(readStates));
  } catch {
    showToast("Could not save read status on this device");
  }
}

function setThreadUnread(thread, unread) {
  thread.unread = unread ? Math.max(thread.unread, 1) : 0;
  readStates[thread.id] = {
    latestTime: Number(thread.messages.at(-1)?.time) || 0,
    unread,
  };
  saveReadStates();
}

function renderList() {
  renderHomePage({ threads, highlightedThreadId, escapeHtml, initials, formatListTime, selectedThreadIds, selectingThreads });
}

function renderConversation() {
  const thread = threads.find((item) => item.id === selectedId) || (draftThread?.id === selectedId ? draftThread : null);
  renderChatroom({
    container: conversationPane,
    thread,
    escapeHtml,
    initials,
    formatMessageTime,
    onBack: closeConversation,
    selectedMessageIds,
    selectingMessages,
    onToggleRead: () => {
      setThreadUnread(thread, thread.unread === 0);
      renderList();
      renderConversation();
    },
    onToggleMessageSelection: (id) => {
      selectingMessages = true;
      selectedMessageIds.add(id);
      renderConversation();
    },
    onToggleMessage: (id) => {
      if (selectedMessageIds.has(id)) selectedMessageIds.delete(id);
      else selectedMessageIds.add(id);
      renderConversation();
    },
    onSelectAllMessages: () => {
      thread.messages.forEach((message) => selectedMessageIds.add(String(message.id)));
      selectingMessages = true;
      renderConversation();
    },
    onCancelMessageSelection: () => {
      selectedMessageIds.clear();
      selectingMessages = false;
      renderConversation();
    },
    onCopyMessages: (messageIds) => {
      const firstMessage = thread.messages.find((message) => messageIds.includes(String(message.id)));
      const content = String(firstMessage?.text || "");
      if (!content) {
        showToast("There is no message to copy");
        return;
      }

      let copied = false;
      if (window.AndroidMessages?.copyText) {
        copied = window.AndroidMessages.copyText(content);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = content;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        try {
          copied = document.execCommand("copy") === true;
        } finally {
          textarea.remove();
        }
      }

      selectedMessageIds.clear();
      selectingMessages = false;
      renderConversation();
      showToast(copied ? "Message copied" : "Could not copy message");
    },
    onDeleteMessages: deleteMessages,
    onSendMessage: sendMessage,
    onAddContact: (phone) => {
      if (!window.AndroidMessages?.addContact(phone)) showToast("Could not open the contact editor");
    },
    onOpenContact: (phone) => {
      if (!window.AndroidMessages?.openContact(phone)) showToast("Could not open contact details");
    },
  });
}

function selectThread(id) {
  const thread = threads.find((item) => item.id === id);
  if (!thread) return;
  clearTimeout(highlightTimer);
  highlightedThreadId = id;
  selectedId = id;
  selectedMessageIds.clear();
  selectingMessages = false;
  if (thread.unread > 0) setThreadUnread(thread, false);
  renderList();
  renderConversation();
  appShell.classList.add("conversation-open");
  history.pushState({ ...(history.state || {}), cloeConversation: true }, "");
}
function closeConversation() {
  if (history.state?.cloeConversation) {
    history.back();
    return;
  }
  appShell.classList.remove("conversation-open");
  scheduleHighlightClear();
}

function openSettings() {
  if (appShell.classList.contains("settings-open")) return;
  renderSettingsPage({ container: settingsPane, onBack: closeSettings });
  appShell.classList.add("settings-open");
  history.pushState({ ...(history.state || {}), cloeSettings: true }, "");
}

function closeSettings() {
  if (history.state?.cloeSettings) {
    history.back();
    return;
  }
  appShell.classList.remove("settings-open");
}

function scheduleHighlightClear() {
  clearTimeout(highlightTimer);
  const threadId = highlightedThreadId;
  highlightTimer = setTimeout(() => {
    if (highlightedThreadId !== threadId) return;
    highlightedThreadId = null;
    renderList();
  }, 5000);
}

window.openThreadFromNotification = (id) => {
  selectThread(id);
  appShell.classList.add("conversation-open");
};

function sendMessage(text) {
  const message = text.trim();
  const thread = threads.find((item) => item.id === selectedId) || (draftThread?.id === selectedId ? draftThread : null);
  if (!message || !thread || thread.canReply === false) return;
  if (!window.AndroidMessages?.sendSms) {
    showToast("SMS sending is only available in the Android app");
    return;
  }
  const result = window.AndroidMessages.sendSms(thread.phone, message);
  if (result === "not_default") {
    if (!window.AndroidMessages.requestDefaultSmsRole()) {
      showToast("Default SMS selection is unavailable");
    }
    return;
  }
  if (result.startsWith("sent:")) {
    selectedId = result.slice(5);
    const sentAt = Date.now();
    const updatedThread = {
      ...thread,
      id: selectedId,
      unread: 0,
      messages: [...thread.messages, {
        id: `optimistic-${sentAt}`,
        text: message,
        incoming: false,
        time: sentAt,
        status: "pending",
      }],
    };
    threads = [updatedThread, ...threads.filter((item) => item.id !== selectedId)];
    draftThread = null;
    const messageInput = conversationPane.querySelector("#messageInput");
    if (messageInput) messageInput.value = "";
    renderList();
    renderConversation();
  } else {
    showToast(result === "permission" ? "SMS permission is required to send" : "Could not send message");
  }
}

function deleteMessages(ids, fromInbox = false) {
  if (!ids.length || !window.AndroidMessages?.deleteSmsMessages) return;
  const result = window.AndroidMessages.deleteSmsMessages(JSON.stringify(ids));
  const deletedCount = Number.parseInt(result, 10);
  if (Number.isFinite(deletedCount) && deletedCount > 0) {
    const previousThreadIds = new Set(threads.map((thread) => thread.id));
    const deletedIds = new Set(ids.map(String));
    threads = threads
      .map((thread) => ({
        ...thread,
        messages: thread.messages.filter((message) => !deletedIds.has(String(message.id))),
      }))
      .filter((thread) => thread.messages.length > 0);
    const remainingThreadIds = new Set(threads.map((thread) => thread.id));
    previousThreadIds.forEach((threadId) => {
      if (!remainingThreadIds.has(threadId)) delete readStates[threadId];
    });
    saveReadStates();
    selectedThreadIds.clear();
    selectingThreads = false;
    selectedMessageIds.clear();
    selectingMessages = false;
    if (fromInbox) {
      renderList();
      renderConversation();
      showToast(`${deletedCount} ${deletedCount === 1 ? "message" : "messages"} deleted`);
      return;
    }
    const deletedFromThreadId = selectedId;
    if (threads.some((thread) => thread.id === deletedFromThreadId)) {
      selectedId = deletedFromThreadId;
      appShell.classList.add("conversation-open");
      renderList();
      renderConversation();
    } else {
      appShell.classList.remove("conversation-open");
      history.replaceState({ ...(history.state || {}), cloeConversation: false }, "");
      renderList();
      renderConversation();
    }
    showToast(`${deletedCount} ${deletedCount === 1 ? "message" : "messages"} deleted`);
    return;
  }
  if (result === "not_default") {
    pendingDeleteIds = ids;
    pendingDeleteFromInbox = fromInbox;
    const requested = window.AndroidMessages.requestDefaultSmsRole();
    if (!requested) showToast("Default SMS selection is unavailable");
    return;
  }
  showToast(result === "permission"
    ? "Allow message access to delete messages"
    : "Could not delete the selected messages");
}

function startConversation(name, phone, initialMessage = "") {
  const normalizedPhone = phone.trim();
  if (!normalizedPhone) return;
  draftThread = {
    id: `draft:${normalizedPhone}`,
    name: name.trim() || normalizedPhone,
    phone: normalizedPhone,
    canReply: true,
    unread: 0,
    messages: [],
    initialMessage,
  };
  selectedId = draftThread.id;
  selectingMessages = false;
  renderConversation();
  appShell.classList.add("conversation-open");
  history.pushState({ ...(history.state || {}), cloeConversation: true }, "");
}

function phoneMatchKey(phone) {
  return String(phone || "").replace(/\D/g, "");
}

window.openConversationForNumber = (phone, body = "") => {
  const phoneKey = phoneMatchKey(phone);
  const existingThread = phoneKey
    ? threads.find((thread) => phoneMatchKey(thread.phone) === phoneKey)
    : null;
  if (existingThread) {
    draftThread = null;
    selectThread(existingThread.id);
    return;
  }
  startConversation("", phone, body);
};

window.openSharedMessage = (body) => openComposeWithMessage(body);

window.addEventListener("smsrolechanged", () => {
  if (!window.AndroidMessages?.isDefaultSmsApp()) return;
  if (pendingDeleteIds) {
    const ids = pendingDeleteIds;
    const fromInbox = pendingDeleteFromInbox;
    pendingDeleteIds = null;
    pendingDeleteFromInbox = false;
    deleteMessages(ids, fromInbox);
  }
});

initHomePage({
  onSelectThread: selectThread,
  onToggleThreadSelection: (id) => {
    selectingThreads = true;
    if (selectedThreadIds.has(id)) selectedThreadIds.delete(id);
    else selectedThreadIds.add(id);
    renderList();
  },
  onCancelThreadSelection: () => {
    selectingThreads = false;
    selectedThreadIds.clear();
    renderList();
  },
  onDeleteSelectedThreads: (threadIds) => {
    const messageIds = threads
      .filter((thread) => threadIds.includes(String(thread.id)))
      .flatMap((thread) => thread.messages.map((message) => String(message.id)));
    if (messageIds.length) deleteMessages(messageIds, true);
  },
  onStartConversation: startConversation,
  onOpenSettings: openSettings,
  onRequestSmsPermission: () => window.AndroidMessages?.requestSmsPermission(),
  onDeleteThread: (threadId) => {
    const thread = threads.find((item) => String(item.id) === String(threadId));
    const messageIds = thread?.messages.map((message) => String(message.id)) || [];
    if (messageIds.length) deleteMessages(messageIds, true);
  },
});

if (window.AndroidMessages?.consumeFirstOpenAppLockPrompt?.()) {
  window.dispatchEvent(new Event("showapplockwelcome"));
}

function openSmsComposer(phone, body) {
  if (window.AndroidMessages) {
    if (!window.AndroidMessages.openSmsComposer(phone, body)) showToast("Could not open your SMS app");
    return;
  }
  window.location.href = `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(body)}`;
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && appShell.classList.contains("settings-open")) closeSettings();
  if (event.key === "Escape" && appShell.classList.contains("conversation-open")) closeConversation();
});
window.addEventListener("popstate", () => {
  if (appShell.classList.contains("settings-open")) {
    if (history.state?.cloeSettings) {
      window.dispatchEvent(new Event("settingssubpageback"));
      return;
    }
    appShell.classList.remove("settings-open");
    return;
  }
  if (!appShell.classList.contains("conversation-open")) return;
  appShell.classList.remove("conversation-open");
  scheduleHighlightClear();
});
window.addEventListener("smspermissionchanged", refreshDeviceMessages);
window.addEventListener("smsmessageschanged", refreshDeviceMessages);

initAppLockPage();
refreshDeviceMessages();
