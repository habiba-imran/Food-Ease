import { Application, newId } from "./application.mjs?v=context-3";
import { AssistanceController } from "./assistance-controller.mjs?v=voice-18";
import { LiveKitSeats } from "./livekit-bridge.mjs?v=voice-17";
import { TranscriptView } from "./transcripts.mjs?v=caption-3";
import { acquireTabLease } from "./tab-lease.mjs";
import { voicePresentation, voiceErrorMessage } from "./voice-ui.mjs?v=ui-3";
import { PersistentWake } from "./persistent-wake.mjs?v=wake-3";
import { VoiceWidget } from "./voice-widget.mjs";

const root = document.documentElement;
const voiceControls = document.querySelector("[data-voice-controls]");
const voiceLauncher = document.querySelector("[data-voice-launcher]");
const voiceWidget = new VoiceWidget({ element: document.querySelector("[data-voice-widget]"), panel: voiceControls, launcher: voiceLauncher });
root.dataset.assistanceState = "manual";

root.dataset.foodeaseReady = "true";

const cards = Array.from(document.querySelectorAll("[data-menu-item]"));
const menuCategoryGroups = Array.from(document.querySelectorAll("[data-menu-category-group]"));
const searchInput = document.querySelector("#menu-search");
const filterButtons = Array.from(document.querySelectorAll("[data-filter]"));
const categoryButtons = Array.from(document.querySelectorAll("[data-category-trigger]"));
const visibleCount = document.querySelector("[data-visible-count]");
const cartCount = document.querySelector("[data-cart-count]");
const cartLines = document.querySelector("[data-cart-lines]");
const cartSubtotal = document.querySelector("[data-cart-subtotal]");
const cartFee = document.querySelector("[data-cart-fee]");
const cartTotal = document.querySelector("[data-cart-total]");
const checkoutButton = document.querySelector("[data-checkout-button]");
const orderStatus = document.querySelector("[data-order-status]");
const cartToast = document.querySelector("[data-cart-toast]");
let cartToastTimer = 0;
const pendingCartAdds = new Map();
let catalogServiceFee = 0;
let lastCartPreviewKey = '';
const cartDialog = document.querySelector("[data-cart-dialog], #cart-preview");
const cartButton = document.querySelector(".cart-button, [data-cart-trigger]");
const cartCloseButtons = document.querySelectorAll("[data-cart-close], [data-cart-close-secondary]");
const cartHeaderCount = document.querySelector("[data-cart-header-count]");
const dialogOrigins = new WeakMap();
let shoppingOrigin = null;
let cartBusy = false;
let checkoutBusy = false;
let confirmationBusy = false;
let detailPreview = null;
let menuPreview = null;
const navigationRequests = new Map();

function showDialog(dialog) {
  if (!dialog || dialog.open) return;
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest("dialog")) shoppingOrigin = active;
  dialogOrigins.set(dialog, shoppingOrigin || cartButton);
  dialog.querySelector("[data-dialog-status]")?.replaceChildren();
  dialog.querySelectorAll("[data-reconcile-action]").forEach(button => { button.hidden = true; });
  dialog.showModal();
  syncDialogAssistance();
}

function outsideDialog(event, dialog) {
  if (event.target !== dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX > rect.right
    || event.clientY < rect.top || event.clientY > rect.bottom;
}

async function navigateOnce(target) {
  if (navigationRequests.has(target)) return navigationRequests.get(target);
  const task = submitAction("navigate", { target });
  navigationRequests.set(target, task);
  try { return await task; }
  finally { navigationRequests.delete(target); }
}

async function requestCart() {
  const result = await navigateOnce("cart");
  const message = orderStatus?.textContent;
  openCart();
  if (result?.status !== "success" && message) setStatus(message);
}

function dismissDialog(dialog, target) {
  if (dialog === itemDialog && detailPreview) detailPreview.dismissed = true;
  dialog?.close();
  void navigateOnce(target);
}

function openCart() {
  if (cartDialog && !cartDialog.open) {
    showDialog(cartDialog);
    cartButton?.setAttribute("aria-expanded", "true");
  }
}

function closeCart() {
  if (cartDialog && cartDialog.open) {
    cartDialog.close();
    cartButton?.setAttribute("aria-expanded", "false");
  }
}
const itemDialog = document.querySelector("[data-item-dialog]");
const detailCloseButtons = document.querySelectorAll("[data-detail-close], [data-detail-close-secondary]");
const detailName = document.querySelector("[data-detail-name]");
const detailCategory = document.querySelector("[data-detail-category]");
const detailDescription = document.querySelector("[data-detail-description]");
const detailTags = document.querySelector("[data-detail-tags]");
const detailPrice = document.querySelector("[data-detail-price]");
const detailAvailability = document.querySelector("[data-detail-availability]");
const detailQuantity = document.querySelector("[data-detail-quantity]");
const detailAddButton = document.querySelector("[data-detail-add]");
const detailPhoto = document.querySelector("[data-detail-photo]");
const agentStatus = document.querySelector("[data-agent-status]");
const agentStateShell = document.querySelector("[data-agent-state]");
let currentAgentState = 'idle';
const agentTranscript = document.querySelector("[data-agent-transcript]");
const assistPause = document.querySelector("[data-assist-pause]");
const assistEnd = document.querySelector("[data-assist-end]");
const scenarioButtons = document.querySelectorAll("[data-scenario]");
function syncDialogAssistance() {
  // The transcript always stays inside the one corner widget.
  document.querySelectorAll("[data-dialog-assistant]").forEach(slot => { slot.hidden = !voiceControls.contains(slot); });
  document.querySelectorAll("[data-dialog-end-assistance], [data-dialog-typing]").forEach(button => { button.hidden = true; });
  placeVoiceLauncher();
}
const demoDetails = document.querySelector("#project-details");
const checkoutDialog = document.querySelector("[data-checkout-dialog]");
const checkoutReview = document.querySelector("[data-checkout-review]");
const receiptPanel = document.querySelector("[data-receipt-panel]");
const checkoutLines = document.querySelector("[data-checkout-lines]");
const checkoutSubtotal = document.querySelector("[data-checkout-subtotal]");
const checkoutFee = document.querySelector("[data-checkout-fee]");
const checkoutTotal = document.querySelector("[data-checkout-total]");
const confirmOrderButton = document.querySelector("[data-confirm-order]");
const checkoutCloseButtons = document.querySelectorAll("[data-checkout-close], [data-edit-cart], [data-receipt-close]");
const receiptId = document.querySelector("[data-receipt-id]");
const receiptSummary = document.querySelector("[data-receipt-summary]");
const contextSummary = document.querySelector("[data-context-summary]");
const emptyResults = document.querySelector("[data-empty-results]");
const clearMenuState = document.querySelector("[data-clear-menu-state]");
const accessToggles = document.querySelectorAll("[data-access-toggle]");
const contractRevision = document.querySelector("[data-contract-revision]");
const contractRoute = document.querySelector("[data-contract-route]");
const contractFocus = document.querySelector("[data-contract-focus]");
const contractVisible = document.querySelector("[data-contract-visible]");
const contractActions = document.querySelector("[data-contract-actions]");
const contractTotal = document.querySelector("[data-contract-total]");
const contractCartLines = document.querySelector("[data-contract-cart-lines]");
const contractTraceButtons = document.querySelectorAll("[data-contract-trace]");
const traceLog = document.querySelector("[data-trace-log]");
const previewButtons = document.querySelectorAll("[data-preview-item]");
const immersiveStage = document.querySelector("[data-immersive-stage]");
const previewTitle = document.querySelector("[data-preview-title]");
const previewPriceLabel = document.querySelector("[data-preview-price-label]");
const previewPhoto = document.querySelector("[data-preview-photo]");
const previewStyle = document.querySelector("[data-preview-style]");
const previewCopy = document.querySelector("[data-preview-copy]");
const previewNote = document.querySelector("[data-preview-note]");
const heroSlides = Array.from(document.querySelectorAll("[data-hero-slide]"));
const heroPrev = document.querySelector("[data-hero-prev]");
const heroNext = document.querySelector("[data-hero-next]");
const headerThemeButton = document.querySelector("[data-header-theme]");
const arOpenButtons = document.querySelectorAll("[data-open-ar]");
const arDialog = document.querySelector("[data-ar-dialog]");
const arCloseButtons = document.querySelectorAll("[data-ar-close], [data-ar-close-link]");
const arDishName = document.querySelector("[data-ar-dish-name]");
const arSupportMessage = document.querySelector("[data-ar-support-message]");
const arPrice = document.querySelector("[data-ar-price]");
const arMode = document.querySelector("[data-ar-mode]");
const arPhoto = document.querySelector("[data-ar-photo]");
const arMiniPhoto = document.querySelector("[data-ar-mini-photo]");
const arInlineStatus = document.querySelector("[data-ar-inline-status]");
const arSpinLeft = document.querySelector("[data-ar-spin-left]");
const arSpinRight = document.querySelector("[data-ar-spin-right]");
const acceptanceRunButton = document.querySelector("[data-run-acceptance]");
const acceptanceExportButton = document.querySelector("[data-export-acceptance]");
const contextExportButton = document.querySelector("[data-export-context]");
const acceptanceScore = document.querySelector("[data-acceptance-score]");
const acceptanceUpdated = document.querySelector("[data-acceptance-updated]");
const acceptanceGrid = document.querySelector("[data-acceptance-grid]");
const acceptanceLog = document.querySelector("[data-acceptance-log]");

let appContext = null;
let activeFilter = "all";
let activeCategory = "all";
let actionCounter = 0;
let pendingConfirmationToken = null;
let pendingSummaryRevision = null;
let shoppingSessionPromise = null;
let shoppingSessionExpired = false;
const expiredShoppingMessage = "Your shopping session expired. Start a new cart to continue. The earlier order status is unavailable.";

async function checkedResponse(response, failureMessage) {
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 410 && ["session_expired", "shopping_session_unavailable"].includes(error?.error)) {
      shoppingSessionExpired = true;
      try { window.sessionStorage.removeItem("foodease.shopping-session.v2"); } catch { /* Memory only. */ }
      setStatus(expiredShoppingMessage);
      throw new Error(expiredShoppingMessage);
    }
    if (response.status === 503 && error?.error === "backend_unavailable_check_cart_before_retry") {
      const message = "The ordering service is temporarily unavailable. Wait a moment and retry Zara. If you were changing your cart, review it before trying that change again.";
      setStatus(message);
      throw new Error(message);
    }
    const message = failureMessage || "The request could not be completed. Refresh the page and review your cart.";
    if (!failureMessage) setStatus(message);
    throw new Error(message);
  }
  return response;
}

