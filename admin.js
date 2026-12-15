const cfg = window.ROBA_CONFIG ?? {};
if (!cfg.supabaseUrl || !cfg.publishableKey || !window.supabase?.createClient) {
    document.body.innerHTML = '<p style="padding:40px;text-align:center;font-family:sans-serif;">تعذر تحميل إعدادات الموقع. حدّث الصفحة أو تواصل مع الدعم.</p>';
    throw new Error("config_missing");
}
const client = window.supabase.createClient(cfg.supabaseUrl, cfg.publishableKey);
const $ = (selector) => document.querySelector(selector);

// حماية الصفحة
async function checkAdmin() {
    const { data: { user } } = await client.auth.getUser();
    if (!user) {
        window.location.href = "index.html#login";
        return null;
    }

    const email = user.email?.trim().toLowerCase();
    if (!email) {
        window.location.href = "account.html";
        return null;
    }
    const { data: staff, error } = await client
        .from("staff_allowlist")
        .select("role")
        .eq("email", email)
        .maybeSingle();
    const isAdmin = !error && staff?.role === "admin";

    if (!isAdmin) {
        window.location.href = "account.html";
        return null;
    }

    const main = document.getElementById('admin-main');
    if (main) main.hidden = false;
    return user;
}

// التبويبات
document.querySelectorAll('.admin-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
        tab.classList.add('active');
        $(`#${tab.dataset.target}`).classList.add('active');
    });
});

// تحميل العملاء
async function loadClients() {
    const tbody = $('#clients-table tbody');
    const { data, error } = await client
        .from('client_profiles')
        .select('id, full_name, email, phone, username, role, created_at')
        .eq('role', 'client')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('تعذر تحميل بيانات العملاء:', error);
        tbody.innerHTML = '<tr><td colspan="4">تعذر تحميل بيانات العملاء. تأكد من تطبيق ترحيل صلاحية الأدمن في قاعدة البيانات ثم أعد تحميل الصفحة.</td></tr>';
        return;
    }

    if (!data.length) {
        tbody.innerHTML = '<tr><td colspan="4">لا يوجد عملاء حتى الآن.</td></tr>';
        return;
    }

    const rows = data.map(c => {
        const tr = document.createElement('tr');

        const nameTd = document.createElement('td');
        const detailsButton = document.createElement('button');
        detailsButton.type = 'button';
        detailsButton.className = 'client-details-trigger';
        detailsButton.textContent = c.full_name || 'غير محدد';
        detailsButton.setAttribute('aria-label', `عرض تفاصيل ${c.full_name || c.email || 'العميل'}`);
        detailsButton.addEventListener('click', () => openClientDetails(c));
        nameTd.append(detailsButton);

        const emailTd = document.createElement('td');
        emailTd.dir = 'ltr';
        emailTd.textContent = c.email || 'غير محدد';

        const phoneTd = document.createElement('td');
        phoneTd.dir = 'ltr';
        phoneTd.textContent = c.phone || 'غير محدد';

        const dateTd = document.createElement('td');
        dateTd.textContent = c.created_at ? new Date(c.created_at).toLocaleDateString('ar-EG') : '—';

        tr.append(nameTd, emailTd, phoneTd, dateTd);
        return tr;
    });
    tbody.replaceChildren(...rows);
}

const clientDetailDialog = $('#client-detail-dialog');
const formatClientDate = (value) => value ? new Date(value).toLocaleString('ar-EG') : 'غير مسجل';

function addClientDetailField(container, label, value, dir = null) {
    const field = document.createElement('div');
    field.className = 'client-detail-field';
    const labelEl = document.createElement('span');
    labelEl.className = 'client-detail-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'client-detail-value';
    valueEl.textContent = value || 'غير مسجل';
    if (dir) valueEl.dir = dir;
    field.append(labelEl, valueEl);
    container.append(field);
}

