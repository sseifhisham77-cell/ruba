/* =========================================================
   رُبى — صفحة حساب العميل
   سكربت مستقل تمامًا عن لوحة الإدارة.
   ========================================================= */
(function () {
    "use strict";

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    const config = window.ROBA_CONFIG || {};
    const supabaseUrl = String(config.supabaseUrl || "").replace(/\/$/, "");
    const publishableKey = config.publishableKey || "";
    const hasBackend = Boolean(supabaseUrl && publishableKey);

    const client = hasBackend && window.supabase?.createClient
        ? window.supabase.createClient(supabaseUrl, publishableKey, {
            auth: { storage: window.localStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        })
        : null;

    const money = (value) => `${Number(value).toLocaleString("ar-EG-u-nu-latn")} ج.م`;
    const monthYear = (value) => new Date(value).toLocaleDateString("ar-EG-u-nu-latn", { month: "long", year: "numeric" });

    function textNode(tagName, className, text) {
        const element = document.createElement(tagName);
        if (className) element.className = className;
        element.textContent = text == null ? "" : text;
        return element;
    }

    function setHeading(title, subtitle) {
        const heading = $("#acc-title");
        const sub = $("#acc-sub");
        if (heading) heading.textContent = title;
        if (sub) sub.textContent = subtitle || "";
    }

    function setStat(id, value) {
        const element = $(`#${id}`);
        if (element) element.textContent = value == null || value === "" ? "—" : String(value);
    }

    function skeleton(container, count) {
        if (!container) return;
        container.replaceChildren(...Array.from({ length: count }, () => {
            const item = document.createElement("div");
            item.className = "acc-skeleton";
            item.setAttribute("aria-hidden", "true");
            return item;
        }));
        container.setAttribute("aria-busy", "true");
    }

    function emptyState(title, body, actionLabel, actionHref) {
        const box = document.createElement("div");
        box.className = "acc-empty";
        box.append(textNode("h3", "", title), textNode("p", "", body));
        if (actionLabel && actionHref) {
            const actions = document.createElement("div");
            actions.className = "acc-empty-actions";
            const link = document.createElement("a");
            link.className = "acc-btn acc-btn-gold";
            link.href = actionHref;
            link.textContent = actionLabel;
            actions.append(link);
            box.append(actions);
        }
        return box;
    }

    function signOutAndLeave() {
        window.location.href = "index.html";
    }

    async function guardSession() {
        if (!client) return null;
        const { data } = await client.auth.getSession();
        if (!data?.session?.user) {
            window.location.replace("index.html#login");
            return null;
        }
        return data.session.user;
    }

    function renderProfile(user, profile) {
        const list = $("#profile-list");
        if (!list) return;

        const name = profile?.full_name || user.user_metadata?.full_name || "غير محدد";
        const email = user.email || profile?.email || "غير محدد";
        const phone = profile?.phone || user.user_metadata?.phone || "غير محدد";
        const joined = profile?.created_at || user.created_at;

        const rows = [
            ["الاسم", name, false],
            ["البريد الإلكتروني", email, true],
            ["رقم الهاتف", phone, true],
            ["تاريخ الانضمام", joined ? new Date(joined).toLocaleDateString("ar-EG-u-nu-latn", { dateStyle: "long" }) : "—", false]
        ];

        list.replaceChildren(...rows.map(([label, value, ltr]) => {
            const row = document.createElement("div");
            const dt = textNode("dt", "", label);
            const dd = textNode("dd", "", value);
            if (ltr) dd.setAttribute("dir", "ltr");
            row.append(dt, dd);
            return row;
        }));

        const avatar = $("#acc-avatar");
        if (avatar) avatar.textContent = String(name).trim().charAt(0) || "ر";
    }

    function renderProjects(rows) {
        const container = $("#projects-list");
        if (!container) return;
        container.removeAttribute("aria-busy");
        container.replaceChildren();

        const projects = rows.map((row) => row.projects).filter(Boolean);
        if (!projects.length) {
            container.append(emptyState(
                "لا يوجد مشروع مرتبط بحسابك بعد",
                "بعد أن يسجّل الفريق ربط حسابك بمشروع، ستجد هنا مراحل التنفيذ والتسليم المتوقع.",
                "تصفّح المشروعات",
                "projects.html"
            ));
            return;
        }

        projects.forEach((project) => {
            const card = document.createElement("article");
            card.className = "acc-project";

            card.append(
                textNode("span", "acc-project-city", project.city || "مشروعات رُبى"),
                textNode("h3", "", project.name || "مشروع")
            );

            if (project.summary) card.append(textNode("p", "acc-project-summary", project.summary));

            const milestones = Array.isArray(project.project_milestones) ? project.project_milestones : [];
            const progress = project.progress != null
                ? Number(project.progress)
                : (milestones.length
                    ? Math.round(milestones.reduce((sum, step) => sum + Number(step.progress || 0), 0) / milestones.length)
                    : null);

            if (progress != null) {
                const line = document.createElement("div");
                line.className = "acc-progress-line";
                line.append(textNode("span", "", "نسبة التنفيذ"), textNode("b", "", `${progress}%`));
                const bar = document.createElement("progress");
                bar.className = "acc-progress";
                bar.max = 100;
                bar.value = progress;
                bar.setAttribute("aria-label", `نسبة تنفيذ ${project.name}`);
                card.append(line, bar);
            }

            if (project.delivery) {
                card.append(textNode("p", "acc-delivery", `التسليم المتوقع: ${monthYear(project.delivery)}`));
            }

            if (milestones.length) {
                const states = { completed: "مكتمل", in_progress: "قيد التنفيذ", upcoming: "قادم" };
                const list = document.createElement("ul");
                list.className = "acc-steps";
                milestones
                    .slice()
                    .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
                    .forEach((step) => {
                        const item = document.createElement("li");
                        item.append(
                            textNode("span", "", step.title || "مرحلة"),
                            textNode("small", "", `${states[step.state] || ""} ${step.progress != null ? `${step.progress}%` : ""}`.trim())
                        );
                        list.append(item);
                    });
                card.append(list);
            }

            container.append(card);
        });
    }

    function renderAppointments(rows) {
        const container = $("#appointments-list");
        if (!container) return;
        container.replaceChildren();

        const appointments = Array.isArray(rows) ? rows : [];
        if (!appointments.length) {
            container.append(textNode("p", "", "لا توجد مواعيد مسجلة حتى الآن."));
            return;
        }

        const types = { consultation: "استشارة عقارية", site_visit: "زيارة مشروع", follow_up: "متابعة طلب" };
        const states = { new: "قيد المراجعة", in_progress: "جارٍ التنسيق", confirmed: "مؤكد", closed: "مكتمل", cancelled: "ملغي" };

        appointments.forEach((item) => {
            const row = document.createElement("div");
            const left = document.createElement("span");
            const title = textNode("b", "", types[item.appointment_type] || "موعد");
            const when = item.preferred_at
                ? new Date(item.preferred_at).toLocaleDateString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" })
                : "—";
            left.append(title, document.createElement("br"), textNode("small", "", when));
            row.append(left, textNode("span", "acc-chip", states[item.status] || "قيد المتابعة"));
            container.append(row);
        });
    }

    function renderSuggestions(projects) {
        const container = $("#suggestions");
        if (!container) return;
        container.replaceChildren();

        const list = (Array.isArray(projects) ? projects : []).slice(0, 3);
        if (!list.length) {
            container.append(emptyState(
                "لا توجد مشروعات منشورة الآن",
                "تابعنا قريبًا أو تواصل مع الفريق لمعرفة الفرص المتاحة.",
                "تواصل مع الفريق",
                "index.html#contact"
            ));
            return;
        }

        list.forEach((project) => {
            const card = document.createElement("article");
            card.className = "acc-suggest";
            card.append(textNode("small", "", project.city || "مشروعات رُبى"), textNode("h3", "", project.name || ""));
            if (project.summary) card.append(textNode("p", "", project.summary));
            if (project.progress != null) {
                const bar = document.createElement("progress");
                bar.className = "acc-progress";
                bar.max = 100;
                bar.value = Number(project.progress);
                bar.setAttribute("aria-label", `نسبة تنفيذ ${project.name}`);
                card.append(bar);
            }
            const link = document.createElement("a");
            link.href = `index.html?project=${encodeURIComponent(project.id || project.name || "")}#projects`;
            link.textContent = "عرض التفاصيل ←";
            card.append(link);
            container.append(card);
        });
    }

    async function loadSuggestions(ownedIds) {
        if (!client) {
            renderSuggestions([]);
            return;
        }
        try {
            let query = client
                .from("projects")
                .select("id,name,city,summary,progress,is_published")
                .limit(6);
            if (ownedIds.length) query = query.not("id", "in", `(${ownedIds.join(",")})`);
            const { data, error } = await query;
            if (error) throw error;
            renderSuggestions(data || []);
        } catch (error) {
            renderSuggestions([]);
        }
    }

    async function showAdminLink(user) {
        const nav = $(".acc-header nav");
        if (!nav || !client) return;
        let isAdmin = false;
        try {
            const rpc = await client.rpc("is_admin");
            if (!rpc.error && typeof rpc.data === "boolean") {
                isAdmin = rpc.data;
            } else {
                const result = await client.from("client_profiles").select("role").eq("id", user.id).maybeSingle();
                isAdmin = !result.error && result.data?.role === "admin";
            }
        } catch (error) {
            isAdmin = false;
        }
        if (!isAdmin) return;
        const link = document.createElement("a");
        link.href = "admin.html";
        link.textContent = "لوحة التحكم";
        nav.prepend(link);
    }

    async function init() {
        if (!client) {
            setHeading("تعذر الاتصال بالخادم", "تحقق من اتصال الإنترنت ثم أعد تحميل الصفحة.");
            renderProjects([]);
            renderAppointments([]);
            renderSuggestions([]);
            return;
        }

        const user = await guardSession();
        if (!user) return;

        const displayName = user.user_metadata?.full_name || user.email?.split("@")[0] || "عميلنا العزيز";
        setHeading(`أهلًا ${displayName}`, "هذه مساحتك لمتابعة مشروعاتك ومواعيدك ومستنداتك.");

        void showAdminLink(user);

        let profile = null;
        try {
            const result = await client.from("client_profiles").select("*").eq("id", user.id).maybeSingle();
            if (!result.error) profile = result.data;
        } catch (error) {
            profile = null;
        }
        renderProfile(user, profile);

        skeleton($("#projects-list"), 2);

        try {
            const { data, error } = await client
                .from("project_access")
                .select("project_id,projects(id,name,city,summary,progress,delivery,project_milestones(id,title,details,progress,state,planned_date,display_order))")
                .eq("user_id", user.id);
            if (error) throw error;
            renderProjects(data || []);
            setStat("stat-projects", (data || []).length);

            const progresses = (data || [])
                .map((row) => row.projects?.progress)
                .filter((value) => value != null)
                .map(Number);
            setStat("stat-progress", progresses.length
                ? `${Math.round(progresses.reduce((a, b) => a + b, 0) / progresses.length)}%`
                : null);

            void loadSuggestions((data || []).map((row) => row.project_id).filter(Boolean));
        } catch (error) {
            renderProjects([]);
            setStat("stat-projects", 0);
            setStat("stat-progress", null);
            void loadSuggestions([]);
        }

        try {
            const { data, error } = await client
                .from("appointment_requests")
                .select("id,preferred_at,appointment_type,status")
                .eq("user_id", user.id)
                .order("preferred_at", { ascending: false })
                .limit(20);
            if (error) throw error;
            renderAppointments(data || []);
            const upcoming = (data || [])
                .filter((item) => item.preferred_at && new Date(item.preferred_at) >= new Date())
                .sort((a, b) => new Date(a.preferred_at) - new Date(b.preferred_at))[0];
            setStat("stat-appointment", upcoming
                ? new Date(upcoming.preferred_at).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" })
                : "لا يوجد");
        } catch (error) {
            renderAppointments([]);
            setStat("stat-appointment", "—");
        }
    }

    $("#logoutBtn")?.addEventListener("click", async () => {
        const button = $("#logoutBtn");
        if (button) button.disabled = true;
        try {
            if (client) await client.auth.signOut();
        } catch (error) {
            /* نكمل الخروج محليًا حتى لو فشل الاتصال */
        }
        localStorage.removeItem("roba_logged_in");
        sessionStorage.removeItem("roba_gate_passed");
        sessionStorage.removeItem("login_source");
        signOutAndLeave();
    });

    if (client) {
        client.auth.onAuthStateChange((event) => {
            if (event === "SIGNED_OUT") signOutAndLeave();
        });
    }

    init().catch((error) => {
        console.error(error);
        setHeading("تعذر تحميل بيانات الحساب", "حاول تحديث الصفحة، وإن تكرر الخطأ تواصل مع فريق رُبى.");
        renderProjects([]);
        renderAppointments([]);
        renderSuggestions([]);
    });
})();
