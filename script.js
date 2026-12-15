const header = document.querySelector(".site-header");
const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".main-nav");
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
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUUID = (value) => UUID_RE.test(String(value ?? ""));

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

// ========== Splash & Gate ==========
function initSplashAndGate() {
    const splash = document.getElementById("splash-screen");
    const gate = document.getElementById("welcome-gate");
    const isLogged = localStorage.getItem("roba_logged_in") === "true";
    const gatePassed = sessionStorage.getItem("roba_gate_passed") === "true";
    const hasLoginHash = window.location.hash === "#login";

    if (hasLoginHash) {
        sessionStorage.setItem("roba_gate_passed", "true");
        sessionStorage.setItem("login_source", "site");
        setTimeout(() => {
            if (splash) splash.classList.add("hidden");
            if (gate) gate.classList.add("hidden");
            openAuthDialog("login");
        }, 300);
        return;
    }

    const delay = (isLogged || gatePassed) ? 300 : 1800;
    setTimeout(() => {
        if (splash) splash.classList.add("hidden");
        if (!isLogged && !gatePassed && gate) gate.classList.remove("hidden");
    }, delay);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSplashAndGate);
} else {
    initSplashAndGate();
}

document.getElementById("gate-show-login-btn")?.addEventListener("click", () => {
    document.getElementById("welcome-gate")?.classList.add("hidden");
    sessionStorage.setItem("roba_gate_passed", "true");
    sessionStorage.setItem("login_source", "gate");
    openAuthDialog("login");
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
    if (msg.toLowerCase().includes("captcha")) return "أكمل خطوة التحقق الأمني أولاً.";
    return msg || "حدث خطأ غير متوقع، حاول مرة أخرى.";
}

// ========== Auth state monitor ==========
async function updateAdminButton(user) {
    const adminBtn = document.getElementById("nav-admin-btn");
    if (!adminBtn) return false;
    const email = user?.email?.trim().toLowerCase();
    if (!email || !supabaseClient) { adminBtn.style.display = "none"; return false; }
    try {
        const { data, error } = await supabaseClient
            .from("staff_allowlist")
            .select("role")
            .eq("email", email)
            .maybeSingle();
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
            setTimeout(() => updateAdminButton(session?.user ?? null), 0);
        }
        if (event === "SIGNED_IN" && session?.user) {
            localStorage.setItem("roba_logged_in", "true");
            if (window.location.hash === "#login") {
                history.replaceState(null, "", window.location.pathname + window.location.search);
            }
            setTimeout(async () => {
                const userName = session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "عميلنا العزيز";
                const greeting = `أهلاً بك يا ${userName}`;
                const loginSource = sessionStorage.getItem("login_source");
                const gate = document.getElementById("welcome-gate");
                const inSiteDialog = document.getElementById("in-site-success-dialog");
                const adminChoiceDialog = document.getElementById("admin-choice-dialog");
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
                    if (clientAuthDialog?.open) clientAuthDialog.close();
                    document.getElementById("gate-welcome-view")?.classList.remove("active");
                    document.getElementById("gate-success-view")?.classList.add("active");
                    gate.classList.remove("hidden");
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
                    setTimeout(() => { if (inSiteDialog.open) inSiteDialog.close(); }, 2000);
                } else if (loginSource) {
                    sessionStorage.removeItem("login_source");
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

document.getElementById("admin-choice-admin")?.addEventListener("click", () => { window.location.href = "admin.html"; });
document.getElementById("admin-choice-user")?.addEventListener("click", () => {
    document.getElementById("admin-choice-dialog")?.close();
});

// ========== Utilities ==========
function openEmailDraft(subject, body) {
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
function createRequestId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
        const random = Math.random() * 16 | 0;
        return (char === "x" ? random : (random & 0x3 | 0x8)).toString(16);
    });
}
function captchaFor(formElement) { return formElement.querySelector("[data-turnstile]")?.dataset.token ?? ""; }
function resetCaptcha(formElement) {
    const slot = formElement.querySelector("[data-turnstile]");
    if (!slot) return;
    delete slot.dataset.token;
    if (slot.dataset.widgetId && window.turnstile) window.turnstile.reset(slot.dataset.widgetId);
}
function textNode(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
}

// ========== submitRequest ==========
async function submitRequest(formElement, payload, fallbackSubject, fallbackBody) {
    if (!supabaseUrl && !publishableKey) {
        openEmailDraft(fallbackSubject, fallbackBody);
        return { transport: "email" };
    }
    if (!supabaseUrl || !publishableKey || !supabaseClient) throw new Error("backend_configuration_missing");
    const siteKey = backendConfig.turnstileSiteKey;
    const captchaToken = captchaFor(formElement);
    if (siteKey && !captchaToken) throw new Error("captcha_required");
    const { data: { session } } = await supabaseClient.auth.getSession();
    const headers = { apikey: publishableKey, "Content-Type": "application/json" };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const requestBody = JSON.stringify({ ...payload, website: formElement.elements.website?.value ?? "", captcha_token: captchaToken });
    if (formElement.dataset.requestFingerprint !== JSON.stringify(payload)) {
        formElement.dataset.requestId = createRequestId();
        formElement.dataset.requestFingerprint = JSON.stringify(payload);
    }
    headers["X-Request-ID"] = formElement.dataset.requestId;

    // ✅ إصلاح #11: AbortSignal.timeout مع fallback للمتصفحات القديمة
    const timeoutSignal = typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(12_000)
        : (() => {
            const controller = new AbortController();
            setTimeout(() => controller.abort(), 12_000);
            return controller.signal;
        })();

    let response;
    try {
        response = await fetch(`${supabaseUrl}/functions/v1/submit-request`, {
            method: "POST", headers, body: requestBody, signal: timeoutSignal
        });
    } catch (error) { resetCaptcha(formElement); throw error; }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { resetCaptcha(formElement); throw new Error(result.error ?? "request_failed"); }
    delete formElement.dataset.requestId;
    delete formElement.dataset.requestFingerprint;
    resetCaptcha(formElement);
    return { transport: "api", ...result };
}

const dataProvider = {
    createAppointment: (formElement, appointment) => submitRequest(formElement, {
        type: "appointment", name: appointment.name, phone: appointment.phone,
        appointment_type: appointment.type, preferred_at: appointment.preferredAt,
        project: isUUID(appointment.project) ? appointment.project : null
    }, "طلب موعد عقاري | رُبى", [`الاسم: ${appointment.name}`, `الهاتف: ${appointment.phone}`, `نوع الموعد: ${appointment.typeLabel}`, `التاريخ والوقت المفضل: ${appointment.preferredLabel}`, `المشروع: ${appointment.projectLabel || "غير محدد"}`].join("\n")),
    sendMessage: (formElement, message) => submitRequest(formElement, {
        type: "support", name: message.name, phone: message.phone, message: message.text
    }, "استفسار عقاري | رُبى", [`الاسم: ${message.name}`, `الهاتف: ${message.phone}`, `الاستفسار: ${message.text}`].join("\n")),
    sendContactRequest: (formElement, request) => submitRequest(formElement, {
        type: "contact", name: request.name, phone: request.phone,
        project: isUUID(request.project) ? request.project : null
    }, "طلب تواصل | رُبى", [`الاسم: ${request.name}`, `الهاتف: ${request.phone}`, `المشروع: ${request.projectLabel || "غير محدد"}`].join("\n")),
    submitProjectAction: (formElement, data) => {
        const projectLabel = data.projectName || "غير محدد";
        const amountLabel = data.amount || "";
        const projectId = isUUID(data.projectId) ? data.projectId : null;
        if (data.intent === "investment") {
            return submitRequest(formElement, {
                type: "contact", name: data.name, phone: data.phone, project: projectId
            }, `طلب استثمار | ${projectLabel}`, [
                `الاسم: ${data.name}`, `الهاتف: ${data.phone}`, `المشروع: ${projectLabel}`,
                amountLabel ? `المبلغ المتوقع: ${amountLabel}` : ""
            ].filter(Boolean).join("\n"));
        }
        const preferred = new Date();
        preferred.setDate(preferred.getDate() + 1);
        preferred.setHours(10, 0, 0, 0);
        return submitRequest(formElement, {
            type: "appointment", name: data.name, phone: data.phone,
            appointment_type: "site_visit", preferred_at: preferred.toISOString(), project: projectId
        }, `طلب حجز | ${projectLabel}`, [
            `الاسم: ${data.name}`, `الهاتف: ${data.phone}`, `المشروع: ${projectLabel}`, `نوع الطلب: حجز وحدة`
        ].join("\n"));
    },
};

// ========== Turnstile ==========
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
            const status = formElement.querySelector("#client-login-status, .appointment-message, .form-message, .chat-action-note, .project-action-message");
            if (status && !status.textContent.trim()) {
                status.textContent = String(errorCode) === "110200"
                    ? "تعذر تشغيل التحقق الأمني على هذا العنوان. أضف النطاق في إعدادات Cloudflare Turnstile."
                    : "تعذر تشغيل التحقق الأمني. حدّث الصفحة وحاول مرة أخرى.";
            }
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

// ========== Project helpers ==========
function addProjectOptions(projects) {
    const publishedProjects = projects.filter((project) => isUUID(project.id));
    document.querySelectorAll('select[name="project"]').forEach((select) => {
        const first = select.querySelector("option");
        select.replaceChildren();
        if (first) select.append(first);
        publishedProjects.forEach((project) => {
            const option = document.createElement("option");
            option.value = project.id;
            option.textContent = project.name;
            select.append(option);
        });
        if (!publishedProjects.length) {
            const unavailable = document.createElement("option");
            unavailable.value = "";
            unavailable.disabled = true;
            unavailable.textContent = window.ROBA_PREVIEW_MODE ? "المعروض للتجربة فقط؛ لا يمكن الحجز من هذه المشروعات" : "لا توجد مشروعات منشورة للاختيار حاليًا";
            select.append(unavailable);
        }
    });
}
function addSkeletons(container, count, className) {
    if (!container) return;
    container.replaceChildren(...Array.from({ length: count }, () => {
        const skeleton = document.createElement("div");
        skeleton.className = `loading-skeleton ${className}`;
        skeleton.setAttribute("aria-hidden", "true");
        return skeleton;
    }));
    container.setAttribute("aria-busy", "true");
}
function clearSkeletons(container) {
    if (!container) return;
    container.removeAttribute("aria-busy");
    container.querySelectorAll(":scope > .loading-skeleton").forEach((item) => item.remove());
}
function withTimeout(promise, milliseconds = 12000) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = window.setTimeout(() => reject(new Error("request_timeout")), milliseconds); })
    ]).finally(() => window.clearTimeout(timer));
}
const money = (value) => `${Number(value).toLocaleString("ar-EG")} ج.م`;
const monthYear = (value) => new Date(value).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
const projectDialog = document.querySelector("#project-dialog");
const projectActionForm = document.querySelector("#project-action-form");
let activeProject = null;
let projectIntent = "booking";

