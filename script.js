const header = document.querySelector(".site-header");
const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".main-nav");
const loader = document.querySelector(".page-loader");
const form = document.querySelector("#contact-form");
const appointmentForm = document.querySelector("#appointment-form");
const chatPanel = document.querySelector("#chat-panel");
const chatLauncher = document.querySelector(".chat-launcher");
const chatForm = document.querySelector("#chat-form");
const scrollProgress = document.querySelector(".scroll-progress span");
const clientAuthDialog = document.querySelector("#client-auth-dialog");
const clientLoginForm = document.querySelector("#client-login-form");
const navClientAccount = document.querySelector("#nav-client-account");
const clientRegisterFields = document.querySelector("#client-register-fields");
const clientAuthModeToggle = document.querySelector("#client-auth-mode-toggle");
const authSuccessToast = document.querySelector("#auth-success-toast");
let authSuccessTimer;
let clientAuthMode = "login";
let activeClientUserId = null;
const CONTACT_EMAIL = "hello@roba-realestate.com";
const backendConfig = window.ROBA_CONFIG ?? {};
const supabaseUrl = (backendConfig.supabaseUrl ?? "").replace(/\/$/, "");
const publishableKey = backendConfig.publishableKey ?? "";

const supabaseClient = supabaseUrl && publishableKey && window.supabase?.createClient
    ? window.supabase.createClient(supabaseUrl, publishableKey, {
        auth: {
            storage: window.localStorage,
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    })
    : null;

// =========================================
// 1. شاشة اللوجو والترحيب (Splash & Gate)
// =========================================
function initSplashAndGate() {
    const splash = document.getElementById("splash-screen");
    const gate = document.getElementById("welcome-gate");
    const isLogged = localStorage.getItem("roba_logged_in") === "true";
    const gatePassed = sessionStorage.getItem("roba_gate_passed") === "true";
    const delay = (isLogged || gatePassed) ? 300 : 1800;

    setTimeout(() => {
        if (splash) splash.classList.add("hidden");
        if (!isLogged && !gatePassed && gate) {
            gate.classList.remove("hidden");
        }
    }, delay);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSplashAndGate);
} else {
    initSplashAndGate();
}

// أزرار البوابة
document.getElementById("gate-show-login-btn")?.addEventListener("click", () => {
    document.getElementById("gate-welcome-view")?.classList.remove("active");
    document.getElementById("gate-login-view")?.classList.add("active");
    requestAnimationFrame(renderVisibleTurnstiles);
});

document.getElementById("gate-back-btn")?.addEventListener("click", () => {
    document.getElementById("gate-login-view")?.classList.remove("active");
    document.getElementById("gate-welcome-view")?.classList.add("active");
});

document.getElementById("gate-browse-btn")?.addEventListener("click", () => {
    const gate = document.getElementById("welcome-gate");
    if (gate) gate.classList.add("hidden");
    sessionStorage.setItem("roba_gate_passed", "true");
});

function authErrorMessage(error) {
    const msg = error?.message || "";
    if (msg.includes("Invalid login credentials")) return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    if (msg.includes("Email not confirmed")) return "يرجى تأكيد بريدك الإلكتروني أولاً.";
    if (msg.includes("User already registered")) return "هذا البريد الإلكتروني مسجل بالفعل.";
    if (msg.includes("Password should be at least")) return "كلمة المرور يجب أن تكون 8 أحرف على الأقل.";
    if (msg.includes("For security purposes")) return "تم إرسال محاولات كثيرة، انتظر دقيقة ثم حاول مجدداً.";
    return msg || "حدث خطأ غير متوقع، حاول مرة أخرى.";
}

// تسجيل الدخول من البوابة
document.getElementById("gate-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const formEl = e.target;
    const btn = document.getElementById("gate-submit-btn");
    const status = document.getElementById("gate-login-status");
    const email = document.getElementById("gate-email").value.trim();
    const password = document.getElementById("gate-password").value;
    const captchaToken = captchaFor(formEl);

    if (!captchaToken) {
        status.textContent = "أكمل خطوة التحقق الأمني أولاً.";
        status.style.color = "red";
        return;
    }

    btn.disabled = true;
    btn.textContent = "جارٍ الدخول...";
    status.textContent = "";
    sessionStorage.setItem("login_source", "gate");

    try {
        if (!supabaseClient) throw new Error("اتصال قاعدة البيانات غير متاح.");
        const { error } = await supabaseClient.auth.signInWithPassword({
            email,
            password,
            options: { captchaToken }
        });
        if (error) throw error;
    } catch (error) {
        sessionStorage.removeItem("login_source");
        status.textContent = authErrorMessage(error);
        status.style.color = "red";
        btn.disabled = false;
        btn.innerHTML = 'دخول <span>←</span>';
    } finally {
        resetCaptcha(formEl);
    }
});

document.getElementById("gate-forgot-password-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("welcome-gate")?.classList.add("hidden");
    sessionStorage.setItem("roba_gate_passed", "true");
    openAuthDialog();
});

document.getElementById("gate-register-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("welcome-gate")?.classList.add("hidden");
    sessionStorage.setItem("roba_gate_passed", "true");
    openAuthDialog();
    setClientAuthMode("register");
});

// =========================================
// 2. مراقبة تسجيل الدخول (Success Messages & Admin)
// =========================================
async function updateAdminButton(user) {
    const adminBtn = document.getElementById("nav-admin-btn");
    if (!adminBtn) return false;
    if (!user || !supabaseClient) {
        adminBtn.style.display = "none";
        return false;
    }
    try {
        const { data, error } = await supabaseClient
            .from("client_profiles")
            .select("role")
            .eq("id", user.id)
            .single();
        const isAdmin = !error && data?.role === "admin";
        adminBtn.style.display = isAdmin ? "inline-block" : "none";
        return isAdmin;
    } catch {
        adminBtn.style.display = "none";
        return false;
    }
}