function renderClientProfile(profile) {
    const container = $('#client-detail-profile');
    container.replaceChildren();
    addClientDetailField(container, 'الاسم', profile.full_name);
    addClientDetailField(container, 'البريد الإلكتروني', profile.email, 'ltr');
    addClientDetailField(container, 'رقم الهاتف', profile.phone, 'ltr');
    addClientDetailField(container, 'اسم المستخدم', profile.username, 'ltr');
    addClientDetailField(container, 'نوع الحساب', profile.role === 'admin' ? 'أدمن' : profile.role === 'agent' ? 'موظف' : 'عميل');
    addClientDetailField(container, 'تاريخ إنشاء الحساب', formatClientDate(profile.created_at));
}

function renderLinkedProjects(container, projects) {
    container.replaceChildren();
    if (!projects.length) {
        container.textContent = 'لا توجد مشروعات مرتبطة بهذا الحساب.';
        return;
    }

    projects.forEach(({ access, project }) => {
        const card = document.createElement('article');
        card.className = 'client-detail-record';
        const title = document.createElement('h5');
        title.textContent = project?.name || `مشروع غير متاح (${access.project_id})`;
        card.append(title);
        if (project) {
            const description = document.createElement('p');
            const projectDetails = [project.city, project.category, project.status];
            if (project.progress !== null && project.progress !== undefined) projectDetails.push(`نسبة الإنجاز ${project.progress}%`);
            if (project.delivery) projectDetails.push(`التسليم المتوقع ${new Date(project.delivery).toLocaleDateString('ar-EG')}`);
            description.textContent = projectDetails.filter(Boolean).join(' · ') || 'لا توجد تفاصيل إضافية';
            card.append(description);
        }
        const linkedDate = document.createElement('p');
        linkedDate.textContent = `تاريخ الربط بالحساب: ${formatClientDate(access.created_at)}`;
        card.append(linkedDate);
        container.append(card);
    });
}

function renderClientRequests(container, requests, projectsById = new Map()) {
    container.replaceChildren();
    if (!requests.length) {
        container.textContent = 'لا توجد طلبات أو مواعيد مرتبطة بهذا الحساب.';
        return;
    }

    const statusLabels = { new: 'جديد', in_progress: 'قيد المتابعة', confirmed: 'مؤكد', closed: 'مغلق', cancelled: 'ملغي' };
    const requestTypeLabels = { contact: 'استفسار', appointment: 'موعد أو استشارة', support: 'طلب دعم' };
    const appointmentTypeLabels = { consultation: 'استشارة عقارية', site_visit: 'زيارة مشروع', follow_up: 'متابعة طلب' };
    requests.forEach((request) => {
        const card = document.createElement('article');
        card.className = 'client-detail-record';
        const title = document.createElement('h5');
        title.textContent = appointmentTypeLabels[request.appointment_type]
            || requestTypeLabels[request.request_type]
            || request.appointment_type
            || request.request_type
            || 'طلب تواصل';
        card.append(title);
        addClientDetailField(card, 'مقدم الطلب', request.name);
        addClientDetailField(card, 'الحالة', statusLabels[request.status] || request.status || 'غير محددة');
        addClientDetailField(card, 'الموعد المفضل', formatClientDate(request.preferred_at));
        addClientDetailField(card, 'تاريخ إرسال الطلب', formatClientDate(request.created_at));
        const interestedProject = projectsById.get(String(request.project_interest));
        addClientDetailField(card, 'المشروع محل الاهتمام', interestedProject?.name || request.project_interest);
        addClientDetailField(card, 'رقم الهاتف المرسل', request.phone, 'ltr');
        if (request.message) addClientDetailField(card, 'الرسالة', request.message);
        container.append(card);
    });
}

