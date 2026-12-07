
const DEFAULT_WP_TARGETS = ["905542091662", "905434693560"];
const WP_CONFIG_KEY = "klasscast_wp_targets_v20";
const API_ENDPOINT_KEY = "klasscast_api_endpoint_v20";
const AUTH_SESSION_KEY = "klasscast_auth_session_v20";
const DB_NAME = "KlasscastGameDB_v20";
const DB_STORE = "siteState";

let wpTargets = JSON.parse(localStorage.getItem(WP_CONFIG_KEY)) || [...DEFAULT_WP_TARGETS];
let apiEndpoint = (localStorage.getItem(API_ENDPOINT_KEY) || "").trim();

function sanitizePhoneNumber(num) {
    return String(num || "").replace(/\D+/g, "");
}

function saveWpAndSystemConfig() {
    localStorage.setItem(WP_CONFIG_KEY, JSON.stringify(wpTargets));
    localStorage.setItem(API_ENDPOINT_KEY, apiEndpoint);
}

function populateWpConfigForm() {
    const l1 = document.getElementById("adminWpLine1");
    const l2 = document.getElementById("adminWpLine2");
    const apiInput = document.getElementById("adminApiEndpoint");
    if (l1) l1.value = wpTargets[0] || "";
    if (l2) l2.value = wpTargets[1] || "";
    if (apiInput) apiInput.value = apiEndpoint || "";
}

function handleSaveWpConfig(e) {
    e.preventDefault();
    const p1 = sanitizePhoneNumber(document.getElementById("adminWpLine1")?.value);
    const p2 = sanitizePhoneNumber(document.getElementById("adminWpLine2")?.value);
    const nextApi = (document.getElementById("adminApiEndpoint")?.value || "").trim();

    if (p1.length < 10 || p2.length < 10) {
        showToast("Lütfen ülke kodu dahil geçerli 2 WhatsApp numarası girin.");
        return;
    }
    wpTargets = [p1, p2];
    apiEndpoint = nextApi;
    saveWpAndSystemConfig();
    showToast("WhatsApp hatları ve sistem ayarları kaydedildi.");
}

function fallbackSha256(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, "0");
}

function hashPasswordWithSalt(password, salt = "kcg_salt_2026") {
    return fallbackSha256(`${salt}:${password}`);
}

function createSessionToken(user) {
    const payload = `${user.id}:${user.role}:${Date.now()}`;
    return btoa(unescape(encodeURIComponent(payload)));
}

function persistToIndexedDb(snapshot) {
    if (!("indexedDB" in window)) return;
    try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function(ev) {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(DB_STORE)) {
                db.createObjectStore(DB_STORE);
            }
        };
        req.onsuccess = function(ev) {
            const db = ev.target.result;
            const tx = db.transaction(DB_STORE, "readwrite");
            tx.objectStore(DB_STORE).put(snapshot, "latest");
        };
    } catch (_) {}
}