function projectMedia(project) {
    const items = Array.isArray(project.media)
        ? project.media.filter((item) => item && item.url && (item.type === "video" || item.type === "image"))
        : [];
    if (items.length) return items;
    if (project.cover_image_url) return [{ type: "image", url: project.cover_image_url }];
    return [];
}
function buildGalleryButton(project, media) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "project-gallery-btn";
    button.setAttribute("aria-label", `شاهد صور وفيديوهات ${project.name}`);
    const hasVideo = media.some((item) => item.type === "video");
    button.append(textNode("span", "project-gallery-icon", hasVideo ? "▶" : "⌗"), textNode("span", "", String(media.length)));
    button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        openGallery(project);
    });
    return button;
}
function renderProjectCard(project, index) {
    const card = document.createElement("article");
    card.className = "project-card reveal";
    const imageWrap = document.createElement("div");
    imageWrap.className = "project-image-wrap";
    const link = document.createElement("a");
    link.className = `project-image project-live-${(index % 4) + 1}`;
    link.href = "#";
    link.setAttribute("role", "button");
    link.setAttribute("aria-label", `تفاصيل ${project.name}`);
    if (project.cover_image_url) {
        const img = document.createElement("img");
        img.src = project.cover_image_url;
        img.alt = project.name || "مشروع";
        img.loading = "lazy";
        link.append(img);
    }
    if (project.demo) link.append(textNode("span", "project-demo-badge", "بيانات تجريبية"));
    link.append(textNode("span", "project-arrow", "↖"));
    if (project.status) link.append(textNode("span", "project-status-badge", project.status));
    link.addEventListener("click", (event) => {
        event.preventDefault();
        openProjectDialog(project);
    });
    imageWrap.append(link);
    const media = projectMedia(project);
    if (media.length > 1) imageWrap.append(buildGalleryButton(project, media));
    const meta = document.createElement("div");
    meta.className = "project-meta";
    meta.append(textNode("span", "", project.city || "مشروعات رُبى"));
    meta.append(textNode("span", "", project.category || "سكني"));
    const title = textNode("h3", "", project.name || "مشروع");
    const summary = textNode("p", "", project.summary || "تعرّف على تفاصيل المشروع وتواصل مع فريق رُبى.");
    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "project-open";
    openBtn.textContent = "طلب تفاصيل وحجز ←";
    openBtn.addEventListener("click", () => openProjectDialog(project));
    card.append(imageWrap, meta, title, summary, openBtn);
    return card;
}