async function openClientDetails(profile) {
    const requestVersion = (openClientDetails.requestVersion || 0) + 1;
    openClientDetails.requestVersion = requestVersion;
    $('#client-detail-title').textContent = `تفاصيل ${profile.full_name || profile.email || 'العميل'}`;
    renderClientProfile(profile);
    const projectsContainer = $('#client-linked-projects');
    const requestsContainer = $('#client-requests');
    projectsContainer.textContent = 'جارٍ تحميل المشروعات المرتبطة...';
    requestsContainer.textContent = 'جارٍ تحميل الطلبات...';
    if (!clientDetailDialog.open) clientDetailDialog.showModal();

    const [accessResult, requestsResult] = await Promise.all([
        client.from('project_access').select('project_id, created_at').eq('user_id', profile.id).order('created_at', { ascending: false }),
        client.from('appointment_requests')
            .select('name, phone, appointment_type, preferred_at, status, project_interest, created_at, request_type, message')
            .eq('user_id', profile.id)
            .order('created_at', { ascending: false }),
    ]);

    if (requestVersion !== openClientDetails.requestVersion) return;

    const accessRows = accessResult.data ?? [];
    const requestRows = requestsResult.data ?? [];
    if (accessResult.error) {
        console.error('تعذر تحميل مشروعات العميل:', accessResult.error);
        projectsContainer.textContent = 'تعذر تحميل المشروعات المرتبطة. تأكد من تطبيق ترحيل تفاصيل العملاء.';
    }

    if (requestsResult.error) {
        console.error('تعذر تحميل طلبات العميل:', requestsResult.error);
        requestsContainer.textContent = 'تعذر تحميل الطلبات. تأكد من تطبيق ترحيل تفاصيل العملاء.';
    }

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const projectIds = [...new Set([
        ...accessRows.map((access) => access.project_id),
        ...requestRows.map((request) => request.project_interest).filter((id) => uuidPattern.test(String(id ?? ''))),
    ].filter(Boolean).map(String))];
    const projectsById = new Map();
    let projectRowsError = null;
    if (projectIds.length) {
        const result = await client.from('projects')
            .select('id, name, city, category, status, progress, delivery')
            .in('id', projectIds);
        if (requestVersion !== openClientDetails.requestVersion) return;
        projectRowsError = result.error;
        if (result.error) {
            console.error('تعذر تحميل بيانات المشروعات المرتبطة:', result.error);
        } else {
            (result.data ?? []).forEach((project) => projectsById.set(String(project.id), project));
        }
    }

    if (!accessResult.error) {
        if (projectRowsError) {
            projectsContainer.textContent = 'تعذر تحميل تفاصيل المشروعات. تأكد من تطبيق ترحيل تفاصيل العملاء.';
        } else {
            renderLinkedProjects(projectsContainer, accessRows.map((access) => ({
                access,
                project: projectsById.get(String(access.project_id)),
            })));
        }
    }

    if (!requestsResult.error) renderClientRequests(requestsContainer, requestRows, projectsById);
}

$('.client-detail-close')?.addEventListener('click', () => clientDetailDialog?.close());
clientDetailDialog?.addEventListener('click', (event) => {
    if (event.target === clientDetailDialog) clientDetailDialog.close();
});

// تحميل المشروعات
let currentProjects = [];
async function loadProjects() {
    const list = $('#admin-projects-list');
    const { data, error } = await client.from('projects').select('*').order('display_order', { ascending: true });

    if (error) {
        list.textContent = 'تعذر تحميل المشروعات.';
        return;
    }

    currentProjects = data;

    const cards = data.map(p => {
        const card = document.createElement('div');
        card.className = 'admin-project-card';

        const title = document.createElement('h3');
        title.textContent = p.name;

        const badge = document.createElement('span');
        badge.className = `status-badge ${p.is_published ? '' : 'draft'}`;
        badge.textContent = p.is_published ? 'منشور' : 'مسودة';

        const meta = document.createElement('p');
        meta.textContent = `${p.city || ''} - ${p.category || ''}`;

        const summary = document.createElement('p');
        summary.textContent = p.summary || 'لا يوجد وصف';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'acc-btn acc-btn-outline edit-btn';
        btn.style.marginTop = 'auto';
        btn.textContent = 'تعديل المشروع';
        btn.addEventListener('click', () => openEditDialog(p.id));

        card.append(title, badge, meta, summary, btn);
        return card;
    });
    list.replaceChildren(...cards);
}