async function syncStateToRemoteApiIfConfigured(action, payload) {
    if (!apiEndpoint) return null;
    try {
        const session = JSON.parse(sessionStorage.getItem(AUTH_SESSION_KEY) || "null");
        const res = await fetch(`${apiEndpoint.replace(/\/+$/, "")}/${action}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(session?.token ? { "Authorization": `Bearer ${session.token}` } : {})
            },
            body: JSON.stringify(payload)
        });
        if (res.ok) return await res.json();
    } catch (_) {}
    return null;
}

function exportSiteBackupJson() {
    const backup = {
        exportedAt: new Date().toISOString(),
        wpTargets,
        apiEndpoint,
        adminSocials,
        customShowcaseImage,
        users
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `klasscastgame-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Site yedeği JSON olarak indirildi.");
}

function importSiteBackupJson(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = function(ev) {
        try {
            const parsed = JSON.parse(ev.target.result || "{}");
            if (Array.isArray(parsed.users) && parsed.users.length > 0) {
                users = parsed.users;
            }
            if (Array.isArray(parsed.wpTargets) && parsed.wpTargets.length >= 2) {
                wpTargets = parsed.wpTargets.map(sanitizePhoneNumber);
            }
            if (parsed.adminSocials && typeof parsed.adminSocials === "object") {
                adminSocials = { ...defaultAdminSocials, ...parsed.adminSocials };
            }
            if (typeof parsed.customShowcaseImage === "string") {
                customShowcaseImage = parsed.customShowcaseImage;
                localStorage.setItem("klasscast_showcase_img_v10", customShowcaseImage);
            }
            saveState();
            saveAdminSocials();
            saveWpAndSystemConfig();
            populateWpConfigForm();
            applyAdminSocialsToHeader();
            populateAdminSocialsForm();
            renderCustomShowcase();
            renderHeaderAuth();
            renderLiveStatsStrip();
            renderStreamers();
            if (currentUser && currentUser.role === "admin") renderAdminPanel();
            showToast("Yedek başarıyla geri yüklendi.");
        } catch (_) {
            showToast("Geçersiz JSON yedek dosyası.");
        }
    };
    reader.readAsText(file, "utf-8");
    input.value = "";
}


function getActiveWpTargets() { return (Array.isArray(wpTargets) && wpTargets.length >= 2) ? wpTargets : DEFAULT_WP_TARGETS; }

function buildWhatsappMessageUrl(phoneNumber, messageText) {
    return `https://wa.me/${phoneNumber}?text=${encodeURIComponent(messageText)}`;
}

function openDualWhatsappForMessage(messageText) {
    const url1 = buildWhatsappMessageUrl(getActiveWpTargets()[0], messageText);
    const url2 = buildWhatsappMessageUrl(getActiveWpTargets()[1], messageText);

    const win1 = window.open(url1, "_blank", "noopener,noreferrer");
    const win2 = window.open(url2, "_blank", "noopener,noreferrer");

    if (!win1 || !win2) {
        showToast(`İki WhatsApp hattına mesaj hazırlandı: <a href="${url1}" target="_blank" rel="noopener noreferrer" style="color:#fef08a;text-decoration:underline;font-weight:800;">1. Hattı Aç</a> • <a href="${url2}" target="_blank" rel="noopener noreferrer" style="color:#fef08a;text-decoration:underline;font-weight:800;">2. Hattı Aç</a>`);
    } else {
        showToast("İki WhatsApp hattı için mesaj penceresi açıldı.");
    }
}

function openDualWhatsapp(streamer) {
    const senderInfo = currentUser ? ` (${currentUser.name})` : "";
    const msg = streamer
        ? `Merhaba KlasscastGame Yönetimi${senderInfo}, *${streamer.name}* (${streamer.game}) ile iletişime geçmek istiyorum.`
        : `Merhaba KlasscastGame Yönetimi${senderInfo}, iletişime geçiyorum.`;
    openDualWhatsappForMessage(msg);
}

function openCommunityJoinWhatsapp() {
    const senderInfo = currentUser ? ` (${currentUser.name})` : "";
    const msg = `TOPLULUK İSTEĞİ${senderInfo} - Merhaba KlasscastGame Yönetimi, topluluğa katılmak ve kontrol edildikten sonra gruba alınmak istiyorum.`;
    openDualWhatsappForMessage(msg);
}

function getDualWhatsappButtonsHtml(streamer) {
    return `
        <button type="button" onclick="event.stopPropagation(); openDualWhatsapp(${streamer ? `users.find(u => u.id === '${streamer.id}') || null` : 'null'})" class="wp-img-badge-btn wp-card-action-btn" title="İLETİŞİME GEÇ">
            <span class="wp-img-icon-wrap"><i class="fa-brands fa-whatsapp"></i></span>
            <span class="wp-img-label">İLETİŞİME GEÇ</span>
        </button>
    `;
}

const defaultAdminSocials = {
    tiktok: "https://tiktok.com/@klasscast",
    youtube: "https://youtube.com/@klasscast",
    facebook: "https://facebook.com/klasscast",
    instagram: "https://instagram.com/klasscast"
};
let adminSocials = JSON.parse(localStorage.getItem("klasscast_admin_socials_v12")) || { ...defaultAdminSocials };

function saveAdminSocials() {
    localStorage.setItem("klasscast_admin_socials_v12", JSON.stringify(adminSocials));
}

function applyAdminSocialsToHeader() {
    const map = [
        ["headerSocialTiktok", adminSocials.tiktok, "https://tiktok.com/@klasscast"],
        ["headerSocialYoutube", adminSocials.youtube, "https://youtube.com/@klasscast"],
        ["headerSocialFacebook", adminSocials.facebook, "https://facebook.com/klasscast"],
        ["headerSocialInstagram", adminSocials.instagram, "https://instagram.com/klasscast"]
    ];
    map.forEach(([id, url, fallback]) => {
        const el = document.getElementById(id);
        if (el) {
            const clean = (url || "").trim();
            el.href = clean || fallback;
        }
    });
}

function populateAdminSocialsForm() {
    const t = document.getElementById("adminSocialTiktok");
    const y = document.getElementById("adminSocialYoutube");
    const f = document.getElementById("adminSocialFacebook");
    const i = document.getElementById("adminSocialInstagram");
    if (t) t.value = adminSocials.tiktok || "";
    if (y) y.value = adminSocials.youtube || "";
    if (f) f.value = adminSocials.facebook || "";
    if (i) i.value = adminSocials.instagram || "";
}

function handleSaveAdminSocials(e) {
    e.preventDefault();
    adminSocials = {
        tiktok: (document.getElementById("adminSocialTiktok")?.value || "").trim(),
        youtube: (document.getElementById("adminSocialYoutube")?.value || "").trim(),
        facebook: (document.getElementById("adminSocialFacebook")?.value || "").trim(),
        instagram: (document.getElementById("adminSocialInstagram")?.value || "").trim()
    };
    saveAdminSocials();
    applyAdminSocialsToHeader();
    showToast("Yönetim sosyal medya hesapları entegre edildi.");
}

const defaultUsers = [
    {
        id: "admin-1",
        role: "admin",
        gender: "BAY",
        name: "KlasscastGame Yönetim",
        email: "ssrgame.net@gmail.com",
        passwordHash: fallbackSha256("kcg_salt_2026:Sero346880.."),
        phone: "05XX XXX XX XX",
        online: true,
        onlineOrder: 0,
        status: "approved"
    }
];

let users = JSON.parse(localStorage.getItem("klasscast_users_v16_clean")) || defaultUsers;
let currentUser = JSON.parse(localStorage.getItem("klasscast_current_user_v8")) || null;
let currentFilter = "ALL";
let onlineCounter = Number(localStorage.getItem("klasscast_online_counter_v8")) || 10;

function saveState() {
    localStorage.setItem("klasscast_users_v16_clean", JSON.stringify(users));
    localStorage.setItem("klasscast_current_user_v8", JSON.stringify(currentUser));
    localStorage.setItem("klasscast_online_counter_v8", String(onlineCounter));
    persistToIndexedDb({ users, adminSocials, wpTargets, customShowcaseImage });
    syncStateToRemoteApiIfConfigured("sync", { users, adminSocials, wpTargets });
}

function showToast(msg) {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerHTML = msg;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

function markOnlinePriority(userObj) {
    if (userObj.online) {
        onlineCounter += 1;
        userObj.onlineOrder = onlineCounter;
    } else {
        userObj.onlineOrder = 0;
    }
}

function getSortedStreamers() {
    return users
        .filter(u =>
            u.role === "streamer" &&
            u.status === "approved" &&
            (currentFilter === "ALL" || u.game === "TÜMÜ" || u.game === currentFilter)
        )
        .sort((a, b) => {
            const aOnline = a.online ? 1 : 0;
            const bOnline = b.online ? 1 : 0;
            if (aOnline !== bOnline) return bOnline - aOnline;
            if (a.online && b.online) {
                return (b.onlineOrder || 0) - (a.onlineOrder || 0);
            }
            return 0;
        });
}

function getStreamerCounts() {
    const approvedStreamers = users.filter(u => u.role === "streamer" && u.status === "approved");
    const total = approvedStreamers.length;
    const online = approvedStreamers.filter(u => Boolean(u.online)).length;
    return { total, online };
}

function renderLiveStatsStrip() {
    const strip = document.getElementById("liveStatsStrip");
    if (!strip) return;
    const { total, online } = getStreamerCounts();
    strip.innerHTML = `
        <div class="live-stat-card stat-total">
            <span><i class="fa-solid fa-users"></i> TÜM YAYINCILAR</span>
            <strong>${total}</strong>
        </div>
        <div class="live-stat-card stat-online">
            <span><i class="fa-solid fa-circle-dot"></i> ONLINE YAYINCI</span>
            <strong>${online}</strong>
        </div>
    `;
}

function getThemeClass(gender) {
    return gender === "BAYAN" ? "female-profile" : "male-profile";
}

function getAvatarThemeClass(gender) {
    return gender === "BAYAN" ? "female-avatar" : "male-avatar";
}

function getActiveLivePlatformInfo(streamer) {
    if (!streamer.online) return null;
    const s = streamer.socials || {};
    const ordered = [
        { key: "tiktok", label: "TİKTOK'DA CANLI İZLE", badge: "TikTok Canlı", url: s.tiktok },
        { key: "youtube", label: "YOUTUBE'DA CANLI İZLE", badge: "YouTube Canlı", url: s.youtube },
        { key: "instagram", label: "INSTAGRAM'DA CANLI İZLE", badge: "Instagram Canlı", url: s.instagram },
        { key: "facebook", label: "FACEBOOK'TA CANLI İZLE", badge: "Facebook Canlı", url: s.facebook }
    ];
    for (const item of ordered) {
        if (item.url && item.url.trim()) {
            return { ...item, url: item.url.trim() };
        }
    }
    if (streamer.liveUrl && streamer.liveUrl.trim()) {
        const u = streamer.liveUrl.trim().toLowerCase();
        if (u.includes("youtube") || u.includes("youtu.be")) {
            return { key: "youtube", label: "YOUTUBE'DA CANLI İZLE", badge: "YouTube Canlı", url: streamer.liveUrl.trim() };
        }
        return { key: "tiktok", label: "TİKTOK'DA CANLI İZLE", badge: "TikTok Canlı", url: streamer.liveUrl.trim() };
    }
    return null;
}

function getGenderBadgeHtml(streamer) {
    const g = streamer.gender === "BAYAN" ? "BAYAN" : "BAY";
    const icon = g === "BAYAN" ? "fa-venus" : "fa-mars";
    return `<span class="gender-pill" style="margin-left:6px;"><i class="fa-solid ${icon}"></i> ${g}</span>`;
}

function getOnlineBadgeHtml(streamer) {
    if (!streamer.online) return "";
    return `<span class="online-pill is-online"><i class="fa-solid fa-circle"></i> ONLINE</span>${getGenderBadgeHtml(streamer)}`;
}

function getLiveStreamBarHtml(streamer) {
    const info = getActiveLivePlatformInfo(streamer);
    if (!streamer.online || !info) return "";
    return `
        <div class="live-stream-bar">
            <span style="font-size:11px; font-weight:800; color:#fef08a;">
                <i class="fa-solid fa-tower-broadcast"></i> ${info.badge}
            </span>
            <a href="${info.url}" target="_blank" rel="noopener noreferrer" class="live-link-btn" onclick="event.stopPropagation()">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> ${info.label}
            </a>
        </div>
    `;
}

function removeBotSeedStreamers() {
    const botIds = new Set(["seed-str-1", "seed-str-2", "seed-str-3", "seed-str-4"]);
    const botEmails = new Set([
        "kralpk@klasscastgame.com",
        "aysemetin2@klasscastgame.com",
        "mobilwarrior@klasscastgame.com",
        "lunam2@klasscastgame.com"
    ]);
    if (!Array.isArray(users) || users.length === 0) {
        users = [...defaultUsers];
    }
    const beforeLen = users.length;
    users = users.filter(u => {
        const idMatch = u.id && botIds.has(u.id);
        const emailMatch = u.email && botEmails.has(u.email.toLowerCase());
        return !idMatch && !emailMatch;
    });
    if (users.length !== beforeLen) {
        saveState();
    }
}

function openAdminDirect() {
    const adminAcc = users.find(u => u.role === "admin") || {
        id: "admin-1",
        role: "admin",
        gender: "BAY",
        name: "KlasscastGame Yönetim",
        email: "admin@klasscastgame.com",
        phone: "",
        online: true,
        onlineOrder: 0,
        status: "approved"
    };
    currentUser = adminAcc;
    saveState();
    renderHeaderAuth();
    switchView("admin");
}

function renderHeaderAuth() {
    const area = document.getElementById("authHeaderArea");
    if (!area) return;
    const guestAuthHtml = `
        <button type="button" class="btn-outline-gold" onclick="openAuthModal('login')">
            <i class="fa-solid fa-right-to-bracket"></i> Giriş
        </button>
        <button type="button" class="gold-btn" onclick="openAuthModal('register')">
            <i class="fa-solid fa-user-plus"></i> Kayıt Ol
        </button>
    `;
    if (!currentUser) {
        area.innerHTML = guestAuthHtml;
    } else if (currentUser.role === "admin") {
        const pendingCount = users.filter(u => u.status === "pending").length;
        area.innerHTML = `
            <button class="purple-btn" onclick="switchView('admin')">
                <i class="fa-solid fa-user-shield"></i> Yönetici Paneli (${pendingCount})
            </button>
            <button class="btn-outline-gold" onclick="logout()">Çıkış</button>
        `;
    } else if (currentUser.role === "streamer") {
        area.innerHTML = `
            <button class="gold-btn" onclick="switchView('dashboard')">
                <i class="fa-solid fa-cloud-arrow-up"></i> İçerik & Profil (${currentUser.name})
            </button>
            <button class="btn-outline-gold" onclick="logout()">Çıkış</button>
        `;
    } else {
        area.innerHTML = `
            <button class="btn-outline-gold" onclick="logout()">Çıkış</button>
        `;
    }
}

function switchView(viewName) {
    document.getElementById("homeView").classList.add("hidden");
    document.getElementById("streamerDetailView").classList.add("hidden");
    document.getElementById("streamerDashboardView").classList.add("hidden");
    document.getElementById("adminPanelView").classList.add("hidden");

    if (viewName === "home") {
        document.getElementById("homeView").classList.remove("hidden");
        renderCustomShowcase();
        renderLiveStatsStrip();
        renderStreamers();
    } else if (viewName === "detail") {
        document.getElementById("streamerDetailView").classList.remove("hidden");
    } else if (viewName === "dashboard") {
        if (!currentUser || currentUser.role !== "streamer") return;
        document.getElementById("streamerDashboardView").classList.remove("hidden");
        renderStreamerDashboard();
    } else if (viewName === "admin") {
        if (!currentUser || currentUser.role !== "admin") {
            openAuthModal("login");
            showToast("Yönetici paneli için yönetici hesabınızla giriş yapın.");
            return;
        }
        document.getElementById("adminPanelView").classList.remove("hidden");
        renderCustomShowcase();
        renderAdminPanel();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderStreamers() {
    renderLiveStatsStrip();
    const grid = document.getElementById("streamersGrid");
    const sortedStreamers = getSortedStreamers();

    if (sortedStreamers.length === 0) {
        grid.innerHTML = `<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:30px;">Bu kategoride onaylı yayıncı bulunmuyor.</p>`;
        return;
    }

    grid.innerHTML = sortedStreamers.map(s => {
        const themeClass = getThemeClass(s.gender);
        const avatarThemeClass = getAvatarThemeClass(s.gender);
        return `
            <div class="streamer-card ${themeClass}">
                <div>
                    <div class="card-top">
                        <div class="avatar-circle ${avatarThemeClass}">${s.name.substring(0, 2).toUpperCase()}</div>
                        <div class="streamer-meta">
                            <h3>
                                ${s.name}
                                <i class="fa-solid fa-circle-check verified-badge"></i>
                            </h3>
                            <span class="game-tag">${s.game}</span>
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:4px;">
                                ${s.online ? `<span class="online-pill is-online" style="margin-top:0;"><i class="fa-solid fa-circle"></i> ONLINE</span>` : ''}
                                ${getGenderBadgeHtml(s).replace('margin-left:6px;', 'margin-top:0;')}
                            </div>
                        </div>
                    </div>
                    ${getLiveStreamBarHtml(s)}
                    <p class="streamer-bio">${s.bio}</p>
                    <div class="stats-row">
                        <div class="stat-item">
                            <span>Takipçi</span>
                            <strong>${s.followers}</strong>
                        </div>
                        <div class="stat-item">
                            <span>Ortalama İzleyici</span>
                            <strong>${s.avgViewers}</strong>
                        </div>
                    </div>
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <button class="purple-btn" onclick="openStreamerDetail('${s.id}')">
                        <i class="fa-solid fa-play"></i> Profil &amp; Videolar
                    </button>
                    ${getDualWhatsappButtonsHtml(s)}
                </div>
            </div>
        `;
    }).join("");
}

function filterStreamers(category, btn) {
    currentFilter = category;
    document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderStreamers();
}

function renderVideoCardHtml(v) {
    let mediaPreview = `<div class="play-circle"><i class="fa-solid fa-play"></i></div>`;
    if (v.mediaUrl && v.mediaType === "image") {
        mediaPreview = `<img src="${v.mediaUrl}" alt="${v.title}"><div class="play-circle"><i class="fa-solid fa-eye"></i></div>`;
    } else if (v.mediaUrl && v.mediaType === "video") {
        mediaPreview = `<video src="${v.mediaUrl}" muted></video><div class="play-circle"><i class="fa-solid fa-play"></i></div>`;
    }

    return `
        <div class="video-square-card" onclick="playVideoModal('${encodeURIComponent(v.title)}', '${v.mediaUrl || ''}', '${v.mediaType || 'demo'}')">
            <div class="video-thumb-square">
                ${mediaPreview}
            </div>
            <div class="video-card-body">
                <h4>${v.title}</h4>
            </div>
        </div>
    `;
}

function playVideoModal(encodedTitle, mediaUrl, mediaType) {
    const title = decodeURIComponent(encodedTitle);
    document.getElementById("playerVideoTitle").innerText = title;
    const container = document.getElementById("playerMediaContainer");

    if (mediaUrl && mediaType === "video") {
        container.innerHTML = `<video src="${mediaUrl}" controls autoplay></video>`;
    } else if (mediaUrl && mediaType === "image") {
        container.innerHTML = `<img src="${mediaUrl}" alt="${title}">`;
    } else {
        container.innerHTML = `
            <div style="padding:30px; text-align:center;">
                <i class="fa-solid fa-circle-play" style="font-size:52px; color:var(--pink-main); margin-bottom:14px;"></i>
                <p style="color:#fff; font-weight:700;">${title}</p>
            </div>
        `;
    }
    document.getElementById("videoPlayerModal").classList.remove("hidden");
}

function openStreamerDetail(streamerId) {
    const s = users.find(u => u.id === streamerId);
    if (!s) return;

    const themeClass = getThemeClass(s.gender);
    const avatarThemeClass = getAvatarThemeClass(s.gender);

    const container = document.getElementById("streamerProfileContent");
    const videosHtml = (s.videos && s.videos.length > 0) 
        ? s.videos.map(v => renderVideoCardHtml(v)).join("")
        : `<p style="color:var(--text-muted);">Henüz içerik eklenmemiş.</p>`;

    const introText = (s.longIntro && s.longIntro.trim())
        ? s.longIntro
        : (s.bio || "");

    const liveInfo = getActiveLivePlatformInfo(s);
    const liveActionButton = (s.online && liveInfo)
        ? `<a href="${liveInfo.url}" target="_blank" rel="noopener noreferrer" class="whatsapp-btn" style="padding:14px 20px; font-size:14px;">
                <i class="fa-solid fa-tower-broadcast"></i> ${liveInfo.label}
           </a>`
        : "";

    container.innerHTML = `
        <div class="profile-hero-box ${themeClass}">
            <div class="profile-hero-left">
                <div class="avatar-large ${avatarThemeClass}">${s.name.substring(0, 2).toUpperCase()}</div>
                <div>
                    <span class="game-tag">${s.game}</span>
                    <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:6px;">
                        ${s.online ? `<span class="online-pill is-online" style="margin-top:0;"><i class="fa-solid fa-circle"></i> ONLINE</span>` : ''}
                        ${getGenderBadgeHtml(s).replace('margin-left:6px;', 'margin-top:0;')}
                    </div>
                    <h2 style="font-size:26px; margin:6px 0;">
                        ${s.name} <i class="fa-solid fa-circle-check verified-badge"></i>
                    </h2>
                    <p style="color:#cbd5e1; max-width:600px; font-size:14px;">${s.bio}</p>
                    <div style="margin-top:10px; display:flex; gap:16px; flex-wrap:wrap; font-size:13px; color:var(--yellow-light);">
                        <span><strong>Takipçi:</strong> ${s.followers}</span>
                        <span><strong>Ortalama İzleyici:</strong> ${s.avgViewers}</span>
                    </div>
                </div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                ${liveActionButton}
                <button type="button" class="wp-img-badge-btn" style="padding:10px 16px; font-size:13px;" onclick="openDualWhatsapp(users.find(u => u.id === '${s.id}') || null)">
                    <span class="wp-img-icon-wrap"><i class="fa-brands fa-whatsapp"></i></span>
                    <span class="wp-img-label">İLETİŞİME GEÇ</span>
                </button>
            </div>
        </div>

        <div class="streamer-about-card ${themeClass}">
            <h3><i class="fa-solid fa-quote-left"></i> HAKKINDA</h3>
            <p class="streamer-about-text">${introText}</p>
        </div>

        <h3 style="color:var(--yellow-light); margin-bottom:6px;"><i class="fa-solid fa-play"></i> İÇERİK VİDEOLARINI İZLE</h3>
        <div class="youtube-square-grid">
            ${videosHtml}
        </div>
    `;
    switchView("detail");
}

function onFileSelected(input) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        document.getElementById("fileSelectText").innerText = file.name;
        const titleInput = document.getElementById("vidTitle");
        if (!titleInput.value) {
            titleInput.value = file.name.replace(/\.[^/.]+$/, "");
        }
    }
}

function renderStreamerDashboard() {
    if (!currentUser || currentUser.role !== "streamer") return;
    document.getElementById("dashStreamerName").innerText = currentUser.name;
    document.getElementById("dashGameBadge").innerText = currentUser.game;

    const soc = currentUser.socials || {};
    document.getElementById("dashSocialTiktok").value = soc.tiktok || "";
    document.getElementById("dashSocialYoutube").value = soc.youtube || "";
    document.getElementById("dashSocialInstagram").value = soc.instagram || "";
    document.getElementById("dashSocialFacebook").value = soc.facebook || "";

    document.getElementById("dashBioInput").value = currentUser.bio || "";
    document.getElementById("dashLongIntroInput").value = currentUser.longIntro || "";

    const toggleBtn = document.getElementById("dashOnlineToggleBtn");
    if (currentUser.online) {
        toggleBtn.innerHTML = `<i class="fa-solid fa-circle-dot"></i> Yayın: ONLINE (Kapat)`;
    } else {
        toggleBtn.innerHTML = `<i class="fa-regular fa-circle"></i> Yayın: OFFLINE (Aç)`;
    }

    const myVideos = currentUser.videos || [];
    const grid = document.getElementById("myVideosGrid");
    if (myVideos.length === 0) {
        grid.innerHTML = `<p style="color:var(--text-muted);">Henüz içerik yüklemediniz.</p>`;
        return;
    }
    grid.innerHTML = myVideos.map(v => renderVideoCardHtml(v)).join("");
}

function handleSaveStreamLink(e) {
    e.preventDefault();
    if (!currentUser || currentUser.role !== "streamer") return;

    const tiktok = document.getElementById("dashSocialTiktok").value.trim();
    const youtube = document.getElementById("dashSocialYoutube").value.trim();
    const instagram = document.getElementById("dashSocialInstagram").value.trim();
    const facebook = document.getElementById("dashSocialFacebook").value.trim();

    currentUser.socials = { tiktok, youtube, instagram, facebook };
    currentUser.liveUrl = tiktok || youtube || instagram || facebook || "";

    const idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) {
        users[idx].socials = { tiktok, youtube, instagram, facebook };
        users[idx].liveUrl = currentUser.liveUrl;
    }

    saveState();
    renderStreamerDashboard();
    renderLiveStatsStrip();
    renderStreamers();
    showToast("4 sosyal medya hesabı entegre edildi.");
}

function handleSaveStreamerIntro(e) {
    e.preventDefault();
    if (!currentUser || currentUser.role !== "streamer") return;

    const newBio = document.getElementById("dashBioInput").value.trim();
    const newLongIntro = document.getElementById("dashLongIntroInput").value.trim();

    currentUser.bio = newBio;
    currentUser.longIntro = newLongIntro;

    const idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) {
        users[idx].bio = newBio;
        users[idx].longIntro = newLongIntro;
    }

    saveState();
    renderStreamers();
    showToast("Tanıtım yazıları kaydedildi.");
}

function toggleSelfOnlineStatus() {
    if (!currentUser || currentUser.role !== "streamer") return;
    currentUser.online = !currentUser.online;
    markOnlinePriority(currentUser);

    const idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) {
        users[idx].online = currentUser.online;
        users[idx].onlineOrder = currentUser.onlineOrder;
    }
    saveState();
    renderStreamerDashboard();
    renderLiveStatsStrip();
    renderStreamers();
    showToast(`Yayın durumu: ${currentUser.online ? 'ONLINE' : 'OFFLINE'}`);
}