async function loadPublishedProjects() {
    const grid = document.querySelector("#project-grid");
    const empty = document.querySelector("#projects-empty");
    if (!grid) return;
    addSkeletons(grid, 3, "project-skeleton");
    let projects = [];
    let projectLoadError = !supabaseClient;
    if (supabaseClient) {
        try {
            const { data, error } = await withTimeout(supabaseClient
                .from("projects")
                .select("id,name,city,category,summary,cover_image_url,progress,status,delivery,display_order")
                .eq("is_published", true)
                .order("display_order", { ascending: true }));
            if (error) throw error;
            projects = data ?? [];
        } catch {
            projects = [];
            projectLoadError = true;
        }
    }
    const list = window.getRobaProjectPreview ? window.getRobaProjectPreview(projects) : (projects.length ? projects : (window.ROBA_DEMO_PROJECTS ?? []));
    const dataNotice = document.getElementById("projects-data-notice");
    if (dataNotice) {
        const showingDemo = list.some((project) => project.demo);
        dataNotice.hidden = !showingDemo;
        dataNotice.textContent = showingDemo
            ? (projectLoadError
                ? "تعذر تحميل المشروعات المنشورة. المعروض الآن بيانات تجريبية للتوضيح فقط، ولا تمثل عروضًا متاحة."
                : "المعروض الآن بيانات تجريبية للتوضيح فقط، ولا تمثل عروضًا متاحة.")
            : "";
    }
    clearSkeletons(grid);
    grid.replaceChildren();
    if (!list.length) { if (empty) empty.hidden = false; return; }
    if (empty) empty.hidden = true;
    list.forEach((project, i) => grid.append(renderProjectCard(project, i)));
    addProjectOptions(window.ROBA_PREVIEW_MODE ? [] : list);
    requestAnimationFrame(() => {
        grid.querySelectorAll(".reveal").forEach((el) => el.classList.add("visible"));
    });
}

