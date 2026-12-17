const STORAGE_KEY = "prakha_smart_complaints_v1";
const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbz8rJ-Trj29gFa2-yzhOwF5Mf5BnNCQvukJFZ0kyPSA3I25bTQnjwYr2cvSmQCtixmv/exec";

let isStaffLoggedIn = false;
let isAlertSoundEnabled = true;
let alertAudioCtx = null;

const SAMPLE_COMPLAINTS = [
    {
        id: "PKH-1001",
        name: "สมชาย ใจดี",
        phone: "081-234-5678",
        category: "ถนนชำรุด",
        location: "หมู่ที่ 4 ต.แพรกหา",
        detail: "ผิวถนนเป็นหลุมลึกบริเวณทางเข้าหมู่บ้าน ทำให้รถสัญจรลำบาก",
        status: "กำลังดำเนินการ",
        image: ""
    },
    {
        id: "PKH-1002",
        name: "สมหญิง รักสงบ",
        phone: "089-876-5432",
        category: "ไฟฟ้าส่องสว่าง",
        location: "หมู่ที่ 2 ต.แพรกหา",
        detail: "ไฟกิ่งส่องสว่างริมทางดับ 2 จุด ช่วงเวลากลางคืนมืดมาก",
        status: "รับเรื่องแล้ว",
        image: ""
    }
];

function findFirstElement(ids) {
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el) return el;
    }
    return null;
}

function escapeHtml(value) {
    const quotEntity = "&" + "quot;";
    const aposEntity = "&" + "#39;";
    return String(value ?? "")
        .split("&").join("&")
        .split("<").join("<")
        .split(">").join(">")
        .split(String.fromCharCode(34)).join(quotEntity)
        .split(String.fromCharCode(39)).join(aposEntity);
}

function getLocalComplaints() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(SAMPLE_COMPLAINTS));
            return [...SAMPLE_COMPLAINTS];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...SAMPLE_COMPLAINTS];
    } catch (err) {
        return [...SAMPLE_COMPLAINTS];
    }
}

function saveLocalComplaints(list) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (err) {
        console.warn("ไม่สามารถบันทึกลง localStorage ได้:", err);
    }
}

function generateComplaintId() {
    const num = Math.floor(1000 + Math.random() * 9000);
    return `PKH-${num}`;
}

function hasValidWebAppUrl() {
    return typeof WEB_APP_URL === "string" && WEB_APP_URL.startsWith("https://script.google.com/");
}

function analyzeTextByRule(detail) {
    const text = detail.toLowerCase();
    if (text.includes("ไฟ") || text.includes("หลอดไฟ") || text.includes("มืด")) {
        return { category: "ไฟฟ้าส่องสว่าง", suggestion: "แนะนำส่งเรื่องให้กองช่างตรวจสอบระบบไฟฟ้าส่องสว่าง" };
    }
    if (text.includes("ถนน") || text.includes("หลุม") || text.includes("ทาง") || text.includes("ลาดยาง")) {
        return { category: "ถนนชำรุด", suggestion: "แนะนำส่งเรื่องให้กองช่างสำรวจและซ่อมแซมผิวจราจร" };
    }
    if (text.includes("น้ำประปา") || text.includes("ประปา") || text.includes("น้ำไม่ไหล") || text.includes("ท่อแตก")) {
        return { category: "น้ำประปา", suggestion: "แนะนำส่งเรื่องให้หน่วยงานรับผิดชอบน้ำประปาตรวจสอบ" };
    }
    if (text.includes("ขยะ") || text.includes("กลิ่น") || text.includes("เหม็น") || text.includes("สกปรก")) {
        return { category: "ขยะและสิ่งแวดล้อม", suggestion: "แนะนำส่งเรื่องให้ส่วนงานสาธารณสุขและสิ่งแวดล้อมเข้าจัดเก็บ/ดูแล" };
    }
    if (text.includes("ท่อ") || text.includes("ระบายน้ำ") || text.includes("น้ำท่วม") || text.includes("อุดตัน")) {
        return { category: "ท่อระบายน้ำ", suggestion: "แนะนำส่งเรื่องให้กองช่างตรวจสอบและลอกท่อระบายน้ำ" };
    }
    return { category: "อื่น ๆ", suggestion: "ระบบจัดหมวดหมู่เบื้องต้นเป็น อื่น ๆ เจ้าหน้าที่จะตรวจสอบและส่งต่อหน่วยงานที่เกี่ยวข้อง" };
}