function handleVideoUpload(e) {
    e.preventDefault();
    if (!currentUser || currentUser.role !== "streamer") return;

    const fileInput = document.getElementById("vidFileInput");
    const title = document.getElementById("vidTitle").value.trim();

    if (!fileInput.files || !fileInput.files[0]) {
        showToast("Lütfen bir resim veya video dosyası seçin.");
        return;
    }

    const file = fileInput.files[0];
    const mediaType = file.type.startsWith("image/") ? "image" : "video";
    const mediaUrl = URL.createObjectURL(file);

    const newVideo = {
        id: "vid-" + Date.now(),
        title: title,
        mediaUrl: mediaUrl,
        mediaType: mediaType
    };

    currentUser.videos = [newVideo, ...(currentUser.videos || [])];
    const idx = users.findIndex(u => u.id === currentUser.id);
    if (idx !== -1) users[idx] = currentUser;

    saveState();
    e.target.reset();
    document.getElementById("fileSelectText").innerText = "Klasör Seç veya Mobil Galeriden Resim / Video Seç";
    renderStreamerDashboard();
    showToast("İçerik yüklendi.");
}

function handleAdminDirectRegister(e) {
    e.preventDefault();
    const name = document.getElementById("adminAddName").value.trim();
    const gender = document.getElementById("adminAddGender").value;
    const game = document.getElementById("adminAddGame").value;
    const phone = document.getElementById("adminAddPhone").value.trim();
    const email = document.getElementById("adminAddEmail").value.trim();
    const isOnline = document.getElementById("adminAddOnline").value === "online";
    const followers = document.getElementById("adminAddFollowers").value.trim() || "-";
    const avgViewers = document.getElementById("adminAddViewers").value.trim() || "-";
    const bio = document.getElementById("adminAddBio").value.trim() || `${name} - KlasscastGame topluluk üyesi.`;
    const tiktok = document.getElementById("adminAddTiktok").value.trim();
    const youtube = document.getElementById("adminAddYoutube").value.trim();
    const instagram = document.getElementById("adminAddInstagram").value.trim();
    const facebook = document.getElementById("adminAddFacebook").value.trim();

    if (users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
        showToast("Bu e-posta adresi zaten sistemde kayıtlı.");
        return;
    }

    const newMember = {
        id: "usr-" + Date.now(),
        role: "streamer",
        gender,
        game,
        name,
        email,
        phone,
        passwordHash: hashPasswordWithSalt("changeme123"),
        online: isOnline,
        onlineOrder: 0,
        liveUrl: tiktok || youtube || instagram || facebook || "",
        followers,
        avgViewers,
        bio,
        longIntro: bio,
        socials: { youtube, tiktok, instagram, facebook },
        status: "approved",
        videos: []
    };

    if (isOnline) {
        markOnlinePriority(newMember);
    }

    users.push(newMember);
    saveState();
    e.target.reset();
    renderAdminPanel();
    renderStreamers();
    showToast(`${name} bireysel olarak topluluğa kaydedildi ve onaylandı.`);
}