// ========== Project Dialog ==========
function openProjectDialog(project) {
    if (!projectDialog) return;
    activeProject = project;
    projectIntent = "booking";
    const cover = document.getElementById("project-dialog-cover");
    const meta = document.getElementById("project-dialog-meta");
    const title = document.getElementById("project-dialog-title");
    const summary = document.getElementById("project-dialog-summary");
    const dataBlock = document.getElementById("project-dialog-data");
    const percent = document.getElementById("project-dialog-percent");
    const progressBar = document.getElementById("project-dialog-progress");
    const facts = document.getElementById("project-dialog-facts");
    const milestones = document.getElementById("project-dialog-milestones");
    const note = document.getElementById("project-dialog-note");
    const actionTabs = document.querySelector(".project-action-tabs");
    const actionHint = document.getElementById("project-action-hint");
    const demoActionWarning = document.getElementById("project-action-demo-warning");

    if (cover) {
        if (project.cover_image_url) {
            cover.style.backgroundImage = `url("${project.cover_image_url}")`;
            cover.style.display = "";
        } else {
            cover.style.backgroundImage = "";
            cover.style.display = "none";
        }
    }
    if (meta) meta.textContent = [project.city, project.category].filter(Boolean).join(" · ");
    if (title) title.textContent = project.name || "تفاصيل المشروع";
    if (summary) summary.textContent = project.summary || "تعرّف على تفاصيل المشروع وتواصل مع فريق رُبى.";

    const hasData = project.progress != null || project.status || project.delivery || project.units || project.area || project.priceFrom || project.price_from || project.minInvestment || project.min_investment;
    if (dataBlock) dataBlock.hidden = !hasData;

    if (hasData) {
        const value = project.progress != null ? Number(project.progress) : null;
        if (percent) percent.textContent = value != null ? `${value}%` : "—";
        if (progressBar) { progressBar.max = 100; progressBar.value = value ?? 0; }
        const factRows = [];
        if (project.status) factRows.push(["الحالة", project.status]);
        if (project.delivery) factRows.push(["التسليم المتوقع", monthYear(project.delivery)]);
        if (project.units) factRows.push(["نوع الوحدات", project.units]);
        if (project.area) factRows.push(["المساحات", project.area]);
        const price = project.priceFrom ?? project.price_from;
        if (price) factRows.push(["السعر يبدأ من", money(price)]);
        const dp = project.downPayment ?? project.down_payment;
        if (dp) factRows.push(["المقدم", dp]);
        const iy = project.installmentYears ?? project.installment_years;
        if (iy) factRows.push(["سنوات التقسيط", `${iy} سنوات`]);
        const er = project.expectedReturn ?? project.expected_return;
        if (er) factRows.push(["العائد المتوقع", er]);
        const mi = project.minInvestment ?? project.min_investment;
        if (mi) factRows.push(["أقل مبلغ استثمار", money(mi)]);
        if (facts) facts.replaceChildren(...factRows.map(([k, v]) => {
            const row = document.createElement("div");
            row.append(textNode("dt", "", k), textNode("dd", "", v));
            return row;
        }));
        if (milestones) {
            const list = Array.isArray(project.milestones) ? project.milestones : [];
            const states = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
            milestones.replaceChildren(...list.map((step) => {
                const item = document.createElement("li");
                item.append(textNode("span", "", step.title || ""), textNode("small", "", `${states[step.state] || ""} ${step.progress ?? 0}%`));
                return item;
            }));
            milestones.hidden = list.length === 0;
        }
    }
    if (note) note.hidden = !project.demo;
    if (actionTabs) actionTabs.hidden = Boolean(project.demo);
    if (projectActionForm) projectActionForm.hidden = Boolean(project.demo);
    if (demoActionWarning) demoActionWarning.hidden = !project.demo;
    if (actionHint) {
        actionHint.hidden = Boolean(project.demo);
        actionHint.textContent = "";
    }
    if (projectActionForm) {
        projectActionForm.reset();
        const messageEl = projectActionForm.querySelector(".project-action-message");
        if (messageEl) messageEl.textContent = "";
    }
    updateIntentTabs();
    if (!project.demo && actionHint) actionHint.hidden = false;
    if (!projectDialog.open) projectDialog.showModal();
    setTimeout(renderVisibleTurnstiles, 100);
}
function updateIntentTabs() {
    document.querySelectorAll(".project-action-tabs button").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn.dataset.intent === projectIntent));
    });
    const amountField = document.getElementById("project-amount-field");
    if (amountField) amountField.hidden = projectIntent !== "investment";
    const hint = document.getElementById("project-action-hint");
    if (hint) hint.textContent = projectIntent === "investment"
        ? "أدخل بياناتك وسيتواصل الفريق بفرص الاستثمار المناسبة."
        : "أدخل بياناتك وسيتواصل الفريق لتأكيد الحجز.";
    const submit = document.getElementById("project-action-submit");
    if (submit) submit.innerHTML = (projectIntent === "investment" ? "أرسل طلب الاستثمار" : "أرسل طلب الحجز") + ' <span>←</span>';
}
document.querySelectorAll(".project-action-tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
        projectIntent = btn.dataset.intent === "investment" ? "investment" : "booking";
        updateIntentTabs();
    });
});
projectActionForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeProject) return;
    const submitBtn = document.getElementById("project-action-submit");
    const messageEl = projectActionForm.querySelector(".project-action-message");
    const name = projectActionForm.elements.name.value.trim();
    const phone = projectActionForm.elements.phone.value.trim();
    const amount = projectActionForm.elements.amount?.value ?? "";
    if (!name || !phone) {
        if (messageEl) { messageEl.textContent = "أدخل الاسم ورقم الهاتف."; messageEl.style.color = "#a3231b"; }
        return;
    }
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "جارٍ الإرسال..."; }
    if (messageEl) messageEl.textContent = "";
    try {
        await dataProvider.submitProjectAction(projectActionForm, {
            intent: projectIntent, name, phone,
            projectId: activeProject.id, projectName: activeProject.name, amount
        });
        if (messageEl) { messageEl.textContent = "تم استلام طلبك، سيتواصل الفريق معك قريبًا."; messageEl.style.color = "#1c6b3a"; }
        projectActionForm.reset();
        setTimeout(() => projectDialog?.close(), 1800);
    } catch (error) {
        if (messageEl) { messageEl.textContent = requestErrorMessage(error); messageEl.style.color = "#a3231b"; }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = (projectIntent === "investment" ? "أرسل طلب الاستثمار" : "أرسل طلب الحجز") + ' <span>←</span>';
        }
    }
});
document.querySelector(".project-dialog-close")?.addEventListener("click", () => projectDialog?.close());
projectDialog?.addEventListener("click", (e) => { if (e.target === projectDialog) projectDialog.close(); });