// فتح نافذة التعديل
const dialog = $('#edit-project-dialog');
const form = $('#edit-project-form');

function openEditDialog(id) {
    const project = currentProjects.find(p => String(p.id) === String(id));
    if (!project) return;

    const statusEl = $('#edit-form-status');
    if (statusEl) statusEl.textContent = '';

    form.elements.id.value = project.id;
    form.elements.name.value = project.name ?? '';
    form.elements.city.value = project.city ?? '';
    form.elements.category.value = project.category ?? '';
    form.elements.status.value = project.status ?? '';
    form.elements.summary.value = project.summary ?? '';
    form.elements.cover_image_url.value = project.cover_image_url ?? '';
    form.elements.price_from.value = project.price_from ?? '';
    form.elements.down_payment.value = project.down_payment ?? '';
    form.elements.installment_years.value = project.installment_years ?? '';
    form.elements.units.value = project.units ?? '';
    form.elements.area.value = project.area ?? '';
    form.elements.expected_return.value = project.expected_return ?? '';
    form.elements.min_investment.value = project.min_investment ?? '';
    form.elements.display_order.value = project.display_order ?? 0;
    form.elements.progress.value = project.progress ?? '';
    form.elements.delivery.value = project.delivery ?? '';
    form.elements.is_published.checked = Boolean(project.is_published);

    dialog.showModal();
}

// حفظ التعديلات
form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.textContent = "جارٍ الحفظ...";
    btn.disabled = true;

    const formData = new FormData(form);
    const id = formData.get('id');

    // تجهيز البيانات (تحويل الأرقام الفارغة إلى null)
    const updates = {
        name: formData.get('name'),
        city: formData.get('city') || null,
        category: formData.get('category') || null,
        status: formData.get('status') || null,
        summary: formData.get('summary') || null,
        cover_image_url: formData.get('cover_image_url') || null,
        price_from: formData.get('price_from') ? Number(formData.get('price_from')) : null,
        down_payment: formData.get('down_payment') || null,
        installment_years: formData.get('installment_years') ? Number(formData.get('installment_years')) : null,
        units: formData.get('units') || null,
        area: formData.get('area') || null,
        expected_return: formData.get('expected_return') || null,
        min_investment: formData.get('min_investment') ? Number(formData.get('min_investment')) : null,
        display_order: formData.get('display_order') ? Number(formData.get('display_order')) : 0,
        progress: formData.get('progress') ? Number(formData.get('progress')) : null,
        delivery: formData.get('delivery') || null,
        is_published: formData.get('is_published') === 'on'
    };

    const { error } = await client.from('projects').update(updates).eq('id', id);

    btn.textContent = "حفظ التعديلات";
    btn.disabled = false;

    const statusEl = $('#edit-form-status');
    if (error) {
        if (statusEl) {
            statusEl.textContent = "حدث خطأ أثناء الحفظ: " + error.message;
            statusEl.style.color = "#c62828";
        }
    } else {
        if (statusEl) {
            statusEl.textContent = "تم حفظ التعديلات بنجاح!";
            statusEl.style.color = "#138a4a";
        }
        await loadProjects();
        setTimeout(() => dialog.close(), 900);
    }
});

dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
});
document.querySelector('.close-dialog')?.addEventListener('click', () => dialog?.close());

// تسجيل الخروج
$('#logoutBtn')?.addEventListener('click', async () => {
    await client.auth.signOut();
    localStorage.removeItem("roba_logged_in");
    sessionStorage.removeItem("roba_gate_passed");
    sessionStorage.removeItem("login_source");
    window.location.href = "index.html";
});

// بدء التشغيل
checkAdmin().then(user => {
    if (user) {
        loadClients();
        loadProjects();
    }
});
