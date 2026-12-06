// بيانات تجريبية للعرض فقط. تُستخدم لملء خانات المشروعات عندما لا توجد مشروعات منشورة كافية في قاعدة البيانات.
// حقل media: مصفوفة صور وفيديوهات كل مشروع (type: "image" أو "video"، وurl للفيديو، وposter اختياري لصورة الغلاف قبل التشغيل).
// الصور والفيديو هنا تجريبية فقط لإظهار شكل المعرض — استبدلها بروابط صور وفيديوهات كل مشروع الحقيقية.
window.ROBA_DEMO_PROJECTS = [
    {
        id: "demo-gardens", demo: true, name: "رُبى جاردنز", city: "القاهرة الجديدة", category: "سكني",
        summary: "مجمع سكني حول حدائق مركزية ممتدة، بوحدات متنوعة ومسارات مشي بين المباني.",
        progress: 68, delivery: "2027-09-30", status: "تحت الإنشاء",
        units: "شقق ودوبلكس", area: "110 – 260 م²", priceFrom: 3200000, downPayment: "10%", installmentYears: 8,
        expectedReturn: "12% – 15% سنويًا", minInvestment: 1500000,
        media: [
            { type: "image", url: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&q=85" },
            { type: "image", url: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1600&q=85" },
            { type: "video", url: "https://www.w3schools.com/html/mov_bbb.mp4", poster: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80" },
        ],
        milestones: [
            { title: "الأساسات والهيكل الخرساني", progress: 100, state: "completed" },
            { title: "التشطيبات الخارجية", progress: 62, state: "in_progress" },
            { title: "الحدائق والمرافق", progress: 20, state: "in_progress" },
            { title: "التسليم والاستلام", progress: 0, state: "upcoming" },
        ],
    },
    {
        id: "demo-residence", demo: true, name: "رُبى ريزيدنس", city: "العاصمة الإدارية", category: "سكني",
        summary: "أبراج سكنية قريبة من الحي الحكومي والمحاور الرئيسية، بخدمات فندقية داخل المشروع.",
        progress: 42, delivery: "2028-03-31", status: "تحت الإنشاء",
        units: "شقق وستوديوهات", area: "65 – 180 م²", priceFrom: 2400000, downPayment: "15%", installmentYears: 7,
        expectedReturn: "10% – 13% سنويًا", minInvestment: 1000000,
        media: [
            { type: "image", url: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1600&h=1000&q=85" },
            { type: "image", url: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&h=1000&q=85" },
            { type: "video", url: "https://www.w3schools.com/html/mov_bbb.mp4", poster: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=80" },
        ],
        milestones: [
            { title: "الحفر والأساسات", progress: 100, state: "completed" },
            { title: "الهيكل الخرساني", progress: 55, state: "in_progress" },
            { title: "التشطيبات الخارجية", progress: 0, state: "upcoming" },
            { title: "التسليم والاستلام", progress: 0, state: "upcoming" },
        ],
    },
    {
        id: "demo-business", demo: true, name: "رُبى بزنس هب", city: "الشيخ زايد", category: "إداري وتجاري",
        summary: "مبنى مكاتب ومحال تجارية على محور رئيسي، بمساحات مرنة تناسب الشركات الناشئة والمتوسطة.",
        progress: 25, delivery: "2028-12-31", status: "بداية الإنشاء",
        units: "مكاتب ومحال", area: "40 – 320 م²", priceFrom: 1800000, downPayment: "20%", installmentYears: 6,
        expectedReturn: "14% – 18% سنويًا", minInvestment: 900000,
        media: [
            { type: "image", url: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1400&q=85" },
            { type: "image", url: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1400&q=85" },
        ],
        milestones: [
            { title: "الحفر والأساسات", progress: 90, state: "in_progress" },
            { title: "الهيكل الخرساني", progress: 10, state: "in_progress" },
            { title: "التشطيبات", progress: 0, state: "upcoming" },
            { title: "التسليم والاستلام", progress: 0, state: "upcoming" },
        ],
    },
    {
        id: "demo-marina", demo: true, name: "رُبى مارينا", city: "العين السخنة", category: "ساحلي",
        summary: "شاليهات على الواجهة البحرية بمرسى خاص وشاطئ مفتوح على مدار السنة.",
        progress: 85, delivery: "2027-03-31", status: "مرحلة التشطيب",
        units: "شاليهات وفيلات", area: "90 – 210 م²", priceFrom: 4100000, downPayment: "10%", installmentYears: 8,
        expectedReturn: "9% – 12% سنويًا", minInvestment: 2000000,
        media: [
            { type: "image", url: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1600&q=85" },
            { type: "image", url: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&q=85" },
            { type: "video", url: "https://www.w3schools.com/html/mov_bbb.mp4", poster: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=80" },
        ],
        milestones: [
            { title: "الأساسات والهيكل الخرساني", progress: 100, state: "completed" },
            { title: "التشطيبات الخارجية", progress: 100, state: "completed" },
            { title: "الشاطئ والمرسى", progress: 70, state: "in_progress" },
            { title: "التسليم والاستلام", progress: 25, state: "in_progress" },
        ],
    },
];