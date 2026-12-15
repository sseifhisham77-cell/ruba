/* =========================================================
   رُبى — صفحة حساب العميل
   ========================================================= */
(function () {
    "use strict";

    const config = window.ROBA_CONFIG ?? {};
    const client = config.supabaseUrl && config.publishableKey && window.supabase?.createClient
        ? window.supabase.createClient(config.supabaseUrl, config.publishableKey)
        : null;

    const $ = (selector) => document.querySelector(selector);
    const money = (value) => value != null && value !== "" ? `${Number(value).toLocaleString("ar-EG")} ج.م` : "";
    const monthYear = (value) => value ? new Date(value).toLocaleDateString("ar-EG", { month: "long", year: "numeric" }) : "";
    const dayMonth = (value) => value ? new Date(value).toLocaleDateString("ar-EG", { day: "numeric", month: "long" }) : "";

    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text != null) element.textContent = text;
        return element;
    }

    function setStat(id, value) {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    }

    function emptyState(title, description) {
        const box = node("div", "acc-empty");
        box.append(node("h3", "", title), node("p", "", description));
        const actions = node("div", "acc-empty-actions");
        const browse = node("a", "acc-btn", "تصفح المشروعات");
        browse.href = "projects.html";
        const contact = node("a", "acc-btn acc-btn-outline", "تواصل مع الفريق");
        contact.href = "index.html#contact";
        actions.append(browse, contact);
        box.append(actions);
        return box;
    }

    async function loadAccount(user) {
        const name = user.user_metadata?.full_name || user.email?.split("@")[0] || "عميلنا العزيز";
        const title = $("#acc-title");
        const sub = $("#acc-sub");
        const avatar = $("#acc-avatar");
        if (title) title.textContent = `أهلًا بك يا ${name}`;
        if (sub) sub.textContent = user.email || "";
        if (avatar) avatar.textContent = String(name).trim().charAt(0) || "ر";
        document.title = `حسابي | رُبى`;

        const list = $("#projects-list");
        const suggestions = $("#suggestions");
        const profile = $("#profile-list");
        const appointments = $("#appointments-list");
        if (list) { list.setAttribute("aria-busy", "true"); list.replaceChildren(node("div", "acc-skeleton")); }

        let clientRows = [];
        let projectRows = [];
        let appointmentRows = [];
        let suggestionRows = [];

        try {
            const results = await Promise.all([
                client.from("client_profiles").select("*").eq("id", user.id).maybeSingle(),
                client.from("project_access")
                    .select("project_id,projects(id,name,city,summary,progress,status,delivery,project_milestones(title,state,progress))")
                    .eq("user_id", user.id),
                client.from("appointment_requests").select("*").eq("user_id", user.id).order("preferred_at", { ascending: false }).limit(25),
                client.from("projects").select("id,name,city,summary").eq("is_published", true).limit(3)
            ]);
            if (!results[0].error && results[0].data) clientRows = [results[0].data];
            if (!results[1].error) projectRows = results[1].data ?? [];
            if (!results[2].error) appointmentRows = results[2].data ?? [];
            if (!results[3].error) suggestionRows = results[3].data ?? [];
        } catch (error) { /* تظهر الحالات الفاضية بدل تعليق الصفحة */ }

        const projects = projectRows.map((row) => row.projects).filter(Boolean);
        if (list) {
            list.removeAttribute("aria-busy");
            if (projects.length) {
                list.replaceChildren(...projects.map((project) => {
                    const card = node("article", "acc-project");
                    card.append(node("span", "acc-chip", project.status || "مشروعك"));
                    card.append(node("h3", "", project.name));
                    card.append(node("p", "acc-project-city", project.city || "مشروعات رُبى"));
                    card.append(node("p", "acc-project-summary", project.summary || "تابع مراحل تنفيذ مشروعك مع فريق رُبى."));

                    const steps = project.project_milestones ?? [];
                    const progress = project.progress != null ? Number(project.progress)
                        : steps.length ? Math.round(steps.reduce((sum, step) => sum + (Number(step.progress) || 0), 0) / steps.length) : null;
                    if (progress != null) {
                        const line = node("div", "acc-progress-line");
                        line.append(node("span", "", "نسبة الإنجاز"), node("b", "", `${progress}%`));
                        const bar = document.createElement("progress");
                        bar.className = "acc-progress"; bar.max = 100; bar.value = progress;
                        card.append(line, bar);
                    }
                    const delivery = project.delivery;
                    if (delivery) card.append(node("p", "acc-delivery", `التسليم المتوقع: ${monthYear(delivery)}`));
                    if (steps.length) {
                        const states = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
                        const stepList = node("ul", "acc-steps");
                        steps.forEach((step) => {
                            const item = node("li");
                            item.append(node("span", "", step.title), node("small", "", `${states[step.state] || ""} ${step.progress ?? 0}%`));
                            stepList.append(item);
                        });
                        card.append(stepList);
                    }
                    return card;
                }));
            } else {
                list.replaceChildren(emptyState("لا توجد مشروعات مرتبطة بحسابك بعد", "سيظهر مشروعك هنا بعد أن يربطه فريق رُبى بحسابك."));
            }
        }

        if (suggestions) {
            const items = suggestionRows.length ? suggestionRows : (window.ROBA_DEMO_PROJECTS ?? []).slice(0, 3);
            if (items.length) {
                suggestions.replaceChildren(...items.map((project) => {
                    const card = node("a", "acc-suggest");
                    card.href = "projects.html";
                    if (project.demo) card.append(node("small", "acc-demo-label", "بيانات تجريبية"));
                    card.append(node("small", "", project.city || "مشروعات رُبى"));
                    card.append(node("h3", "", project.name), node("p", "", project.summary || "تعرف على تفاصيل المشروع."));
                    return card;
                }));
            } else {
                suggestions.replaceChildren(emptyState("لا توجد اقتراحات الآن", "تصفح كل المشروعات للعثور على ما يناسبك."));
            }
        }

        if (profile) {
            const owner = clientRows[0] || {};
            const rows = [
                ["الاسم", owner.full_name || name],
                ["البريد الإلكتروني", user.email || "—"],
                ["الهاتف", owner.phone || user.user_metadata?.phone || "—"],
                ["تاريخ الانضمام", monthYear(user.created_at)]
            ];
            profile.replaceChildren(...rows.map(([label, value]) => {
                const row = document.createElement("div");
                row.append(node("dt", "", label), node("dd", "", value));
                return row;
            }));
        }

        if (appointments) {
            appointments.replaceChildren();
            const types = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
            const states = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };
            if (appointmentRows.length) {
                appointmentRows.slice(0, 5).forEach((item) => {
                    const date = item.preferred_at ? new Date(item.preferred_at).toLocaleDateString("ar-EG", { dateStyle: "medium" }) : "";
                    const row = node("div");
                    row.append(node("p", "", `${types[item.appointment_type] || "موعد"} — ${date}`));
                    row.append(node("span", "acc-chip", states[item.status] || "قيد المتابعة"));
                    appointments.append(row);
                });
            } else {
                appointments.append(node("p", "", "لا توجد مواعيد قادمة."));
            }
        }

        const progresses = projects.map((project) => Number(project.progress) || 0).filter((value) => value > 0);
        setStat("stat-projects", String(projects.length));
        setStat("stat-progress", progresses.length ? `${Math.round(progresses.reduce((a, b) => a + b, 0) / progresses.length)}%` : "—");
        const now = new Date();
        const next = appointmentRows
            .filter((item) => item.preferred_at && new Date(item.preferred_at) > now)
            .sort((a, b) => new Date(a.preferred_at) - new Date(b.preferred_at))[0];
        setStat("stat-appointment", next ? dayMonth(next.preferred_at) : "—");
    }

    async function init() {
        if (!client) {
            const title = $("#acc-title");
            if (title) title.textContent = "تعذر تحميل الحساب";
            return;
        }
        const { data } = await client.auth.getSession();
        if (!data?.session?.user) {
            window.location.replace("index.html#login");
            return;
        }
        await loadAccount(data.session.user);
    }

    document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    if (!client) return;
    await client.auth.signOut();
    localStorage.removeItem("roba_logged_in");
    sessionStorage.removeItem("roba_gate_passed");
    sessionStorage.removeItem("login_source");
    window.location.replace("index.html");
});

    void init();
})();