if (supabaseClient) {
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY" || window.location.hash.includes("type=recovery")) {
            window.location.replace(`reset-password.html${window.location.search}${window.location.hash}`);
            return;
        }

        if (["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
            setTimeout(() => setClientSession(session), 0);
        }

        if (event === "SIGNED_IN" && session?.user) {
            localStorage.setItem("roba_logged_in", "true");

            setTimeout(async () => {
                const userName = session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "عميلنا العزيز";
                const greeting = `أهلاً بك يا ${userName}`;
                const loginSource = sessionStorage.getItem("login_source");
                const gate = document.getElementById("welcome-gate");
                const gateBtn = document.getElementById("gate-submit-btn");
                const inSiteDialog = document.getElementById("in-site-success-dialog");
                const adminChoiceDialog = document.getElementById("admin-choice-dialog");

                if (gateBtn) {
                    gateBtn.disabled = false;
                    gateBtn.innerHTML = 'دخول <span>←</span>';
                }

                const isAdmin = await updateAdminButton(session.user);

                if (isAdmin && loginSource && adminChoiceDialog) {
                    if (gate) gate.classList.add("hidden");
                    if (clientAuthDialog?.open) clientAuthDialog.close();
                    const adminNameEl = document.getElementById("admin-choice-name");
                    if (adminNameEl) adminNameEl.textContent = userName;
                    if (!adminChoiceDialog.open) adminChoiceDialog.showModal();
                    sessionStorage.setItem("roba_gate_passed", "true");
                    sessionStorage.removeItem("login_source");
                    return;
                }

                if (loginSource === "gate" && gate) {
                    const gateSuccessName = document.getElementById("gate-success-name");
                    if (gateSuccessName) gateSuccessName.textContent = greeting;
                    document.getElementById("gate-login-view")?.classList.remove("active");
                    document.getElementById("gate-success-view")?.classList.add("active");
                    setTimeout(() => {
                        gate.classList.add("hidden");
                        sessionStorage.removeItem("login_source");
                        sessionStorage.setItem("roba_gate_passed", "true");
                    }, 2000);
                } else if (loginSource === "site" && inSiteDialog) {
                    if (clientAuthDialog?.open) clientAuthDialog.close();
                    const inSiteName = document.getElementById("in-site-success-name");
                    if (inSiteName) inSiteName.textContent = `${greeting} في رُبى`;
                    if (!inSiteDialog.open) inSiteDialog.showModal();
                    sessionStorage.removeItem("login_source");
                    setTimeout(() => {
                        if (inSiteDialog.open) inSiteDialog.close();
                    }, 2000);
                }
            }, 0);
        }

        if (event === "SIGNED_OUT") {
            localStorage.removeItem("roba_logged_in");
            sessionStorage.removeItem("roba_gate_passed");
            sessionStorage.removeItem("login_source");
            const adminBtn = document.getElementById("nav-admin-btn");
            if (adminBtn) adminBtn.style.display = "none";
        }
    });
}

document.getElementById("admin-choice-admin")?.addEventListener("click", () => {
    window.location.href = "admin.html";
});
document.getElementById("admin-choice-user")?.addEventListener("click", () => {
    document.getElementById("admin-choice-dialog")?.close();
});

