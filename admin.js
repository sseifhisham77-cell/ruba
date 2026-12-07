const client = window.supabase.createClient(ROBA_CONFIG.supabaseUrl, ROBA_CONFIG.publishableKey);
const $ = (selector) => document.querySelector(selector);

// حماية الصفحة
async function checkAdmin() {
    const { data: { user } } = await client.auth.getUser();
    if (!user) {
        window.location.href = "index.html#login";
        return null;
    }
    
    // التحقق من الصلاحية
    const { data: profile } = await client.from('client_profiles').select('role').eq('id', user.id).single();
    if (!profile || profile.role !== 'admin') {
        alert("غير مصرح لك بالدخول لهذه الصفحة.");
        window.location.href = "account.html";
        return null;
    }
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
    const { data, error } = await client.from('client_profiles').select('*').order('created_at', { ascending: false });
    
    if (error) {
        tbody.innerHTML = '<tr><td colspan="4">حدث خطأ في تحميل البيانات.</td></tr>';
        return;
    }
    
    if (!data.length) {
        tbody.innerHTML = '<tr><td colspan="4">لا يوجد عملاء حتى الآن.</td></tr>';
        return;
    }

    tbody.innerHTML = data.map(c => `
        <tr>
            <td>${c.full_name || 'غير محدد'}</td>
            <td dir="ltr">${c.email || 'غير محدد'}</td>
            <td dir="ltr">${c.phone || 'غير محدد'}</td>
            <td>${new Date(c.created_at).toLocaleDateString('ar-EG')}</td>
        </tr>
    `).join('');
}

// تحميل المشروعات
let currentProjects = [];
async function loadProjects() {
    const list = $('#admin-projects-list');
    const { data, error } = await client.from('projects').select('*').order('display_order', { ascending: true });
    
    if (error) {
        list.innerHTML = '<p>تعذر تحميل المشروعات.</p>';
        return;
    }
    
    currentProjects = data;
    
    list.innerHTML = data.map(p => `
        <div class="admin-project-card">
            <h3>${p.name}</h3>
            <span class="status-badge ${p.is_published ? '' : 'draft'}">${p.is_published ? 'منشور' : 'مسودة'}</span>
            <p>${p.city || ''} - ${p.category || ''}</p>
            <p>${p.summary || 'لا يوجد وصف'}</p>
            <button class="acc-btn acc-btn-outline edit-btn" data-id="${p.id}" style="margin-top:auto;">تعديل المشروع</button>
        </div>
    `).join('');

    // ربط أزرار التعديل
    document.querySelectorAll('.edit-btn').forEach(btn => {
        btn.addEventListener('click', (e) => openEditDialog(e.target.dataset.id));
    });
}

// فتح نافذة التعديل
const dialog = $('#edit-project-dialog');
const form = $('#edit-project-form');

function openEditDialog(id) {
    const project = currentProjects.find(p => p.id === id);
    if (!project) return;

    // ملء الفورم
    form.elements.id.value = project.id;
    form.elements.name.value = project.name || '';
    form.elements.city.value = project.city || '';
    form.elements.category.value = project.category || '';
    form.elements.status.value = project.status || '';
    form.elements.summary.value = project.summary || '';
    form.elements.cover_image_url.value = project.cover_image_url || '';
    form.elements.price_from.value = project.price_from || '';
    form.elements.down_payment.value = project.down_payment || '';
    form.elements.installment_years.value = project.installment_years || '';
    form.elements.units.value = project.units || '';
    form.elements.area.value = project.area || '';
    form.elements.expected_return.value = project.expected_return || '';
    form.elements.min_investment.value = project.min_investment || '';
    form.elements.display_order.value = project.display_order || 0;
    form.elements.is_published.checked = project.is_published;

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
        is_published: formData.get('is_published') === 'on'
    };

    const { error } = await client.from('projects').update(updates).eq('id', id);

    btn.textContent = "حفظ التعديلات";
    btn.disabled = false;

    if (error) {
        alert("حدث خطأ أثناء الحفظ: " + error.message);
    } else {
        dialog.close();
        loadProjects(); // إعادة تحميل القائمة
        alert("تم حفظ التعديلات بنجاح!");
    }
});

document.querySelector('.close-dialog').addEventListener('click', () => dialog.close());

// تسجيل الخروج
$('#logoutBtn').addEventListener('click', async () => {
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