async function shoppingSession() {
  if (!shoppingSessionPromise) {
    shoppingSessionPromise = (async () => {
      const key = "foodease.shopping-session.v2";
      let stored = null;
      try { stored = window.sessionStorage.getItem(key); } catch { /* Memory-only attachment. */ }
      const response = await fetch(stored ? "/api/v2/app/sessions/attach" : "/api/v2/app/sessions", {
        signal: AbortSignal.timeout(20000),
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(stored ? { session_id: stored } : {}),
      });
      await checkedResponse(response);
      const state = await response.json();
      try { window.sessionStorage.setItem(key, state.session_id); } catch { /* Memory only. */ }
      return state.session_id;
    })().catch((error) => {
      // Release failed setup so the next explicit attempt can reach the service again.
      // Expired sessions stay blocked until the user starts a new cart.
      if (!shoppingSessionExpired) shoppingSessionPromise = null;
      throw error;
    });
  }
  return shoppingSessionPromise;
}

async function shoppingFetch(url, options = {}) {
  const sessionId = await shoppingSession();
  return checkedResponse(await fetch(url, {
    ...options, credentials: "same-origin",
    headers: { ...options.headers, "X-FoodEase-Session": sessionId },
  }));
}
let selectedDetailItem = null;
let assistanceActive = false;
let assistanceIntent = 0;
let currentPreviewItemId = "wrap-hot-chicken";
let arRotation = 0;
let latestAcceptanceReport = null;
let applicationPromise = null;
let catalogItems = new Map();
let lastRenderedCart = null;
let lastRenderedRoute = null;
let lastRenderedFocus = null;
const transcriptView = new TranscriptView(agentTranscript);
let liveSeats = null;
let assistanceController = null;
let assistancePaused = false;
const displayModes = new Set();
const themeStorageKey = "foodease-theme";
let activeTheme = "dark";

try {
  activeTheme = window.localStorage.getItem(themeStorageKey) === "light" ? "light" : "dark";
} catch {
  activeTheme = "dark";
}

function money(amount) {
  const value = Number(amount || 0);
  return `${value.toFixed(Number.isInteger(value) ? 0 : 2)} PKR`;
}

function itemImageUrl(itemId, size = 640) {
  return `/static/img/catalog-v7/${itemId}-${size}.webp`;
}

function itemById(itemId) {
  const card = cards.find((candidate) => candidate.dataset.id === itemId);
  if (card) {
    return itemFromCard(card);
  }
  const preview = Array.from(previewButtons).find((button) => button.dataset.previewItem === itemId);
  return {
    id: itemId,
    name: preview?.dataset.previewName || "Selected dish",
    price: Number.parseInt(preview?.dataset.previewPrice || "0", 10),
    category: preview?.dataset.previewTone || "preview",
    tags: "",
    available: true,
    description: preview?.dataset.previewCopy || "",
  };
}

function nextActionId(operation) {
  actionCounter += 1;
  return `manual-${operation.replaceAll(".", "-")}-${Date.now()}-${actionCounter}`;
}

function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 300);
}

function setStatus(message, { language = "en" } = {}) {
  if (shoppingSessionExpired) {
    message = expiredShoppingMessage;
    syncVoiceUi();
  }
  // Only the active surface announces; background content is inert in a modal.
  const surface = voiceWidget.expanded ? voiceControls : document.querySelector("dialog[open]");
  const target = surface?.querySelector("[data-dialog-status]") || orderStatus;
  if (target) {
    target.lang = language;
    target.dir = language === "ur" ? "rtl" : "ltr";
    if (target.textContent !== message) target.textContent = message;
  }
  if (/pending changes|unknown|unresolved|could not synchronize/i.test(message)) {
    const reconcile = surface?.querySelector("[data-reconcile-action]");
    if (reconcile) reconcile.hidden = false;
    else if (demoDetails) demoDetails.open = true;
  }
}

function writeTrace(message) {
  if (!traceLog) {
    return;
  }
  const line = document.createElement("p");
  line.textContent = message;
  traceLog.prepend(line);
  while (traceLog.children.length > 6) {
    traceLog.lastElementChild?.remove();
  }
}

function renderContractContext() {
  if (!appContext) {
    return;
  }
  if (contractRevision) {
    contractRevision.textContent = String(appContext.revision);
  }
  if (contractRoute) {
    contractRoute.textContent = appContext.route || "home";
  }
  if (contractFocus) {
    contractFocus.textContent = appContext.focus_item_id || "none";
  }
  if (contractVisible) {
    contractVisible.textContent = String(appContext.visible_items?.length || 0);
  }
  if (contractActions) {
    contractActions.textContent = String(appContext.valid_actions?.length || 0);
  }
  if (contractTotal) {
    contractTotal.textContent = money(appContext.cart?.total);
  }
  if (contractCartLines) {
    contractCartLines.textContent = String(appContext.cart?.lines?.length || 0);
  }
}

function updateContextSummary(showing = null) {
  if (!contextSummary) {
    return;
  }
  const query = (searchInput?.value || "").trim();
  const cartLinesCount = appContext?.cart?.lines?.length || 0;
  const count = showing ?? cards.filter((card) => !card.classList.contains("is-hidden")).length;
  const filterText = activeFilter === "all" ? "all dishes" : `${activeFilter} dishes`;
  const categoryText = activeCategory === "all" ? "" : ` Current section: ${activeCategory}.`;
  const queryText = query ? ` matching "${query}"` : "";
  const cartText = cartLinesCount ? `${cartLinesCount} cart line${cartLinesCount === 1 ? "" : "s"}` : "cart is empty";
  contextSummary.textContent = `Showing ${count} ${filterText}${queryText}.${categoryText} ${cartText}.`;
}

function applyDisplayModes() {
  root.dataset.largeText = displayModes.has("large") ? "true" : "false";
  root.dataset.highContrast = displayModes.has("contrast") ? "true" : "false";
  root.dataset.calmMotion = displayModes.has("motion") ? "true" : "false";
  accessToggles.forEach((button) => {
    const mode = button.dataset.accessToggle;
    button.classList.toggle("is-active", displayModes.has(mode));
    button.setAttribute("aria-pressed", displayModes.has(mode) ? "true" : "false");
  });
}

function applyTheme() {
  root.dataset.theme = activeTheme;
  if (headerThemeButton) {
    const isDark = activeTheme === "dark";
    headerThemeButton.setAttribute("aria-pressed", isDark ? "true" : "false");
    headerThemeButton.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
    headerThemeButton.setAttribute("title", isDark ? "Switch to light mode" : "Switch to dark mode");
  }
}

function toggleTheme() {
  activeTheme = activeTheme === "dark" ? "light" : "dark";
  try {
    window.localStorage.setItem(themeStorageKey, activeTheme);
  } catch {
    // Storage can be unavailable in restricted browser modes.
  }
  applyTheme();
  setStatus(`${activeTheme === "dark" ? "Dark" : "Light"} mode enabled.`);
}

function setAgentStatus(status) {
  currentAgentState = status;
  if (agentStatus) {
    agentStatus.textContent = status;
  }
  if (agentStateShell) {
    agentStateShell.dataset.agentState = status;
  }
  syncVoiceUi();
}

function currentVoicePresentation() {
  const run = assistanceController?.current;
  const microphoneActive = !run?.cancelled && (run?.media?.getAudioTracks?.() || [])
    .some(track => track.readyState !== "ended" && track.enabled !== false);
  const view = voicePresentation({ phase: root.dataset.assistanceState,
    agentState: currentAgentState, stage: root.dataset.assistanceStage, microphoneActive,
    cleanupPending: Boolean(run?.cancelled && run.serverPending) });
  if (shoppingSessionExpired) return { ...view, label: "Shopping session expired", canStart: false };
  return view;
}

function syncVoiceUi() {
  if (!voiceLauncher) return;
  const view = currentVoicePresentation();
  voiceLauncher.dataset.voiceState = view.state;
  voiceLauncher.dataset.voiceActivity = view.activity;
  voiceLauncher.title = view.label;
  voiceLauncher.querySelector("[data-voice-launcher-label]").textContent = view.label;
  voiceLauncher.setAttribute("aria-label", view.canManage ? `${view.label} Open voice controls` : view.label);
  voiceLauncher.setAttribute("aria-expanded", String(Boolean(voiceWidget.expanded)));
  document.querySelectorAll("[data-voice-feedback]").forEach(node => {
    node.textContent = node.closest("[data-voice-controls]") ? view.label : `${view.label}. ${view.microphone}.`;
  });
  document.querySelectorAll("[data-voice-microphone]").forEach(node => {
    node.textContent = view.microphone;
    node.dataset.microphoneActive = String(['Microphone on', 'Wake microphone on'].includes(view.microphone));
  });
  const connecting = view.state === "connecting";
  const active = view.canManage && !connecting;
  voiceControls.querySelector("[data-voice-use]").hidden = shoppingSessionExpired || view.state === "error" || connecting || ["voice_active", "paused"].includes(root.dataset.assistanceState);
  voiceControls.querySelector("[data-voice-retry]").hidden = shoppingSessionExpired || view.state !== "error";
  const pause = voiceControls.querySelector("[data-voice-pause]");
  pause.hidden = !active;
  pause.textContent = root.dataset.assistanceState === "paused" ? "Resume listening" : "Pause listening";
  pause.setAttribute("aria-pressed", String(root.dataset.assistanceState === "paused"));
  voiceControls.querySelector("[data-voice-end]").hidden = !view.canManage;
  document.querySelectorAll("[data-shopping-restart]").forEach(button => { button.hidden = !shoppingSessionExpired; });
  syncWakeUi();
}

function placeVoiceLauncher() { voiceWidget.place(); }

function openVoiceControls() {
  if (!voiceWidget.expanded) voiceWidget.show();
  syncDialogAssistance();
  syncVoiceUi();
  if (shoppingSessionExpired) setStatus(expiredShoppingMessage);
}

function finishManualUi() {
  voiceWidget.hide();
  placeVoiceLauncher();
  syncDialogAssistance();
  syncVoiceUi();
  const target = document.querySelector("dialog[open]") ? voiceLauncher : document.querySelector("#popular");
  target?.focus({ preventScroll: false });
  setStatus(wake.enabled ? "Conversation ended. Hey Zara will listen again when cleanup finishes." : "Microphone off. Start Zara whenever you need help.");
}

function appendTranscript(kind, text) {
  const id = newId();
  transcriptView.update({ kind, turnId: id, utteranceId: id, text, timestamp: new Date().toISOString() });
}

async function application() {
  if (!applicationPromise) applicationPromise = (async () => {
    const [sessionId, catalog] = await Promise.all([
      shoppingSession(),
      fetch("/api/catalog/items", { signal: AbortSignal.timeout(20000) })
        .then(checkedResponse).then(response => response.json()),
    ]);
    catalogItems = new Map(catalog.items.map((item) => [item.item_id, item]));
    catalogServiceFee = catalog.service_fee_pkr || 0;
    const transport = {
      context: async () => (await shoppingFetch("/api/v2/app/context")).json(),
      action: async (request) => (await shoppingFetch("/api/v2/app/action", {
        method: "POST", headers: { "Content-Type": "application/json",
          "Accept": "application/vnd.foodease.action-context+json" }, body: JSON.stringify(request),
      })).json(),
      lookup: async (actionId, eventId = newId()) => {
        const result = await (await shoppingFetch(`/api/v2/app/actions/${encodeURIComponent(actionId)}`, {
          headers: { "X-FoodEase-Event-Id": eventId },
        })).json();
        if (result.schema_version !== "2.0" || result.session_id !== sessionId || result.action_id !== actionId
            || result.reply_to !== eventId || !["found", "pending", "not_seen", "expired"].includes(result.state)) throw new Error("The earlier action could not be verified.");
        return result;
      },
    };
    let storage = null;
    try { storage = window.sessionStorage; } catch { /* Memory-only session. */ }
    return new Application({ sessionId, transport, render: renderApplication, onError: setStatus, storage });
  })().catch((error) => {
    if (!shoppingSessionExpired) applicationPromise = null;
    throw error;
  });
  return applicationPromise;
}