function renderAdminPanel() {
    const statsGrid = document.getElementById("adminStatsGrid");
    const { total, online } = getStreamerCounts();
    statsGrid.innerHTML = `
        <div class="admin-stat-box">
            <span>TÜM YAYINCILAR</span>
            <strong>${total}</strong>
        </div>
        <div class="admin-stat-box">
            <span>ONLINE YAYINCI</span>
            <strong style="color:#f472b6;">${online}</strong>
        </div>
    `;

    populateAdminSocialsForm();
    populateWpConfigForm();
    const list = document.getElementById("adminUsersList");
    const nonAdminUsers = users.filter(u => u.role !== "admin");

    list.innerHTML = nonAdminUsers.map(u => `
        <div class="admin-user-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
                <strong style="font-size:16px; color:#fff;">${u.name}</strong>
                <span class="status-badge ${u.status === 'approved' ? 'status-approved' : 'status-pending'}">
                    ${u.status === 'approved' ? 'Onaylı' : 'Onay Bekliyor'}
                </span>
            </div>
            <div style="font-size:12px; color:var(--yellow-light); margin-bottom:6px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span>${u.role === 'streamer' ? 'YAYINCI' : 'SERVER SAHİBİ'} • ${u.game}</span>
                ${u.role === 'streamer' ? getOnlineBadgeHtml(u) : ''}
            </div>
            <div style="font-size:12px; color:#cbd5e1;">
                <div>E-Posta: <strong>${u.email}</strong></div>
                <div>Telefon: <strong>${u.phone}</strong></div>
                ${u.liveUrl ? `<div>Yayın Linki: <strong>${u.liveUrl}</strong></div>` : ''}
            </div>
            <div class="admin-links-list">
                <a href="${u.socials?.youtube || '#'}" target="_blank">YouTube: ${u.socials?.youtube || '-'}</a>
                <a href="${u.socials?.tiktok || '#'}" target="_blank">TikTok: ${u.socials?.tiktok || '-'}</a>
                <a href="${u.socials?.instagram || '#'}" target="_blank">Instagram: ${u.socials?.instagram || '-'}</a>
                ${u.socials?.facebook ? `<a href="${u.socials.facebook}" target="_blank">Facebook: ${u.socials.facebook}</a>` : ''}
            </div>
            <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;">
                <button class="purple-btn" onclick="openEditUserModal('${u.id}')">
                    <i class="fa-solid fa-pen-to-square"></i> Düzenle
                </button>
                ${u.role === 'streamer' ? `
                    <button class="btn-outline-gold" onclick="adminToggleOnline('${u.id}')">
                        ${u.online ? 'Offline Yap' : 'Online Yap'}
                    </button>
                ` : ''}
                ${u.status === 'pending' 
                    ? `<button class="gold-btn" style="flex:1;" onclick="approveUser('${u.id}')"><i class="fa-solid fa-check"></i> Onayla</button>` 
                    : `<button class="btn-outline-gold" style="flex:1;" onclick="toggleSuspendUser('${u.id}')">Askıya Al</button>`
                }
            </div>
        </div>
    `).join("");
}

