/* =========================================================
   رُبى — سكربت الواجهة
   نسخة مُصلحة: تعمل على index.html و projects.html
   ========================================================= */
(function () {
    "use strict";

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const CONTACT_EMAIL = "hello@roba-realestate.com";
    const config = window.ROBA_CONFIG || {};
    const supabaseUrl = String(config.supabaseUrl || "").replace(/\/$/, "");
    const publishableKey = config.publishableKey || "";
    const turnstileSiteKey = config.turnstileSiteKey || "";
    const hasBackend = Boolean(supabaseUrl && publishableKey);

    let supabaseClient = null;
    if (hasBackend && window.supabase && typeof window.supabase.createClient === "function") {
        try {
            supabaseClient = window.supabase.createClient(supabaseUrl, publishableKey, {
                auth: {
                    storage: window.localStorage,
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });
        } catch (error) {
            console.warn("تعذر تهيئة اتصال Supabase:", error);
        }
    }

    /* ---------------------------------------------------------
       أدوات مساعدة
       --------------------------------------------------------- */
    function textNode(tagName, className, text) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        element.textContent = text == null ? "" : text;
        return element;
    }

    function setStatus(element, text, state) {
        if (!element) return;
        element.textContent = text || "";
        element.classList.remove("is-error", "is-success", "is-pending");
        if (state) element.classList.add(`is-${state}`);
    }

    function clearStatus(element) {
        if (!element) return;
        element.textContent = "";
        element.classList.remove("is-error", "is-success", "is-pending");
    }

    const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
    const money = (value) => `${Number(value).toLocaleString("en-US")} ج.م`;
    const monthYear = (value) => new Date(value).toLocaleDateString("ar-EG-u-nu-latn", { month: "long", year: "numeric" });

    function withTimeout(promise, milliseconds = 12000) {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = window.setTimeout(() => reject(new Error("request_timeout")), milliseconds);
        });
        return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timer));
    }

    function isVisible(element) {
        if (!element) return false;
        if (element.closest("[hidden]")) return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function createRequestId() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
            const random = (Math.random() * 16) | 0;
            return (char === "x" ? random : (random & 0x3) | 0x8).toString(16);
        });
    }

    function openEmailDraft(subject, body) {
        window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }

    /* ---------------------------------------------------------
       1) شاشة اللوجو وبوابة الترحيب
       --------------------------------------------------------- */
    function initSplashAndGate() {
        const splash = $("#splash-screen");
        const gate = $("#welcome-gate");
        const isLogged = localStorage.getItem("roba_logged_in") === "true";
        const gatePassed = sessionStorage.getItem("roba_gate_passed") === "true";
        const wantsLogin = window.location.hash === "#login";
        const delay = (isLogged || gatePassed || wantsLogin) ? 300 : 1700;

        window.setTimeout(() => {
            if (splash) splash.classList.add("hidden");
            if (wantsLogin || isLogged || gatePassed) {
                if (gate) gate.classList.add("hidden");
                if (wantsLogin) openAuthDialog("login");
                return;
            }
            if (gate) gate.classList.remove("hidden");
        }, delay);
    }

    function hideGate() {
        const gate = $("#welcome-gate");
        if (gate) gate.classList.add("hidden");
        sessionStorage.setItem("roba_gate_passed", "true");
    }

    $("#gate-show-login-btn")?.addEventListener("click", () => {
        hideGate();
        openAuthDialog("login");
    });

    $("#gate-browse-btn")?.addEventListener("click", () => {
        hideGate();
    });

    /* ---------------------------------------------------------
       2) نافذة حساب العميل (دخول / تسجيل / استعادة)
       --------------------------------------------------------- */
    const clientAuthDialog = $("#client-auth-dialog");
    const clientLoginForm = $("#client-login-form");
    const clientRegisterFields = $("#client-register-fields");
    const clientAuthModeToggle = $("#client-auth-mode-toggle");
    const clientAuthSubmit = $("#client-auth-submit");
    const clientLoginStatus = $("#client-login-status");
    let clientAuthMode = "login";

    function setClientAuthMode(mode) {
        clientAuthMode = mode === "register" ? "register" : "login";
        const isRegistering = clientAuthMode === "register";
        if (clientRegisterFields) clientRegisterFields.hidden = !isRegistering;
        $$("#client-register-fields input").forEach((input) => {
            input.required = isRegistering;
        });
        const title = $("#client-dialog-title");
        if (title) title.textContent = isRegistering ? "إنشاء حساب جديد" : "تسجيل الدخول";
        const intro = $("#client-auth-intro");
        if (intro) {
            intro.textContent = isRegistering
                ? "أدخل بياناتك لإنشاء حساب يتابع مشروعاتك ومواعيدك."
                : "أدخل بريدك الإلكتروني وكلمة المرور.";
        }
        if (clientAuthSubmit) {
            clientAuthSubmit.innerHTML = isRegistering ? "إنشاء الحساب <span>←</span>" : "تسجيل الدخول <span>←</span>";
        }
        if (clientAuthModeToggle) {
            clientAuthModeToggle.textContent = isRegistering ? "لديك حساب؟ سجّل الدخول" : "ليس لديك حساب؟ أنشئ حسابًا جديدًا";
        }
        const forgot = $("#forgot-password-btn");
        if (forgot) forgot.hidden = isRegistering;
        clearStatus(clientLoginStatus);
        ensureTurnstileFor(clientLoginForm);
    }

    function openAuthDialog(mode) {
        if (!clientAuthDialog) return;
        setClientAuthMode(mode || "login");
        if (!clientAuthDialog.open) clientAuthDialog.showModal();
        window.setTimeout(() => ensureTurnstileFor(clientLoginForm), 60);
    }

    function closeAuthDialog() {
        if (clientAuthDialog?.open) clientAuthDialog.close();
    }

    function authErrorMessage(error) {
        const message = String(error && error.message ? error.message : "");
        if (/Invalid login credentials/i.test(message)) return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
        if (/Email not confirmed/i.test(message)) return "يرجى تأكيد بريدك الإلكتروني أولًا ثم حاول مرة أخرى.";
        if (/User already registered/i.test(message)) return "هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول.";
        if (/Password should be at least/i.test(message)) return "كلمة المرور يجب أن تكون 8 أحرف على الأقل.";
        if (/New password should be different/i.test(message)) return "كلمة المرور الجديدة يجب أن تختلف عن القديمة.";
        if (/For security purposes/i.test(message)) return "محاولات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مجددًا.";
        if (/Auth session missing/i.test(message)) return "انتهت صلاحية الجلسة. اطلب رابط استعادة جديدًا من نافذة الدخول.";
        if (/rate limit|too many requests/i.test(message)) return "محاولات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مجددًا.";
        if (/Failed to fetch|NetworkError|network/i.test(message)) return "تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.";
        return message || "حدث خطأ غير متوقع، حاول مرة أخرى.";
    }

    clientAuthModeToggle?.addEventListener("click", () => {
        setClientAuthMode(clientAuthMode === "login" ? "register" : "login");
    });

    $(".client-dialog-close")?.addEventListener("click", closeAuthDialog);
    clientAuthDialog?.addEventListener("click", (event) => {
        if (event.target === clientAuthDialog) closeAuthDialog();
    });

    clientLoginForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!supabaseClient) {
            setStatus(clientLoginStatus, "اتصال قاعدة البيانات غير متاح حاليًا. تواصل معنا عبر البريد.", "error");
            return;
        }
        const data = new FormData(clientLoginForm);
        const email = String(data.get("email") || "").trim();
        const password = String(data.get("password") || "");
        const fullName = String(data.get("full_name") || "").trim();
        const phone = String(data.get("phone") || "").trim();

        if (!email || !password) {
            setStatus(clientLoginStatus, "أكمل البريد الإلكتروني وكلمة المرور.", "error");
            return;
        }

        const captchaToken = captchaFor(clientLoginForm);
        if (turnstileSiteKey && !captchaToken) {
            const slot = clientLoginForm.querySelector("[data-turnstile]");
            if (slot && slot.dataset.failed === "1") {
                setStatus(clientLoginStatus, "تعذر تشغيل التحقق الأمني على هذا العنوان. أعد تحميل الصفحة، وإن تكرر الأمر تواصل معنا على hello@roba-realestate.com.", "error");
                return;
            }
            setStatus(clientLoginStatus, "أكمل خطوة التحقق الأمني أولًا.", "error");
            ensureTurnstileFor(clientLoginForm);
            return;
        }

        if (clientAuthSubmit) clientAuthSubmit.disabled = true;
        setStatus(clientLoginStatus, "جارٍ المعالجة...", "pending");

        try {
            if (clientAuthMode === "register") {
                const { data: signUpData, error } = await supabaseClient.auth.signUp({
                    email,
                    password,
                    options: {
                        data: { full_name: fullName || email.split("@")[0], phone },
                        captchaToken
                    }
                });
                if (error) throw error;
                if (!signUpData?.session) {
                    setStatus(clientLoginStatus, "تم إنشاء الحساب. افتح بريدك لتأكيد الحساب ثم سجّل الدخول.", "success");
                    setClientAuthMode("login");
                    if (clientLoginForm.elements.email) clientLoginForm.elements.email.value = email;
                    return;
                }
                setStatus(clientLoginStatus, "تم إنشاء الحساب وتسجيل الدخول.", "success");
            } else {
                const { error } = await supabaseClient.auth.signInWithPassword({
                    email,
                    password,
                    options: { captchaToken }
                });
                if (error) throw error;
                setStatus(clientLoginStatus, "تم تسجيل الدخول بنجاح.", "success");
            }
        } catch (error) {
            setStatus(clientLoginStatus, authErrorMessage(error), "error");
            resetCaptcha(clientLoginForm);
        } finally {
            if (clientAuthSubmit) clientAuthSubmit.disabled = false;
        }
    });

    $("#forgot-password-btn")?.addEventListener("click", async () => {
        const email = String(clientLoginForm?.elements.email?.value || "").trim();
        if (!email) {
            setStatus(clientLoginStatus, "اكتب بريدك الإلكتروني أولًا ثم اضغط «نسيت كلمة المرور».", "error");
            clientLoginForm?.elements.email?.focus();
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setStatus(clientLoginStatus, "اكتب بريدًا إلكترونيًا صحيحًا.", "error");
            clientLoginForm?.elements.email?.focus();
            return;
        }
        if (!supabaseClient) {
            setStatus(clientLoginStatus, "اتصال الحسابات غير متاح حاليًا.", "error");
            return;
        }
        const button = $("#forgot-password-btn");
        if (button) button.disabled = true;
        setStatus(clientLoginStatus, "جارٍ إرسال رابط استعادة كلمة المرور...", "pending");
        try {
            const redirectTo = new URL("reset-password.html", window.location.href).href.split("#")[0];
            const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo });
            if (error) throw error;
            setStatus(clientLoginStatus, "أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.", "success");
        } catch (error) {
            setStatus(clientLoginStatus, authErrorMessage(error), "error");
        } finally {
            if (button) button.disabled = false;
        }
    });

    /* ---------------------------------------------------------
       3) التحقق الأمني (Turnstile) — تهيئة كسولة عند الظهور فقط
       --------------------------------------------------------- */
    let turnstileLoader = null;

    function loadTurnstile() {
        if (!turnstileSiteKey) return Promise.resolve(false);
        if (window.turnstile) return Promise.resolve(true);
        if (turnstileLoader) return turnstileLoader;
        turnstileLoader = new Promise((resolve) => {
            const script = document.createElement("script");
            script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
            script.async = true;
            script.defer = true;
            script.onload = () => resolve(Boolean(window.turnstile));
            script.onerror = () => resolve(false);
            document.head.append(script);
            window.setTimeout(() => resolve(Boolean(window.turnstile)), 8000);
        });
        return turnstileLoader;
    }

    function captchaFor(formElement) {
        return formElement?.querySelector("[data-turnstile]")?.dataset.token || "";
    }

    function resetCaptcha(formElement) {
        const slot = formElement?.querySelector("[data-turnstile]");
        if (!slot) return;
        delete slot.dataset.token;
        if (slot.dataset.widgetId && window.turnstile) {
            try {
                window.turnstile.reset(slot.dataset.widgetId);
            } catch (error) {
                /* تجاهل */
            }
        }
    }

    function ensureTurnstileFor(formElement) {
        const slot = formElement?.querySelector("[data-turnstile]");
        if (!slot || !turnstileSiteKey) return;
        if (slot.dataset.widgetId) return;
        if (!isVisible(slot)) return;
        loadTurnstile().then((ready) => {
            if (!ready) {
                // السكربت محجوب أو فشل تحميله — نسمح بالمسار البديل عبر البريد
                slot.dataset.failed = "1";
                return;
            }
            if (slot.dataset.widgetId) return;
            try {
                const widgetId = window.turnstile.render(slot, {
                    sitekey: turnstileSiteKey,
                    theme: "light",
                    size: "flexible",
                    callback: (token) => {
                        slot.dataset.token = token;
                        delete slot.dataset.failed;
                    },
                    "expired-callback": () => { delete slot.dataset.token; },
                    "error-callback": () => {
                        delete slot.dataset.token;
                        slot.dataset.failed = "1";
                        const form = slot.closest("form");
                        const status = form?.querySelector(".form-message, .appointment-message, .project-action-message, .chat-action-note, #client-login-status");
                        // لا نطمس رسالة نتيجة الإرسال إن كانت ظاهرة بالفعل
                        if (status && !status.textContent.trim()) {
                            setStatus(status, "تعذر تشغيل التحقق الأمني على هذا العنوان. أعد المحاولة أو أرسل طلبك عبر البريد.", "error");
                        }
                    }
                });
                slot.dataset.widgetId = widgetId;
            } catch (error) {
                /* Turnstile قد يرفض إعادة الرسم — لا نعطّل النموذج */
            }
        });
    }

    function ensureVisibleTurnstiles() {
        $$("[data-turnstile]").forEach((slot) => {
            const form = slot.closest("form");
            if (form) ensureTurnstileFor(form);
        });
    }

    /* ---------------------------------------------------------
       4) إرسال الطلبات
       --------------------------------------------------------- */
    async function submitRequest(formElement, payload, fallbackSubject, fallbackBody, optionalKeys) {
        if (!hasBackend || !supabaseClient) {
            openEmailDraft(fallbackSubject, fallbackBody);
            return { transport: "email" };
        }

        const captchaToken = captchaFor(formElement);
        if (turnstileSiteKey && !captchaToken) {
            const slot = formElement?.querySelector("[data-turnstile]");
            // التحقق الأمني لا يعمل على هذا النطاق/محجوب → نكمل بمسودة بريد بدل طريق مسدود
            if (slot && slot.dataset.failed === "1") {
                openEmailDraft(fallbackSubject, fallbackBody);
                return { transport: "email", degraded: "captcha" };
            }
            ensureTurnstileFor(formElement);
            throw new Error("captcha_required");
        }

        const { data: sessionData } = await supabaseClient.auth.getSession();
        const headers = { apikey: publishableKey, "Content-Type": "application/json" };
        if (sessionData?.session?.access_token) headers.Authorization = `Bearer ${sessionData.session.access_token}`;

        const fingerprint = JSON.stringify(payload);
        if (formElement && formElement.dataset.requestFingerprint !== fingerprint) {
            formElement.dataset.requestId = createRequestId();
            formElement.dataset.requestFingerprint = fingerprint;
        }
        if (formElement?.dataset.requestId) headers["X-Request-ID"] = formElement.dataset.requestId;

        const body = Object.assign({ website: formElement?.elements?.website?.value || "" }, payload);
        if (captchaToken) body.captcha_token = captchaToken;

        const post = async (data) => {
            try {
                return await fetch(`${supabaseUrl}/functions/v1/submit-request`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify(data),
                    signal: AbortSignal.timeout(12000)
                });
            } catch (error) {
                throw new Error("network_failed");
            }
        };

        let response = await post(body);
        let result = await response.json().catch(() => ({}));

        // حقول اختيارية قد ترفضها نسخة قديمة من الدالة — نعيد المحاولة بدونها
        if (response.status === 400 && Array.isArray(optionalKeys) && optionalKeys.length) {
            optionalKeys.forEach((key) => { delete body[key]; });
            response = await post(body);
            result = await response.json().catch(() => ({}));
        }

        // الدالة غير منشورة على المشروع بعد → نكمل بمسودة بريد بدل طريق مسدود
        if (response.status === 404) {
            resetCaptcha(formElement);
            openEmailDraft(fallbackSubject, fallbackBody);
            return { transport: "email", degraded: "endpoint" };
        }

        if (!response.ok) {
            resetCaptcha(formElement);
            throw new Error(result.error || `http_${response.status}`);
        }

        if (formElement) {
            delete formElement.dataset.requestId;
            delete formElement.dataset.requestFingerprint;
        }
        resetCaptcha(formElement);
        return Object.assign({ transport: "api" }, result);
    }

    function requestErrorMessage(error) {
        const messages = {
            backend_configuration_missing: "إعداد اتصال الموقع غير مكتمل. تواصل معنا عبر البريد أو الهاتف.",
            captcha_required: "أكمل خطوة التحقق الأمني من فضلك.",
            captcha_failed: "تعذر التحقق الأمني. حدّث الصفحة وحاول مرة أخرى.",
            rate_limit_exceeded: "وصلت طلبات كثيرة من نفس الرقم. حاول بعد ساعة.",
            invalid_phone: "تحقق من رقم الهاتف ثم أعد المحاولة.",
            network_failed: "تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.",
            request_timeout: "استغرق الطلب وقتًا أطول من المتوقع. أعد المحاولة.",
            invalid_input: "راجع البيانات المدخلة ثم أعد المحاولة."
        };
        return messages[error && error.message] || "تعذر إرسال الطلب الآن. حاول مرة أخرى أو تواصل معنا هاتفيًا.";
    }

    function successMessage(result) {
        if (result.transport === "email") {
            if (result.degraded === "captcha") {
                return "تعذر التحقق الأمني على هذا العنوان، فتحنا لك مسودة بريد لإكمال الطلب.";
            }
            if (result.degraded === "endpoint") {
                return "الإرسال المباشر غير مفعّل بعد، فتحنا لك مسودة بريد لإكمال الطلب.";
            }
            return "ستفتح مسودة بريد لإكمال إرسال طلبك.";
        }
        return "وصل طلبك إلى فريق رُبى، وسيتواصل معك قريبًا.";
    }

    const dataProvider = {
        createAppointment(formElement, appointment) {
            return submitRequest(
                formElement,
                {
                    type: "appointment",
                    name: appointment.name,
                    phone: appointment.phone,
                    appointment_type: appointment.type,
                    preferred_at: appointment.preferredAt,
                    project: appointment.projectId || undefined,
                    project_interest: appointment.projectName || undefined
                },
                "طلب موعد عقاري | رُبى",
                [
                    `الاسم: ${appointment.name}`,
                    `الهاتف: ${appointment.phone}`,
                    `نوع الموعد: ${appointment.typeLabel}`,
                    `التاريخ والوقت المفضل: ${appointment.preferredLabel}`,
                    `المشروع: ${appointment.projectName || "غير محدد"}`
                ].join("\n"),
                ["project_interest"]
            );
        },
        sendMessage(formElement, message) {
            return submitRequest(
                formElement,
                { type: "support", name: message.name, phone: message.phone, message: message.text },
                "استفسار عقاري | رُبى",
                [`الاسم: ${message.name}`, `الهاتف: ${message.phone}`, `الاستفسار: ${message.text}`].join("\n")
            );
        },
        sendContactRequest(formElement, request) {
            if (request.projectId) {
                return submitRequest(
                    formElement,
                    { type: "contact", name: request.name, phone: request.phone, project: request.projectId },
                    "طلب تواصل | رُبى",
                    [`الاسم: ${request.name}`, `الهاتف: ${request.phone}`, `المشروع: ${request.projectName || "غير محدد"}`].join("\n")
                );
            }
            // مشروع تجريبي أو غير محدد: نرسله كاستفسار حتى لا يُرفض المعرّف
            return submitRequest(
                formElement,
                {
                    type: "support",
                    name: request.name,
                    phone: request.phone,
                    message: request.projectName ? `مهتم بمشروع: ${request.projectName}` : "طلب تواصل عام"
                },
                "طلب تواصل | رُبى",
                [`الاسم: ${request.name}`, `الهاتف: ${request.phone}`, `المشروع: ${request.projectName || "غير محدد"}`].join("\n")
            );
        }
    };

    /* ---------------------------------------------------------
       5) المشروعات
       --------------------------------------------------------- */
    const PROJECT_FIELDS = [
        "id", "name", "city", "category", "summary", "cover_image_url", "status",
        "display_order", "progress", "delivery", "units", "area", "price_from",
        "down_payment", "installment_years", "expected_return", "min_investment",
        "media", "is_published"
    ];

    async function fetchProjects(limit) {
        if (!supabaseClient) return [];
        let fields = PROJECT_FIELDS.slice();
        let filterPublished = true;
        let orderBy = true;

        for (let attempt = 0; attempt < 8; attempt += 1) {
            let query = supabaseClient.from("projects").select(fields.join(","));
            if (filterPublished) query = query.eq("is_published", true);
            if (orderBy) query = query.order("display_order", { ascending: true });
            const { data, error } = await withTimeout(query.limit(limit));

            if (!error) return Array.isArray(data) ? data : [];

            const missing = /column\s+(?:\w+\.)?"?(\w+)"?\s+does not exist/i.exec(error.message || "");
            if (!missing) return [];
            const column = missing[1];
            if (column === "is_published") filterPublished = false;
            else if (column === "display_order") orderBy = false;
            else fields = fields.filter((field) => field !== column);
            if (!fields.length) return [];
        }
        return [];
    }

    function projectMedia(project) {
        const items = Array.isArray(project.media)
            ? project.media.filter((item) => item && item.url && (item.type === "video" || item.type === "image"))
            : [];
        if (items.length) return items;
        if (project.cover_image_url) return [{ type: "image", url: project.cover_image_url }];
        return [];
    }

    const projectDialog = $("#project-dialog");
    const projectActionForm = $("#project-action-form");
    let activeProject = null;
    let projectIntent = "booking";

    function buildGalleryButton(project, media) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "project-gallery-btn";
        button.setAttribute("aria-label", `شاهد صور وفيديوهات ${project.name}`);
        const hasVideo = media.some((item) => item.type === "video");
        button.append(
            textNode("span", "project-gallery-icon", hasVideo ? "▶" : "⌗"),
            textNode("span", "", String(media.length))
        );
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            openGallery(project);
        });
        return button;
    }

    function projectLinkTarget(project) {
        const key = isUuid(project.id) ? project.id : String(project.id || "");
        return `index.html?project=${encodeURIComponent(key)}#projects`;
    }

    function renderProjectCard(project, index, options) {
        const settings = options || {};
        const card = document.createElement("article");
        card.className = "project-card reveal";

        const imageWrap = document.createElement("div");
        imageWrap.className = "project-image-wrap";

        const link = document.createElement("a");
        link.className = `project-image project-live-${(index % 4) + 1}`;
        link.setAttribute("aria-label", `عرض تفاصيل ${project.name}`);

        if (settings.linkToIndex) {
            link.href = projectLinkTarget(project);
        } else {
            link.href = "#projects";
            link.addEventListener("click", (event) => {
                event.preventDefault();
                openProjectDialog(project, index);
            });
        }

        if (project.cover_image_url) {
            try {
                const imageUrl = new URL(project.cover_image_url);
                if (imageUrl.protocol === "https:") {
                    const image = document.createElement("img");
                    image.src = imageUrl.href;
                    image.alt = "";
                    image.loading = "lazy";
                    link.append(image);
                }
            } catch (error) {
                /* رابط غير صالح — نعتمد على الخلفية الافتراضية */
            }
        }

        const arrow = document.createElement("span");
        arrow.className = "project-arrow";
        arrow.textContent = "↖";
        link.append(arrow);

        if (project.status) link.append(textNode("span", "project-status-badge", project.status));
        imageWrap.append(link);

        if (project.demo) imageWrap.append(textNode("span", "project-demo-badge", "بيانات تجريبية"));

        const media = projectMedia(project);
        if (media.length && !settings.linkToIndex) imageWrap.append(buildGalleryButton(project, media));

        const meta = document.createElement("div");
        meta.className = "project-meta";
        meta.append(
            textNode("span", "", project.city || "مشروعات رُبى"),
            textNode("span", "", project.category || "سكني")
        );

        const title = textNode("h3", "", project.name);
        const summary = textNode("p", "", project.summary || "تعرّف على تفاصيل المشروع وتواصل مع فريق رُبى.");
        card.append(imageWrap, meta, title, summary);

        if (project.progress != null) {
            const line = document.createElement("div");
            line.className = "project-card-progress";
            const head = document.createElement("div");
            head.className = "roba-progress-line";
            head.append(textNode("span", "", "نسبة الإنشاءات"), textNode("b", "", `${project.progress}%`));
            const bar = document.createElement("progress");
            bar.className = "roba-progress";
            bar.max = 100;
            bar.value = project.progress;
            bar.setAttribute("aria-label", `نسبة تنفيذ ${project.name}`);
            line.append(head, bar);
            if (project.delivery) line.append(textNode("small", "", `التسليم المتوقع: ${monthYear(project.delivery)}`));
            card.append(line);
        }

        if (settings.linkToIndex) {
            const open = document.createElement("a");
            open.className = "project-open";
            open.href = projectLinkTarget(project);
            open.textContent = "عرض التفاصيل والحجز ←";
            card.append(open);
        } else {
            const open = textNode("button", "project-open", "عرض التفاصيل والحجز ←");
            open.type = "button";
            open.addEventListener("click", () => openProjectDialog(project, index));
            card.append(open);
        }

        return card;
    }

    function setProjectIntent(intent) {
        projectIntent = intent === "investment" ? "investment" : "booking";
        const investing = projectIntent === "investment";

        $$("[data-intent]").forEach((tab) => {
            tab.setAttribute("aria-pressed", String(tab.dataset.intent === projectIntent));
        });

        const amountField = $("#project-amount-field");
        const amountSelect = amountField?.querySelector("select");
        if (amountField) amountField.hidden = !investing;
        if (amountSelect) amountSelect.disabled = !investing;

        const submit = $("#project-action-submit");
        if (submit) {
            submit.innerHTML = investing ? "أرسل طلب الاستثمار <span>←</span>" : "أرسل طلب الحجز <span>←</span>";
        }

        const hint = $("#project-action-hint");
        const project = activeProject || {};
        if (hint) {
            if (investing) {
                hint.textContent = project.expectedReturn
                    ? `عائد متوقع ${project.expectedReturn}، وأقل مبلغ للاستثمار ${money(project.minInvestment)}.`
                    : "اترك بياناتك وسيعرض عليك الفريق فرص الاستثمار المتاحة.";
            } else {
                hint.textContent = project.priceFrom
                    ? `أسعار الوحدات تبدأ من ${money(project.priceFrom)}، بمقدم ${project.downPayment || "—"} وتقسيط حتى ${project.installmentYears || "—"} سنوات.`
                    : "اترك بياناتك وسيتواصل معك الفريق لعرض الوحدات المتاحة.";
            }
        }
    }

    function openProjectDialog(project, index) {
        if (!projectDialog) return;
        activeProject = project;
        const order = Number.isFinite(index) ? index : 0;

        const cover = $("#project-dialog-cover");
        if (cover) {
            cover.className = `project-dialog-cover project-live-${(order % 4) + 1}`;
            cover.replaceChildren();
            if (project.cover_image_url) {
                try {
                    const imageUrl = new URL(project.cover_image_url);
                    if (imageUrl.protocol === "https:") {
                        const image = document.createElement("img");
                        image.src = imageUrl.href;
                        image.alt = "";
                        cover.append(image);
                    }
                } catch (error) {
                    /* تجاهل */
                }
            }
            const dialogMedia = projectMedia(project);
            if (dialogMedia.length) cover.append(buildGalleryButton(project, dialogMedia));
        }

        const meta = $("#project-dialog-meta");
        if (meta) meta.textContent = [project.city, project.category].filter(Boolean).join("، ");
        const title = $("#project-dialog-title");
        if (title) title.textContent = project.name;
        const summary = $("#project-dialog-summary");
        if (summary) summary.textContent = project.summary || "تواصل مع فريق رُبى لمعرفة تفاصيل المشروع.";

        const data = $("#project-dialog-data");
        if (data) data.hidden = project.progress == null;

        if (project.progress != null) {
            const percent = $("#project-dialog-percent");
            if (percent) percent.textContent = `${project.progress}%`;
            const bar = $("#project-dialog-progress");
            if (bar) bar.value = project.progress;

            const facts = [
                ["حالة المشروع", project.status],
                ["التسليم المتوقع", project.delivery && monthYear(project.delivery)],
                ["نوع الوحدات", project.units],
                ["المساحات", project.area],
                ["أسعار تبدأ من", project.priceFrom && money(project.priceFrom)],
                ["المقدم", project.downPayment],
                ["التقسيط", project.installmentYears && `حتى ${project.installmentYears} سنوات`],
                ["عائد الاستثمار المتوقع", project.expectedReturn]
            ].filter(([, value]) => value);

            const factsList = $("#project-dialog-facts");
            if (factsList) {
                factsList.replaceChildren(...facts.map(([label, value]) => {
                    const row = document.createElement("div");
                    row.append(textNode("dt", "", label), textNode("dd", "", value));
                    return row;
                }));
            }

            const states = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
            const milestones = $("#project-dialog-milestones");
            if (milestones) {
                milestones.replaceChildren(...(project.milestones || []).map((step) => {
                    const item = document.createElement("li");
                    item.append(
                        textNode("span", "", step.title),
                        textNode("small", "", `${states[step.state] || ""} ${step.progress}%`)
                    );
                    return item;
                }));
            }

            const note = $("#project-dialog-note");
            if (note) note.hidden = !project.demo;
        }

        if (projectActionForm) {
            projectActionForm.reset();
            const message = projectActionForm.querySelector(".project-action-message");
            clearStatus(message);
        }
        setProjectIntent("booking");
        if (!projectDialog.open) projectDialog.showModal();
        ensureTurnstileFor(projectActionForm);
    }

    $$("[data-intent]").forEach((tab) => {
        tab.addEventListener("click", () => setProjectIntent(tab.dataset.intent));
    });
    $(".project-dialog-close")?.addEventListener("click", () => projectDialog?.close());
    projectDialog?.addEventListener("click", (event) => {
        if (event.target === projectDialog) projectDialog.close();
    });

    projectActionForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const request = Object.fromEntries(new FormData(projectActionForm).entries());
        const investing = projectIntent === "investment";
        const status = projectActionForm.querySelector(".project-action-message");
        const submit = $("#project-action-submit");

        if (!request.name || !request.phone) {
            setStatus(status, "أدخل الاسم ورقم الهاتف.", "error");
            return;
        }

        const text = `${investing ? "طلب استثمار" : "طلب حجز وحدة"} في مشروع ${activeProject?.name || ""}` +
            (investing && request.amount ? ` — المبلغ المتوقع: ${request.amount}` : "");

        setStatus(status, "جارٍ إرسال طلبك...", "pending");
        if (submit) submit.disabled = true;
        try {
            const result = await dataProvider.sendMessage(projectActionForm, {
                name: request.name,
                phone: request.phone,
                text
            });
            setStatus(status, successMessage(result), "success");
            if (result.transport === "api") projectActionForm.reset();
        } catch (error) {
            setStatus(status, requestErrorMessage(error), "error");
        } finally {
            if (submit) submit.disabled = false;
        }
    });

    /* ---------------------------------------------------------
       6) معرض الصور
       --------------------------------------------------------- */
    const galleryDialog = $("#gallery-dialog");
    const galleryTrack = $("#gallery-track");
    const galleryDots = $("#gallery-dots");
    const galleryTitle = $("#gallery-dialog-title");
    let galleryItems = [];

    function renderGalleryDots(count, activeIndex) {
        if (!galleryDots) return;
        galleryDots.replaceChildren(...Array.from({ length: count }, (_, index) => {
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "gallery-dot";
            dot.setAttribute("aria-label", `الانتقال إلى الوسائط ${index + 1}`);
            dot.setAttribute("aria-current", String(index === activeIndex));
            dot.addEventListener("click", () => scrollGalleryTo(index));
            return dot;
        }));
    }

    function scrollGalleryTo(index) {
        const item = galleryTrack?.children[Math.max(0, Math.min(index, galleryItems.length - 1))];
        item?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }

    function currentGalleryIndex() {
        const dots = $$(".gallery-dot", galleryDots || document);
        const active = dots.findIndex((dot) => dot.getAttribute("aria-current") === "true");
        return active === -1 ? 0 : active;
    }

    function openGallery(project) {
        if (!galleryDialog || !galleryTrack) return;
        galleryItems = projectMedia(project);
        if (!galleryItems.length) return;
        if (galleryTitle) galleryTitle.textContent = `صور وفيديوهات ${project.name}`;

        galleryTrack.replaceChildren(...galleryItems.map((item) => {
            const box = document.createElement("div");
            box.className = "gallery-item";
            try {
                const mediaUrl = new URL(item.url);
                if (mediaUrl.protocol !== "https:") return box;
                if (item.type === "video") {
                    const video = document.createElement("video");
                    video.src = mediaUrl.href;
                    video.controls = true;
                    video.playsInline = true;
                    video.preload = "metadata";
                    if (item.poster) {
                        try {
                            video.poster = new URL(item.poster).href;
                        } catch (error) {
                            /* تجاهل */
                        }
                    }
                    box.append(video);
                } else {
                    const image = document.createElement("img");
                    image.src = mediaUrl.href;
                    image.alt = "";
                    image.loading = "lazy";
                    box.append(image);
                }
            } catch (error) {
                /* تجاهل */
            }
            return box;
        }));

        renderGalleryDots(galleryItems.length, 0);
        const multi = galleryItems.length > 1;
        $$(".gallery-nav", galleryDialog).forEach((button) => { button.hidden = !multi; });
        if (galleryDots) galleryDots.hidden = !multi;
        if (!galleryDialog.open) galleryDialog.showModal();
        requestAnimationFrame(() => scrollGalleryTo(0));
    }

    galleryTrack?.addEventListener("scroll", () => {
        if (!galleryTrack.children.length) return;
        const trackRect = galleryTrack.getBoundingClientRect();
        const trackCenter = trackRect.left + trackRect.width / 2;
        let closest = 0;
        let closestDistance = Infinity;
        Array.from(galleryTrack.children).forEach((child, index) => {
            const rect = child.getBoundingClientRect();
            const distance = Math.abs((rect.left + rect.width / 2) - trackCenter);
            if (distance < closestDistance) {
                closestDistance = distance;
                closest = index;
            }
        });
        $$(".gallery-dot", galleryDots || document).forEach((dot, index) => {
            dot.setAttribute("aria-current", String(index === closest));
        });
    }, { passive: true });

    $(".gallery-prev")?.addEventListener("click", () => scrollGalleryTo(currentGalleryIndex() - 1));
    $(".gallery-next")?.addEventListener("click", () => scrollGalleryTo(currentGalleryIndex() + 1));
    $(".gallery-dialog-close")?.addEventListener("click", () => galleryDialog?.close());
    galleryDialog?.addEventListener("click", (event) => {
        if (event.target === galleryDialog) galleryDialog.close();
    });
    galleryDialog?.addEventListener("close", () => {
        galleryTrack?.querySelectorAll("video").forEach((video) => video.pause());
    });

    /* ---------------------------------------------------------
       7) تحميل المشروعات وربط القوائم
       --------------------------------------------------------- */
    let cachedProjects = [];

    function demoProjects() {
        return Array.isArray(window.ROBA_DEMO_PROJECTS) ? window.ROBA_DEMO_PROJECTS : [];
    }

    function mergeProjects(fromDatabase) {
        const list = fromDatabase.slice();
        if (list.length < 4) {
            const seen = new Set(list.map((project) => String(project.name || "").trim()));
            demoProjects().forEach((demo) => {
                if (list.length >= 4) return;
                if (seen.has(String(demo.name).trim())) return;
                list.push(demo);
            });
        }
        return list;
    }

    function fillProjectSelects(projects) {
        $$('select[name="project"]').forEach((select) => {
            const placeholder = select.querySelector("option");
            select.replaceChildren();
            if (placeholder) select.append(placeholder);
            projects.forEach((project) => {
                const option = document.createElement("option");
                option.value = isUuid(project.id) ? project.id : `demo:${project.id}`;
                option.dataset.name = project.name || "";
                option.dataset.demo = project.demo ? "1" : "0";
                option.textContent = project.name;
                select.append(option);
            });
        });
    }

    function resolveSelectedProject(select) {
        const option = select?.selectedOptions?.[0];
        if (!option || (!option.value && !option.dataset.name)) return { projectId: null, projectName: "" };
        return {
            projectId: isUuid(option.value) ? option.value : null,
            projectName: option.dataset.name || option.textContent.trim()
        };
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

    function revealCards(grid) {
        if (!grid) return;
        grid.querySelectorAll(".reveal").forEach((item, index) => {
            item.style.setProperty("--reveal-delay", `${Math.min(index, 3) * 70}ms`);
            requestAnimationFrame(() => item.classList.add("visible"));
        });
    }

    function showProjects(grid, emptyState, projects) {
        grid.replaceChildren(...projects.map((project, index) => renderProjectCard(project, index)));
        if (emptyState) emptyState.hidden = true;
        revealCards(grid);
    }

    async function loadPublishedProjects() {
        const grid = $("#project-grid");
        const emptyState = $("#projects-empty");
        if (!grid) return;

        addSkeletons(grid, 3, "project-skeleton");
        if (emptyState) emptyState.hidden = true;

        const fromDatabase = await fetchProjects(12).catch(() => []);
        cachedProjects = mergeProjects(fromDatabase);
        clearSkeletons(grid);

        fillProjectSelects(cachedProjects);

        if (!cachedProjects.length) {
            grid.replaceChildren();
            if (emptyState) emptyState.hidden = false;
            return;
        }
        showProjects(grid, emptyState, cachedProjects);
    }

    async function loadAllProjectsPage() {
        const grid = $("#all-projects-grid");
        const emptyState = $("#all-projects-empty");
        if (!grid) return;

        addSkeletons(grid, 4, "project-skeleton");
        const fromDatabase = await fetchProjects(60).catch(() => []);
        cachedProjects = mergeProjects(fromDatabase);
        clearSkeletons(grid);

        if (!cachedProjects.length) {
            grid.replaceChildren();
            if (emptyState) emptyState.hidden = false;
            return;
        }
        grid.replaceChildren(...cachedProjects.map((project, index) => renderProjectCard(project, index, { linkToIndex: true })));
        revealCards(grid);
    }

    /* ---------------------------------------------------------
       8) بوابة العميل على الصفحة الرئيسية
       --------------------------------------------------------- */
    async function loadClientDashboard(user) {
        const projectEmpty = $("#client-project-empty");
        const projectList = $("#client-project-list");
        const docEmpty = $("#client-documents-empty");
        const docList = $("#client-document-list");
        const appointmentList = $("#client-appointment-list");
        const projectStatus = $("#client-project-status");

        if (!projectEmpty || !projectList || !docList) return;

        clearSkeletons(projectList);
        clearSkeletons(docList);
        clearSkeletons(appointmentList);

        if (!supabaseClient || !user) {
            projectEmpty.hidden = false;
            projectList.hidden = true;
            projectList.replaceChildren();
            if (docEmpty) docEmpty.hidden = false;
            docList.replaceChildren();
            appointmentList?.replaceChildren();
            if (projectStatus) projectStatus.textContent = "متابعة محدثة";
            return;
        }

        addSkeletons(projectList, 2, "dashboard-skeleton");
        projectEmpty.hidden = true;

        try {
            const [accessResult, appointmentsResult, documentsResult] = await withTimeout(Promise.all([
                supabaseClient
                    .from("project_access")
                    .select("project_id,projects(id,name,city,summary,progress,delivery)")
                    .eq("user_id", user.id),
                supabaseClient
                    .from("appointment_requests")
                    .select("id,preferred_at,appointment_type,status,project_interest")
                    .eq("user_id", user.id)
                    .order("preferred_at", { ascending: false })
                    .limit(20),
                supabaseClient
                    .from("project_documents")
                    .select("*")
                    .limit(20)
            ]));

            clearSkeletons(projectList);
            projectList.replaceChildren();

            const rows = accessResult.error ? [] : (accessResult.data || []);
            rows.forEach((row) => {
                const project = row.projects;
                if (!project) return;
                const card = document.createElement("article");
                card.className = "client-project-item";
                card.append(textNode("h4", "", project.name), textNode("p", "", project.city || "—"));
                if (project.progress != null) {
                    const line = document.createElement("div");
                    line.className = "roba-progress-line";
                    line.append(textNode("span", "", "نسبة الإنشاءات"), textNode("b", "", `${project.progress}%`));
                    const bar = document.createElement("progress");
                    bar.className = "roba-progress";
                    bar.max = 100;
                    bar.value = project.progress;
                    card.append(line, bar);
                }
                projectList.append(card);
            });

            projectList.hidden = projectList.childElementCount === 0;
            projectEmpty.hidden = projectList.childElementCount > 0;
            if (projectStatus) {
                projectStatus.textContent = rows.length ? `${rows.length} مشروع مرتبط` : "لا توجد مشروعات مرتبطة";
            }

            if (appointmentList) {
                appointmentList.replaceChildren();
                const types = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
                const states = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };
                const appointments = appointmentsResult.error ? [] : (appointmentsResult.data || []);
                appointments.slice(0, 5).forEach((item) => {
                    const row = document.createElement("p");
                    const date = new Date(item.preferred_at).toLocaleDateString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" });
                    row.textContent = `${types[item.appointment_type] || "موعد"} — ${date} (${states[item.status] || "قيد المتابعة"})`;
                    appointmentList.append(row);
                });
            }

            // مركز المستندات: الجدول قد لا يكون موجودًا بعد
            docList.replaceChildren();
            const documents = documentsResult.error ? [] : (documentsResult.data || []);
            documents.forEach((doc) => {
                const title = doc.title || doc.name || doc.file_name || "مستند";
                const url = doc.url || doc.file_url || doc.public_url || "";
                const item = document.createElement("div");
                item.className = "client-document-item";
                item.append(textNode("span", "", title));
                if (url && /^https:/.test(url)) {
                    const link = document.createElement("a");
                    link.href = url;
                    link.target = "_blank";
                    link.rel = "noopener";
                    link.textContent = "فتح";
                    item.append(link);
                }
                docList.append(item);
            });
            if (docEmpty) docEmpty.hidden = documents.length > 0;
        } catch (error) {
            clearSkeletons(projectList);
            projectEmpty.hidden = false;
            if (docEmpty) docEmpty.hidden = false;
        }
    }

    /* ---------------------------------------------------------
       9) حالة الجلسة
       --------------------------------------------------------- */
    const adminCacheKey = (userId) => `roba_role_${userId}`;

    async function resolveIsAdmin(user) {
        if (!user || !supabaseClient) return false;
        const cached = sessionStorage.getItem(adminCacheKey(user.id));
        if (cached) return cached === "admin";

        let isAdmin = false;
        try {
            const rpc = await supabaseClient.rpc("is_admin");
            if (!rpc.error && typeof rpc.data === "boolean") {
                isAdmin = rpc.data;
            } else {
                const result = await supabaseClient
                    .from("client_profiles")
                    .select("role")
                    .eq("id", user.id)
                    .maybeSingle();
                isAdmin = !result.error && result.data?.role === "admin";
            }
        } catch (error) {
            isAdmin = false;
        }
        sessionStorage.setItem(adminCacheKey(user.id), isAdmin ? "admin" : "member");
        return isAdmin;
    }

    function applyAdminVisibility(isAdmin) {
        const adminBtn = $("#nav-admin-btn");
        if (adminBtn) adminBtn.style.display = isAdmin ? "inline-block" : "none";
    }

    function setClientSession(session) {
        const user = session?.user || null;
        const signOutButton = $("#client-sign-out");
        const status = $("#client-account-status");
        const accountLabel = $("#nav-client-account-label");

        if (accountLabel) accountLabel.textContent = user ? "حسابي" : "تسجيل الدخول";
        if (signOutButton) signOutButton.hidden = !user;
        $$("[data-client-only]").forEach((item) => { item.hidden = !user; });
        $(".portal-grid")?.classList.toggle("is-guest", !user);

        if (status) {
            if (user) {
                const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "عميلنا العزيز";
                setStatus(status, `أهلًا ${name} — حسابك متصل.`, "success");
            } else {
                clearStatus(status);
            }
        }

        if (!user) applyAdminVisibility(false);
        void loadClientDashboard(user);
    }

    function showToast(title, subtitle) {
        const toast = $("#auth-success-toast");
        if (!toast) return;
        const strong = toast.querySelector("b");
        const small = toast.querySelector("small");
        if (strong && title) strong.textContent = title;
        if (small && subtitle) small.textContent = subtitle;
        toast.hidden = false;
        window.clearTimeout(showToast.timer);
        showToast.timer = window.setTimeout(() => { toast.hidden = true; }, 4200);
    }

    $("#auth-success-close")?.addEventListener("click", () => {
        const toast = $("#auth-success-toast");
        if (toast) toast.hidden = true;
    });

    async function handleAuthEvent(event, session) {
        if (event === "SIGNED_OUT" || !session?.user) {
            localStorage.removeItem("roba_logged_in");
            applyAdminVisibility(false);
            setClientSession(null);
            return;
        }

        localStorage.setItem("roba_logged_in", "true");
        setClientSession(session);

        if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
            const isAdmin = await resolveIsAdmin(session.user);
            applyAdminVisibility(isAdmin);

            if (event === "SIGNED_IN") {
                const name = session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "عميلنا العزيز";
                closeAuthDialog();
                const gate = $("#welcome-gate");
                if (gate && !gate.classList.contains("hidden")) {
                    const successName = $("#gate-success-name");
                    if (successName) successName.textContent = `أهلًا بك يا ${name}`;
                    $("#gate-welcome-view")?.classList.remove("active");
                    $("#gate-success-view")?.classList.add("active");
                    window.setTimeout(hideGate, 1800);
                } else {
                    showToast("تم تسجيل الدخول بنجاح", `أهلًا ${name} — يمكنك متابعة مشروعاتك من بوابة الخدمات.`);
                }

                if (isAdmin) {
                    const choice = $("#admin-choice-dialog");
                    const choiceName = $("#admin-choice-name");
                    if (choiceName) choiceName.textContent = name;
                    if (choice && !choice.open) choice.showModal();
                }
            }
        }
    }

    if (supabaseClient) {
        supabaseClient.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY" || window.location.hash.includes("type=recovery")) {
                window.location.replace(`reset-password.html${window.location.search}${window.location.hash}`);
                return;
            }
            if (["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
                // لا نستدعي Supabase داخل قفل onAuthStateChange — نؤجل للدورة التالية
                window.setTimeout(() => { void handleAuthEvent(event, session); }, 0);
            }
        });

        supabaseClient.auth.getSession().then(({ data }) => {
            void handleAuthEvent("INITIAL_SESSION", data?.session || null);
        });
    } else {
        setClientSession(null);
    }

    $("#admin-choice-admin")?.addEventListener("click", () => { window.location.href = "admin.html"; });
    $("#admin-choice-user")?.addEventListener("click", () => { $("#admin-choice-dialog")?.close(); });

    $("#nav-client-account")?.addEventListener("click", async () => {
        if (!supabaseClient) {
            openAuthDialog("login");
            return;
        }
        const { data } = await supabaseClient.auth.getSession();
        if (data?.session?.user) {
            window.location.href = "account.html";
            return;
        }
        openAuthDialog("login");
    });

    $("#client-sign-out")?.addEventListener("click", async () => {
        if (!supabaseClient) return;
        const button = $("#client-sign-out");
        if (button) button.disabled = true;
        try {
            const { error } = await supabaseClient.auth.signOut();
            if (error) throw error;
            localStorage.removeItem("roba_logged_in");
            sessionStorage.removeItem("roba_gate_passed");
            sessionStorage.removeItem("login_source");
            showToast("تم تسجيل الخروج", "يمكنك تسجيل الدخول في أي وقت من أعلى الصفحة.");
        } catch (error) {
            setStatus($("#client-account-status"), error.message || "تعذر تسجيل الخروج. حاول مرة أخرى.", "error");
        } finally {
            if (button) button.disabled = false;
        }
    });

    /* ---------------------------------------------------------
       10) نماذج التواصل والموعد والدردشة
       --------------------------------------------------------- */
    const contactForm = $("#contact-form");
    const appointmentForm = $("#appointment-form");
    const chatPanel = $("#chat-panel");
    const chatLauncher = $(".chat-launcher");
    const chatForm = $("#chat-form");

    contactForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(contactForm).entries());
        const message = contactForm.querySelector(".form-message");
        const selected = resolveSelectedProject(contactForm.elements.project);

        if (!values.name || !values.phone) {
            setStatus(message, "أدخل الاسم ورقم الهاتف.", "error");
            return;
        }

        setStatus(message, "جارٍ إرسال طلبك...", "pending");
        try {
            const result = await dataProvider.sendContactRequest(contactForm, {
                name: values.name,
                phone: values.phone,
                projectId: selected.projectId,
                projectName: selected.projectName
            });
            setStatus(message, successMessage(result), "success");
            if (result.transport === "api") contactForm.reset();
        } catch (error) {
            setStatus(message, requestErrorMessage(error), "error");
        }
    });

    const appointmentDate = appointmentForm?.querySelector('[name="date"]');
    if (appointmentDate) appointmentDate.min = new Date().toISOString().slice(0, 10);

    appointmentForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(appointmentForm).entries());
        const status = appointmentForm.querySelector(".appointment-message");

        const requestedDate = new Date(`${values.date}T${values.time}:00`);
        if (!Number.isFinite(requestedDate.getTime())) {
            setStatus(status, "اختر التاريخ والوقت من القائمة.", "error");
            return;
        }
        const selected = resolveSelectedProject(appointmentForm.elements.project);

        setStatus(status, "جارٍ إرسال طلب الموعد...", "pending");
        try {
            const result = await dataProvider.createAppointment(appointmentForm, {
                name: values.name,
                phone: values.phone,
                type: values.type,
                typeLabel: appointmentForm.elements.type.selectedOptions[0]?.textContent || values.type,
                preferredAt: requestedDate.toISOString(),
                preferredLabel: `${values.date} ${appointmentForm.elements.time.selectedOptions[0]?.textContent || values.time}`,
                projectId: selected.projectId,
                projectName: selected.projectName
            });
            setStatus(status, successMessage(result), "success");
            if (result.transport === "api") appointmentForm.reset();
        } catch (error) {
            setStatus(status, requestErrorMessage(error), "error");
        }
    });

    function setChatOpen(open) {
        if (!chatPanel || !chatLauncher) return;
        chatPanel.hidden = !open;
        chatLauncher.setAttribute("aria-expanded", String(open));
        if (open) window.setTimeout(() => ensureTurnstileFor(chatForm), 80);
    }

    chatLauncher?.addEventListener("click", () => setChatOpen(chatPanel?.hidden));
    $(".chat-close")?.addEventListener("click", () => setChatOpen(false));

    chatForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(chatForm).entries());
        const text = String(values.message || "").trim();
        const status = chatPanel?.querySelector(".chat-action-note");

        if (!text) {
            setStatus(status, "اكتب استفسارك أولًا.", "error");
            return;
        }

        setStatus(status, "جارٍ إرسال استفسارك...", "pending");
        try {
            const result = await dataProvider.sendMessage(chatForm, {
                name: values.name,
                phone: values.phone,
                text
            });
            setStatus(status, successMessage(result), "success");
            if (result.transport === "api") chatForm.reset();
        } catch (error) {
            setStatus(status, requestErrorMessage(error), "error");
        }
    });

    /* ---------------------------------------------------------
       11) سلوك الصفحة (قائمة، تمرير، ظهور تدريجي)
       --------------------------------------------------------- */
    const header = $(".site-header");
    const menuToggle = $(".menu-toggle");
    const navigation = $(".main-nav");
    const scrollProgress = $(".scroll-progress span");

    function updateHeader() {
        header?.classList.toggle("scrolled", window.scrollY > 30);
        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        const progress = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
        if (scrollProgress) scrollProgress.style.width = `${progress}%`;
    }

    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader, { passive: true });
    updateHeader();

    function closeMenu() {
        menuToggle?.setAttribute("aria-expanded", "false");
        navigation?.classList.remove("open");
    }

    menuToggle?.addEventListener("click", () => {
        const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
        menuToggle.setAttribute("aria-expanded", String(!isOpen));
        navigation?.classList.toggle("open", !isOpen);
    });

    $$("a, button", navigation || document.createElement("div")).forEach((item) => {
        item.addEventListener("click", closeMenu);
    });

    document.addEventListener("click", (event) => {
        if (!navigation?.classList.contains("open")) return;
        if (navigation.contains(event.target) || menuToggle?.contains(event.target)) return;
        closeMenu();
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeMenu();
    });

    if ("IntersectionObserver" in window) {
        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add("visible");
                observer.unobserve(entry.target);
            });
        }, { threshold: 0.12 });
        $$(".reveal").forEach((element) => revealObserver.observe(element));
    } else {
        $$(".reveal").forEach((element) => element.classList.add("visible"));
    }

    const year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    /* ---------------------------------------------------------
       12) الروابط الذكية (#login، ?project=)
       --------------------------------------------------------- */
    function findProjectByKey(key) {
        if (!key) return null;
        const decoded = decodeURIComponent(key);
        return cachedProjects.find((project) => String(project.id) === decoded) ||
            cachedProjects.find((project) => String(project.name) === decoded) ||
            null;
    }

    async function applyDeepLink() {
        const params = new URLSearchParams(window.location.search);
        const projectKey = params.get("project");
        if (!projectKey || !$("#project-grid")) return;
        if (!cachedProjects.length) await loadPublishedProjects();
        const project = findProjectByKey(projectKey);
        if (project) {
            const index = cachedProjects.indexOf(project);
            window.setTimeout(() => openProjectDialog(project, index), 250);
            return;
        }
        const select = $("#contact-form")?.elements?.project;
        if (select) {
            const option = Array.from(select.options).find((item) => item.dataset.name === projectKey);
            if (option) select.value = option.value;
        }
        if (window.location.hash !== "#contact") window.location.hash = "#contact";
    }

    function handleHash() {
        const hash = window.location.hash.replace("#", "");
        if (hash === "login") {
            hideGate();
            openAuthDialog("login");
        }
        if (hash === "reset-done") {
            hideGate();
            openAuthDialog("login");
            setStatus(clientLoginStatus, "تم تحديث كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.", "success");
        }
    }

    window.addEventListener("hashchange", handleHash);

    /* ---------------------------------------------------------
       13) بدء التشغيل
       --------------------------------------------------------- */
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initSplashAndGate);
    } else {
        initSplashAndGate();
    }

    handleHash();
    ensureVisibleTurnstiles();

    if ($("#project-grid")) {
        void loadPublishedProjects().then(applyDeepLink);
    }
    if ($("#all-projects-grid")) {
        void loadAllProjectsPage();
    }
})();