// ========== Gallery ==========
const galleryDialog = document.getElementById("gallery-dialog");
let galleryState = { items: [], index: 0 };
function openGallery(project) {
    if (!galleryDialog) return;
    galleryState.items = projectMedia(project);
    galleryState.index = 0;
    const titleEl = document.getElementById("gallery-dialog-title");
    if (titleEl) titleEl.textContent = project.name || "معرض المشروع";
    renderGallery();
    if (!galleryDialog.open) galleryDialog.showModal();
}
function renderGallery() {
    const track = document.getElementById("gallery-track");
    const dots = document.getElementById("gallery-dots");
    if (!track || !dots) return;
    const items = galleryState.items;
    if (!items.length) {
        track.replaceChildren(textNode("div", "gallery-empty", "لا توجد وسائط."));
        dots.replaceChildren();
        return;
    }
    const current = items[galleryState.index];
    track.replaceChildren();

    const wrapper = document.createElement("div");
    wrapper.className = "gallery-item";

    if (current.type === "video") {
        const video = document.createElement("video");
        video.src = current.url;
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        if (current.poster) video.poster = current.poster;
        wrapper.append(video);
    } else {
        const img = document.createElement("img");
        img.src = current.url;
        img.alt = "";
        wrapper.append(img);
    }
    track.append(wrapper);

    dots.replaceChildren(...items.map((_, i) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "gallery-dot";
        dot.setAttribute("aria-current", i === galleryState.index ? "true" : "false");
        dot.setAttribute("aria-label", `عرض العنصر ${i + 1}`);
        dot.addEventListener("click", () => { galleryState.index = i; renderGallery(); });
        return dot;
    }));
}
document.querySelector(".gallery-prev")?.addEventListener("click", () => {
    if (!galleryState.items.length) return;
    galleryState.index = (galleryState.index - 1 + galleryState.items.length) % galleryState.items.length;
    renderGallery();
});
document.querySelector(".gallery-next")?.addEventListener("click", () => {
    if (!galleryState.items.length) return;
    galleryState.index = (galleryState.index + 1) % galleryState.items.length;
    renderGallery();
});
document.querySelector(".gallery-dialog-close")?.addEventListener("click", () => galleryDialog?.close());
galleryDialog?.addEventListener("click", (e) => { if (e.target === galleryDialog) galleryDialog.close(); });