function openEditUserModal(userId) {
    const u = users.find(item => item.id === userId);
    if (!u) return;

    document.getElementById("editUserId").value = u.id;
    document.getElementById("editName").value = u.name || "";
    document.getElementById("editGender").value = u.gender || "BAY";
    document.getElementById("editEmail").value = u.email || "";
    document.getElementById("editPhone").value = u.phone || "";
    document.getElementById("editOnline").value = u.online ? "online" : "offline";
    document.getElementById("editGame").value = u.game || "KNIGHT PVP";
    document.getElementById("editLiveUrl").value = u.liveUrl || "";
    document.getElementById("editFollowers").value = u.followers || "";
    document.getElementById("editAvgViewers").value = u.avgViewers || "";
    document.getElementById("editBio").value = u.bio || "";
    document.getElementById("editLongIntro").value = u.longIntro || "";
    document.getElementById("editYoutube").value = u.socials?.youtube || "";
    document.getElementById("editTiktok").value = u.socials?.tiktok || "";
    document.getElementById("editInstagram").value = u.socials?.instagram || "";
    document.getElementById("editFacebook").value = u.socials?.facebook || "";

    document.getElementById("editStreamerModal").classList.remove("hidden");
}

function handleSaveStreamerEdit(e) {
    e.preventDefault();
    const userId = document.getElementById("editUserId").value;
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return;

    const wasOnline = Boolean(users[idx].online);
    const nextOnline = document.getElementById("editOnline").value === "online";

    users[idx] = {
        ...users[idx],
        name: document.getElementById("editName").value.trim(),
        gender: document.getElementById("editGender").value,
        email: document.getElementById("editEmail").value.trim(),
        phone: document.getElementById("editPhone").value.trim(),
        online: nextOnline,
        game: document.getElementById("editGame").value,
        liveUrl: document.getElementById("editLiveUrl").value.trim(),
        followers: document.getElementById("editFollowers").value.trim() || "-",
        avgViewers: document.getElementById("editAvgViewers").value.trim() || "-",
        bio: document.getElementById("editBio").value.trim(),
        longIntro: document.getElementById("editLongIntro").value.trim(),
        socials: {
            youtube: document.getElementById("editYoutube").value.trim(),
            tiktok: document.getElementById("editTiktok").value.trim(),
            instagram: document.getElementById("editInstagram").value.trim(),
            facebook: document.getElementById("editFacebook").value.trim()
        }
    };

    if (nextOnline && !wasOnline) {
        markOnlinePriority(users[idx]);
    } else if (!nextOnline) {
        users[idx].onlineOrder = 0;
    }

    saveState();
    closeModal("editStreamerModal");
    renderAdminPanel();
    renderStreamers();
    showToast(`${users[idx].name} güncellendi.`);
}