function copyMunicipalityAddress(btnEl) {
    const addressText = "สำนักงานเทศบาลตำบลแพรกหา 581 หมู่ที่ 4 ตำบลแพรกหา อำเภอควนขนุน จังหวัดพัทลุง 93110";

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addressText).then(() => {
            if (btnEl) {
                const oldText = btnEl.textContent;
                btnEl.textContent = "✅ คัดลอกที่อยู่แล้ว";
                setTimeout(() => {
                    btnEl.textContent = oldText;
                }, 1800);
            }
        }).catch(() => {
            alert("ที่อยู่: " + addressText);
        });
    } else {
        alert("ที่อยู่: " + addressText);
    }
}

/* ==================== [START] SOUND ALERT / เสียงแจ้งเตือน ==================== */
async function playNotificationTone(type = "new") {
    if (!isAlertSoundEnabled) return;

    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;

        if (!alertAudioCtx) {
            alertAudioCtx = new AudioContextClass();
        }

        if (alertAudioCtx.state === "suspended") {
            await alertAudioCtx.resume();
        }

        const now = alertAudioCtx.currentTime;
        const notes = type === "bot-handoff" ? [523.25, 659.25, 783.99] : [440, 587.33];

        notes.forEach((freq, idx) => {
            const startAt = now + idx * 0.18;
            const duration = 0.16;

            const osc = alertAudioCtx.createOscillator();
            const gain = alertAudioCtx.createGain();

            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, startAt);

            gain.gain.setValueAtTime(0.001, startAt);
            gain.gain.linearRampToValueAtTime(0.3, startAt + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);

            osc.connect(gain);
            gain.connect(alertAudioCtx.destination);

            osc.start(startAt);
            osc.stop(startAt + duration + 0.02);
        });
    } catch (err) {
        console.warn("ไม่สามารถเล่นเสียงแจ้งเตือนได้:", err);
    }
}

async function testAlertSound(type = "new") {
    isAlertSoundEnabled = true;
    await playNotificationTone(type);
}

function toggleAlertSound(btnEl) {
    isAlertSoundEnabled = !isAlertSoundEnabled;
    if (btnEl) {
        btnEl.textContent = isAlertSoundEnabled ? "🔊 เสียงแจ้งเตือน: เปิด" : "🔇 เสียงแจ้งเตือน: ปิด";
    }
    if (isAlertSoundEnabled) {
        playNotificationTone("new");
    }
}
/* ==================== [END] SOUND ALERT ==================== */

function hideAllSections() {
    const home = document.getElementById("home");
    const complaintForm = document.getElementById("complaintForm");
    const trackSection = document.getElementById("trackSection");
    const staffLoginSection = findFirstElement(["staffLoginSection", "loginSection", "staffLoginBox"]);
    const staffDashboard = findFirstElement(["staffDashboard", "dashboardSection", "adminDashboard"]);

    if (home) home.style.display = "none";
    if (complaintForm) complaintForm.style.display = "none";
    if (trackSection) trackSection.style.display = "none";
    if (staffLoginSection) staffLoginSection.style.display = "none";
    if (staffDashboard) staffDashboard.style.display = "none";
}

function showForm() {
    const complaintForm = document.getElementById("complaintForm");
    if (!complaintForm) {
        window.location.href = "complaint.html";
        return;
    }
    hideAllSections();
    complaintForm.style.display = "block";
}