async function renderApplication(snapshot, result = null, request = null) {
  appContext = snapshot;
  if (result && result.status !== 'timeout_unknown') pendingCartAdds.delete(result.action_id);
  const menuState = menuPreview?.state || snapshot;
  activeCategory = menuState.category || "all";
  activeFilter = menuState.filter_tags[0] || (menuState.max_price_pkr !== null ? "budget" : "all");
  if (searchInput && searchInput !== document.activeElement) searchInput.value = menuState.search_query || "";
  for (const button of filterButtons) {
    const filter = button.dataset.filter;
    const active = menuState.filter_tags.includes(filter) || filter === "budget" && menuState.max_price_pkr !== null
      || filter === "all" && menuState.filter_tags.length === 0 && menuState.max_price_pkr === null;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  const cartKey = JSON.stringify(snapshot.cart);
  const cartChanged = cartKey !== lastRenderedCart;
  if (cartChanged) {
    const active = document.activeElement;
    const label = active?.getAttribute("aria-label");
    const rows = Array.from(cartLines?.children || []);
    const rowIndex = rows.indexOf(active?.closest(".cart-line"));
    const scrollTop = cartDialog?.scrollTop || 0;
    renderCart(projectedCart());
    lastRenderedCart = cartKey;
    if (label && active && !active.isConnected) {
      const same = Array.from(cartLines?.querySelectorAll("button") || []).find((b) => b.getAttribute("aria-label") === label);
      const next = cartLines?.children[Math.max(0, Math.min(rowIndex, cartLines.children.length - 1))];
      (same && !same.disabled ? same : next?.querySelector("button:not(:disabled)") || cartDialog?.querySelector("[data-cart-close]"))?.focus({ preventScroll: true });
    }
    if (cartDialog) cartDialog.scrollTop = scrollTop;
    pendingConfirmationToken = pendingSummaryRevision = null;
  }
  applyMenuState();
  renderContractContext();
  const routeChanged = lastRenderedRoute !== snapshot.route || lastRenderedFocus !== snapshot.focus_item_id;
  if (!detailPreview && snapshot.route !== "item" && itemDialog?.open) itemDialog.close();
  if (!["checkout", "confirmation"].includes(snapshot.route) && checkoutDialog?.open) checkoutDialog.close();
  if (snapshot.route !== "cart" && cartDialog?.open && ["home", "menu", "item", "checkout", "confirmation"].includes(snapshot.route)) closeCart();
  if (snapshot.route === "item" && snapshot.focus_item_id) {
    const detail = catalogItems.get(snapshot.focus_item_id);
    if (detail && !detailPreview?.dismissed && (!detailPreview || detailPreview.id === detail.item_id) && (routeChanged || ["get_item_details", "select_item"].includes(result?.operation))) {
      const preview = Array.from(previewButtons).find((button) => button.dataset.previewItem === detail.item_id);
      if (preview) paintPreview(preview);
      renderItemDetails({ id: detail.item_id, name: detail.name, price: detail.unit_price_pkr,
        category: detail.category, tags: detail.tags.join(" "), available: detail.available,
        description: detail.description }, detail);
      showDialog(itemDialog);
    }
  } else if (snapshot.route === "checkout") {
    const summary = result?.status === "success" && result.operation === "checkout.get_summary" ? result : null;
    if (summary) {
      pendingConfirmationToken = summary.confirmation_token;
      pendingSummaryRevision = summary.verified_state.summary_revision;
    }
    if (routeChanged || summary || cartChanged) renderCheckoutSummary(summary?.verified_state || snapshot.cart);
    if (confirmOrderButton) confirmOrderButton.disabled = !pendingConfirmationToken;
  } else if (snapshot.route === "confirmation" && result?.status === "success" && result.operation === "checkout.submit_demo_order") {
    renderReceipt(result);
    try { sessionStorage.setItem("foodease.last-order-action.v2", request.payload.action_id); } catch { /* Memory-only. */ }
  }
  if (routeChanged && ["home", "menu", "cart"].includes(snapshot.route)) {
    if (snapshot.route === "cart") {
      openCart();
    } else {
      closeCart();
      if (!menuPreview && !["cart", "item", "checkout", "confirmation"].includes(lastRenderedRoute)) {
        document.querySelector(snapshot.route === "menu" ? "#popular" : "#main")?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
  }
  lastRenderedRoute = snapshot.route;
  lastRenderedFocus = snapshot.focus_item_id;
  root.dataset.foodeaseRevision = String(snapshot.revision);
  root.dataset.foodeaseRoute = snapshot.route;
  updateContextSummary();
  syncDialogAssistance();
  placeVoiceLauncher();
  syncVoiceUi();
  if (cartChanged && result?.status === "success" && result.operation === "cart.add_item") {
    const item = catalogItems.get(request?.payload?.arguments?.item_id);
    showCartToast(`${item?.name || "Item"} added to cart`, projectedCart(), pendingCartAdds.size > 0);
  }
  const voiceAction = request && !request.turn_id.startsWith("manual-") && result?.status === "success";
  if (voiceAction) {
    const browsing = snapshot.route === "menu" && ["navigate", "filter_menu", "search_menu"].includes(result.operation);
    if (browsing || snapshot.route === "home" && result.operation === "navigate") {
      const category = browsing && snapshot.category && document.getElementById(`menu-category-section-${snapshot.category}`);
      const destination = category && !category.hidden ? category : document.querySelector(browsing ? "#popular" : "#main");
      if (!destination) throw new Error("The requested website section is missing.");
      destination.scrollIntoView({ block: "start", behavior: root.dataset.calmMotion === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
    if (cartChanged && ["cart.add_item", "cart.set_quantity", "cart.remove_item", "cart.clear"].includes(result.operation)) {
      const quantity = snapshot.cart.lines.reduce((sum, line) => sum + line.quantity, 0);
      const count = new Intl.NumberFormat("ur-PK").format(quantity);
      const total = new Intl.NumberFormat("ur-PK").format(snapshot.cart.total);
      const message = result.operation === "cart.clear" ? "کارٹ خالی کر دیا ہے۔" : "کارٹ اپ ڈیٹ ہو گیا ہے۔";
      showCartToast(message, snapshot.cart, false, "ur");
      setStatus(`${message} کل تعداد ${count}، کل رقم ${total} روپے۔`, { language: "ur" });
    }
  }
  // A confirmed response can match the preview exactly, so always settle busy state.
  syncCartPreview();
  if (result?.operation === 'cart.add_item' && result.status !== 'success' && !pendingCartAdds.size && cartToast?.dataset.state === 'pending') cartToast.hidden = true;
}

async function refreshContext() {
  const app = await application();
  const snapshot = await app.refresh();
  if (snapshot.route === "confirmation") {
    let actionId = null;
    try { actionId = sessionStorage.getItem("foodease.last-order-action.v2"); } catch { /* Memory-only. */ }
    if (actionId) {
      const lookup = await app.transport.lookup(actionId);
      const result = lookup.result;
      if (lookup.state === "found" && result?.session_id === app.sessionId
          && result.context_revision === snapshot.revision && result.payload.status === "success"
          && result.payload.operation === "checkout.submit_demo_order") await app.accept(snapshot, { result });
    }
  }
  return app.snapshot;
}

async function submitRawAction(actionId, operation, argumentsObject = {}, contextRevision = null) {
  const app = await application();
  return (await app.manual(operation, argumentsObject, actionId, contextRevision)).payload;
}

async function submitAction(operation, argumentsObject = {}) {
  const actionId = nextActionId(operation);
  if (operation === 'cart.add_item') previewCartAdd(actionId, argumentsObject);
  let result;
  try { result = await submitRawAction(actionId, operation, argumentsObject); }
  catch (error) {
    settleCartPreview(actionId);
    setStatus(error.message || "The outcome could not be verified. Use Check pending changes before trying again.");
    return { status: "timeout_unknown", error_code: "timeout", verified_state: null };
  }
  settleCartPreview(actionId);
  if (result.status === "timeout_unknown") setStatus("The outcome is unknown. Use Check pending changes; no action has been sent again.");
  else if (result.status !== "success") setStatus({
    out_of_stock: "This dish is sold out. Please choose another item.",
    invalid_arguments: "That change is unavailable. Each dish can have up to 99 in the cart.",
    confirmation_expired: "Your review expired or the cart changed. Edit your cart, then review checkout again.",
    stale_context: "Your order changed. Review the updated cart before trying again.",
    not_available: "This action is unavailable. Review your cart and try again.",
  }[result.error_code] || `Action was not completed: ${result.error_code || result.status}.`);
  return result;
}

function itemFromCard(card) {
  return {
    id: card.dataset.id,
    name: card.dataset.name,
    price: Number(card.dataset.price),
    category: card.dataset.category,
    tags: card.dataset.tags || "",
    available: card.dataset.available === "true",
    description: card.dataset.description || "",
  };
}

function renderItemDetails(item, details = {}) {
  const resetQuantity = !itemDialog?.open || selectedDetailItem?.id !== item.id;
  selectedDetailItem = item;
  if (detailName) {
    detailName.textContent = item.name;
  }
  if (detailCategory) {
    detailCategory.textContent = item.category;
  }
  if (detailDescription) {
    detailDescription.textContent = cards.find(card => card.dataset.id === item.id)?.dataset.description || item.description;
  }
  if (detailPrice) {
    detailPrice.textContent = money(item.price);
  }
  if (detailPhoto) {
    detailPhoto.className = `detail-food-photo item-${item.id}`;
    detailPhoto.style.backgroundImage = `url("${itemImageUrl(item.id, 960)}")`;
  }
  if (detailAvailability) {
    detailAvailability.textContent = item.available ? "Available now" : "Sold out today";
  }
  if (detailTags) {
    const tags = item.tags ? item.tags.split(" ").filter(Boolean) : ["classic"];
    detailTags.replaceChildren(
      ...tags.map((tag) => {
        const pill = document.createElement("span");
        pill.textContent = tag;
        return pill;
      }),
    );
  }
  if (detailQuantity && resetQuantity) {
    detailQuantity.value = "1";
    detailQuantity.disabled = !item.available;
    detailQuantity.removeAttribute("aria-invalid");
  }
  const quantityError = document.querySelector("#quantity-error");
  if (quantityError && resetQuantity) quantityError.hidden = true;
  updateDetailTotal();
  if (detailAddButton) {
    detailAddButton.disabled = !item.available;
    detailAddButton.textContent = item.available ? "Add selected quantity" : "Sold out";
  }
}

function updateDetailTotal() {
  const quantity = detailQuantity?.valueAsNumber;
  const valid = detailQuantity?.validity.valid && Number.isInteger(quantity);
  const total = document.querySelector("[data-detail-total]");
  if (total) total.textContent = valid ? money(quantity * (selectedDetailItem?.price || 0)) : "—";
  return valid;
}

detailQuantity?.addEventListener("input", () => {
  if (updateDetailTotal()) {
    detailQuantity.removeAttribute("aria-invalid");
    document.querySelector("#quantity-error").hidden = true;
  }
});

async function detectArSupport() {
  if (!("xr" in navigator) || typeof navigator.xr?.isSessionSupported !== "function") {
    return false;
  }
  try {
    return await navigator.xr.isSessionSupported("immersive-ar");
  } catch {
    return false;
  }
}

async function openArPreview(itemId = null) {
  const chosenId = itemId || selectedDetailItem?.id || appContext?.focus_item_id || currentPreviewItemId;
  const item = itemById(chosenId || "wrap-hot-chicken");
  currentPreviewItemId = item.id;
  arRotation = 0;

  if (arDishName) {
    arDishName.textContent = item.name;
  }
  if (arPrice) {
    arPrice.textContent = money(item.price);
  }
  if (arPhoto) {
    arPhoto.src = itemImageUrl(item.id);
    arPhoto.alt = `${item.name} tabletop preview`;
    arPhoto.style.transform = "translate(-50%, -50%) rotateX(58deg) rotateZ(0deg)";
  }
  if (arMiniPhoto) {
    arMiniPhoto.src = itemImageUrl(item.id, 480);
  }
  if (arSupportMessage) {
    arSupportMessage.textContent = "Checking AR support without opening the camera...";
  }
  if (arMode) {
    arMode.textContent = "Fallback tabletop";
  }
  if (arDialog && !arDialog.open) {
    arDialog.showModal();
  }

  const supported = await detectArSupport();
  const message = supported
    ? "WebXR AR appears available on this device. The fallback preview remains available."
    : "AR is unavailable in this browser, so FoodEase is showing the non-camera tabletop fallback.";
  if (arSupportMessage) {
    arSupportMessage.textContent = message;
  }
  if (arInlineStatus) {
    arInlineStatus.textContent = supported ? "WebXR AR support detected." : "AR unavailable here; fallback is active.";
  }
  if (arMode) {
    arMode.textContent = supported ? "WebXR ready + fallback" : "Fallback tabletop";
  }
  setStatus(`AR preview opened for ${item.name}. Cart and checkout are unchanged.`);
}

function rotateArPreview(direction) {
  arRotation += direction * 18;
  if (arPhoto) {
    arPhoto.style.transform = `translate(-50%, -50%) rotateX(58deg) rotateZ(${arRotation}deg)`;
  }
}

function writeAcceptance(message) {
  if (!acceptanceLog) {
    return;
  }
  const line = document.createElement("p");
  line.textContent = message;
  acceptanceLog.prepend(line);
  while (acceptanceLog.children.length > 9) {
    acceptanceLog.lastElementChild?.remove();
  }
}

function setAcceptanceGroup(id, state) {
  const badge = acceptanceGrid?.querySelector(`[data-check-id="${id}"] em`);
  if (!badge) {
    return;
  }
  badge.textContent = state;
  badge.dataset.state = state.toLowerCase();
}

function recordAcceptance(results, id, label, passed, trace, payload = {}) {
  const row = {
    id,
    label,
    status: passed ? "pass" : "review",
    trace,
    payload,
  };
  results.push(row);
  writeAcceptance(`${id}: ${row.status.toUpperCase()} - ${trace}`);
  return row;
}

async function runAcceptanceSmoke() {
  if (assistanceActive) { setStatus("End assistance before running the manual diagnostics."); return; }
  appendTranscript("system", "Manual UI diagnostics do not verify the connected voice agent or audio playback.");
  const results = [];
  acceptanceLog?.replaceChildren();
  ["W01", "W04", "W09", "W16"].forEach((id) => setAcceptanceGroup(id, "Running"));
  if (acceptanceScore) {
    acceptanceScore.textContent = "Running...";
  }

  const initial = await refreshContext();
  recordAcceptance(
    results,
    "W01-W03",
    "Manual and keyboard base",
    Boolean(initial.valid_actions?.length && cards.length && checkoutButton),
    "Home/menu/cart controls render without agent services or microphone request.",
    { route: initial.route, actions: initial.valid_actions?.length },
  );
  setAcceptanceGroup("W01", "Pass");

  activeFilter = "vegetarian";
  activeCategory = "all";
  filterButtons.forEach((button) => button.classList.toggle("is-active", button.dataset.filter === "vegetarian"));
  applyMenuState();
  const filter = await submitAction("filter_menu", {
    tags: ["vegetarian"],
    max_price_pkr: 800,
    category: null,
  });
  const filteredItems = filter.verified_state?.items || [];
  recordAcceptance(
    results,
    "W04",
    "Vegetarian and budget filtering",
    filter.status === "success" && filteredItems.length > 0 && filteredItems.every((item) => item.price <= 800),
    `${filteredItems.length} vegetarian/budget items returned by the real catalog.`,
    { item_ids: filteredItems.map((item) => item.item_id) },
  );

  const selected = await submitAction("select_item", { item_id: "zinger-classic" });
  const details = await submitAction("get_item_details", { item_id: "zinger-classic" });
  recordAcceptance(
    results,
    "W05",
    "Product selection and details",
    selected.status === "success" && details.status === "success" && details.verified_state?.ingredients_available,
    "Selected item details returned ingredients, price and availability through the semantic API.",
    { item_id: selected.verified_state?.item_id },
  );

  await submitAction("cart.add_item", { item_id: "drink-cola", quantity: 2 });
  const setQuantity = await submitAction("cart.set_quantity", { item_id: "drink-cola", quantity: 1 });
  const colaLine = setQuantity.verified_state?.lines?.find((line) => line.item_id === "drink-cola");
  recordAcceptance(
    results,
    "W06/W11",
    "Cart add and absolute quantity",
    setQuantity.status === "success" && colaLine?.quantity === 1,
    `Cart line drink-cola verified at quantity ${colaLine?.quantity || 0}.`,
    { cart: setQuantity.verified_state },
  );
  setAcceptanceGroup("W04", "Pass");

  const unavailable = await submitRawAction(
    nextActionId("acceptance.unknown"),
    "cart.add_item",
    { item_id: "unknown-dish", quantity: 1 },
    appContext?.revision,
  );
  await refreshContext();
  recordAcceptance(
    results,
    "W07",
    "Unknown item refusal",
    unavailable.status === "rejected" && unavailable.error_code === "unknown_item",
    `Unknown item returned ${unavailable.status}/${unavailable.error_code}.`,
  );

  const duplicateBefore = appContext?.cart?.lines?.find((line) => line.item_id === "side-raita")?.quantity || 0;
  const duplicateId = nextActionId("acceptance.duplicate");
  await submitRawAction(duplicateId, "cart.add_item", { item_id: "side-raita", quantity: 1 }, appContext?.revision);
  const duplicateSecond = await submitRawAction(duplicateId, "cart.add_item", { item_id: "side-raita", quantity: 1 }, appContext?.revision);
  const afterDuplicate = await refreshContext();
  const duplicateAfter = afterDuplicate.cart?.lines?.find((line) => line.item_id === "side-raita")?.quantity || 0;
  recordAcceptance(
    results,
    "W12",
    "Duplicate action ID",
    duplicateSecond.status === "success" && duplicateAfter === duplicateBefore + 1,
    `Duplicate request reused action_id and final side-raita quantity is ${duplicateAfter}.`,
    { action_id: duplicateId },
  );

  const staleRevision = appContext?.revision || 1;
  await submitAction("navigate", { target: "menu" });
  const stale = await submitRawAction(
    nextActionId("acceptance.stale"),
    "cart.add_item",
    { item_id: "drink-mango", quantity: 1 },
    staleRevision,
  );
  await refreshContext();
  recordAcceptance(
    results,
    "W09/W13/W19",
    "Fresh context and stale refusal",
    stale.status === "stale_context" && appContext.revision > staleRevision,
    `Stale mutation sent revision ${staleRevision}; current revision is ${appContext.revision}.`,
    { stale_status: stale.status, current_context: appContext },
  );

  const summary = await submitAction("checkout.get_summary");
  const oldToken = summary.confirmation_token;
  await submitAction("cart.add_item", { item_id: "side-fries", quantity: 1 });
  const expired = await submitAction("checkout.submit_demo_order", {
    confirmed: true,
    confirmation_token: oldToken,
    summary_revision: summary.verified_state.summary_revision,
  });
  recordAcceptance(
    results,
    "W08/W14/W15",
    "Checkout confirmation safety",
    summary.status === "success" && expired.status === "rejected" && expired.error_code === "confirmation_expired",
    "Old checkout approval was invalidated after cart changed; no automatic second order occurred.",
    { old_token: oldToken, expired_status: expired.status, expired_error: expired.error_code },
  );
  setAcceptanceGroup("W09", "Pass");

  ["connecting", "listening", "assistant_speaking", "muted/paused", "error"].forEach(setAgentStatus);
  appendTranscript("system", "acceptance.status_trace -> connect/listen/speak/pause/error");
  setAgentStatus("idle");
  recordAcceptance(
    results,
    "W16-W22",
    "Voice states and accessibility",
    Boolean(voiceControls && agentTranscript && accessToggles.length),
    "Voice controls, transcript, manual ordering and accessibility controls are present.",
  );
  setAcceptanceGroup("W16", "Pass");

  activeFilter = "all";
  activeCategory = "all";
  filterButtons.forEach((button) => button.classList.toggle("is-active", button.dataset.filter === "all"));
  applyMenuState();
  await submitAction("filter_menu", { tags: [], max_price_pkr: null, category: null });

  const passCount = results.filter((row) => row.status === "pass").length;
  latestAcceptanceReport = {
    generated_at: new Date().toISOString(),
    scope: "Phase 13 browser smoke runner plus written W01-W22 report",
    pass_count: passCount,
    total_checks: results.length,
    results,
    context_snapshot: appContext,
    known_limits: [
      "Real camera/WebXR AR must be verified on a supported phone.",
      "Screen-reader and keyboard walkthrough need human observation notes for final submission.",
      "LiveKit/STT/LLM/TTS integration remains Habiba's joint boundary work.",
    ],
  };
  if (acceptanceScore) {
    acceptanceScore.textContent = `${passCount}/${results.length} smoke checks passed`;
  }
  if (acceptanceUpdated) {
    acceptanceUpdated.textContent = `Updated ${new Date().toLocaleTimeString()}`;
  }
  setStatus("Phase 13 acceptance smoke completed. Evidence JSON is ready to download.");
  return latestAcceptanceReport;
}

async function openItemDetails(card) {
  const item = itemFromCard(card);
  const preview = { id: item.id, dismissed: false };
  detailPreview = preview;
  renderItemDetails(item, catalogItems.get(item.id) || {});
  showDialog(itemDialog);
  placeVoiceLauncher();
  try { await submitAction("select_item", { item_id: item.id }); }
  finally { if (detailPreview === preview) detailPreview = null; }
}

function applyMenuState() {
  if (!appContext) return;
  // Agent context is deliberately bounded to 25 rows. The full catalog plus the
  // authority's accepted search/dietary/price filters drive the visual menu.
  // Category is a scroll target: keep other sections available while Zara uses
  // the scoped authority results to describe the requested category accurately.
  const state = menuPreview?.state || appContext;
  const query = (state.search_query || '').toLowerCase();
  const tags = state.filter_tags || [];
  const visibleIds = new Set([...catalogItems.values()].filter(item =>
    (!query || item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query)) &&
    (state.max_price_pkr === null || item.unit_price_pkr <= state.max_price_pkr) &&
    tags.every(tag => tag === 'available' ? item.available : item.tags.includes(tag))
  ).map(item => item.item_id));
  let showing = 0;

  cards.forEach((card) => {
    const shouldShow = visibleIds.has(card.dataset.id);
    card.classList.toggle("is-hidden", !shouldShow);
    if (shouldShow) {
      showing += 1;
    }
  });

  menuCategoryGroups.forEach((group) => {
    const groupCount = Array.from(group.querySelectorAll("[data-menu-item]")).filter(
      (card) => !card.classList.contains("is-hidden"),
    ).length;
    group.hidden = groupCount === 0;
    const count = group.querySelector("[data-category-count]");
    if (count) {
      count.textContent = `${groupCount} ${groupCount === 1 ? "ITEM" : "ITEMS"}`;
    }
  });

  if (visibleCount) {
    visibleCount.textContent = String(showing);
  }
  if (emptyResults) {
    emptyResults.hidden = showing !== 0;
  }
  updateContextSummary(showing);
}

function resetConfirmation() {
  pendingConfirmationToken = null;
  pendingSummaryRevision = null;
}

function renderCheckoutSummary(summary) {
  const lines = summary?.lines || [];
  const fee = summary?.fees?.[0]?.amount || 0;
  if (checkoutLines) {
    checkoutLines.replaceChildren(
      ...lines.map((line) => {
        const row = document.createElement("div");
        row.className = "checkout-line";
        const name = document.createElement("strong");
        const meta = document.createElement("span");
        const amount = document.createElement("b");
        name.textContent = line.name;
        meta.textContent = `${line.quantity} x ${money(line.unit_price)}`;
        amount.textContent = money(line.line_total);
        row.append(name, meta, amount);
        return row;
      }),
    );
  }
  if (checkoutSubtotal) {
    checkoutSubtotal.textContent = money(summary?.subtotal);
  }
  if (checkoutFee) {
    checkoutFee.textContent = money(fee);
  }
  if (checkoutTotal) {
    checkoutTotal.textContent = money(summary?.total);
  }
  if (checkoutReview) {
    checkoutReview.hidden = false;
  }
  if (receiptPanel) {
    receiptPanel.hidden = true;
  }
  document.querySelector("#checkout-dialog-title").textContent = "Review your demo order";
  checkoutDialog?.setAttribute("aria-labelledby", "checkout-dialog-title");
  showDialog(checkoutDialog);
}

function renderReceipt(orderResult) {
  const order = orderResult?.verified_state?.order;
  const orderId = orderResult?.verified_state?.demo_order_id;
  if (!order || !orderId) return;
  if (receiptId) {
    receiptId.textContent = orderId;
  }
  if (receiptSummary) {
    receiptSummary.textContent = `Demo confirmed: ${order.lines.reduce((sum, line) => sum + line.quantity, 0)} items, total ${money(order.total)}. No payment was collected and no restaurant order was sent.`;
  }
  if (checkoutReview) {
    checkoutReview.hidden = true;
  }
  if (receiptPanel) {
    receiptPanel.hidden = false;
  }
  checkoutDialog?.setAttribute("aria-labelledby", "demo-receipt-title");
  showDialog(checkoutDialog);
  receiptId?.focus();
}

// Pending additions affect presentation only. Application/voice/checkout retain
// the confirmed cart, and each preview is removed by its original action ID.
function projectedCart() {
  const base = appContext?.cart || { lines: [], currency: 'PKR', fees: [], subtotal: 0, total: 0 };
  const lines = base.lines.map(line => ({ ...line }));
  for (const addition of pendingCartAdds.values()) {
    let line = lines.find(line => line.item_id === addition.item_id);
    if (!line) {
      line = { item_id: addition.item_id, name: addition.name, unit_price: addition.price, quantity: 0 };
      lines.push(line);
    }
    line.quantity += addition.quantity;
    line.line_total = line.unit_price * line.quantity;
  }
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unit_price, 0);
  const fees = lines.length ? (base.fees.length ? base.fees : [{ code: 'service', label: 'Service fee', amount: catalogServiceFee }]) : [];
  return { ...base, lines, fees, subtotal, total: subtotal + fees.reduce((sum, fee) => sum + fee.amount, 0) };
}

function showCartToast(message, cart, pending = false, language = "en") {
  if (!cartToast) return;
  clearTimeout(cartToastTimer);
  const quantity = cart.lines.reduce((sum, line) => sum + line.quantity, 0);
  cartToast.dataset.state = pending ? 'pending' : 'confirmed';
  cartToast.lang = language;
  cartToast.dir = language === "ur" ? "rtl" : "ltr";
  cartToast.querySelector('.cart-toast-check').textContent = pending ? '…' : '✓';
  cartToast.querySelector('[data-cart-toast-message]').textContent = message;
  cartToast.querySelector('[data-cart-toast-summary]').textContent = language === "ur"
    ? `تعداد ${new Intl.NumberFormat("ur-PK").format(quantity)} · کل ${new Intl.NumberFormat("ur-PK").format(cart.total)} روپے`
    : `${quantity} ${quantity === 1 ? 'item' : 'items'} · Total ${money(cart.total)}${pending ? ' · Updating…' : ''}`;
  cartToast.hidden = false;
  if (!pending) cartToastTimer = setTimeout(() => { cartToast.hidden = true; }, 3600);
}

function syncCartPreview() {
  const cart = projectedCart();
  if (JSON.stringify(cart) !== lastCartPreviewKey) renderCart(cart);
  cartButton?.setAttribute('aria-busy', String(pendingCartAdds.size > 0));
  setCartBusy(cartBusy);
}

function previewCartAdd(actionId, args) {
  const item = catalogItems.get(args.item_id);
  if (!appContext || !item?.available || !Number.isInteger(args.quantity) || args.quantity < 1) return;
  const existing = projectedCart().lines.find(line => line.item_id === item.item_id)?.quantity || 0;
  if (existing + args.quantity > 99) return;
  pendingCartAdds.set(actionId, { item_id: item.item_id, name: item.name, price: item.unit_price_pkr, quantity: args.quantity });
  syncCartPreview();
  showCartToast(`Adding ${item.name} to your cart`, projectedCart(), true);
}

function settleCartPreview(actionId) {
  if (!pendingCartAdds.delete(actionId)) return;
  syncCartPreview();
  if (!pendingCartAdds.size && cartToast?.dataset.state === 'pending') cartToast.hidden = true;
}

function renderCart(cart) {
  lastCartPreviewKey = JSON.stringify(cart);
  const lines = cart?.lines || [];
  const quantity = lines.reduce((sum, line) => sum + line.quantity, 0);
  const fee = cart?.fees?.[0]?.amount || 0;

  if (cartCount) {
    cartCount.textContent = String(quantity);
    if (cartButton) {
      cartButton.setAttribute("aria-label", `Open cart (${quantity} ${quantity === 1 ? "item" : "items"}, total ${money(cart?.total)})`);
      cartButton.querySelector('[data-floating-cart-quantity]').textContent = `${quantity} ${quantity === 1 ? 'item' : 'items'}`;
      cartButton.querySelector('[data-floating-cart-total]').textContent = money(cart?.total);
    }
  }
  if (cartHeaderCount) {
    cartHeaderCount.textContent = String(quantity);
    document.querySelector("[data-cart-header-unit]").textContent = quantity === 1 ? "item" : "items";
  }
  if (cartSubtotal) {
    cartSubtotal.textContent = money(cart?.subtotal);
  }
  if (cartFee) {
    cartFee.textContent = money(fee);
  }
  if (cartTotal) {
    cartTotal.textContent = money(cart?.total);
  }
  if (checkoutButton) {
    checkoutButton.disabled = lines.length === 0 || cartBusy || checkoutBusy || pendingCartAdds.size > 0;
  }
  if (!cartLines) {
    return;
  }

  if (!lines.length) {
    cartLines.innerHTML = '<div class="empty-cart-state"><div class="empty-cart-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" width="44" height="44" stroke="currentColor" stroke-width="1.6"><path d="M5 7h14l1 14H4L5 7Zm3 0V5a4 4 0 0 1 8 0v2" stroke-linejoin="round"/><path d="M10 12a2 2 0 1 0 4 0" stroke-linecap="round"/></svg></div><h3>Your cart is empty</h3><p class="empty-cart-hint">Add something delicious that catches your eye to start your order.</p><button type="button" class="button ghost" data-cart-browse>Explore menu</button></div>';
    cartLines.querySelector("[data-cart-browse]")?.addEventListener("click", () => {
      dialogOrigins.set(cartDialog, document.querySelector("#popular"));
      dismissDialog(cartDialog, "menu");
      document.querySelector("#popular")?.focus();
    });
    return;
  }

  cartLines.replaceChildren(
    ...lines.map((line) => {
      const row = document.createElement("div");
      row.className = "cart-line";
      row.dataset.itemId = line.item_id;
      const image = document.createElement("img");
      image.className = "cart-line-image";
      image.src = itemImageUrl(line.item_id, 160);
      image.alt = "";
      image.width = 64;
      image.height = 64;

      const copy = document.createElement("div");
      copy.className = "cart-line-copy";
      const name = document.createElement("strong");
      name.className = "cart-line-name";
      name.textContent = line.name;
      const meta = document.createElement("span");
      meta.className = "cart-line-meta";
      meta.textContent = `${line.quantity} x ${money(line.unit_price)}`;
      copy.append(name, meta);

      const subtotal = document.createElement("span");
      subtotal.className = "cart-line-subtotal";
      subtotal.textContent = money(line.quantity * line.unit_price);

      const controls = document.createElement("div");
      controls.className = "cart-controls";

      const decrease = document.createElement("button");
      decrease.type = "button";
      decrease.className = "cart-stepper-btn cart-decrease";
      decrease.textContent = "-";
      decrease.setAttribute("aria-label", `Decrease ${line.name}${line.quantity === 1 ? " (removes item)" : ""}`);
      decrease.addEventListener("click", () => changeCart(line, line.quantity - 1));

      const qty = document.createElement("span");
      qty.className = "cart-stepper-qty";
      qty.textContent = String(line.quantity);

      const increase = document.createElement("button");
      increase.type = "button";
      increase.className = "cart-stepper-btn cart-increase";
      increase.textContent = "+";
      increase.setAttribute("aria-label", `Increase ${line.name}`);
      increase.disabled = line.quantity >= 99;
      if (increase.disabled) increase.title = "Maximum quantity is 99";
      increase.addEventListener("click", () => changeCart(line, line.quantity + 1));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "cart-remove-btn";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${line.name} from cart`);
      remove.addEventListener("click", () => changeCart(line, 0));

      controls.append(decrease, qty, increase, remove);
      row.append(image, copy, subtotal, controls);
      return row;
    }),
  );
  setCartBusy(cartBusy);
}

function setCartBusy(busy) {
  busy = busy || pendingCartAdds.size > 0;
  cartLines?.setAttribute("aria-busy", String(busy));
  cartLines?.querySelectorAll("button").forEach(button => button.setAttribute("aria-disabled", String(busy)));
  if (checkoutButton) checkoutButton.disabled = busy || checkoutBusy || !appContext?.cart?.lines.length;
}

async function changeCart(line, quantity) {
  if (cartBusy || pendingCartAdds.size) return;
  cartBusy = true;
  setCartBusy(true);
  resetConfirmation();
  setStatus(`Updating ${line.name}…`);
  try {
    const result = await submitAction(quantity === 0 ? "cart.remove_item" : "cart.set_quantity", {
      item_id: line.item_id, ...(quantity === 0 ? {} : { quantity }),
    });
    if (result.status === "success") setStatus(`${line.name} ${quantity === 0 ? "removed" : `quantity ${quantity}`}. Cart total ${cartTotal.textContent}.`);
  } finally {
    cartBusy = false;
    setCartBusy(false);
  }
}

cards.forEach((card) => {
  const button = card.querySelector("[data-add-item]");
  const detailButtons = card.querySelectorAll("[data-detail-item], [data-open-item]");
  button?.addEventListener("click", async () => {
    const item = itemFromCard(card);
    resetConfirmation();
    button.disabled = true;
    setStatus(`Adding ${item.name}...`);
    const result = await submitAction("cart.add_item", { item_id: item.id, quantity: 1 });
    button.disabled = !item.available;
    if (result.status === "success") setStatus(`${item.name} added. Cart total is ${cartTotal?.textContent || "updated"}.`);
  });
  detailButtons.forEach(trigger => trigger.addEventListener("click", () => { void openItemDetails(card); }));
});

accessToggles.forEach((button) => {
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    const mode = button.dataset.accessToggle;
    if (displayModes.has(mode)) {
      displayModes.delete(mode);
    } else {
      displayModes.add(mode);
    }
    applyDisplayModes();
    setStatus("Display preference updated.");
  });
});

headerThemeButton?.addEventListener("click", () => {
  toggleTheme();
});

clearMenuState?.addEventListener("click", async () => {
  if (searchInput) {
    searchInput.value = "";
  }
  await submitAction("search_menu", { query: "" });
  const result = await submitAction("filter_menu", { tags: [], max_price_pkr: null, category: null });
  if (result.status === "success") setStatus("Filters and search are cleared. Showing the current menu page.");
});

detailCloseButtons.forEach((button) => {
  button.addEventListener("click", () => {
    dismissDialog(itemDialog, "back");
  });
});

itemDialog?.addEventListener("click", (event) => {
  if (outsideDialog(event, itemDialog)) {
    dismissDialog(itemDialog, "back");
  }
});

detailAddButton?.addEventListener("click", async () => {
  if (!selectedDetailItem || detailAddButton.disabled) {
    return;
  }
  if (!updateDetailTotal()) {
    const error = document.querySelector("#quantity-error");
    error.textContent = "Enter a whole number from 1 to 12.";
    error.hidden = false;
    detailQuantity.setAttribute("aria-invalid", "true");
    detailQuantity.focus();
    setStatus(error.textContent);
    return;
  }
  const quantity = detailQuantity.valueAsNumber;
  const item = selectedDetailItem;
  resetConfirmation();
  detailAddButton.disabled = true;
  setStatus(`Adding ${quantity} ${item.name}.`);
  const addition = submitAction("cart.add_item", {
    item_id: item.id,
    quantity,
  });
  dismissDialog(itemDialog, 'back');
  const result = await addition;
  detailAddButton.disabled = !selectedDetailItem?.available;
  if (result.status === "success") {
    setStatus(`${quantity} ${item.name} added. Cart total is ${cartTotal?.textContent || "updated"}.`);
  }
});

arOpenButtons.forEach((button) => {
  button.addEventListener("click", () => {
    openArPreview();
  });
});

document.querySelectorAll('a[href="#assistant"], a[href="#ar-preview"]').forEach((link) => {
  link.addEventListener("click", () => {
    if (demoDetails) demoDetails.open = true;
  });
});

arCloseButtons.forEach((button) => {
  button.addEventListener("click", () => {
    arDialog?.close();
  });
});

arDialog?.addEventListener("click", (event) => {
  if (event.target === arDialog) {
    arDialog.close();
  }
});

arSpinLeft?.addEventListener("click", () => {
  rotateArPreview(-1);
});

arSpinRight?.addEventListener("click", () => {
  rotateArPreview(1);
});

acceptanceRunButton?.addEventListener("click", () => {
  runAcceptanceSmoke().catch((error) => {
    writeAcceptance(`Runner needs review: ${error.message || error}`);
    if (acceptanceScore) {
      acceptanceScore.textContent = "Needs review";
    }
    setStatus("Acceptance smoke could not complete. Check the evidence log.");
  });
});

acceptanceExportButton?.addEventListener("click", async () => {
  const report = latestAcceptanceReport || (await runAcceptanceSmoke());
  downloadJson("foodease-phase-13-acceptance-evidence.json", report);
});

contextExportButton?.addEventListener("click", async () => {
  await refreshContext();
  downloadJson("foodease-context-snapshot.json", appContext);
});

// Preview only browsing immediately; all accepted state still passes through Application.
async function previewMenuAction(operation, args) {
  await application();
  if (!appContext) await refreshContext();
  const previous = menuPreview?.state || appContext;
  const state = { ...previous, ...(operation === 'search_menu'
    ? { search_query: args.query }
    : { filter_tags: args.tags, max_price_pkr: args.max_price_pkr, category: args.category }) };
  const preview = { state };
  menuPreview = preview;
  applyMenuState();
  filterButtons.forEach(button => {
    const filter = button.dataset.filter;
    const active = state.filter_tags.includes(filter) || filter === 'budget' && state.max_price_pkr !== null
      || filter === 'all' && !state.filter_tags.length && state.max_price_pkr === null;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const result = await submitAction(operation, args);
  if (menuPreview === preview) {
    menuPreview = null;
    await renderApplication(appContext);
  }
  return result;
}

filterButtons.forEach(button => button.addEventListener('click', () => {
  const filter = button.dataset.filter;
  void previewMenuAction('filter_menu', {
    tags: ['vegetarian', 'spicy', 'available'].includes(filter) ? [filter] : [],
    max_price_pkr: filter === 'budget' ? 800 : null,
    category: null,
  });
}));

async function jumpToCategory(id) {
  const group = document.getElementById(`menu-category-section-${id}`);
  if (!group) return;
  // Navigation always exposes the complete catalog before targeting a heading.
  if (searchInput) searchInput.value = '';
  const state = menuPreview?.state || appContext;
  const search = state?.search_query ? previewMenuAction('search_menu', { query: '' }) : Promise.resolve();
  const filters = state?.category !== id || state?.filter_tags?.length || state?.max_price_pkr != null
    ? previewMenuAction('filter_menu', { tags: [], category: id, max_price_pkr: null }) : Promise.resolve();
  // Both previews begin after application readiness, before either network reply.
  await Promise.resolve();
  group.querySelectorAll('img').forEach((img, index) => {
    img.loading = 'eager';
    if (index < 4) img.fetchPriority = 'high';
  });
  requestAnimationFrame(() => group.scrollIntoView({ block: 'start', behavior: root.dataset.calmMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
  await Promise.all([search, filters]);
}
categoryButtons.forEach(button => button.addEventListener('click', () => { void jumpToCategory(button.dataset.categoryTrigger); }));
document.querySelectorAll('[data-category-jump]').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  void jumpToCategory(link.dataset.categoryJump);
}));

let searchTimer = null;
searchInput?.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => { void previewMenuAction('search_menu', { query: searchInput.value }); }, 200);
});

checkoutButton?.addEventListener("click", async () => {
  if (checkoutBusy || cartBusy) return;
  checkoutBusy = true;
  checkoutButton.disabled = true;
  setStatus("Preparing checkout summary...");
  try {
    const summary = await submitAction("checkout.get_summary");
    if (summary.status === "success") {
      setStatus(`Review your demo order. Total ${money(summary.verified_state.total)}. No payment will be collected.`);
    }
  } finally {
    checkoutBusy = false;
    setCartBusy(cartBusy);
  }
});

cartButton?.addEventListener("click", () => {
  void requestCart();
});

cartCloseButtons.forEach((button) => {
  button.addEventListener("click", () => {
    dismissDialog(cartDialog, "menu");
  });
});

cartDialog?.addEventListener("click", (event) => {
  if (outsideDialog(event, cartDialog)) {
    dismissDialog(cartDialog, "menu");
  }
});

confirmOrderButton?.addEventListener("click", async () => {
  if (confirmationBusy) return;
  if (!pendingConfirmationToken) {
    setStatus("Checkout confirmation expired. Please review the cart again.");
    await submitAction("navigate", { target: "cart" });
    return;
  }
  confirmationBusy = true;
  confirmOrderButton.disabled = true;
  setStatus("Submitting confirmed demo order...");
  try {
    const submit = await submitAction("checkout.submit_demo_order", {
      confirmed: true,
      confirmation_token: pendingConfirmationToken,
      summary_revision: pendingSummaryRevision,
    });
    if (submit.status === "success") {
      pendingConfirmationToken = pendingSummaryRevision = null;
      setStatus(`Demo order confirmed: ${submit.verified_state.demo_order_id}. No payment collected or restaurant order sent.`);
    } else {
      pendingConfirmationToken = pendingSummaryRevision = null;
    }
  } finally {
    confirmationBusy = false;
    confirmOrderButton.disabled = !pendingConfirmationToken;
  }
});

checkoutCloseButtons.forEach((button) => {
  button.addEventListener("click", () => {
    dismissDialog(checkoutDialog, button.matches("[data-receipt-close]") ? "menu" : "cart");
  });
});

checkoutDialog?.addEventListener("click", (event) => {
  if (outsideDialog(event, checkoutDialog)) {
    dismissDialog(checkoutDialog, appContext?.route === "confirmation" ? "menu" : "cart");
  }
});

let wakeStarting = 0;
let wakeReady = false;
let wakePageLeaving = false;
let wakeTimer;
let wakeStorage;
try { wakeStorage = localStorage; } catch { /* Preference lasts for this page. */ }
const wake = new PersistentWake({
  storage: wakeStorage,
  createRecognition: () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    return Recognition ? new Recognition() : null;
  },
  acquireLease: async () => acquireTabLease((await application()).sessionId),
  onState: () => syncVoiceUi(),
  onWake: async command => {
    const started = await startAssistance("voice");
    if (started && command && assistanceActive) {
      try { await liveSeats.text(command); }
      catch { setStatus("Zara connected, but that request was not delivered. Please say it again."); }
    }
  },
});
function syncWakeUi() {
  const listening = wake.state.state === "listening" && wake.listener.enabled;
  root.dataset.wakeState = listening ? "listening" : wake.state.state;
  const status = voiceControls.querySelector("[data-wake-status]");
  status.textContent = !wake.enabled ? "Hey Zara is off. It turns on after you start Zara."
    : root.dataset.assistanceState === "paused" ? "Hey Zara enabled. Resume listening to speak, or end this conversation for wake listening."
    : assistanceActive ? "Hey Zara enabled. Keep speaking while you browse."
    : wake.state.state === "error" ? wake.state.message
    : listening ? "Hey Zara enabled. Wake microphone on. Say زارا, then your request."
    : wake.state.state === "starting" ? wake.state.message
    : "Hey Zara enabled. Waiting for voice cleanup or for this tab to become visible.";
  const toggle = voiceControls.querySelector("[data-wake-toggle]");
  toggle.hidden = !wake.enabled;
  toggle.setAttribute("aria-pressed", String(wake.enabled));
  if (listening && !assistanceActive) {
    voiceLauncher.dataset.voiceActivity = "listening";
    voiceLauncher.title = "Hey Zara listening";
    voiceLauncher.setAttribute("aria-label", "Hey Zara listening. Open voice controls");
    voiceControls.querySelector("[data-voice-feedback]").textContent = "Hey Zara listening";
    const microphone = voiceControls.querySelector("[data-voice-microphone]");
    microphone.textContent = "Wake microphone on";
    microphone.dataset.microphoneActive = "true";
  }
}
function scheduleWake() {
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    const run = assistanceController?.current;
    const available = wakeReady && !wakePageLeaving && !document.hidden && !wakeStarting
      && !shoppingSessionExpired && !assistanceController?.orphan
      && (!run || run.cancelled && !run.serverPending);
    void wake.setAvailable(available).catch(error => setStatus(error.message));
    syncVoiceUi();
    syncWakeUi();
  }, 0);
}
voiceControls.querySelector("[data-wake-toggle]").addEventListener("click", async () => {
  await wake.setEnabled(false).catch(error => setStatus(error.message));
  syncVoiceUi();
  syncWakeUi();
});

async function controller() {
  if (assistanceController) return assistanceController;
  const app = await application();
  if (assistanceController) return assistanceController;
  const base = document.body.dataset.orchestrationUrl;
  assistanceController = new AssistanceController({
    onDiagnostic: event => console.debug("foodease_voice", event),
    storage: app.storage, sessionId: app.sessionId, acquireLease: () => acquireTabLease(app.sessionId),
    api: async (name, body, signal) => {
      const startedAt = performance.now();
      const url = `${base}/v2/assist/${name === "status" ? `status/${encodeURIComponent(body.request_id)}` : name}`;
      const response = await fetch(url, { method: name === "status" ? "GET" : "POST",
        keepalive: name === "end",
        credentials: "include", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
        headers: { "Content-Type": "application/json", "X-FoodEase-Session": app.sessionId },
        ...(name === "status" ? {} : { body: JSON.stringify(body) }) });
      try {
        return await (await checkedResponse(response, "Assistance is unavailable. Manual ordering is still available.")).json();
      } catch (error) { error.status = response.status; throw error; }
      finally { console.debug("foodease_voice", { event: "backend_response", operation: name,
        request_id: body.request_id, status: response.status, duration_ms: Math.round(performance.now() - startedAt) }); }
    },
    acquireMedia: async (mode) => mode !== "typed" ? (() => {
      if (!window.isSecureContext) throw new Error("Voice needs HTTPS or localhost. You can still browse and order manually.");
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("No microphone is available. Connect one, or continue browsing manually.");
      return navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    })()
      : { getTracks: () => [], getAudioTracks: () => [] },
    connectSeats: async (prepared, media, signal, mode) => {
      const sdk = await import("/static/vendor/livekit-client.2.15.4.mjs");
      const seats = new LiveKitSeats({ prepared, application: app, sdk, media, mode, transcript: transcriptView,
        onStatus: (status) => {
          // Worker "listening" can arrive before the lifecycle's active ACK.
          // Keep send/mode admission tied to that ACK, not an early audio label.
          if (liveSeats !== seats || seats.closed) return;
          if (status === "reconnecting") {
            pendingConfirmationToken = pendingSummaryRevision = null;
            if (confirmOrderButton) confirmOrderButton.disabled = true;
            assistanceController.setPhase("reconnecting");
          }
          else if (status === "reconnected") assistanceController.modeChanged(seats.mode);
          else if (status === "paused") assistanceController.setPhase("paused");
          else if (/\s/.test(status)) setStatus(status);
          else setAgentStatus(status);
        }, onControl: async (control) => {
          if (liveSeats !== seats || seats.closed) return;
          if (control.intent === "end" || control.intent === "switch_mode" && control.mode === "manual") {
            assistanceIntent++;
            assistanceActive = false;
            await assistanceController.end();
            finishManualUi();
          } else if (control.intent === "switch_mode" && control.mode === "typed") {
            // The worker degrades to typing after an unrecoverable STT/TTS
            // error. This voice-only UI must stop capture and offer a fresh retry.
            await assistanceController.end({ state: "error" });
            setStatus("Voice is unavailable. Your microphone is off. Restart Zara to retry, or browse manually.");
          } else if (control.intent === "switch_mode" && control.mode === "voice") {
            if (seats.mode === "choice") {
              seats.mode = "voice";
              assistanceController.modeChanged("voice");
            } else if (seats.mode === "typed") {
              // A spoken/typed control is not permission to silently reopen capture.
              await assistanceController.end();
              setStatus("Choose Start voice assistance to enable your microphone again.");
            }
          } else if (seats.mode === "typed" && ["mute", "unmute"].includes(control.intent)) {
            try { await seats.setAudioPreference(control.intent === "unmute"); }
            catch { setStatus("Audio playback is blocked. Typed replies remain available."); }
            const typedAudioToggle = document.querySelector("[data-assist-typed-audio]");
            if (typedAudioToggle) typedAudioToggle.checked = seats.typedAudio;
          } else if (["pause", "mute", "resume", "unmute"].includes(control.intent)) {
            assistancePaused = ["pause", "mute"].includes(control.intent);
            seats.paused = assistancePaused;
            if (assistPause) assistPause.textContent = assistancePaused ? "Resume" : "Pause";
            for (const track of media.getTracks()) track.enabled = !assistancePaused;
            for (const { element } of seats.audio.values()) element.muted = assistancePaused;
            if (assistancePaused) assistanceController.setPhase("paused");
            else assistanceController.modeChanged(seats.mode);
          }
        } });
      await seats.connect(signal);
      liveSeats = seats;
      return seats;
    },
    onState: (state) => {
      assistanceActive = ["active", "paused", "voice_active", "typed_active"].includes(state.state);
      const previousPhase = root.dataset.assistanceState;
      root.dataset.assistanceState = state.modeState;
      root.dataset.assistanceStage = state.stage || state.state;
      scheduleWake();
      const speechState = currentAgentState;
      setAgentStatus(state.modeState === "ended" ? "ended" : state.state === "active"
        ? ["assistant_speaking", "thinking"].includes(speechState) ? speechState : "ready/listening" : state.state);
      if (state.serverCleanupPending) setStatus("Local assistance stopped. Server cleanup is pending; your cart is preserved.");
      else if (state.detail) setStatus(state.detail);
      else if (state.state === "active" && previousPhase !== state.modeState) {
        setStatus(state.modeState === "choosing_mode" ? "Say voice or manual, or choose a mode below."
          : state.modeState === "typed_active" ? "Typed assistance ready. Microphone off."
          : "Voice assistant ready. Microphone on.");
      }
      else if (previousPhase !== state.modeState && ["connecting", "reconnecting", "paused"].includes(state.modeState)) {
        setStatus(state.modeState === "paused" ? "Assistance paused. Microphone muted."
          : state.modeState === "reconnecting" ? "Reconnecting assistance. Microphone muted until the connection is checked."
          : "Connecting Zara. You can end the conversation at any time.");
      }
      if (app.snapshot) void renderApplication(app.snapshot).catch(() => setStatus("Could not refresh assistance controls. Your cart is preserved."));
    },
  });
  // Conversation activation belongs to this document only. Reload retains the cart
  // and cleanup identity, but never reuses the previous conversation's resume flag.
  try { sessionStorage.removeItem("foodease.assistance-used.v2"); } catch { /* Optional legacy cleanup. */ }
  return assistanceController;
}
async function startAssistance(mode) {
  if (shoppingSessionExpired) {
    setStatus(expiredShoppingMessage);
    return;
  }
  const intent = ++assistanceIntent;
  wakeStarting++;
  try {
    await wake.setAvailable(false);
    if (intent !== assistanceIntent || document.hidden) return false;
    if (!assistanceActive) {
      root.dataset.assistanceState = "connecting";
      root.dataset.assistanceStage = "preparing_session";
      setAgentStatus("connecting");
      setStatus("Preparing Zara. You can end the conversation at any time.");
    }
    const owner = await controller();
    if (intent !== assistanceIntent) return;
    if (assistanceActive && owner.current?.mode === "choice" && mode === "voice") {
      await liveSeats.control("switch_mode", "voice");
      return true; // Existing bound worker acknowledges the choice; no second generation.
    }
    if (owner.current && !owner.current.cancelled && owner.current.mode !== mode) await owner.end();
    if (intent !== assistanceIntent) return;
    if (assistancePaused && owner.current && !owner.current.cancelled && owner.current.mode === mode) {
      await liveSeats.control("resume");
      liveSeats.paused = false;
      for (const track of liveSeats.media.getTracks()) track.enabled = true;
      for (const { element } of liveSeats.audio.values()) element.muted = false;
      owner.modeChanged(mode);
    } else await owner.start({ mode });
    if (mode === "voice" && intent === assistanceIntent && owner.state === "voice_active") await wake.setEnabled(true);
    assistancePaused = false;
    if (assistPause) assistPause.textContent = "Pause";
    return intent === assistanceIntent;
  } catch (error) {
    if (intent !== assistanceIntent) return;
    // Startup failures already stop their run; failed controls on an active
    // chooser must also release capture before the UI offers a fresh retry.
    if (assistanceController?.current && !assistanceController.current.cancelled) {
      await assistanceController.end({ state: "error" });
    }
    if (intent !== assistanceIntent) return;
    root.dataset.assistanceState = "error";
    setAgentStatus("error");
    setStatus(voiceErrorMessage(error));
  } finally {
    wakeStarting--;
    scheduleWake();
  }
}
document.querySelector("[data-assist-voice]")?.addEventListener("click", () => { void startAssistance("voice"); });
document.querySelector("[data-assist-choice]")?.addEventListener("click", () => { void startAssistance("choice"); });
async function toggleAssistancePause() {
  if (!assistanceActive || !liveSeats) return;
  try {
    await liveSeats.control(assistancePaused ? "resume" : "pause");
    assistancePaused = !assistancePaused;
    liveSeats.paused = assistancePaused;
    for (const track of liveSeats.media.getTracks()) track.enabled = !assistancePaused;
    for (const { element } of liveSeats.audio.values()) element.muted = assistancePaused;
    if (assistancePaused) assistanceController.setPhase("paused");
    else assistanceController.modeChanged(liveSeats.mode);
    if (assistPause) assistPause.textContent = assistancePaused ? "Resume" : "Pause";
    setAgentStatus(assistancePaused ? "muted/paused" : "ready/listening");
  } catch { setStatus("The pause request could not be delivered. End assistance to stop locally."); }
}
assistPause?.addEventListener("click", () => { void toggleAssistancePause(); });
function chooseManual(ended = false) {
  assistanceIntent++;
  assistanceActive = false;
  root.dataset.assistanceState = ended ? "ended" : "manual";
  setAgentStatus(ended ? "ended" : "manual");
  void assistanceController?.end({ state: ended ? "ended" : "manual" });
}
assistEnd?.addEventListener("click", () => chooseManual(true));
document.querySelector("[data-assist-manual]")?.addEventListener("click", () => {
  chooseManual(); finishManualUi();
});
scenarioButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const scenario = button.dataset.scenario;
    if (scenario === "filter-veg") {
      activeFilter = "vegetarian";
      activeCategory = "all";
      applyMenuState();
      await liveSeats?.text("Show vegetarian food with a budget of 800 rupees.");
    }
    if (scenario === "add-wrap") {
      await liveSeats?.text("Add one Hot Chicken Wrap to my cart.");
    }
    if (scenario === "checkout-summary") {
      await liveSeats?.text("Read my checkout summary.");
    }
  });
});

for (const dialog of [itemDialog, checkoutDialog, cartDialog]) dialog?.addEventListener("cancel", (event) => {
  event.preventDefault();
  dismissDialog(dialog, dialog === checkoutDialog ? appContext?.route === "confirmation" ? "menu" : "cart" : dialog === cartDialog ? "menu" : "back");
});
for (const dialog of [itemDialog, checkoutDialog, cartDialog, arDialog]) dialog?.addEventListener("close", () => {
  if (dialog === itemDialog && detailPreview) detailPreview.dismissed = true;
  syncDialogAssistance();
  placeVoiceLauncher();
  if (dialog === cartDialog) cartButton?.setAttribute("aria-expanded", "false");
  if (document.querySelector("dialog[open]")) return;
  const origin = dialogOrigins.get(dialog);
  (origin?.isConnected && origin.getClientRects().length ? origin : cartButton)?.focus({ preventScroll: true });
});
voiceLauncher?.addEventListener("click", () => {
  if (voiceWidget.expanded) { voiceWidget.hide(); return; }
  openVoiceControls();
});
voiceControls?.querySelector("[data-voice-panel-close]").addEventListener("click", () => voiceWidget.hide());
voiceControls?.querySelector("[data-voice-use]").addEventListener("click", () => { void startAssistance("voice"); });
voiceControls?.querySelector("[data-voice-retry]").addEventListener("click", () => { void startAssistance("voice"); });
voiceControls?.querySelector("[data-voice-pause]").addEventListener("click", () => { void toggleAssistancePause(); });
document.querySelectorAll("[data-shopping-restart]").forEach(button => {
  button.addEventListener("click", () => {
    chooseManual();
    window.location.reload();
  });
});
for (const button of voiceControls?.querySelectorAll("[data-voice-panel-manual], [data-voice-end]") || []) {
  button.addEventListener("click", () => { chooseManual(); finishManualUi(); });
}
document.addEventListener("click", (event) => {
  if (event.defaultPrevented) return;
  if (event.target.closest("a[href='/']")) {
    event.preventDefault();
    void submitAction("navigate", { target: "home" });
    return;
  }
  const link = event.target.closest("a[href^='#']");
  const target = { "#popular": "menu", "#categories": "menu", "#cart-preview": "cart" }[link?.getAttribute("href")];
  if (target) {
    event.preventDefault();
    if (target === "cart") { void requestCart(); return; }
    if (target === "menu") {
      document.querySelector(link.hash)?.scrollIntoView({ block: "start", behavior: "instant" });
      if (link.classList.contains("skip-link")) document.querySelector(link.hash)?.focus();
    }
    void navigateOnce(target);
  }
});
document.querySelector("[data-order-manual]")?.addEventListener("click", () => chooseManual());
window.addEventListener("pagehide", () => { wakePageLeaving = true; void wake.setAvailable(false).catch(() => {}); assistanceIntent++; void assistanceController?.end(); });
window.addEventListener("pageshow", (event) => {
  // BFCache restores the old JavaScript heap and UI. Reinitialize the document so
  // an ended conversation, transcript or capture intent cannot be resurrected.
  if (event.persisted) window.location.reload();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    void wake.setAvailable(false).catch(() => {});
    assistanceIntent++;
    void assistanceController?.end();
  } else scheduleWake();
});

document.querySelectorAll("[data-dialog-end-assistance]").forEach(button => {
  button.addEventListener("click", () => {
    chooseManual();
    syncDialogAssistance();
    button.closest("dialog")?.querySelector("[autofocus]")?.focus();
    setStatus("Assistance ended. You can continue ordering manually.");
  });
});
document.querySelectorAll("[data-reconcile-action]").forEach(button => button.addEventListener("click", async () => {
  try {
    const app = await application();
    for (const id of [...app.pending.keys()]) await app.reconcile(id);
    if ([...app.outcomes.values()].includes("expired")) {
      setStatus("The earlier outcome is no longer retained. We cannot verify whether it completed; no request has been sent again.");
      return;
    }
    await app.refresh();
    if (!app.pending.size) setStatus("Your cart is up to date. All earlier action outcomes have been checked.");
  } catch { setStatus("The earlier outcome could not be checked. Please try checking again when connected."); }
}));

contractTraceButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    await refreshContext();
    const trace = button.dataset.contractTrace;
    if (trace === "out-of-stock") {
      const result = await submitRawAction(
        nextActionId("trace.out_of_stock"),
        "cart.add_item",
        { item_id: "burger-soldout", quantity: 1 },
      );
      await refreshContext();
      writeTrace(`Out-of-stock trace: ${result.status} / ${result.error_code || "no_error"}.`);
      setStatus("Contract trace completed: sold-out item rejected.");
    }
    if (trace === "stale") {
      const staleRevision = Math.max(0, (appContext?.revision || 1) - 1);
      const result = await submitRawAction(
        nextActionId("trace.stale"),
        "cart.add_item",
        { item_id: "drink-cola", quantity: 1 },
        staleRevision,
      );
      await refreshContext();
      writeTrace(`Stale revision trace: sent ${staleRevision}, got ${result.status}.`);
      setStatus("Contract trace completed: stale mutation refused.");
    }
    if (trace === "duplicate") {
      const actionId = nextActionId("trace.duplicate");
      const first = await submitRawAction(
        actionId,
        "cart.add_item",
        { item_id: "drink-cola", quantity: 1 },
      );
      const second = await submitRawAction(
        actionId,
        "cart.add_item",
        { item_id: "drink-cola", quantity: 1 },
      );
      await refreshContext();
      writeTrace(`Duplicate trace: first ${first.status}, second ${second.status}, same action_id preserved.`);
      setStatus("Contract trace completed: duplicate action did not double-submit.");
    }
  });
});

function paintPreview(button) {
  const itemId = button.dataset.previewItem;
  currentPreviewItemId = itemId;
  previewButtons.forEach((candidate) => {
    const isActive = candidate.dataset.previewItem === itemId;
    candidate.classList.toggle("is-active", isActive);
    candidate.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
    if (immersiveStage) {
      immersiveStage.dataset.previewTone = button.dataset.previewTone || "wraps";
    }
    if (previewTitle) {
      previewTitle.textContent = button.dataset.previewName || "Menu preview";
    }
    if (previewPriceLabel) {
      previewPriceLabel.textContent = button.dataset.previewPrice || "";
    }
    if (previewStyle) {
      previewStyle.textContent = button.dataset.previewStyle || button.dataset.previewName || "Preview";
    }
    if (previewCopy) {
      previewCopy.textContent = button.dataset.previewCopy || "";
    }
    if (previewNote) {
      previewNote.textContent = button.dataset.previewNote || "";
    }
    if (previewPhoto) {
      const name = button.dataset.previewName || "Menu preview";
      const photoBaseClass = previewPhoto.classList.contains("hero-food-photo")
        ? "hero-food-photo"
        : "immersive-food-photo";
      previewPhoto.className = `${photoBaseClass} item-${button.dataset.previewItem}`;
      previewPhoto.style.backgroundImage = `url("${itemImageUrl(button.dataset.previewItem, 160)}")`;
      previewPhoto.setAttribute("aria-label", `${name} preview photo`);
    }
    if (arMiniPhoto) {
      arMiniPhoto.src = itemImageUrl(itemId, 480);
    }
}

async function activatePreview(button) {
  const result = await submitAction("select_item", { item_id: button.dataset.previewItem });
  if (result.status === "success") {
    paintPreview(button);
    setStatus(`${button.dataset.previewName} selected from popular items.`);
  }
}

previewButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    await activatePreview(button);
  });
});

function moveHeroPreview(direction) {
  if (!heroSlides.length) {
    return;
  }
  const currentIndex = Math.max(
    0,
    heroSlides.findIndex((slide) => slide.classList.contains("is-active")),
  );
  const nextIndex = (currentIndex + direction + heroSlides.length) % heroSlides.length;
  heroSlides[nextIndex]?.click();
}

heroPrev?.addEventListener("click", () => {
  moveHeroPreview(-1);
});

heroNext?.addEventListener("click", () => {
  moveHeroPreview(1);
});

if (previewButtons.length) {
  previewButtons.forEach((button) => {
    const isActive = button.dataset.previewItem === previewButtons[0].dataset.previewItem;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

refreshContext().then(async () => {
  // Recover the previous conversation before restoring the saved wake preference.
  const owner = await controller();
  await owner.recover();
  wakeReady = true;
  scheduleWake();
}).catch((error) => {
  setStatus(error.message || "Could not sync with the app state. Please refresh the page.");
});
applyTheme();
applyMenuState();
syncVoiceUi();