function adminToggleOnline(userId) {
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return;
    users[idx].online = !users[idx].online;
    markOnlinePriority(users[idx]);
    saveState();
    renderAdminPanel();
    renderStreamers();
    showToast(`${users[idx].name}: ${users[idx].online ? 'ONLINE' : 'OFFLINE'}`);
}

function approveUser(userId) {
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
        users[idx].status = "approved";
        saveState();
        renderAdminPanel();
        renderStreamers();
        showToast(`${users[idx].name} onaylandı.`);
    }
}

function toggleSuspendUser(userId) {
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
        users[idx].status = "pending";
        saveState();
        renderAdminPanel();
        renderStreamers();
        showToast("Üye askıya alındı.");
    }
}

function openAuthModal(tab) {
    switchAuthTab(tab);
    toggleRoleFields();
    document.getElementById("authModal").classList.remove("hidden");
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.add("hidden");
}

function switchAuthTab(tab) {
    document.getElementById("tabLoginBtn").classList.toggle("active", tab === "login");
    document.getElementById("tabRegisterBtn").classList.toggle("active", tab === "register");
    document.getElementById("loginForm").classList.toggle("hidden", tab !== "login");
    document.getElementById("registerForm").classList.toggle("hidden", tab !== "register");
}

function toggleRoleFields() {
    const role = document.getElementById("regRole").value;
    const isStreamer = role === "streamer";
    const extraFields = document.getElementById("streamerExtraFields");
    const socialBox = document.querySelector("#registerForm .social-integration-box");
    const genderGroup = document.getElementById("regGender")?.closest(".form-group");

    extraFields.classList.toggle("hidden", !isStreamer);
    if (socialBox) socialBox.classList.toggle("hidden", !isStreamer);
    if (genderGroup) genderGroup.classList.toggle("hidden", !isStreamer);

    ["regFollowers", "regAvgViewers", "regBio"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.required = isStreamer;
    });
    ["regYoutube", "regTiktok", "regInstagram", "regFacebook"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.required = false;
    });

    document.getElementById("regNameLabel").innerText = isStreamer ? "Yayıncı Adı *" : "Server Adı *";
}