function goHome() {
    const home = document.getElementById("home");
    if (!home) {
        window.location.href = "index.html";
        return;
    }
    hideAllSections();
    home.style.display = "block";
}

function showTrack() {
    const trackSection = document.getElementById("trackSection");
    if (!trackSection) {
        window.location.href = "track.html";
        return;
    }
    hideAllSections();
    const trackResult = document.getElementById("trackResult");
    const trackInput = document.getElementById("trackCodeInput");
    if (trackInput) trackInput.value = "";
    if (trackResult) trackResult.innerHTML = "";
    trackSection.style.display = "block";
}

function showStaffLogin() {
    const loginSec = findFirstElement(["staffLoginSection", "loginSection", "staffLoginBox"]);
    const staffDashboard = findFirstElement(["staffDashboard", "dashboardSection", "adminDashboard"]);
    if (!loginSec && !staffDashboard) {
        window.location.href = "admin.html";
        return;
    }
    hideAllSections();
    if (isStaffLoggedIn && staffDashboard) {
        staffDashboard.style.display = "block";
        if (typeof loadStaffComplaints === "function") {
            loadStaffComplaints();
        }
        return;
    }
    const errEl = findFirstElement(["staffLoginError", "loginError", "authError"]);
    if (errEl) errEl.textContent = "";
    if (loginSec) loginSec.style.display = "block";
}

function loginStaff() {
    const userEl = findFirstElement(["staffUser", "username", "loginUser", "adminUser"]);
    const passEl = findFirstElement(["staffPass", "password", "loginPass", "adminPass"]);
    const errorEl = findFirstElement(["staffLoginError", "loginError", "authError"]);
    const loginSec = findFirstElement(["staffLoginSection", "loginSection", "staffLoginBox"]);
    const staffDashboard = findFirstElement(["staffDashboard", "dashboardSection", "adminDashboard"]);

    const user = userEl ? userEl.value.trim() : "";
    const pass = passEl ? passEl.value.trim() : "";

    if (!userEl || !passEl) {
        alert("ไม่พบช่องกรอกชื่อผู้ใช้งานหรือรหัสผ่านในหน้านี้ กรุณาตรวจสอบ id ของ input");
        return;
    }

    if (user === "admin" && pass === "1234") {
        isStaffLoggedIn = true;
        if (errorEl) errorEl.textContent = "";
        userEl.value = "";
        passEl.value = "";

        if (staffDashboard) {
            hideAllSections();
            if (loginSec) loginSec.style.display = "none";
            staffDashboard.style.display = "block";
            playNotificationTone("new");
            if (typeof loadStaffComplaints === "function") {
                loadStaffComplaints();
            }
        } else {
            window.location.href = "admin.html";
        }
    } else if (errorEl) {
        errorEl.textContent = "ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง (ทดลองใช้ admin / 1234)";
    } else {
        alert("ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง (ทดลองใช้ admin / 1234)");
    }
}

function logoutStaff() {
    isStaffLoggedIn = false;
    const loginSec = findFirstElement(["staffLoginSection", "loginSection", "staffLoginBox"]);
    const staffDashboard = findFirstElement(["staffDashboard", "dashboardSection", "adminDashboard"]);
    if (loginSec && staffDashboard) {
        hideAllSections();
        loginSec.style.display = "block";
        return;
    }
    goHome();
}

function getStatusBadgeHtml(status) {
    let cls = "status-received";
    if (status === "กำลังตรวจสอบ") cls = "status-checking";
    else if (status === "กำลังดำเนินการ") cls = "status-working";
    else if (status === "ดำเนินการเสร็จสิ้น") cls = "status-done";
    return `<span class="status-badge ${cls}">${escapeHtml(status || "รับเรื่องแล้ว")}</span>`;
}

function readFileAsBase64(file) {
    return new Promise((resolve) => {
        if (!file) {
            resolve("");
            return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result || "");
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
    });
}

