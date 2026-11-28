// Code.gs (Backend API)

function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName("AppData");
  
  if (!sheet) {
    sheet = ss.insertSheet("AppData");
    sheet.appendRow(["ชื่อแอป", "Linkไอคอน", "Link App", "หมวดหมู่"]);
    sheet.getRange("A1:D1").setFontWeight("bold").setBackground("#e2e8f0");
    sheet.setFrozenRows(1);
  }
}

// รับ Request แบบ GET (สำหรับดึงข้อมูลตอนโหลดหน้าเว็บ)
function doGet(e) {
  setupSheet();
  const apps = getApps();
  return ContentService.createTextOutput(JSON.stringify({ status: "success", data: apps }))
    .setMimeType(ContentService.MimeType.JSON);
}

// รับ Request แบบ POST (สำหรับเพิ่ม หรือ ลบข้อมูล)
function doPost(e) {
  setupSheet();
  try {
    // ต้องให้ Frontend ส่ง Content-Type เป็น text/plain เพื่อเลี่ยงปัญหา CORS Preflight ใน GAS
    const body = JSON.parse(e.postData.contents);
    
    if (body.action === 'add') {
      const newData = addApp(body.data);
      return ContentService.createTextOutput(JSON.stringify({ status: "success", data: newData }))
        .setMimeType(ContentService.MimeType.JSON);
    } 
    
    if (body.action === 'delete') {
      const newData = deleteApp(body.row);
      return ContentService.createTextOutput(JSON.stringify({ status: "success", data: newData }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ฟังก์ชันดึงข้อมูล
function getApps() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");
  const data = sheet.getDataRange().getDisplayValues();
  const apps = [];
  
  for (let i = 1; i < data.length; i++) {
    apps.push({
      row: i + 1,
      name: data[i][0],
      icon: data[i][1],
      link: data[i][2],
      category: data[i][3]
    });
  }
  return apps;
}

// ฟังก์ชันเพิ่มข้อมูล
function addApp(appData) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");
  sheet.appendRow([appData.name, appData.icon, appData.link, appData.category]);
  return getApps();
}

// ฟังก์ชันลบข้อมูล
function deleteApp(rowNumber) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");
  sheet.deleteRow(rowNumber);
  return getApps();
}
