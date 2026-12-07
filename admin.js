/* =========================================================
   رُبى — لوحة الإدارة
   ========================================================= */
(function () {
    "use strict";

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const config = window.ROBA_CONFIG || {};
    const supabaseUrl = String(config.supabaseUrl || "").replace(/\/$/, "");
    const publishableKey = config.publishableKey || "";

    const client = supabaseUrl && publishableKey && window.supabase?.createClient
        ? window.supabase.createClient(supabaseUrl, publishableKey, {
            auth: { storage: window.localStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        })
        : null;

    const main = $("#admin-main");
    let currentProjects = [];

    function showFatal(title, message) {
        if (!main) return;
        main.hidden = false;
        main.replaceChildren();
        const box = document.createElement("div");
        box.className = "acc-card";
        const heading = document.createElement("h2");
        heading.textContent = title;
        const body = document.createElement("p");
        body.textContent = message;
        const actions = document.createElement("div");
        actions.className = "acc-empty-actions";
        const home = document.createElement("a");
        home.className = "acc-btn";
        home.href = "index.html";
        home.textContent = "العودة للموقع";
        const login = document.createElement("a");
        login.className = "acc-btn acc-btn-outline";
        login.href = "index.html#login";
        login.textContent = "تسجيل الدخول";
        actions.append(home, login);
        box.append(heading, body, actions);
        main.append(box);
    }

    async function isAdmin(user) {
        if (!user) return false;
        try {
            const rpc = await client.rpc("is_admin");
            if (!rpc.error && typeof rpc.data === "boolean") return rpc.data;
        } catch (error) {
            /* نكمل بالفحص المباشر */
        }
        try {
            const result = await client.from("client_profiles").select("role").eq("id", user.id).maybeSingle();
            return !result.error && result.data?.role === "admin";
        } catch (error) {
            return false;
        }
    }

    async function checkAccess() {
        if (!client) {
            showFatal("تعذر الاتصال بالخادم", "إعداد الاتصال بقاعدة البيانات غير مكتمل. راجع supabase-config.js.");
            return null;
        }
        const { data } = await client.auth.getSession();
        const user = data?.session?.user;
        if (!user) {
            window.location.replace("index.html#login");
            return null;
        }
        const allowed = await isAdmin(user);
        if (!allowed) {
            showFatal("هذه الصفحة للإدارة فقط", "حسابك لا يملك صلاحية إدارة. يمكنك متابعة مشروعاتك من صفحة حسابك.");
            return null;
        }
        if (main) main.hidden = false;
        return user;
    }

    // التبويبات
    $$(".admin-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            $$(".admin-tab").forEach((item) => item.classList.remove("active"));
            $$(".admin-section").forEach((section) => section.classList.remove("active"));
            tab.classList.add("active");
            const target = document.getElementById(tab.dataset.target);
            if (target) target.classList.add("active");
        });
    });

    async function loadClients() {
        const tbody = $("#clients-table tbody");
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="4">جارٍ التحميل...</td></tr>';

        const { data, error } = await client
            .from("client_profiles")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) {
            tbody.innerHTML = "";
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 4;
            cell.textContent = `تعذر تحميل بيانات العملاء: ${error.message}`;
            row.append(cell);
            tbody.append(row);
            return;
        }

        if (!data || !data.length) {
            tbody.innerHTML = '<tr><td colspan="4">لا يوجد عملاء حتى الآن.</td></tr>';
            return;
        }

        tbody.replaceChildren(...data.map((item) => {
            const row = document.createElement("tr");
            const name = document.createElement("td");
            name.textContent = item.full_name || "غير محدد";
            const email = document.createElement("td");
            email.dir = "ltr";
            email.textContent = item.email || "غير محدد";
            const phone = document.createElement("td");
            phone.dir = "ltr";
            phone.textContent = item.phone || "غير محدد";
            const date = document.createElement("td");
            date.textContent = item.created_at ? new Date(item.created_at).toLocaleDateString("ar-EG-u-nu-latn") : "—";
            row.append(name, email, phone, date);
            return row;
        }));
    }

    async function loadProjects() {
        const list = $("#admin-projects-list");
        if (!list) return;
        list.textContent = "جارٍ التحميل...";

        const { data, error } = await client.from("projects").select("*").order("display_order", { ascending: true });

        if (error) {
            list.textContent = `تعذر تحميل المشروعات: ${error.message}`;
            return;
        }

        currentProjects = data || [];
        if (!currentProjects.length) {
            list.textContent = "لا توجد مشروعات مسجلة بعد.";
            return;
        }

        list.replaceChildren(...currentProjects.map((project) => {
            const card = document.createElement("div");
            card.className = "admin-project-card";

            const title = document.createElement("h3");
            title.textContent = project.name || "بدون اسم";

            const badge = document.createElement("span");
            badge.className = `status-badge ${project.is_published ? "" : "draft"}`;
            badge.textContent = project.is_published ? "منشور" : "مسودة";

            const meta = document.createElement("p");
            meta.textContent = [project.city, project.category].filter(Boolean).join(" — ") || "بدون تصنيف";

            const summary = document.createElement("p");
            summary.textContent = project.summary || "لا يوجد وصف";

            const button = document.createElement("button");
            button.type = "button";
            button.className = "acc-btn acc-btn-outline edit-btn";
            button.style.marginTop = "auto";
            button.textContent = "تعديل المشروع";
            button.addEventListener("click", () => openEditDialog(project.id));

            card.append(title, badge, meta, summary, button);
            return card;
        }));
    }

    const dialog = $("#edit-project-dialog");
    const form = $("#edit-project-form");

    function openEditDialog(id) {
        const project = currentProjects.find((item) => String(item.id) === String(id));
        if (!project || !form) return;

        const statusEl = $("#edit-form-status");
        if (statusEl) {
            statusEl.textContent = "";
            statusEl.style.color = "";
        }

        const fields = [
            "id", "name", "city", "category", "status", "summary", "cover_image_url",
            "price_from", "down_payment", "installment_years", "units", "area",
            "expected_return", "min_investment", "display_order"
        ];
        fields.forEach((field) => {
            const input = form.elements[field];
            if (!input) return;
            input.value = project[field] == null ? "" : project[field];
        });
        if (form.elements.is_published) form.elements.is_published.checked = Boolean(project.is_published);

        if (dialog && !dialog.open) dialog.showModal();
    }

    form?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const statusEl = $("#edit-form-status");
        const data = new FormData(form);
        const id = data.get("id");

        if (button) {
            button.disabled = true;
            button.textContent = "جارٍ الحفظ...";
        }

        const number = (key) => (data.get(key) ? Number(data.get(key)) : null);
        const text = (key) => data.get(key) || null;

        const updates = {
            name: data.get("name"),
            city: text("city"),
            category: text("category"),
            status: text("status"),
            summary: text("summary"),
            cover_image_url: text("cover_image_url"),
            price_from: number("price_from"),
            down_payment: text("down_payment"),
            installment_years: number("installment_years"),
            units: text("units"),
            area: text("area"),
            expected_return: text("expected_return"),
            min_investment: number("min_investment"),
            display_order: number("display_order") ?? 0,
            is_published: data.get("is_published") === "on"
        };

        const { error } = await client.from("projects").update(updates).eq("id", id);

        if (button) {
            button.disabled = false;
            button.textContent = "حفظ التعديلات";
        }

        if (error) {
            if (statusEl) {
                statusEl.textContent = `تعذر الحفظ: ${error.message}`;
                statusEl.style.color = "#a3231b";
            }
            return;
        }

        if (statusEl) {
            statusEl.textContent = "تم حفظ التعديلات بنجاح.";
            statusEl.style.color = "#1c6b3a";
        }
        await loadProjects();
        window.setTimeout(() => dialog?.close(), 800);
    });

    dialog?.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
    $(".close-dialog")?.addEventListener("click", () => dialog?.close());

    $("#logoutBtn")?.addEventListener("click", async () => {
        const button = $("#logoutBtn");
        if (button) button.disabled = true;
        try {
            if (client) await client.auth.signOut();
        } catch (error) {
            /* تجاهل */
        }
        localStorage.removeItem("roba_logged_in");
        sessionStorage.removeItem("roba_gate_passed");
        sessionStorage.removeItem("login_source");
        window.location.href = "index.html";
    });

    checkAccess().then((user) => {
        if (!user) return;
        void loadClients();
        void loadProjects();
    }).catch((error) => {
        console.error(error);
        showFatal("تعذر التحقق من الصلاحيات", "حاول تحديث الصفحة، وإن تكرر الخطأ راجع سياسات RLS على جدول client_profiles.");
    });
})();
