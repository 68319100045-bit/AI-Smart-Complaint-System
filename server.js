const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "complaints.json");

// อนุญาตให้เซิร์ฟเวอร์รับข้อมูลแบบ JSON และข้อมูลจากฟอร์ม
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// เสิร์ฟไฟล์หน้าเว็บจากโฟลเดอร์ปัจจุบัน
app.use(express.static(__dirname));

// ฟังก์ชันช่วยอ่านรายการร้องเรียนจากไฟล์ complaints.json
function readComplaints() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, "[]", "utf8");
  }
  const raw = fs.readFileSync(DATA_FILE, "utf8");
  return JSON.parse(raw || "[]");
}

// ฟังก์ชันช่วยบันทึกรายการร้องเรียนลงไฟล์ complaints.json
function writeComplaints(list) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), "utf8");
}

// เส้นทางทดสอบระบบ
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    system: "AI Smart Complaint System - เทศบาลตำบลแพรกหา"
  });
});

// ดึงรายการร้องเรียนทั้งหมด
app.get("/api/complaints", (req, res) => {
  try {
    const complaints = readComplaints();
    res.json(complaints);
  } catch (err) {
    res.status(500).json({ error: "ไม่สามารถอ่านข้อมูลร้องเรียนได้" });
  }
});

// บันทึกเรื่องร้องเรียนใหม่
app.post("/api/complaints", (req, res) => {
  try {
    const complaints = readComplaints();
    const newItem = {
      id: "CMP-" + Date.now(),
      name: req.body.name || "",
      phone: req.body.phone || "",
      category: req.body.category || "อื่นๆ",
      location: req.body.location || "",
      detail: req.body.detail || "",
      image: req.body.image || "",
      status: "รับเรื่องแล้ว",
      createdAt: new Date().toISOString()
    };

    complaints.unshift(newItem);
    writeComplaints(complaints);

    res.status(201).json({
      message: "บันทึกเรื่องร้องเรียนสำเร็จ",
      data: newItem
    });
  } catch (err) {
    res.status(500).json({ error: "ไม่สามารถบันทึกข้อมูลร้องเรียนได้" });
  }
});

// เปลี่ยนสถานะเรื่องร้องเรียนตาม id
app.patch("/api/complaints/:id/status", (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const allowedStatuses = [
      "รับเรื่องแล้ว",
      "กำลังตรวจสอบ",
      "กำลังดำเนินการ",
      "ดำเนินการเสร็จสิ้น"
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "สถานะไม่ถูกต้อง" });
    }

    const complaints = readComplaints();
    const index = complaints.findIndex(item => item.id === id);

    if (index === -1) {
      return res.status(404).json({ error: "ไม่พบเรื่องร้องเรียนที่ต้องการอัปเดต" });
    }

    complaints[index].status = status;
    complaints[index].updatedAt = new Date().toISOString();
    writeComplaints(complaints);

    res.json({
      message: "อัปเดตสถานะสำเร็จ",
      data: complaints[index]
    });
  } catch (err) {
    res.status(500).json({ error: "ไม่สามารถอัปเดตสถานะได้" });
  }
});

// วิเคราะห์ปัญหาด้วย Gemini API (หากตั้งค่า GEMINI_API_KEY ไว้ จะใช้ AI จริง; หากยังไม่ได้ตั้งค่า จะสำรองเป็นเช็กคำหลัก)
app.post("/api/analyze", async (req, res) => {
  try {
    const detail = String(req.body.detail || "").trim();
    if (!detail) {
      return res.status(400).json({ error: "กรุณาระบุรายละเอียดปัญหา" });
    }

    const categories = [
      "ถนนชำรุด",
      "ไฟฟ้าส่องสว่าง",
      "น้ำประปา",
      "ขยะและสิ่งแวดล้อม",
      "ท่อระบายน้ำ",
      "อื่น ๆ"
    ];

    const apiKey = process.env.GEMINI_API_KEY;

    if (apiKey) {
      const prompt = `คุณเป็นผู้ช่วยคัดกรองเรื่องร้องเรียนของเทศบาลตำบลแพรกหา
จากรายละเอียดปัญหาต่อไปนี้: "${detail}"
ให้เลือกประเภทปัญหาที่ตรงที่สุดเพียง 1 ประเภทจากรายการนี้เท่านั้น: ${categories.join(", ")}
และให้สรุปคำแนะนำสั้นๆ สำหรับเจ้าหน้าที่ 1 ประโยค
ตอบกลับเป็น JSON รูปแบบ: {"category":"...","suggestion":"..."} เท่านั้น`;

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }]
          })
        }
      );

      const geminiData = await geminiRes.json();
      const rawText =
        geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(cleaned);

      const matchedCategory = categories.includes(parsed.category)
        ? parsed.category
        : "อื่น ๆ";

      return res.json({
        category: matchedCategory,
        suggestion: parsed.suggestion || "ตรวจสอบพื้นที่และประสานงานหน่วยงานที่เกี่ยวข้อง",
        mode: "gemini"
      });
    }

    let category = "อื่น ๆ";
    if (detail.includes("ถนน") || detail.includes("หลุม")) category = "ถนนชำรุด";
    else if (detail.includes("ไฟ") || detail.includes("ไฟฟ้า")) category = "ไฟฟ้าส่องสว่าง";
    else if (detail.includes("น้ำประปา") || detail.includes("น้ำไม่ไหล")) category = "น้ำประปา";
    else if (detail.includes("ขยะ") || detail.includes("กลิ่น")) category = "ขยะและสิ่งแวดล้อม";
    else if (detail.includes("ท่อ") || detail.includes("น้ำท่วม")) category = "ท่อระบายน้ำ";

    res.json({
      category,
      suggestion: "ตรวจสอบจุดเกิดเหตุตามที่ผู้แจ้งระบุและอัปเดตสถานะการดำเนินการ",
      mode: "keyword"
    });
  } catch (err) {
    res.status(500).json({ error: "ไม่สามารถวิเคราะห์ปัญหาได้ในขณะนี้" });
  }
});

// ลบเรื่องร้องเรียนตาม id
app.delete("/api/complaints/:id", (req, res) => {
  try {
    const { id } = req.params;
    const complaints = readComplaints();
    const index = complaints.findIndex(item => item.id === id);

    if (index === -1) {
      return res.status(404).json({ error: "ไม่พบเรื่องร้องเรียนที่ต้องการลบ" });
    }

    const [deleted] = complaints.splice(index, 1);
    writeComplaints(complaints);

    res.json({
      message: "ลบเรื่องร้องเรียนเรียบร้อยแล้ว",
      data: deleted
    });
  } catch (err) {
    res.status(500).json({ error: "ไม่สามารถลบเรื่องร้องเรียนได้" });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});