// =========================================
// باقي الكود (المشروعات، الفورم، الدردشة، الحساب)
// =========================================
function openEmailDraft(subject, body) { window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`; }
function createRequestId() { if (crypto.randomUUID) return crypto.randomUUID(); return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => { const random = Math.random() * 16 | 0; return (char === "x" ? random : (random & 0x3 | 0x8)).toString(16); }); }
function captchaFor(formElement) { return formElement.querySelector("[data-turnstile]")?.dataset.token ?? ""; }
function resetCaptcha(formElement) { const slot = formElement.querySelector("[data-turnstile]"); if (!slot) return; delete slot.dataset.token; if (slot.dataset.widgetId && window.turnstile) window.turnstile.reset(slot.dataset.widgetId); }

async function submitRequest(formElement, payload, fallbackSubject, fallbackBody) {
    if (!supabaseUrl && !publishableKey) { openEmailDraft(fallbackSubject, fallbackBody); return { transport: "email" }; }
    if (!supabaseUrl || !publishableKey || !supabaseClient) throw new Error("backend_configuration_missing");
    const captchaToken = captchaFor(formElement); if (!captchaToken) throw new Error("captcha_required");
    const { data: { session } } = await supabaseClient.auth.getSession();
    const headers = { apikey: publishableKey, "Content-Type": "application/json" };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const requestBody = JSON.stringify({ ...payload, website: formElement.elements.website?.value ?? "", captcha_token: captchaToken });
    if (formElement.dataset.requestFingerprint !== JSON.stringify(payload)) { formElement.dataset.requestId = createRequestId(); formElement.dataset.requestFingerprint = JSON.stringify(payload); }
    headers["X-Request-ID"] = formElement.dataset.requestId;
    let response;
    try {
        response = await fetch(`${supabaseUrl}/functions/v1/submit-request`, { method: "POST", headers, body: requestBody, signal: AbortSignal.timeout(12_000) });
    } catch (error) { resetCaptcha(formElement); throw error; }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { resetCaptcha(formElement); throw new Error(result.error ?? "request_failed"); }
    delete formElement.dataset.requestId; delete formElement.dataset.requestFingerprint; resetCaptcha(formElement);
    return { transport: "api", ...result };
}

const dataProvider = {
    createAppointment: (formElement, appointment) => submitRequest(formElement, { type: "appointment", name: appointment.name, phone: appointment.phone, appointment_type: appointment.type, preferred_at: appointment.preferredAt, project: appointment.project }, "طلب موعد عقاري | رُبى", [`الاسم: ${appointment.name}`, `الهاتف: ${appointment.phone}`, `نوع الموعد: ${appointment.typeLabel}`, `التاريخ والوقت المفضل: ${appointment.preferredLabel}`, `المشروع: ${appointment.projectLabel || "غير محدد"}`].join("\n")),
    sendMessage: (formElement, message) => submitRequest(formElement, { type: "support", name: message.name, phone: message.phone, message: message.text }, "استفسار عقاري | رُبى", [`الاسم: ${message.name}`, `الهاتف: ${message.phone}`, `الاستفسار: ${message.text}`].join("\n")),
    sendContactRequest: (formElement, request) => submitRequest(formElement, { type: "contact", name: request.name, phone: request.phone, project: request.project }, "طلب تواصل | رُبى", [`الاسم: ${request.name}`, `الهاتف: ${request.phone}`, `المشروع: ${request.projectLabel || "غير محدد"}`].join("\n")),
};

function renderTurnstileSlot(slot) {
    const siteKey = backendConfig.turnstileSiteKey;
    const formElement = slot.closest("form");
    if (!siteKey || !window.turnstile || !formElement || slot.dataset.widgetId) return;
    if (!slot.getClientRects().length) return;
    const widgetId = window.turnstile.render(slot, {
        sitekey: siteKey, theme: "light", size: "flexible",
        callback: (token) => { slot.dataset.token = token; },
        "expired-callback": () => { delete slot.dataset.token; },
        "error-callback": (errorCode) => {
            delete slot.dataset.token;
            slot.dataset.failed = "1";
            const status = formElement.querySelector("#client-login-status, #gate-login-status, .appointment-message, .form-message, .chat-action-note, .project-action-message");
            if (status && !status.textContent.trim()) status.textContent = String(errorCode) === "110200" ? "تعذر تشغيل التحقق الأمني على هذا العنوان. أضف النطاق في إعدادات Cloudflare Turnstile." : "تعذر تشغيل التحقق الأمني. حدّث الصفحة وحاول مرة أخرى.";
        },
    });
    slot.dataset.widgetId = widgetId;
}

function renderVisibleTurnstiles() { document.querySelectorAll("[data-turnstile]").forEach(renderTurnstileSlot); }

function initializeTurnstile() {
    const siteKey = backendConfig.turnstileSiteKey;
    if (!siteKey || !supabaseClient || !document.querySelector("[data-turnstile]")) return;
    if (window.turnstile) { renderVisibleTurnstiles(); return; }
    if (document.querySelector('script[data-turnstile-loader]')) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true; script.defer = true;
    script.dataset.turnstileLoader = "1";
    script.onload = renderVisibleTurnstiles;
    document.head.append(script);
}

function addProjectOptions(projects) {
    document.querySelectorAll('select[name="project"]').forEach((select) => {
        const first = select.querySelector("option"); select.replaceChildren(); if (first) select.append(first);
        projects.forEach((project) => { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(project.id))) return; const option = document.createElement("option"); option.value = project.id; option.textContent = project.name; select.append(option); });
    });
}

function addSkeletons(container, count, className) { if (!container) return; container.replaceChildren(...Array.from({ length: count }, () => { const skeleton = document.createElement("div"); skeleton.className = `loading-skeleton ${className}`; skeleton.setAttribute("aria-hidden", "true"); return skeleton; })); container.setAttribute("aria-busy", "true"); }
function clearSkeletons(container) { if (!container) return; container.removeAttribute("aria-busy"); container.querySelectorAll(":scope > .loading-skeleton").forEach((item) => item.remove()); }
function withTimeout(promise, milliseconds = 12000) { let timer; return Promise.race([promise, new Promise((_, reject) => { timer = window.setTimeout(() => reject(new Error("request_timeout")), milliseconds); })]).finally(() => window.clearTimeout(timer)); }

const money = (value) => `${Number(value).toLocaleString("ar-EG")} ج.م`;
const monthYear = (value) => new Date(value).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
const projectDialog = document.querySelector("#project-dialog");
const projectActionForm = document.querySelector("#project-action-form");
let activeProject = null; let projectIntent = "booking";

function projectMedia(project) { const items = Array.isArray(project.media) ? project.media.filter((item) => item && item.url && (item.type === "video" || item.type === "image")) : []; if (items.length) return items; if (project.cover_image_url) return [{ type: "image", url: project.cover_image_url }]; return []; }

function buildGalleryButton(project, media) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "project-gallery-btn"; button.setAttribute("aria-label", `شاهد صور وفيديوهات ${project.name}`);
    const hasVideo = media.some((item) => item.type === "video");
    button.append(textNode("span", "project-gallery-icon", hasVideo ? "▶" : "⌗"), textNode("span", "", String(media.length)));
    button.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); openGallery(project); });
    return button;
}

function renderProjectCard(project, index) {
    const card = document.createElement("article"); card.className = "project-card reveal";
    const imageWrap = document.createElement("div"); imageWrap.className = "project-image-wrap";
    const link = document.createElement("a"); link.className = `project-image project-live-${(index % 4) + 1}`; link.href = "#projects"; link.setAttribute("aria-label", `عرض تفاصيل ${project.name}`);
    link.addEventListener("click", (event) => { event.preventDefault(); openProjectDialog(project, index); });
    if (project.cover_image_url) {
        try {
            const imageUrl = new URL(project.cover_image_url);
            if (imageUrl.protocol === "https:") { const image = document.createElement("img"); image.src = imageUrl.href; image.alt = ""; image.loading = "lazy"; link.append(image); }
        } catch { }
    }
    const arrow = document.createElement("span"); arrow.className = "project-arrow"; arrow.textContent = "↖"; link.append(arrow);
    if (project.status) link.append(textNode("span", "project-status-badge", project.status));
    imageWrap.append(link);
    const media = projectMedia(project); if (media.length) imageWrap.append(buildGalleryButton(project, media));
    const meta = document.createElement("div"); meta.className = "project-meta"; meta.append(textNode("span", "", project.city || "مشروعات رُبى"), textNode("span", "", project.category || "سكني"));
    const title = textNode("h3", "", project.name); const summary = textNode("p", "", project.summary || "تعرّف على تفاصيل المشروع وتواصل مع فريق رُبى.");
    card.append(imageWrap, meta, title, summary);
    if (project.progress != null) {
        const line = document.createElement("div"); line.className = "project-card-progress";
        const head = document.createElement("div"); head.className = "roba-progress-line"; head.append(textNode("span", "", "نسبة الإنشاءات"), textNode("b", "", `${project.progress}%`));
        const bar = document.createElement("progress"); bar.className = "roba-progress"; bar.max = 100; bar.value = project.progress; bar.setAttribute("aria-label", `نسبة تنفيذ ${project.name}`);
        line.append(head, bar);
        if (project.delivery) line.append(textNode("small", "", `التسليم المتوقع: ${monthYear(project.delivery)}`));
        card.append(line);
    }
    const open = textNode("button", "project-open", "عرض التفاصيل والحجز ←"); open.type = "button"; open.addEventListener("click", () => openProjectDialog(project, index));
    card.append(open);
    return card;
}

function setProjectIntent(intent) {
    projectIntent = intent; const investing = intent === "investment";
    document.querySelectorAll("[data-intent]").forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.intent === intent)));
    const amount = document.querySelector("#project-amount-field"); if (amount) amount.hidden = !investing;
    const submit = document.querySelector("#project-action-submit"); if (submit) submit.innerHTML = investing ? "أرسل طلب الاستثمار <span>←</span>" : "أرسل طلب الحجز <span>←</span>";
    const hint = document.querySelector("#project-action-hint"); const p = activeProject ?? {};
    if (hint) hint.textContent = investing ? (p.expectedReturn ? `عائد متوقع ${p.expectedReturn}، وأقل مبلغ للاستثمار ${money(p.minInvestment)}.` : "اترك بياناتك وسيعرض عليك الفريق فرص الاستثمار المتاحة.") : (p.priceFrom ? `أسعار الوحدات تبدأ من ${money(p.priceFrom)}، بمقدم ${p.downPayment} وتقسيط حتى ${p.installmentYears} سنوات.` : "اترك بياناتك وسيتواصل معك الفريق لعرض الوحدات المتاحة.");
}

function openProjectDialog(project, index = 0) {
    if (!projectDialog) return; activeProject = project;
    const cover = document.querySelector("#project-dialog-cover"); cover.className = `project-dialog-cover project-live-${(index % 4) + 1}`; cover.replaceChildren();
    if (project.cover_image_url) {
        try { const imageUrl = new URL(project.cover_image_url); if (imageUrl.protocol === "https:") { const image = document.createElement("img"); image.src = imageUrl.href; image.alt = ""; cover.append(image); } } catch { }
    }
    const dialogMedia = projectMedia(project); if (dialogMedia.length) cover.append(buildGalleryButton(project, dialogMedia));
    document.querySelector("#project-dialog-meta").textContent = [project.city, project.category].filter(Boolean).join("، ");
    document.querySelector("#project-dialog-title").textContent = project.name;
    document.querySelector("#project-dialog-summary").textContent = project.summary || "تواصل مع فريق رُبى لمعرفة تفاصيل المشروع.";
    const data = document.querySelector("#project-dialog-data"); data.hidden = project.progress == null;
    if (project.progress != null) {
        document.querySelector("#project-dialog-percent").textContent = `${project.progress}%`;
        document.querySelector("#project-dialog-progress").value = project.progress;
        const facts = [["حالة المشروع", project.status], ["التسليم المتوقع", project.delivery && monthYear(project.delivery)], ["نوع الوحدات", project.units], ["المساحات", project.area], ["أسعار تبدأ من", project.priceFrom && money(project.priceFrom)], ["المقدم", project.downPayment], ["التقسيط", project.installmentYears && `حتى ${project.installmentYears} سنوات`], ["عائد الاستثمار المتوقع", project.expectedReturn]].filter(([, value]) => value);
        document.querySelector("#project-dialog-facts").replaceChildren(...facts.map(([label, value]) => { const row = document.createElement("div"); row.append(textNode("dt", "", label), textNode("dd", "", value)); return row; }));
        const states = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
        document.querySelector("#project-dialog-milestones").replaceChildren(...(project.milestones ?? []).map((step) => { const item = document.createElement("li"); item.append(textNode("span", "", step.title), textNode("small", "", `${states[step.state] ?? ""} ${step.progress}%`)); return item; }));
        document.querySelector("#project-dialog-note").hidden = !project.demo;
    }
    projectActionForm?.reset(); const message = projectActionForm?.querySelector(".project-action-message"); if (message) message.textContent = "";
    setProjectIntent("booking"); projectDialog.showModal();
}

document.querySelectorAll("[data-intent]").forEach((tab) => tab.addEventListener("click", () => setProjectIntent(tab.dataset.intent)));
document.querySelector(".project-dialog-close")?.addEventListener("click", () => projectDialog?.close());
projectDialog?.addEventListener("click", (event) => { if (event.target === projectDialog) projectDialog.close(); });
projectActionForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const request = Object.fromEntries(new FormData(projectActionForm).entries());
    const investing = projectIntent === "investment";
    const text = `${investing ? "طلب استثمار" : "طلب حجز وحدة"} في مشروع ${activeProject?.name ?? ""}${investing && request.amount ? ` — المبلغ المتوقع: ${request.amount}` : ""}`;
    const status = projectActionForm.querySelector(".project-action-message"); const submit = document.querySelector("#project-action-submit");
    if (status) status.textContent = "جارٍ إرسال طلبك..."; submit.disabled = true;
    try {
        const result = await dataProvider.sendMessage(projectActionForm, { name: request.name, phone: request.phone, text });
        if (status) status.textContent = result.transport === "email" ? "ستفتح مسودة بريد لإكمال الإرسال." : "وصل طلبك. سيتواصل معك فريق رُبى قريبًا.";
        if (result.transport === "api") projectActionForm.reset();
    } catch (error) { if (status) status.textContent = requestErrorMessage(error); } finally { submit.disabled = false; }
});

const galleryDialog = document.querySelector("#gallery-dialog"); const galleryTrack = document.querySelector("#gallery-track"); const galleryDots = document.querySelector("#gallery-dots"); const galleryTitle = document.querySelector("#gallery-dialog-title"); let galleryItems = [];

function renderGalleryDots(count, activeIndex) { if (!galleryDots) return; galleryDots.replaceChildren(...Array.from({ length: count }, (_, index) => { const dot = document.createElement("button"); dot.type = "button"; dot.className = "gallery-dot"; dot.setAttribute("aria-label", `الانتقال إلى الوسائط ${index + 1}`); dot.setAttribute("aria-current", String(index === activeIndex)); dot.addEventListener("click", () => scrollGalleryTo(index)); return dot; })); }
function scrollGalleryTo(index) { const item = galleryTrack?.children[Math.max(0, Math.min(index, galleryItems.length - 1))]; item?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); }
function currentGalleryIndex() { const dots = [...(galleryDots?.querySelectorAll(".gallery-dot") ?? [])]; const active = dots.findIndex((dot) => dot.getAttribute("aria-current") === "true"); return active === -1 ? 0 : active; }

function openGallery(project) {
    if (!galleryDialog || !galleryTrack) return; galleryItems = projectMedia(project); if (!galleryItems.length) return;
    if (galleryTitle) galleryTitle.textContent = `صور وفيديوهات ${project.name}`;
    galleryTrack.replaceChildren(...galleryItems.map((item) => {
        const box = document.createElement("div"); box.className = "gallery-item";
        try {
            const mediaUrl = new URL(item.url); if (mediaUrl.protocol !== "https:") return box;
            if (item.type === "video") { const video = document.createElement("video"); video.src = mediaUrl.href; video.controls = true; video.playsInline = true; video.preload = "metadata"; if (item.poster) { try { video.poster = new URL(item.poster).href; } catch { } } box.append(video); }
            else { const image = document.createElement("img"); image.src = mediaUrl.href; image.alt = ""; image.loading = "lazy"; box.append(image); }
        } catch { } return box;
    }));
    renderGalleryDots(galleryItems.length, 0); const multi = galleryItems.length > 1;
    galleryDialog.querySelectorAll(".gallery-nav").forEach((button) => { button.hidden = !multi; });
    if (galleryDots) galleryDots.hidden = !multi;
    galleryDialog.showModal(); requestAnimationFrame(() => scrollGalleryTo(0));
}

galleryTrack?.addEventListener("scroll", () => {
    if (!galleryTrack.children.length) return;
    const trackRect = galleryTrack.getBoundingClientRect(); const trackCenter = trackRect.left + trackRect.width / 2;
    let closest = 0; let closestDistance = Infinity;
    [...galleryTrack.children].forEach((child, index) => { const rect = child.getBoundingClientRect(); const distance = Math.abs((rect.left + rect.width / 2) - trackCenter); if (distance < closestDistance) { closestDistance = distance; closest = index; } });
    galleryDots?.querySelectorAll(".gallery-dot").forEach((dot, index) => dot.setAttribute("aria-current", String(index === closest)));
});

document.querySelector(".gallery-prev")?.addEventListener("click", () => scrollGalleryTo(currentGalleryIndex() - 1));
document.querySelector(".gallery-next")?.addEventListener("click", () => scrollGalleryTo(currentGalleryIndex() + 1));
document.querySelector(".gallery-dialog-close")?.addEventListener("click", () => galleryDialog?.close());
galleryDialog?.addEventListener("click", (event) => { if (event.target === galleryDialog) galleryDialog.close(); });
galleryDialog?.addEventListener("close", () => { galleryTrack?.querySelectorAll("video").forEach((video) => video.pause()); });

function showProjects(grid, emptyState, projects) { grid.replaceChildren(...projects.map(renderProjectCard)); emptyState.hidden = true; grid.querySelectorAll(".reveal").forEach((item, index) => { item.style.setProperty("--reveal-delay", `${Math.min(index, 3) * 70}ms`); requestAnimationFrame(() => item.classList.add("visible")); }); }

async function loadPublishedProjects() {
    const grid = document.querySelector("#project-grid"); const emptyState = document.querySelector("#projects-empty");
    if (!grid || !emptyState) return; addSkeletons(grid, 3, "project-skeleton"); emptyState.hidden = true;
    let projects = [];
    try {
        if (!supabaseClient) throw new Error("backend_unavailable");
        let result = await withTimeout(supabaseClient.from("projects").select("id,name,city,category,summary,cover_image_url,media,display_order").eq("is_published", true).order("display_order", { ascending: true }).limit(12));
        if (result.error) { result = await withTimeout(supabaseClient.from("projects").select("id,name,city,category,summary,cover_image_url,display_order").eq("is_published", true).order("display_order", { ascending: true }).limit(12)); }
        if (result.error) throw result.error;
        projects = result.data ?? [];
    } catch { projects = []; }
    clearSkeletons(grid);
    const list = projects.length ? projects : (window.ROBA_DEMO_PROJECTS ?? []).slice(0, 4);
    addProjectOptions(list);
    if (!list.length) { grid.replaceChildren(); emptyState.hidden = false; return; }
    showProjects(grid, emptyState, list);
}

function textNode(tagName, className, text) { const element = document.createElement(tagName); if (className) element.className = className; element.textContent = text ?? ""; return element; }

async function loadClientDashboard(user) {
    const projectEmpty = document.querySelector("#client-project-empty"); const projectList = document.querySelector("#client-project-list");
    const docEmpty = document.querySelector("#client-documents-empty"); const docList = document.querySelector("#client-document-list");
    const appointmentList = document.querySelector("#client-appointment-list"); const projectStatus = document.querySelector("#client-project-status");
    if (!projectEmpty || !projectList || !docList) return;
    clearSkeletons(projectList); clearSkeletons(docList); clearSkeletons(appointmentList);
    if (!supabaseClient || !user) { projectEmpty.hidden = false; projectList.hidden = true; projectList.replaceChildren(); if (docEmpty) docEmpty.hidden = false; docList.replaceChildren(); appointmentList?.replaceChildren(); return; }
    addSkeletons(projectList, 2, "dashboard-skeleton"); projectEmpty.hidden = true;
    try {
        const [projectsResult, appointmentsResult] = await withTimeout(Promise.all([
            supabaseClient.from("project_access").select("project_id,projects(id,name,city,summary,project_milestones(id,title,details,progress,state,planned_date,display_order))").eq("user_id", user.id),
            supabaseClient.from("appointment_requests").select("id,preferred_at,appointment_type,status,project_interest,project_id").eq("user_id", user.id).order("preferred_at", { ascending: false }).limit(25)
        ]));
        clearSkeletons(projectList); projectList.replaceChildren();
        const projects = projectsResult.error ? [] : projectsResult.data ?? [];
        projects.forEach((row) => { const project = row.projects; if (!project) return; const card = document.createElement("article"); card.className = "client-project-item"; card.append(textNode("h4", "", project.name), textNode("p", "", project.city || "")); projectList.append(card); });
        projectList.hidden = projectList.childElementCount === 0; projectEmpty.hidden = projectList.childElementCount > 0;
        if (projectStatus) projectStatus.textContent = projects.length ? `${projects.length} مشروع مرتبط` : "لا توجد مشروعات مرتبطة";

        if (appointmentList) {
            appointmentList.replaceChildren();
            const appts = appointmentsResult.error ? [] : appointmentsResult.data ?? [];
            const types = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
            const states = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };
            appts.slice(0, 5).forEach((item) => {
                const row = document.createElement("p");
                row.className = "portal-muted";
                row.style.marginTop = "8px";
                const dt = new Date(item.preferred_at).toLocaleDateString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
                row.textContent = `${types[item.appointment_type] ?? "موعد"} — ${dt} (${states[item.status] ?? "قيد المتابعة"})`;
                appointmentList.append(row);
            });
        }
        if (docList) {
            try {
                const { data: docs } = await supabaseClient
                    .from("project_documents")
                    .select("id,title,url,file_path,created_at")
                    .eq("user_id", user.id)
                    .order("created_at", { ascending: false })
                    .limit(20);
                docList.replaceChildren();
                (docs ?? []).forEach((doc) => {
                    const row = document.createElement("div"); row.className = "client-document-item";
                    row.append(textNode("span", "", doc.title || "مستند"));
                    const href = doc.url || doc.file_path;
                    if (href) {
                        const link = document.createElement("a");
                        link.href = href; link.target = "_blank"; link.rel = "noopener"; link.textContent = "فتح المستند";
                        row.append(link);
                    }
                    docList.append(row);
                });
                docList.hidden = docList.childElementCount === 0;
                if (docEmpty) docEmpty.hidden = docList.childElementCount > 0;
            } catch { if (docEmpty) docEmpty.hidden = false; }
        }
    } catch { clearSkeletons(projectList); projectEmpty.hidden = false; }
}

function setClientSession(session) {
    const signOutButton = document.querySelector("#client-sign-out"); const status = document.querySelector("#client-account-status");
    const user = session?.user ?? null; activeClientUserId = user?.id ?? null;
    const accountLabel = document.querySelector("#nav-client-account-label");
    if (accountLabel) accountLabel.textContent = user ? "حسابي" : "تسجيل الدخول";
    if (signOutButton) signOutButton.hidden = !user;
    document.querySelectorAll("[data-client-only]").forEach((item) => { item.hidden = !user; });
    document.querySelector(".portal-grid")?.classList.toggle("is-guest", !user);
    if (status) status.textContent = user ? `أهلًا ${user.user_metadata?.full_name || "بك"} — حسابك متصل.` : "";
    void updateAdminButton(user);
    void loadClientDashboard(user);
}

initializeTurnstile(); void loadPublishedProjects();

function applyLoginHash() {
    if (window.location.hash === "#login") openAuthDialog("login");
}
window.addEventListener("hashchange", applyLoginHash);
applyLoginHash();

function updateHeader() { header?.classList.toggle("scrolled", window.scrollY > 30); const scrollable = document.documentElement.scrollHeight - window.innerHeight; const progress = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0; if (scrollProgress) scrollProgress.style.width = `${progress}%`; }
window.addEventListener("scroll", updateHeader, { passive: true }); window.addEventListener("resize", updateHeader, { passive: true }); updateHeader();

menuToggle?.addEventListener("click", () => { const isOpen = menuToggle.getAttribute("aria-expanded") === "true"; menuToggle.setAttribute("aria-expanded", String(!isOpen)); navigation?.classList.toggle("open", !isOpen); });
navigation?.querySelectorAll("a, button").forEach((item) => {
    item.addEventListener("click", () => {
        menuToggle?.setAttribute("aria-expanded", "false");
        navigation.classList.remove("open");
    });
});

if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries, observer) => { entries.forEach((entry) => { if (!entry.isIntersecting) return; entry.target.classList.add("visible"); observer.unobserve(entry.target); }); }, { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));
} else { document.querySelectorAll(".reveal").forEach((el) => el.classList.add("visible")); }

const year = document.querySelector("#year"); if (year) year.textContent = new Date().getFullYear();

form?.addEventListener("submit", async (event) => {
    event.preventDefault(); const request = Object.fromEntries(new FormData(form).entries());
    request.projectLabel = form.elements.project.selectedOptions[0]?.textContent ?? "";
    const message = form.querySelector(".form-message"); if (message) message.textContent = "جارٍ إرسال طلبك...";
    try {
        const result = await dataProvider.sendContactRequest(form, request);
        if (message) message.textContent = result.transport === "email" ? "ستفتح مسودة بريد لإكمال إرسال طلبك." : "وصل طلبك إلى فريق رُبى. سيتواصل معك المستشار لمساعدتك.";
        if (result.transport === "api") form.reset();
    } catch (error) { if (message) message.textContent = requestErrorMessage(error); }
});

const appointmentDate = appointmentForm?.querySelector('[name="date"]'); if (appointmentDate) appointmentDate.min = new Date().toISOString().slice(0, 10);
appointmentForm?.addEventListener("submit", async (event) => {
    event.preventDefault(); const request = Object.fromEntries(new FormData(appointmentForm).entries());
    const requestedDate = new Date(`${request.date}T${request.time}:00`); if (!Number.isFinite(requestedDate.getTime())) return;
    const appointment = { ...request, typeLabel: appointmentForm.elements.type.selectedOptions[0]?.textContent ?? request.type, preferredAt: requestedDate.toISOString(), preferredLabel: `${request.date} ${appointmentForm.elements.time.selectedOptions[0]?.textContent ?? request.time}`, projectLabel: appointmentForm.elements.project.selectedOptions[0]?.textContent ?? "" };
    const status = appointmentForm.querySelector(".appointment-message"); if (status) status.textContent = "جارٍ إرسال طلب الموعد...";
    try {
        const result = await dataProvider.createAppointment(appointmentForm, appointment);
        if (status) status.textContent = result.transport === "email" ? "ستفتح مسودة بريد لإكمال الطلب." : "استلمنا طلب الموعد. سيتواصل معك الفريق لتأكيده.";
        if (result.transport === "api") appointmentForm.reset();
    } catch (error) { if (status) status.textContent = requestErrorMessage(error); }
});

function requestErrorMessage(error) { const messages = { backend_configuration_missing: "إعداد اتصال الموقع غير مكتمل. تواصل معنا عبر البريد أو الهاتف.", captcha_required: "أكمل خطوة التحقق من فضلك.", captcha_failed: "تعذر التحقق. حدّث الصفحة وحاول مرة أخرى.", rate_limit_exceeded: "وصلت طلبات كثيرة. حاول مرة أخرى لاحقًا.", invalid_phone: "تحقق من رقم الهاتف ثم أعد المحاولة." }; return messages[error?.message] ?? "تعذر إرسال الطلب الآن. حاول مرة أخرى."; }

function setChatOpen(open) { if (!chatPanel || !chatLauncher) return; chatPanel.hidden = !open; chatLauncher.setAttribute("aria-expanded", String(open)); }
chatLauncher?.addEventListener("click", () => setChatOpen(chatPanel?.hidden));
document.querySelector(".chat-close")?.addEventListener("click", () => setChatOpen(false));
chatForm?.addEventListener("submit", async (event) => {
    event.preventDefault(); const request = Object.fromEntries(new FormData(chatForm).entries()); const text = request.message.trim(); if (!text) return;
    const status = chatPanel?.querySelector(".chat-action-note"); if (status) status.textContent = "جارٍ إرسال استفسارك...";
    try {
        const result = await dataProvider.sendMessage(chatForm, { name: request.name, phone: request.phone, text });
        if (status) status.textContent = result.transport === "email" ? "ستفتح مسودة بريد لإكمال الإرسال." : "تم إرسال استفسارك إلى فريق رُبى.";
        if (result.transport === "api") chatForm.reset();
    } catch (error) { if (status) status.textContent = requestErrorMessage(error); }
});

function setClientAuthMode(mode) {
    clientAuthMode = mode; const isRegistering = mode === "register";
    if (clientRegisterFields) clientRegisterFields.hidden = !isRegistering;
    const title = document.querySelector("#client-dialog-title"); if (title) title.textContent = isRegistering ? "إنشاء حساب جديد" : "تسجيل الدخول";
    const submit = document.querySelector("#client-auth-submit"); if (submit) submit.innerHTML = isRegistering ? "إنشاء الحساب <span>←</span>" : "تسجيل الدخول <span>←</span>";
    if (clientAuthModeToggle) clientAuthModeToggle.textContent = isRegistering ? "لديك حساب؟ سجّل الدخول" : "ليس لديك حساب؟ أنشئ حسابًا جديدًا";
    const forgot = document.querySelector("#forgot-password-btn"); if (forgot) forgot.hidden = isRegistering;
    const status = document.querySelector("#client-login-status"); if (status) { status.textContent = ""; status.removeAttribute("style"); }
}

function openAuthDialog(mode = "login") { setClientAuthMode(mode); if (!clientAuthDialog?.open) clientAuthDialog?.showModal(); requestAnimationFrame(renderVisibleTurnstiles); }

navClientAccount?.addEventListener("click", async () => {
    const { data } = supabaseClient ? await supabaseClient.auth.getSession() : { data: { session: null } };
    if (data?.session?.user) { window.location.href = "account.html"; return; }
    openAuthDialog();
});

document.querySelector("#client-sign-out")?.addEventListener("click", async () => {
    if (!supabaseClient) return;
    const button = document.querySelector("#client-sign-out");
    if (button) button.disabled = true;
    try {
        const { error } = await supabaseClient.auth.signOut();
        if (error) throw error;
        localStorage.removeItem("roba_logged_in");
        sessionStorage.removeItem("roba_gate_passed");
        sessionStorage.removeItem("login_source");
    } catch (error) {
        const status = document.querySelector("#client-account-status");
        if (status) status.textContent = error.message || "تعذر تسجيل الخروج. حاول مرة أخرى.";
    } finally {
        if (button) button.disabled = false;
    }
});

clientAuthModeToggle?.addEventListener("click", () => setClientAuthMode(clientAuthMode === "login" ? "register" : "login"));
document.querySelector(".client-dialog-close")?.addEventListener("click", () => clientAuthDialog?.close());
clientAuthDialog?.addEventListener("click", (event) => { if (event.target === clientAuthDialog) clientAuthDialog.close(); });
document.querySelector("#auth-success-close")?.addEventListener("click", () => { authSuccessToast.hidden = true; });

clientLoginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(clientLoginForm); const email = formData.get("email"); const password = formData.get("password"); const fullName = formData.get("full_name");
    const status = document.querySelector("#client-login-status"); const submitBtn = document.querySelector("#client-auth-submit"); const captchaToken = captchaFor(clientLoginForm);
    if (!captchaToken) { if (status) { status.textContent = "أكمل خطوة التحقق الأمني أولاً."; status.style.color = "#ffd9d4"; } return; }
    if (status) { status.textContent = "جارٍ المعالجة..."; status.style.color = "var(--ink)"; }
    if (submitBtn) submitBtn.disabled = true;
    try {
        if (!supabaseClient) throw new Error("اتصال قاعدة البيانات غير متاح.");
        if (clientAuthMode === "register") {
            const phone = formData.get("phone");
            const { error } = await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: fullName, phone }, captchaToken } });
            if (error) throw error;
            if (status) { status.textContent = "تم إنشاء الحساب بنجاح! يمكنك تسجيل الدخول الآن."; status.style.color = "#b8f0cd"; }
            setClientAuthMode("login");
        } else {
            sessionStorage.setItem("login_source", "site");
            const { error } = await supabaseClient.auth.signInWithPassword({ email, password, options: { captchaToken } });
            if (error) throw error;
            if (status) { status.textContent = "تم تسجيل الدخول بنجاح!"; status.style.color = "#b8f0cd"; }
        }
    } catch (error) {
        sessionStorage.removeItem("login_source");
        if (status) {
            status.textContent = authErrorMessage(error);
            status.style.color = "#ffd9d4";
        }
    } finally { resetCaptcha(clientLoginForm); if (submitBtn) submitBtn.disabled = false; }
});

const forgotPasswordButton = document.querySelector("#forgot-password-btn");
forgotPasswordButton?.addEventListener("click", async () => {
    const status = document.querySelector("#client-login-status"); const email = clientLoginForm?.elements.email?.value?.trim();
    if (!email) { if (status) status.textContent = "اكتب البريد الإلكتروني أولاً."; clientLoginForm?.elements.email?.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { if (status) status.textContent = "اكتب بريدًا إلكترونيًا صحيحًا."; clientLoginForm?.elements.email?.focus(); return; }
    if (!supabaseClient) { if (status) status.textContent = "اتصال الحسابات غير متاح حاليًا."; return; }
    const captchaToken = captchaFor(clientLoginForm); if (!captchaToken) { if (status) status.textContent = "أكمل خطوة التحقق الأمني أولاً."; return; }
    forgotPasswordButton.disabled = true; if (status) status.textContent = "جارٍ إرسال رابط استعادة كلمة المرور...";
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password.html`, captchaToken });
        if (error) { if (status) status.textContent = authErrorMessage(error); return; }
        if (status) status.textContent = "تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.";
    } catch { if (status) status.textContent = "تعذر الاتصال الآن. حاول مرة أخرى."; } finally { resetCaptcha(clientLoginForm); forgotPasswordButton.disabled = false; }
});