function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const pass = document.getElementById("loginPassword").value;

    const inputHash = hashPasswordWithSalt(pass);
    const found = users.find(u =>
        u.email.toLowerCase() === email &&
        (u.passwordHash ? u.passwordHash === inputHash : u.password === pass)
    );
    if (!found) {
        showToast("E-posta veya şifre hatalı.");
        return;
    }
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({
        userId: found.id,
        role: found.role,
        token: createSessionToken(found),
        loginAt: Date.now()
    }));
    if (found.status !== "approved") {
        showToast("Hesabınız henüz onaylanmadı.");
        return;
    }

    currentUser = found;
    saveState();
    closeModal("authModal");
    renderHeaderAuth();
    showToast(`Hoş geldin, ${found.name}.`);

    if (found.role === "streamer") switchView("dashboard");
    else if (found.role === "admin") switchView("admin");
    else switchView("home");
}

function handleRegister(e) {
    e.preventDefault();
    const role = document.getElementById("regRole").value;
    const gender = document.getElementById("regGender").value;
    const email = document.getElementById("regEmail").value.trim();

    if (users.some(u => u.email === email)) {
        showToast("Bu e-posta adresi zaten kayıtlı.");
        return;
    }

    const yt = document.getElementById("regYoutube").value.trim();
    const tt = document.getElementById("regTiktok").value.trim();
    const ig = document.getElementById("regInstagram").value.trim();
    const fb = document.getElementById("regFacebook").value.trim();

    if (role === "streamer" && !yt && !tt && !ig && !fb) {
        showToast("En az 1 adet sosyal medya hesap linki girmelisiniz.");
        return;
    }

    const isStreamer = role === "streamer";
    const newUser = {
        id: "usr-" + Date.now(),
        role: role,
        gender: isStreamer ? gender : "BAY",
        game: document.getElementById("regGame").value,
        name: document.getElementById("regName").value.trim(),
        email: email,
        phone: document.getElementById("regPhone").value.trim(),
        passwordHash: hashPasswordWithSalt(document.getElementById("regPassword").value),
        online: false,
        onlineOrder: 0,
        liveUrl: isStreamer ? (tt || yt || ig || fb || "") : "",
        followers: isStreamer ? (document.getElementById("regFollowers").value || "-") : "",
        avgViewers: isStreamer ? (document.getElementById("regAvgViewers").value || "-") : "",
        bio: isStreamer ? (document.getElementById("regBio").value || "") : "",
        longIntro: isStreamer ? (document.getElementById("regLongIntro").value || "") : "",
        socials: isStreamer ? {
            youtube: yt,
            tiktok: tt,
            instagram: ig,
            facebook: fb
        } : {},
        status: isStreamer ? "pending" : "approved",
        videos: []
    };

    users.push(newUser);
    saveState();
    e.target.reset();
    closeModal("authModal");
    renderHeaderAuth();
    showToast("Yayıncı kayıt başvurusu alındı! Onay sonrası giriş yapabilirsiniz.");
}