// ========== Client Auth Dialog ==========
function openAuthDialog(mode = "login") {
    if (!clientAuthDialog) return;
    setClientAuthMode(mode);
    const statusEl = document.getElementById("client-login-status");
    if (statusEl) { statusEl.textContent = ""; statusEl.style.color = ""; }
    if (!clientAuthDialog.open) clientAuthDialog.showModal();
    setTimeout(renderVisibleTurnstiles, 100);
}
function setClientAuthMode(mode) {
    clientAuthMode = mode === "register" ? "register" : "login";
    const title = document.getElementById("client-dialog-title");
    const intro = document.getElementById("client-auth-intro");
    const submit = document.getElementById("client-auth-submit");
    const toggle = document.getElementById("client-auth-mode-toggle");
    const forgot = document.getElementById("forgot-password-btn");
    const registerFields = document.getElementById("client-register-fields");
    const password = document.getElementById("client-login-password");
    const nameInput = document.getElementById("client-register-name");
    const phoneInput = document.getElementById("client-number");
    const usernameInput = document.getElementById("client-username");
    const identifierInput = document.getElementById("client-email");
    const identifierLabel = document.getElementById("client-identifier-label");

    if (title) title.textContent = clientAuthMode === "register" ? "إنشاء حساب جديد" : "تسجيل الدخول";
    if (intro) intro.textContent = clientAuthMode === "register"
        ? "أنشئ حسابك لمتابعة مشروعاتك ومواعيدك." : "أدخل بريدك الإلكتروني أو اسم المستخدم وكلمة المرور.";
    if (submit) submit.innerHTML = (clientAuthMode === "register" ? "إنشاء الحساب" : "تسجيل الدخول") + ' <span>←</span>';
    if (toggle) toggle.textContent = clientAuthMode === "register" ? "لديك حساب؟ سجّل الدخول" : "ليس لديك حساب؟ أنشئ حسابًا جديدًا";
    if (registerFields) registerFields.hidden = clientAuthMode !== "register";
    if (forgot) forgot.hidden = clientAuthMode === "register";
    if (password) password.autocomplete = clientAuthMode === "register" ? "new-password" : "current-password";
    if (identifierInput) {
        identifierInput.type = clientAuthMode === "register" ? "email" : "text";
        identifierInput.inputMode = clientAuthMode === "register" ? "email" : "text";
        identifierInput.autocomplete = clientAuthMode === "register" ? "email" : "username";
        identifierInput.placeholder = clientAuthMode === "register" ? "email@example.com" : "البريد الإلكتروني أو اسم المستخدم";
    }
    if (identifierLabel) identifierLabel.textContent = clientAuthMode === "register" ? "البريد الإلكتروني" : "البريد الإلكتروني أو اسم المستخدم";
    if (nameInput) nameInput.required = clientAuthMode === "register";
    if (phoneInput) phoneInput.required = clientAuthMode === "register";
    if (usernameInput) usernameInput.required = clientAuthMode === "register";
}
clientAuthModeToggle?.addEventListener("click", () => {
    setClientAuthMode(clientAuthMode === "login" ? "register" : "login");
});
document.getElementById("forgot-password-btn")?.addEventListener("click", async () => {
    const email = document.getElementById("client-email")?.value.trim();
    const statusEl = document.getElementById("client-login-status");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (statusEl) { statusEl.textContent = "أدخل بريدك الإلكتروني لإرسال رابط إعادة التعيين."; statusEl.style.color = "#a3231b"; }
        return;
    }
    if (!supabaseClient) return;
    const captchaToken = captchaFor(clientLoginForm);
    if (backendConfig.turnstileSiteKey && !captchaToken) {
        if (statusEl) { statusEl.textContent = "أكمل خطوة التحقق الأمني أولاً."; statusEl.style.color = "#a3231b"; }
        return;
    }
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/reset-password.html`, captchaToken
        });
        if (error) throw error;
        if (statusEl) { statusEl.textContent = "تم إرسال رابط إعادة التعيين إلى بريدك."; statusEl.style.color = "#1c6b3a"; }
    } catch (error) {
        if (statusEl) { statusEl.textContent = authErrorMessage(error); statusEl.style.color = "#a3231b"; }
    } finally {
        resetCaptcha(clientLoginForm);
    }
});
document.querySelector("#client-auth-dialog .client-dialog-close")?.addEventListener("click", () => clientAuthDialog?.close());
clientAuthDialog?.addEventListener("click", (e) => { if (e.target === clientAuthDialog) clientAuthDialog.close(); });

clientLoginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById("client-login-status");
    const submitBtn = document.getElementById("client-auth-submit");
    if (!supabaseClient) {
        if (statusEl) { statusEl.textContent = "الاتصال بقاعدة البيانات غير متاح."; statusEl.style.color = "#a3231b"; }
        return;
    }
    const identifier = document.getElementById("client-email").value.trim();
    const password = document.getElementById("client-login-password").value;
    const captchaToken = captchaFor(clientLoginForm);
    if (backendConfig.turnstileSiteKey && !captchaToken) {
        if (statusEl) { statusEl.textContent = "أكمل خطوة التحقق الأمني أولاً."; statusEl.style.color = "#a3231b"; }
        return;
    }
    if (statusEl) { statusEl.textContent = ""; statusEl.style.color = ""; }
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "جارٍ..."; }
    sessionStorage.setItem("login_source", "site");
    try {
        if (clientAuthMode === "register") {
            const email = identifier;
            const fullName = document.getElementById("client-register-name")?.value.trim();
            const phone = document.getElementById("client-number")?.value.trim();
            const username = document.getElementById("client-username")?.value.trim().toLowerCase();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("أدخل بريدًا إلكترونيًا صحيحًا.");
            if (!fullName || fullName.length < 2) throw new Error("الاسم قصير جدًا.");
            if (!username || !/^[a-z0-9_.-]{3,32}$/.test(username)) {
                throw new Error("اسم المستخدم يجب أن يكون 3-32 حرفًا (حروف إنجليزية، أرقام، _ . -).");
            }

            const options = { data: { full_name: fullName, phone, username } };
            if (captchaToken) options.captchaToken = captchaToken;
            const { data, error } = await supabaseClient.auth.signUp({ email, password, options });
            if (error) throw error;

            if (!data?.session) {
                if (statusEl) { statusEl.textContent = "تم إنشاء الحساب. يرجى تأكيد بريدك الإلكتروني."; statusEl.style.color = "#1c6b3a"; }
                return;
            }
        } else {
            if (!identifier || !password) throw new Error("أدخل بيانات تسجيل الدخول.");
            if (identifier.includes("@")) {
                const authOptions = {};
                if (captchaToken) authOptions.captchaToken = captchaToken;
                const { error } = await supabaseClient.auth.signInWithPassword({ email: identifier, password, options: authOptions });
                if (error) throw error;
            } else {
                const { data, error } = await supabaseClient.functions.invoke("username-login", {
                    body: { username: identifier.toLowerCase(), password, captcha_token: captchaToken }
                });
                if (error || !data?.session?.access_token || !data?.session?.refresh_token) {
                    throw new Error("تعذر تسجيل الدخول. تحقق من البيانات وحاول مجددًا.");
                }
                const { error: sessionError } = await supabaseClient.auth.setSession({
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token
                });
                if (sessionError) throw sessionError;
            }
        }
    } catch (error) {
        sessionStorage.removeItem("login_source");
        if (statusEl) { statusEl.textContent = authErrorMessage(error); statusEl.style.color = "#a3231b"; }
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = (clientAuthMode === "register" ? "إنشاء الحساب" : "تسجيل الدخول") + ' <span>←</span>';
        }
        resetCaptcha(clientLoginForm);
    }
});

// ========== Client Session ==========
async function setClientSession(session) {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => setClientSession(session), { once: true });
        return;
    }
    const user = session?.user ?? null;
    activeClientUserId = user?.id ?? null;
    const navLabel = document.getElementById("nav-client-account-label");
    if (navLabel) {
        navLabel.textContent = user
            ? (user.user_metadata?.full_name || user.email?.split("@")[0] || "حسابي")
            : "تسجيل الدخول";
    }
    const statusEl = document.getElementById("client-account-status");
    if (statusEl) {
        statusEl.textContent = user
            ? `مرحبًا ${user.user_metadata?.full_name || user.email?.split("@")[0] || ""}. يمكنك متابعة مشروعاتك ومواعيدك.`
            : "";
    }
    document.querySelectorAll("[data-client-only]").forEach((el) => { el.hidden = !user; });
    const signOutBtn = document.getElementById("client-sign-out");
    if (signOutBtn) signOutBtn.hidden = !user;
    const portalGrid = document.querySelector(".portal-grid");
    if (portalGrid) portalGrid.classList.toggle("is-guest", !user);
    if (user) await loadClientDashboard(user);
    else clearClientDashboard();
}

async function loadClientDashboard(user) {
    if (!user || !supabaseClient) return;
    try {
        const results = await Promise.allSettled([
            withTimeout(supabaseClient
                .from("project_access")
                .select("project_id,projects(id,name,city,summary,progress,status,delivery)")
                .eq("user_id", user.id)),
            withTimeout(supabaseClient
                .from("appointment_requests")
                .select("*")
                .eq("user_id", user.id)
                .order("preferred_at", { ascending: false })
                .limit(10))
        ]);
        const projectList = document.getElementById("client-project-list");
        const projectEmpty = document.getElementById("client-project-empty");
        if (projectList && projectEmpty) {
            projectList.replaceChildren();
            const r = results[0];
            const projects = r.status === "fulfilled" && !r.value.error
                ? (r.value.data ?? []).map((row) => row.projects).filter(Boolean) : [];
            if (projects.length) {
                projectEmpty.hidden = true;
                projectList.hidden = false;
                projects.forEach((p) => {
                    const card = document.createElement("div");
                    card.className = "client-project-item";
                    const title = textNode("h4", "", p.name || "مشروع");
                    const meta = textNode("p", "", [p.city, p.status].filter(Boolean).join(" · "));
                    const bar = document.createElement("progress");
                    bar.max = 100;
                    bar.value = Number(p.progress) || 0;
                    bar.className = "roba-progress";
                    card.append(title, meta, bar);
                    projectList.append(card);
                });
            } else {
                projectEmpty.hidden = false;
                projectList.hidden = true;
            }
        }
        const apptList = document.getElementById("client-appointment-list");
        if (apptList) {
            apptList.replaceChildren();
            const r = results[1];
            const rows = r.status === "fulfilled" && !r.value.error ? (r.value.data ?? []) : [];
            if (rows.length) {
                const states = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };
                rows.slice(0, 5).forEach((item) => {
                    const row = document.createElement("div");
                    row.className = "client-appointment-row";
                    const dateStr = item.preferred_at ? new Date(item.preferred_at).toLocaleDateString("ar-EG", { dateStyle: "medium" }) : "";
                    row.textContent = `${dateStr} — ${states[item.status] || "قيد المتابعة"}`;
                    apptList.append(row);
                });
            }
        }
    } catch (error) {
        console.warn("dashboard load error", error);
    }
}
function clearClientDashboard() {
    const projectList = document.getElementById("client-project-list");
    const projectEmpty = document.getElementById("client-project-empty");
    if (projectList) { projectList.replaceChildren(); projectList.hidden = true; }
    if (projectEmpty) projectEmpty.hidden = false;
    const apptList = document.getElementById("client-appointment-list");
    if (apptList) apptList.replaceChildren();
}

navClientAccount?.addEventListener("click", () => {
    if (activeClientUserId) {
        window.location.href = "account.html";
    } else {
        sessionStorage.setItem("login_source", "site");
        openAuthDialog("login");
    }
});
document.getElementById("client-sign-out")?.addEventListener("click", async () => {
    if (!supabaseClient) return;
    await supabaseClient.auth.signOut();
    localStorage.removeItem("roba_logged_in");
    sessionStorage.removeItem("roba_gate_passed");
    sessionStorage.removeItem("login_source");
    window.location.reload();
});

// ========== Contact form ==========
form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    const name = form.elements.name.value.trim();
    const phone = form.elements.phone.value.trim();
    const projectId = form.elements.project.value;
    const projectLabel = form.elements.project.selectedOptions[0]?.textContent ?? "";
    if (!name || !phone) {
        if (message) { message.textContent = "أدخل الاسم ورقم الهاتف."; message.style.color = "#a3231b"; }
        return;
    }
    if (submit) { submit.disabled = true; submit.innerHTML = "جارٍ الإرسال..."; }
    if (message) { message.textContent = ""; message.style.color = ""; }
    try {
        await dataProvider.sendContactRequest(form, { name, phone, project: projectId, projectLabel });
        if (message) { message.textContent = "تم استلام طلبك، سيتواصل معك الفريق قريبًا."; message.style.color = "#1c6b3a"; }
        form.reset();
    } catch (error) {
        if (message) { message.textContent = requestErrorMessage(error); message.style.color = "#a3231b"; }
    } finally {
        if (submit) { submit.disabled = false; submit.innerHTML = 'أرسل طلبك <span>←</span>'; }
    }
});

// ========== Appointment form ==========
appointmentForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = appointmentForm.querySelector('button[type="submit"]');
    const message = appointmentForm.querySelector(".appointment-message");
    const type = appointmentForm.elements.type.value;
    const projectId = appointmentForm.elements.project.value;
    const name = appointmentForm.elements.name.value.trim();
    const phone = appointmentForm.elements.phone.value.trim();
    const date = appointmentForm.elements.date.value;
    const time = appointmentForm.elements.time.value;
    if (!type || !name || !phone || !date || !time) {
        if (message) { message.textContent = "أكمل جميع الحقول المطلوبة."; message.style.color = "#a3231b"; }
        return;
    }
    const preferredAt = new Date(`${date}T${time}:00`).toISOString();
    const typeLabels = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
    const typeLabel = typeLabels[type] || type;
    const projectLabel = appointmentForm.elements.project.selectedOptions[0]?.textContent ?? "";
    if (submit) { submit.disabled = true; submit.innerHTML = "جارٍ الإرسال..."; }
    if (message) { message.textContent = ""; message.style.color = ""; }
    try {
        await dataProvider.createAppointment(appointmentForm, {
            type, name, phone, preferredAt,
            preferredLabel: `${date} ${time}`,
            project: projectId, projectLabel, typeLabel
        });
        if (message) { message.textContent = "تم استلام طلب الموعد، سيتم التواصل لتأكيده."; message.style.color = "#1c6b3a"; }
        appointmentForm.reset();
    } catch (error) {
        if (message) { message.textContent = requestErrorMessage(error); message.style.color = "#a3231b"; }
    } finally {
        if (submit) { submit.disabled = false; submit.innerHTML = 'إرسال طلب الموعد <span>←</span>'; }
    }
});

// ========== Chat ==========
chatLauncher?.addEventListener("click", () => {
    if (!chatPanel) return;
    const isOpen = !chatPanel.hidden;
    chatPanel.hidden = isOpen;
    chatLauncher.setAttribute("aria-expanded", String(!isOpen));
    if (!isOpen) setTimeout(renderVisibleTurnstiles, 100);
});
document.querySelector(".chat-close")?.addEventListener("click", () => {
    if (chatPanel) chatPanel.hidden = true;
    chatLauncher?.setAttribute("aria-expanded", "false");
});
chatForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = chatForm.querySelector('button[type="submit"]');
    const note = chatForm.querySelector(".chat-action-note");
    const name = chatForm.elements.name.value.trim();
    const phone = chatForm.elements.phone.value.trim();
    const text = chatForm.elements.message.value.trim();
    if (!name || !phone || !text) {
        if (note) { note.textContent = "أدخل الاسم والهاتف والرسالة."; note.style.color = "#a3231b"; }
        return;
    }
    if (submit) submit.disabled = true;
    if (note) { note.textContent = "جارٍ الإرسال..."; note.style.color = ""; }
    try {
        await dataProvider.sendMessage(chatForm, { name, phone, text });
        if (note) { note.textContent = "تم إرسال استفسارك، سيتواصل الفريق قريبًا."; note.style.color = "#1c6b3a"; }
        chatForm.reset();
        const messages = document.getElementById("chat-messages");
        if (messages) {
            messages.append(textNode("p", "chat-bubble user-bubble", text));
            messages.scrollTop = messages.scrollHeight;
        }
    } catch (error) {
        if (note) { note.textContent = requestErrorMessage(error); note.style.color = "#a3231b"; }
    } finally {
        if (submit) submit.disabled = false;
    }
});

// ========== requestErrorMessage ==========
function requestErrorMessage(error) {
    const code = error?.message || "";
    const messages = {
        captcha_required: "أكمل خطوة التحقق الأمني أولاً.",
        rate_limit_exceeded: "تم إرسال طلبات كثيرة. حاول بعد قليل.",
        request_timeout: "انتهت مهلة الإرسال. تحقق من اتصالك وحاول مجددًا.",
        backend_configuration_missing: "خدمة الإرسال غير مهيأة. تواصل معنا عبر البريد.",
        invalid_payload: "تحقق من الحقول المطلوبة.",
        request_failed: "تعذر إرسال الطلب، حاول مرة أخرى.",
    };
    return messages[code] || code || "تعذر إرسال الطلب، حاول مرة أخرى.";
}

// ========== Header scroll, menu, progress, year ==========
window.addEventListener("scroll", () => {
    if (header) header.classList.toggle("scrolled", window.scrollY > 40);
    if (scrollProgress) {
        const sh = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = sh > 0 ? Math.min(window.scrollY / sh, 1) : 0;
        scrollProgress.style.transform = `scaleX(${ratio})`;
    }
}, { passive: true });
menuToggle?.addEventListener("click", () => {
    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!isOpen));
    navigation?.classList.toggle("open", !isOpen);
});
navigation?.querySelectorAll("a").forEach((item) => item.addEventListener("click", () => {
    menuToggle?.setAttribute("aria-expanded", "false");
    navigation?.classList.remove("open");
}));
const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

// ========== Auth success toast ==========
document.getElementById("auth-success-close")?.addEventListener("click", () => {
    if (authSuccessToast) authSuccessToast.hidden = true;
});

function initializeRevealAnimations() {
    const elements = Array.from(document.querySelectorAll(".reveal:not(.visible)"));
    if (!elements.length) return;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!("IntersectionObserver" in window) || reduceMotion) {
        elements.forEach((element) => element.classList.add("visible"));
        return;
    }

    const observer = new IntersectionObserver((entries, currentObserver) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("visible");
            entry.target.classList.remove("reveal-pending");
            currentObserver.unobserve(entry.target);
        });
    }, { threshold: 0.08, rootMargin: "0px 0px -40px 0px" });

    elements.forEach((element) => {
        element.classList.add("reveal-pending");
        observer.observe(element);
    });
}

// ========== Init ==========
function initApp() {
    initializeRevealAnimations();
    initializeTurnstile();
    if (document.getElementById("project-grid")) loadPublishedProjects();
    document.querySelectorAll("dialog").forEach((dialog) => {
        dialog.addEventListener("toggle", () => {
            if (dialog.open) setTimeout(renderVisibleTurnstiles, 100);
        });
    });
}
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
} else {
    initApp();
}
