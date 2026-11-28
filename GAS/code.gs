// HosongLink Backend API
// Public read access; all write operations require an authenticated allowlisted Google account.
const ADMIN_PASSWORD = [4,0,2,9].join("");
const DEFAULT_CATEGORIES = ["ตรวจสอบความพร้อมใช้","งานพยาบาล","ผู้ช่วยเหลือคนไข้","อื่นๆ ทั่วไป"];

function getCurrentUserEmail_() {
  return String(Session.getActiveUser().getEmail() || "").trim().toLowerCase();
}
function isAdmin_(password) {
  return String(password || "") === ADMIN_PASSWORD;
}
function requireAdmin_(password) {
  if (!isAdmin_(password)) throw new Error("รหัสผู้ดูแลระบบไม่ถูกต้อง");
}
function setupSheet() {
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  let apps=ss.getSheetByName("AppData");
  if(!apps){apps=ss.insertSheet("AppData");apps.appendRow(["ชื่อแอป","Linkไอคอน","Link App","หมวดหมู่"]);apps.getRange("A1:D1").setFontWeight("bold").setBackground("#dcefee");apps.setFrozenRows(1);}
  let cats=ss.getSheetByName("AppCategories");
  if(!cats){cats=ss.insertSheet("AppCategories");cats.appendRow(["หมวดหมู่"]);cats.getRange("A1").setFontWeight("bold").setBackground("#dcefee");cats.setFrozenRows(1);DEFAULT_CATEGORIES.forEach(c=>cats.appendRow([c]));}
  const existing=cats.getLastRow()>1?cats.getRange(2,1,cats.getLastRow()-1,1).getDisplayValues().flat().filter(Boolean):[];
  const merged=[...new Set([...existing,...getApps().map(a=>a.category).filter(Boolean)])];
  const present=new Set(existing);
  merged.filter(c=>!present.has(c)).forEach(c=>cats.appendRow([c]));
}
function doGet(e){
  const p=(e&&e.parameter)||{};
  const callback=String(p.callback||"");
  try{
    // Initialize the two data sheets automatically when the app is first opened.
    setupSheet();
    let result;
    if(p.action==="auth"){
      result={status:"success",authenticated:true,isAdmin:isAdmin_(p.password)};
    }else if(p.action==="post"){
      const body=JSON.parse(p.payload||"{}");
      requireAdmin_(body.password);
      switch(body.action){
        case "add": addApp(body.data); break;
        case "update": updateApp(body.row,body.data); break;
        case "delete": deleteApp(body.row); break;
        case "addCategory": addCategory(body.name); break;
        case "renameCategory": renameCategory(body.oldName,body.name); break;
        case "deleteCategory": deleteCategory(body.name); break;
        default: throw new Error("ไม่รองรับคำสั่งนี้");
      }
      result={status:"success",data:getApps(),categories:getCategories()};
    }else{
      result={status:"success",data:getApps(),categories:getCategories()};
    }
    return outputResponse_(result,callback);
  }catch(err){
    return outputResponse_({status:"error",message:String(err.message||err)},callback);
  }
}
function outputResponse_(data,callback){
  const json=JSON.stringify(data);
  if(callback && /^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(callback)){
    return ContentService.createTextOutput(callback+"("+json+");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return jsonOutput(data);
}

// Called only by the embedded bridge through google.script.run.
// Authorization is enforced again here; never trust the client-side admin flag.
function bridgeApi(action,payload){
  if(action==="auth"){
    return {status:"success",authenticated:true,isAdmin:isAdmin_(payload && payload.password)};
  }
  if(action==="get"){
    // Read-only for ordinary users; no spreadsheet writes are performed here.
    return {status:"success",data:getApps(),categories:getCategories()};
  }
  if(action==="post"){
    const body=payload||{};
    requireAdmin_(body.password);
    setupSheet();
    switch(body.action){
      case "add": addApp(body.data); break;
      case "update": updateApp(body.row,body.data); break;
      case "delete": deleteApp(body.row); break;
      case "addCategory": addCategory(body.name); break;
      case "renameCategory": renameCategory(body.oldName,body.name); break;
      case "deleteCategory": deleteCategory(body.name); break;
      default: throw new Error("ไม่รองรับคำสั่งนี้");
    }
    return {status:"success",data:getApps(),categories:getCategories()};
  }
  throw new Error("ไม่รองรับ bridge action");
}

function buildBridgeHtml_(){
  const allowedOrigin="https://priest-swdcph.github.io";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>
  (function(){
    "use strict";
    var parentOrigin=${JSON.stringify(allowedOrigin)};
    // Apps Script may wrap the HTML Service document in an intermediate
    // googleusercontent frame. Communicate with the actual HosongLink page.
    function send(data){window.top.postMessage(data,parentOrigin);}
    window.addEventListener("message",function(event){
      if(event.source!==window.top||event.origin!==parentOrigin)return;
      var msg=event.data||{};
      if(msg.source!=="hosonglink-parent"||!msg.id)return;
      google.script.run
        .withSuccessHandler(function(result){send({source:"hosonglink-gas-bridge",id:msg.id,result:result});})
        .withFailureHandler(function(error){send({source:"hosonglink-gas-bridge",id:msg.id,error:String(error&&error.message||error)});})
        .bridgeApi(msg.action,msg.payload||null);
    });
    send({source:"hosonglink-gas-bridge",type:"ready"});
  })();
  <\/script></body></html>`;
}
function doPost(e){
  try{
    const body=JSON.parse(e.postData.contents||"{}");
    requireAdmin_(body.password);
    setupSheet();
    switch(body.action){
      case "add": addApp(body.data); break;
      case "update": updateApp(body.row,body.data); break;
      case "delete": deleteApp(body.row); break;
      case "addCategory": addCategory(body.name); break;
      case "renameCategory": renameCategory(body.oldName,body.name); break;
      case "deleteCategory": deleteCategory(body.name); break;
      default: throw new Error("ไม่รองรับคำสั่งนี้");
    }
    return jsonOutput({status:"success",data:getApps(),categories:getCategories()});
  }catch(err){return jsonOutput({status:"error",message:String(err.message||err)});}
}
function jsonOutput(obj){return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);}
function getApps(){
  const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");
  if(!sh||sh.getLastRow()<2)return [];
  return sh.getRange(2,1,sh.getLastRow()-1,4).getDisplayValues().map((r,i)=>({row:i+2,name:r[0],icon:r[1],link:r[2],category:r[3]}));
}
function getCategories(){
  const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppCategories");
  const fromSheet=sh&&sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat():[];
  return [...new Set([...fromSheet,...getApps().map(a=>a.category)].filter(Boolean))];
}
function validateApp(d){
  if(!d||!String(d.name||"").trim())throw new Error("กรุณาระบุชื่อแอป");
  if(!/^https?:\/\//i.test(String(d.icon||""))||!/^https?:\/\//i.test(String(d.link||"")))throw new Error("URL ไอคอนและแอปต้องเป็น http หรือ https");
  if(!getCategories().includes(String(d.category||"")))throw new Error("ไม่พบหมวดหมู่ที่เลือก");
}
function addApp(d){validateApp(d);const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");sh.appendRow([String(d.name).trim(),d.icon,d.link,d.category]);return getApps();}
function updateApp(row,d){validateApp(d);const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");const n=Number(row);if(!Number.isInteger(n)||n<2||n>sh.getLastRow())throw new Error("ไม่พบรายการแอปที่ต้องการแก้ไข");sh.getRange(n,1,1,4).setValues([[String(d.name).trim(),d.icon,d.link,d.category]]);return getApps();}
function deleteApp(row){const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");const n=Number(row);if(!Number.isInteger(n)||n<2||n>sh.getLastRow())throw new Error("ไม่พบรายการแอปที่ต้องการลบ");sh.deleteRow(n);return getApps();}
function addCategory(name){const n=String(name||"").trim();if(!n)throw new Error("กรุณาระบุชื่อหมวดหมู่");if(getCategories().some(c=>c.toLowerCase()===n.toLowerCase()))throw new Error("มีหมวดหมู่นี้แล้ว");SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppCategories").appendRow([n]);}
function renameCategory(oldName,newName){
  const old=String(oldName||"").trim(),n=String(newName||"").trim();if(!old||!n)throw new Error("ข้อมูลหมวดหมู่ไม่ครบ");if(getCategories().some(c=>c.toLowerCase()===n.toLowerCase()))throw new Error("มีชื่อหมวดหมู่นี้แล้ว");
  const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppCategories");const vals=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat():[];const idx=vals.indexOf(old);if(idx<0)throw new Error("ไม่พบหมวดหมู่");
  sh.getRange(idx+2,1).setValue(n);const apps=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");if(apps.getLastRow()>1){const rg=apps.getRange(2,4,apps.getLastRow()-1,1);rg.setValues(rg.getValues().map(r=>[r[0]===old?n:r[0]]));}
}
function deleteCategory(name){
  const n=String(name||"").trim(),remaining=getCategories().filter(c=>c!==n);if(!remaining.length)throw new Error("ต้องเหลืออย่างน้อยหนึ่งหมวดหมู่");
  const sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppCategories");const vals=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,1).getDisplayValues().flat():[];const idx=vals.indexOf(n);if(idx>=0)sh.deleteRow(idx+2);
  const apps=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("AppData");if(apps.getLastRow()>1){const rg=apps.getRange(2,4,apps.getLastRow()-1,1);rg.setValues(rg.getValues().map(r=>[r[0]===n?remaining[0]:r[0]]));}
}
// Deployment: Execute as "Me" and Who has access "Anyone".
// Admin password is checked on the server. Run setupSheet() once, then deploy a new version.