function logout() {
    currentUser = null;
    localStorage.removeItem("klasscast_current_user_v8");
    renderHeaderAuth();
    switchView("home");
    showToast("Çıkış yapıldı.");
}

let customShowcaseImage = localStorage.getItem("klasscast_showcase_img_v10") || "";
let pendingShowcaseDataUrl = "";

function renderCustomShowcase() {
    const section = document.getElementById("customShowcaseSection");
    const img = document.getElementById("customShowcaseImage");
    if (!section || !img) return;

    if (customShowcaseImage && customShowcaseImage.trim()) {
        img.src = customShowcaseImage.trim();
        section.classList.remove("hidden");
    } else {
        img.removeAttribute("src");
        section.classList.add("hidden");
    }

    const previewBox = document.getElementById("adminShowcasePreviewBox");
    const previewImg = document.getElementById("adminShowcasePreviewImg");
    const urlInput = document.getElementById("adminShowcaseUrl");
    if (previewBox && previewImg) {
        if (customShowcaseImage && customShowcaseImage.trim()) {
            previewImg.src = customShowcaseImage.trim();
            previewBox.classList.remove("hidden");
        } else {
            previewImg.removeAttribute("src");
            previewBox.classList.add("hidden");
        }
    }
    if (urlInput && customShowcaseImage && !customShowcaseImage.startsWith("data:")) {
        urlInput.value = customShowcaseImage;
    }
}

function onShowcaseFileSelected(input) {
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    const label = document.getElementById("adminShowcaseFileLabel");
    if (label) label.innerText = file.name;

    const reader = new FileReader();
    reader.onload = function(ev) {
        pendingShowcaseDataUrl = ev.target.result || "";
    };
    reader.readAsDataURL(file);
}

function handleSaveShowcaseImage(e) {
    e.preventDefault();
    const urlVal = (document.getElementById("adminShowcaseUrl")?.value || "").trim();
    const chosen = pendingShowcaseDataUrl || urlVal;

    if (!chosen) {
        showToast("Lütfen bir resim dosyası seçin veya resim bağlantısı girin.");
        return;
    }

    customShowcaseImage = chosen;
    pendingShowcaseDataUrl = "";
    localStorage.setItem("klasscast_showcase_img_v10", customShowcaseImage);
    renderCustomShowcase();
    showToast("Ana sayfa resmi kaydedildi.");
}

function clearShowcaseImage() {
    customShowcaseImage = "";
    pendingShowcaseDataUrl = "";
    localStorage.removeItem("klasscast_showcase_img_v10");
    const fileInput = document.getElementById("adminShowcaseFile");
    const fileLabel = document.getElementById("adminShowcaseFileLabel");
    const urlInput = document.getElementById("adminShowcaseUrl");
    if (fileInput) fileInput.value = "";
    if (fileLabel) fileLabel.innerText = "Resim Dosyası Seç (JPG, PNG, WEBP)";
    if (urlInput) urlInput.value = "";
    renderCustomShowcase();
    showToast("Ana sayfa resmi kaldırıldı.");
}


function fullFactoryResetSiteData() {
    const keysToClear = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.toLowerCase().includes("klasscast")) {
            keysToClear.push(k);
        }
    }
    keysToClear.forEach(k => localStorage.removeItem(k));

    users = [...defaultUsers];
    currentUser = null;
    currentFilter = "ALL";
    onlineCounter = 0;
    adminSocials = { ...defaultAdminSocials };
    customShowcaseImage = "";
    pendingShowcaseDataUrl = "";

    saveState();
    saveAdminSocials();
}

if (!localStorage.getItem("klasscast_site_reset_v17_done")) {
    fullFactoryResetSiteData();
    localStorage.setItem("klasscast_site_reset_v17_done", "1");
}

removeBotSeedStreamers();
applyAdminSocialsToHeader();
populateAdminSocialsForm();
    populateWpConfigForm();
renderCustomShowcase();
renderHeaderAuth();
renderLiveStatsStrip();
renderStreamers();