async function createComplaintRecord(payload) {
    const newId = generateComplaintId();
    const record = {
        id: newId,
        ...payload,
        status: "รับเรื่องแล้ว"
    };

    if (hasValidWebAppUrl()) {
        const response = await fetch(WEB_APP_URL, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ action: "create", ...record })
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
            throw new Error(result.error || "บันทึกข้อมูลลง Google Sheet ไม่สำเร็จ");
        }
        return result.data || record;
    }

    const currentList = getLocalComplaints();
    currentList.unshift(record);
    saveLocalComplaints(currentList);
    return record;
}

const reportForm = document.getElementById("reportForm");
if (reportForm) {
    reportForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const submitBtn = this.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;

        try {
            const fileInput = document.getElementById("image");
            const selectedFile = fileInput && fileInput.files ? fileInput.files[0] : null;
            const imageBase64 = await readFileAsBase64(selectedFile);

            const payload = {
                name: document.getElementById("name")?.value.trim() || "",
                phone: document.getElementById("phone")?.value.trim() || "",
                category: document.getElementById("category")?.value || "อื่น ๆ",
                location: document.getElementById("location")?.value.trim() || "",
                detail: document.getElementById("detail")?.value.trim() || "",
                image: imageBase64
            };

            const createdData = await createComplaintRecord(payload);

            playNotificationTone("new");

            alert(
                "ส่งเรื่องร้องเรียนเรียบร้อยแล้ว!\n" +
                "รหัสติดตามเรื่อง: " + createdData.id + "\n" +
                "สถานะปัจจุบัน: " + createdData.status
            );

            this.reset();
            const aiResultEl = document.getElementById("aiResult");
            if (aiResultEl) aiResultEl.textContent = "";
        } catch (error) {
            alert("เกิดข้อผิดพลาดในการส่งข้อมูล: " + error.message);
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

async function analyzeProblem() {
    const detailInput = document.getElementById("detail");
    const result = document.getElementById("aiResult");
    const category = document.getElementById("category");
    const detail = detailInput ? detailInput.value.trim() : "";

    if (!result) return;

    if (!detail) {
        result.innerText = "กรุณากรอกรายละเอียดปัญหาก่อน";
        return;
    }

    result.innerText = "กำลังให้ AI วิเคราะห์ปัญหา...";

    const analysis = analyzeTextByRule(detail);
    if (category) category.value = analysis.category;
    result.innerText = `ผลการวิเคราะห์: ${analysis.category} — ${analysis.suggestion}`;
}

async function fetchComplaintsList() {
    if (hasValidWebAppUrl()) {
        const response = await fetch(WEB_APP_URL);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ดึงข้อมูลจาก Google Sheet ไม่สำเร็จ`);
        }
        const data = await response.json();
        if (!Array.isArray(data)) {
            throw new Error("ข้อมูลที่ส่งกลับไม่ใช่รายการ (อาจติดสิทธิ์การเข้าถึงหรือรูปแบบ JSON)");
        }
        saveLocalComplaints(data);
        return data;
    }
    return getLocalComplaints();
}

async function trackComplaint() {
    const inputEl = document.getElementById("trackCodeInput");
    const resultDiv = document.getElementById("trackResult");
    if (!inputEl || !resultDiv) return;

    const keyword = inputEl.value.trim().toLowerCase();

    if (!keyword) {
        resultDiv.innerHTML = "<p>กรุณากรอกรหัสติดตาม ชื่อผู้แจ้ง หรือบ้านเลขที่/ที่อยู่ก่อนครับ</p>";
        return;
    }

    resultDiv.innerHTML = "<p>กำลังค้นหาข้อมูล...</p>";

    try {
        const list = await fetchComplaintsList();

        const matches = list.filter(item => {
            const nameMatch = String(item.name || "").toLowerCase().includes(keyword);
            const locationMatch = String(item.location || "").toLowerCase().includes(keyword);
            const idMatch = String(item.id || "").toLowerCase().includes(keyword);
            return nameMatch || locationMatch || idMatch;
        });

        if (matches.length === 0) {
            resultDiv.innerHTML = "<p>ไม่พบเรื่องร้องเรียนที่ตรงกับคำค้นหา: <strong>" + escapeHtml(keyword) + "</strong></p>";
            return;
        }

        resultDiv.innerHTML = matches.map(found => `
            <div style="border: 1px solid #cbd5e1; padding: 16px; border-radius: 12px; background: #f8fafc; margin-bottom: 12px;">
                <p style="margin: 0 0 8px;"><strong>รหัส:</strong> ${escapeHtml(found.id)}   ${getStatusBadgeHtml(found.status)}</p>
                <p style="margin: 4px 0;"><strong>ผู้แจ้ง:</strong> ${escapeHtml(found.name || "-")}</p>
                <p style="margin: 4px 0;"><strong>ประเภทปัญหา:</strong> ${escapeHtml(found.category || "-")}</p>
                <p style="margin: 4px 0;"><strong>สถานที่ / บ้านเลขที่:</strong> ${escapeHtml(found.location || "-")}</p>
                <p style="margin: 4px 0;"><strong>รายละเอียด:</strong> ${escapeHtml(found.detail || "-")}</p>
            </div>
        `).join("");
    } catch (err) {
        resultDiv.innerHTML = `<p style="color:#b91c1c;">เกิดข้อผิดพลาดในการดึงข้อมูลสถานะ: ${escapeHtml(err.message || err)}</p>`;
    }
}

function renderStaffSummary(complaints) {
    const summaryEl = document.getElementById("staffSummary");
    if (!summaryEl) return;

    const total = complaints.length;
    const received = complaints.filter(i => i.status === "รับเรื่องแล้ว").length;
    const checking = complaints.filter(i => i.status === "กำลังตรวจสอบ").length;
    const working = complaints.filter(i => i.status === "กำลังดำเนินการ").length;
    const done = complaints.filter(i => i.status === "ดำเนินการเสร็จสิ้น").length;

    summaryEl.innerHTML = `
        <div style="background:#eff6ff; border:1px solid #bfdbfe; padding:12px; border-radius:10px;">
            <div style="font-size:22px; font-weight:700; color:#1d4ed8;">${total}</div>
            <div style="font-size:13px;">ทั้งหมด</div>
        </div>
        <div style="background:#fefce8; border:1px solid #fef08a; padding:12px; border-radius:10px;">
            <div style="font-size:22px; font-weight:700; color:#a16207;">${received + checking}</div>
            <div style="font-size:13px;">รับเรื่อง/ตรวจสอบ</div>
        </div>
        <div style="background:#fff7ed; border:1px solid #fed7aa; padding:12px; border-radius:10px;">
            <div style="font-size:22px; font-weight:700; color:#c2410c;">${working}</div>
            <div style="font-size:13px;">กำลังดำเนินการ</div>
        </div>
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:12px; border-radius:10px;">
            <div style="font-size:22px; font-weight:700; color:#15803d;">${done}</div>
            <div style="font-size:13px;">เสร็จสิ้น</div>
        </div>
    `;
}

async function loadStaffComplaints() {
    const listDiv = document.getElementById("staffComplaintList");
    if (!listDiv) return;

    const statusFilter = document.getElementById("filterStatus")?.value || "ALL";
    const categoryFilter = document.getElementById("filterCategory")?.value || "ALL";

    listDiv.innerHTML = "<p>กำลังโหลดรายการเรื่องร้องเรียน...</p>";

    try {
        const complaints = await fetchComplaintsList();

        renderStaffSummary(complaints);

        if (complaints.length === 0) {
            listDiv.innerHTML = "<p>ยังไม่มีเรื่องร้องเรียนในระบบครับ</p>";
            return;
        }

        const filtered = complaints.filter(item => {
            const itemStatus = String(item.status || "").trim();
            const itemCategory = String(item.category || "").trim();
            const okStatus = statusFilter === "ALL" || itemStatus === statusFilter;
            const okCategory = categoryFilter === "ALL" || itemCategory === categoryFilter;
            return okStatus && okCategory;
        });

        if (filtered.length === 0) {
            listDiv.innerHTML = "<p>ไม่พบเรื่องร้องเรียนที่ตรงกับตัวกรองที่เลือกครับ</p>";
            return;
        }

        const statuses = ["รับเรื่องแล้ว", "กำลังตรวจสอบ", "กำลังดำเนินการ", "ดำเนินการเสร็จสิ้น"];

        listDiv.innerHTML = filtered.map((item, idx) => {
            const rawId = String(item.id ?? "");
            const safeId = escapeHtml(rawId);
            const selectId = `status-select-${idx}`;
            const optionsHtml = statuses.map(st =>
                `<option value="${escapeHtml(st)}" ${item.status === st ? "selected" : ""}>${escapeHtml(st)}</option>`
            ).join("");

            const imageHtml = item.image
                ? `<p><img src="${escapeHtml(item.image)}" alt="รูปประกอบ" style="max-width: 240px; border-radius: 8px; margin-top: 6px; border: 1px solid #e2e8f0;"></p>`
                : "";

            return `
                <div class="staff-complaint-card" data-complaint-id="${safeId}" data-select-id="${selectId}" style="border: 1px solid #cbd5e1; padding: 16px; border-radius: 12px; background: #ffffff; margin-bottom: 14px; box-shadow: 0 2px 8px rgba(15,23,42,0.04);">
                    <p style="margin: 0 0 8px;"><strong>รหัส:</strong> ${safeId}   ${getStatusBadgeHtml(item.status)}</p>
                    <p style="margin: 4px 0;"><strong>ผู้แจ้ง:</strong> ${escapeHtml(item.name || "-")} (${escapeHtml(item.phone || "-")})</p>
                    <p style="margin: 4px 0;"><strong>ประเภท:</strong> ${escapeHtml(item.category || "-")} | <strong>สถานที่:</strong> ${escapeHtml(item.location || "-")}</p>
                    <p style="margin: 4px 0;"><strong>รายละเอียด:</strong> ${escapeHtml(item.detail || "-")}</p>
                    ${imageHtml}
                    <div style="margin-top: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
                        <label style="margin: 0;"><strong>เปลี่ยนสถานะ:</strong></label>
                        <select id="${selectId}" style="width: auto; padding: 7px 10px; margin-top: 0;">
                            ${optionsHtml}
                        </select>
                        <button type="button" class="btn-save-status" style="margin-top: 0;">บันทึกสถานะ</button>
                        <button type="button" class="btn-delete-complaint back-button" style="margin-top: 0; background: #dc2626;">ลบรายการ</button>
                    </div>
                </div>
            `;
        }).join("");

        listDiv.querySelectorAll(".staff-complaint-card").forEach(card => {
            const complaintId = card.getAttribute("data-complaint-id") || "";
            const selectId = card.getAttribute("data-select-id") || "";
            const saveBtn = card.querySelector(".btn-save-status");
            const delBtn = card.querySelector(".btn-delete-complaint");

            if (saveBtn) {
                saveBtn.addEventListener("click", () => updateComplaintStatus(complaintId, selectId));
            }
            if (delBtn) {
                delBtn.addEventListener("click", () => deleteComplaint(complaintId));
            }
        });
    } catch (err) {
        console.error("loadStaffComplaints error:", err);
        listDiv.innerHTML = `<p style="color:#b91c1c;">เกิดข้อผิดพลาดในการโหลดรายการร้องเรียน: ${escapeHtml(err.message || err)}</p>`;
    }
}

async function updateComplaintStatus(id, selectElId) {
    const selectEl = selectElId ? document.getElementById(selectElId) : document.getElementById("status-" + id);
    if (!selectEl) return;

    const newStatus = selectEl.value;

    try {
        if (hasValidWebAppUrl()) {
            const response = await fetch(WEB_APP_URL, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ action: "updateStatus", id, status: newStatus })
            });
            const result = await response.json();
            if (!response.ok || !result.ok) {
                throw new Error(result.error || "อัปเดตสถานะไม่สำเร็จ");
            }
        } else {
            const list = getLocalComplaints();
            const updated = list.map(item => String(item.id) === String(id) ? { ...item, status: newStatus } : item);
            saveLocalComplaints(updated);
        }

        alert("อัปเดตสถานะเรียบร้อยแล้ว: " + newStatus);
        loadStaffComplaints();
    } catch (err) {
        alert("เกิดข้อผิดพลาด: " + err.message);
    }
}

async function deleteComplaint(id) {
    const confirmed = confirm(`ยืนยันการลบเรื่องร้องเรียนรหัส ${id} ใช่หรือไม่?`);
    if (!confirmed) return;

    try {
        if (hasValidWebAppUrl()) {
            const response = await fetch(WEB_APP_URL, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ action: "delete", id })
            });
            const result = await response.json();
            if (!response.ok || !result.ok) {
                throw new Error(result.error || "ลบรายการไม่สำเร็จ");
            }
        } else {
            const list = getLocalComplaints();
            const remaining = list.filter(item => String(item.id) !== String(id));
            saveLocalComplaints(remaining);
        }

        alert("ลบเรื่องร้องเรียนเรียบร้อยแล้ว");
        loadStaffComplaints();
    } catch (err) {
        alert("เกิดข้อผิดพลาด: " + err.message);
    }
}

/* ==================== [START] ENTER NAVIGATION / กด Enter ไปช่องถัดไปหรือสั่งทำงาน ==================== */
function getFocusableInputs(container) {
    const root = container || document;
    return Array.from(
        root.querySelectorAll("input:not([type='hidden']):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])")
    ).filter((el) => {
        if (el.type === "button" || el.type === "submit" || el.type === "reset" || el.type === "checkbox" || el.type === "radio") {
            return false;
        }
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
    });
}

function handleEnterKey(event) {
    const isEnter = event.key === "Enter" || event.keyCode === 13;
    if (!isEnter || event.isComposing) return;

    const target = event.target;
    if (!target || !target.matches("input, select, textarea")) return;

    if (target.tagName === "TEXTAREA" && !(event.ctrlKey || event.metaKey)) {
        return;
    }

    const parentForm = target.closest("form");
    const scope = parentForm || target.closest("section, .login-box, .card, .panel, main") || document;
    const fields = getFocusableInputs(scope);
    const currentIndex = fields.indexOf(target);

    const isPasswordOrLoginField =
        target.type === "password" ||
        /pass/i.test(target.id || "") ||
        /pass/i.test(target.name || "") ||
        /รหัสผ่าน/.test(target.placeholder || "");

    const nextField = currentIndex !== -1 ? fields[currentIndex + 1] : null;

    if (nextField) {
        event.preventDefault();
        nextField.focus();
        if (nextField.tagName === "INPUT" && nextField.type !== "file" && nextField.type !== "password" && typeof nextField.select === "function") {
            nextField.select();
        }
        return;
    }

    if (isPasswordOrLoginField && typeof loginStaff === "function") {
        event.preventDefault();
        loginStaff();
        return;
    }

    if (target.id === "trackCodeInput" && typeof trackComplaint === "function") {
        event.preventDefault();
        trackComplaint();
        return;
    }

    if (parentForm) {
        event.preventDefault();
        if (typeof parentForm.requestSubmit === "function") {
            parentForm.requestSubmit();
        } else {
            const submitBtn = parentForm.querySelector("button[type='submit'], input[type='submit']");
            if (submitBtn) submitBtn.click();
        }
    }
}

document.addEventListener("keydown", handleEnterKey, true);
/* ==================== [END] ENTER NAVIGATION ==================== */