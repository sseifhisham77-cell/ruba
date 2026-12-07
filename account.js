const client = window.supabase.createClient(ROBA_CONFIG.supabaseUrl, ROBA_CONFIG.publishableKey);
const $ = (selector) => document.querySelector(selector);

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}
const withTimeout = (promise, ms = 12000) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
]);
const dateText = (value, options = { dateStyle: "medium" }) => new Date(value).toLocaleDateString("ar-EG", options);
const monthYear = (value) => dateText(value, { month: "long", year: "numeric" });
const STATES = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
const APPOINTMENT_TYPES = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
const APPOINTMENT_STATES = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };

function progressBar(value, label) {
    const bar = el("progress", "acc-progress");
    bar.max = 100;
    bar.value = value;
    bar.setAttribute("aria-label", label);
    return bar;
}

function normalizeProject(row) {
    const project = row.projects;
    if (!project) return null;
    const steps = (project.project_milestones ?? []).slice().sort((a, b) => a.display_order - b.display_order);
    const progress = steps.length ? Math.round(steps.reduce((sum, step) => sum + (Number(step.progress) || 0), 0) / steps.length) : null;
    const dates = steps.map((step) => step.planned_date).filter(Boolean).sort();
    return { ...project, steps, progress, delivery: dates.at(-1) ?? null };
}

function renderProject(project) {
    const card = el("article", "acc-project");
    card.append(el("h3", "", project.name), el("p", "acc-project-city", project.city || ""));
    if (project.summary) card.append(el("p", "acc-project-summary", project.summary));
    if (project.progress != null) {
        const line = el("div", "acc-progress-line");
        line.append(el("span", "", "نسبة تنفيذ الإنشاءات"), el("b", "", `${project.progress}%`));
        card.append(line, progressBar(project.progress, `نسبة تنفيذ ${project.name}`));
        if (project.delivery) card.append(el("p", "acc-delivery", `التسليم المتوقع: ${monthYear(`${project.delivery}T00:00:00`)}`));
        const list = el("ul", "acc-steps");
        project.steps.forEach((step) => {
            const item = el("li");
            item.append(el("span", "", step.title), el("small", "", `${STATES[step.state] ?? "قادم"} ${Number(step.progress) || 0}%`));
            list.append(item);
        });
        card.append(list);
    } else {
        card.append(el("p", "acc-delivery", "سيظهر تقدم الإنشاءات هنا فور تحديثه من الفريق."));
    }
    return card;
}

function renderEmptyProjects(container) {
    const box = el("div", "acc-empty");
    box.append(
        el("h3", "", "لم يُربط أي مشروع بحسابك بعد"),
        el("p", "", "إذا حجزت أو اشتريت وحدة مع رُبى، سيربطها الفريق بحسابك وتظهر هنا مع نسبة الإنجاز وموعد التسليم. وفي الأثناء، تعرّف على مشروعاتنا أو رتّب زيارة."),
    );
    const actions = el("div", "acc-empty-actions");
    const explore = el("a", "acc-btn acc-btn-gold", "استكشف المشروعات");
    explore.href = "index.html#projects";
    const visit = el("a", "acc-btn acc-btn-outline", "احجز زيارة");
    visit.href = "index.html#client-services";
    actions.append(explore, visit);
    box.append(actions);
    container.replaceChildren(box);
}

function renderSuggestions(projects) {
    const box = $("#suggestions");
    box.replaceChildren(...projects.slice(0, 3).map((project) => {
        const card = el("article", "acc-suggest");
        card.append(el("small", "", [project.city, project.category].filter(Boolean).join("، ")), el("h3", "", project.name), el("p", "", project.summary || ""));
        if (project.progress != null) {
            card.append(progressBar(project.progress, `نسبة تنفيذ ${project.name}`), el("small", "", `إنجاز ${project.progress}%${project.delivery ? `، التسليم ${monthYear(project.delivery)}` : ""}`));
        }
        const link = el("a", "", "التفاصيل والحجز");
        link.href = "index.html#projects";
        card.append(link);
        return card;
    }));
}

async function loadSuggestions(ownedIds) {
    let published = [];
    try {
        const { data } = await withTimeout(client.from("projects").select("id,name,city,category,summary").eq("is_published", true).order("display_order", { ascending: true }).limit(12));
        published = (data ?? []).filter((project) => !ownedIds.includes(project.id));
    } catch { published = []; }
    const demos = window.ROBA_DEMO_PROJECTS ?? [];
    renderSuggestions([...published, ...demos]);
}

function renderProfile(user) {
    const phoneValue = user.phone || user.user_metadata?.phone || "";
    const rows = [
        ["الاسم", user.user_metadata?.full_name || "عميل رُبى"],
        phoneValue ? ["الهاتف", phoneValue.startsWith("+") ? phoneValue : `+${phoneValue}`, true] : null,
        user.email ? ["البريد", user.email] : null,
        user.created_at ? ["تاريخ الانضمام", dateText(user.created_at)] : null,
        user.last_sign_in_at ? ["آخر دخول", dateText(user.last_sign_in_at, { dateStyle: "medium", timeStyle: "short" })] : null,
        ["رقم العضوية", `ROBA-${user.id.slice(0, 8).toUpperCase()}`, true],
    ].filter(Boolean);
    $("#profile-list").replaceChildren(...rows.map(([label, value, ltr]) => {
        const row = el("div");
        const dd = el("dd", "", value);
        if (ltr) dd.dir = "ltr";
        row.append(el("dt", "", label), dd);
        return row;
    }));
}

function renderAppointments(appointments, failed) {
    const box = $("#appointments-list");
    if (failed) return box.replaceChildren(el("p", "", "تعذر تحميل مواعيدك الآن."));
    if (!appointments.length) return box.replaceChildren(el("p", "", "لا توجد مواعيد بعد."));
    box.replaceChildren(...appointments.slice(0, 4).map((item) => {
        const row = el("div");
        const info = el("span", "", APPOINTMENT_TYPES[item.appointment_type] ?? "موعد");
        info.append(document.createElement("br"), el("small", "", dateText(item.preferred_at, { dateStyle: "medium", timeStyle: "short" })));
        row.append(info, el("span", "acc-chip", APPOINTMENT_STATES[item.status] ?? "قيد المتابعة"));
        return row;
    }));
}

async function init() {
    const { data: { user } } = await client.auth.getUser();
    if (!user) {
        window.location.href = "index.html#login";
        return;
    }
    const name = user.user_metadata?.full_name || "عميل رُبى";
    const phoneValue = user.phone || user.user_metadata?.phone || "";
    $("#acc-title").textContent = `أهلًا ${name.split(" ")[0]}`;
    $("#acc-sub").textContent = phoneValue ? `الهاتف: ${phoneValue.startsWith("+") ? phoneValue : `+${phoneValue}`}` : (user.email ?? "");
    $("#acc-avatar").textContent = name.trim().charAt(0) || "ر";
    renderProfile(user);

    let projects = [];
    let projectsFailed = false;
    let appointments = [];
    let appointmentsFailed = false;
    try {
        const [projectsResult, appointmentsResult] = await withTimeout(Promise.all([
            client.from("project_access")
                .select("project_id,projects(id,name,city,summary,project_milestones(id,title,details,progress,state,planned_date,display_order))")
                .eq("user_id", user.id),
            client.from("appointment_requests")
                .select("id,preferred_at,appointment_type,status")
                .eq("user_id", user.id)
                .order("preferred_at", { ascending: false })
                .limit(25),
        ]));
        projectsFailed = Boolean(projectsResult.error);
        appointmentsFailed = Boolean(appointmentsResult.error);
        projects = (projectsResult.data ?? []).map(normalizeProject).filter(Boolean);
        appointments = appointmentsResult.data ?? [];
    } catch {
        projectsFailed = true;
        appointmentsFailed = true;
    }

    const list = $("#projects-list");
    list.removeAttribute("aria-busy");
    if (projectsFailed) {
        const box = el("div", "acc-empty");
        box.append(el("h3", "", "تعذر تحميل مشروعاتك الآن"), el("p", "", "حدّث الصفحة بعد قليل. إذا استمرت المشكلة تواصل مع فريق رُبى."));
        list.replaceChildren(box);
    } else if (!projects.length) {
        renderEmptyProjects(list);
        $("#suggest-title").textContent = "ابدأ من هنا";
    } else {
        list.replaceChildren(...projects.map(renderProject));
    }

    const withProgress = projects.filter((project) => project.progress != null);
    $("#stat-projects").textContent = projects.length.toLocaleString("ar-EG");
    $("#stat-progress").textContent = withProgress.length
        ? `${Math.round(withProgress.reduce((sum, project) => sum + project.progress, 0) / withProgress.length)}%`
        : "—";
    const upcoming = appointments.slice().reverse().find((item) => new Date(item.preferred_at) >= new Date());
    $("#stat-appointment").textContent = upcoming ? dateText(upcoming.preferred_at) : "لا يوجد";
    renderAppointments(appointments, appointmentsFailed);
    void loadSuggestions(projects.map((project) => project.id));
}

$("#logoutBtn").addEventListener("click", async () => {
    await client.auth.signOut();
    localStorage.removeItem("roba_logged_in");
    sessionStorage.removeItem("roba_gate_passed");
    sessionStorage.removeItem("login_source");
    window.location.href = "index.html";
});
init();